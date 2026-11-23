import { Decimal } from 'decimal.js';
import { Order, OrderStatus, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission, ForbiddenError } from '../auth/withAuth';
import { writeAuditLog } from '../audit/auditLog';
import { getBalance, PrismaTransactionClient, InsufficientStockError } from './ledgerService';
import { toDecimal, roundPaise } from '../../domain/money';
import { calculateGst } from '../../domain/gst';
import { InvalidStateTransitionError, StockShortageError } from '../../domain/errors';
import {
  CreateOrderInput,
  createOrderSchema,
  EditOrderInput,
  editOrderSchema,
  RejectOrderInput,
  rejectOrderSchema,
} from '../../schemas/order.schema';

export interface OrderLineStockStatus {
  packSizeId: string;
  sku: string;
  productName: string;
  orderQuantity: Decimal;
  availableStock: Decimal;
  remainingStock: Decimal;
  shortage: Decimal;
  isShortage: boolean;
}

export interface OrderStockStatus {
  orderId: string;
  orderNumber: string;
  hasShortage: boolean;
  totalShortage: Decimal;
  lines: OrderLineStockStatus[];
}

export async function createOrder(
  input: CreateOrderInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<Order & { lines: any[]; customer: any; salesman: any }> {
  await requirePermission(user, 'order:create');
  const validated = createOrderSchema.parse(input);

  // 1. Idempotency Check: if clientUuid exists, return existing order
  const existingOrder = await db.order.findUnique({
    where: { clientUuid: validated.clientUuid },
    include: {
      lines: { include: { packSize: { include: { product: true } } } },
      customer: true,
      salesman: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  if (existingOrder) {
    if (user.role === 'SALESMAN' && existingOrder.salesmanId !== user.id) {
      throw new ForbiddenError('Access denied: You cannot view orders placed by other salesmen');
    }
    return existingOrder;
  }

  // 2. Customer validation and salesman assignment check
  const customer = await db.customer.findUniqueOrThrow({
    where: { id: validated.customerId },
  });

  if (user.role === 'SALESMAN') {
    if (customer.assignedSalesmanId !== user.id) {
      throw new ForbiddenError('Salesman can only create orders for assigned customers');
    }
  }

  const salesmanId = user.role === 'SALESMAN' ? user.id : customer.assignedSalesmanId || user.id;

  // 3. System settings for seller state code
  const settings = await db.systemSettings.findFirstOrThrow();

  // 4. Compute prices & taxes from pack size master (NEVER trusting client input)
  let totalTaxable = new Decimal(0);
  let totalGst = new Decimal(0);
  let grandTotal = new Decimal(0);
  const processedLines: {
    packSizeId: string;
    quantity: Decimal;
    unitPrice: Decimal;
    lineTotal: Decimal;
  }[] = [];

  for (const line of validated.lines) {
    const packSize = await db.productPackSize.findUniqueOrThrow({
      where: { id: line.packSizeId },
      include: { product: true },
    });

    if (!packSize.active) {
      throw new Error(`Pack size ${packSize.sku} is not active`);
    }

    const qty = toDecimal(line.quantity);
    if (qty.lte(0)) {
      throw new Error('Order line quantity must be strictly positive');
    }

    // Unit price strictly from master
    const unitPrice = toDecimal(packSize.sellingPrice);
    const lineTaxable = roundPaise(qty.times(unitPrice));

    const gstBreakdown = calculateGst({
      taxableAmount: lineTaxable,
      gstRate: packSize.gstRate,
      sellerStateCode: settings.companyStateCode,
      buyerStateCode: customer.stateCode,
    });

    const lineTotal = gstBreakdown.grandTotal;

    totalTaxable = totalTaxable.plus(lineTaxable);
    totalGst = totalGst.plus(gstBreakdown.totalGst);
    grandTotal = grandTotal.plus(lineTotal);

    processedLines.push({
      packSizeId: packSize.id,
      quantity: qty,
      unitPrice,
      lineTotal,
    });
  }

  const orderNumber = `ORD-${Date.now().toString().slice(-8)}`;

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      const order = await tx.order.create({
        data: {
          clientUuid: validated.clientUuid,
          orderNumber,
          customerId: customer.id,
          salesmanId,
          status: 'SUBMITTED',
          totalTaxable,
          totalGst,
          grandTotal,
          lines: {
            create: processedLines.map((l) => ({
              packSizeId: l.packSizeId,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              lineTotal: l.lineTotal,
            })),
          },
        },
        include: {
          lines: { include: { packSize: { include: { product: true } } } },
          customer: true,
          salesman: { select: { id: true, name: true, email: true, role: true } },
        },
      });

      await writeAuditLog(tx, {
        userId: user.id,
        action: 'ORDER_CREATE',
        entity: 'Order',
        entityId: order.id,
        afterState: {
          orderNumber: order.orderNumber,
          customerId: order.customerId,
          salesmanId: order.salesmanId,
          totalTaxable: order.totalTaxable.toString(),
          totalGst: order.totalGst.toString(),
          grandTotal: order.grandTotal.toString(),
          linesCount: processedLines.length,
        },
      });

      return order;
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

export async function getOrder(
  orderId: string,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  const order = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      lines: { include: { packSize: { include: { product: true } } } },
      customer: true,
      salesman: { select: { id: true, name: true, email: true, role: true } },
      invoice: true,
    },
  });

  if (user.role === 'SALESMAN') {
    await requirePermission(user, 'order:read_own');
    if (order.salesmanId !== user.id) {
      throw new ForbiddenError('Access denied: You cannot view orders placed by other salesmen');
    }
  } else {
    await requirePermission(user, 'order:read_all');
  }

  return order;
}

export async function listOrders(
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  if (user.role === 'SALESMAN') {
    await requirePermission(user, 'order:read_own');
    return db.order.findMany({
      where: { salesmanId: user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        lines: { include: { packSize: { include: { product: true } } } },
        customer: true,
        invoice: true,
      },
    });
  }

  await requirePermission(user, 'order:read_all');
  return db.order.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      lines: { include: { packSize: { include: { product: true } } } },
      customer: true,
      salesman: { select: { id: true, name: true, email: true } },
      invoice: true,
    },
  });
}

export async function getOrderStockStatus(
  orderId: string,
  db: PrismaClient | PrismaTransactionClient = prisma
): Promise<OrderStockStatus> {
  const order = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      lines: { include: { packSize: { include: { product: true } } } },
    },
  });

  const linesStatus: OrderLineStockStatus[] = [];
  let totalShortage = new Decimal(0);
  let hasShortage = false;

  for (const line of order.lines) {
    const currentStock = await getBalance(db, line.packSizeId, 'FINISHED');
    const orderQty = toDecimal(line.quantity);
    const remaining = currentStock.minus(orderQty);
    const shortage = remaining.lt(0) ? remaining.abs() : new Decimal(0);
    const isShortage = remaining.lt(0);

    if (isShortage) {
      hasShortage = true;
      totalShortage = totalShortage.plus(shortage);
    }

    linesStatus.push({
      packSizeId: line.packSizeId,
      sku: line.packSize.sku,
      productName: line.packSize.product.name,
      orderQuantity: orderQty,
      availableStock: currentStock,
      remainingStock: remaining,
      shortage,
      isShortage,
    });
  }

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    hasShortage,
    totalShortage,
    lines: linesStatus,
  };
}

export async function editOrder(
  input: EditOrderInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  await requirePermission(user, 'order:verify_approve_reject');
  const validated = editOrderSchema.parse(input);

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      const order = await tx.order.findUniqueOrThrow({
        where: { id: validated.orderId },
        include: {
          lines: { include: { packSize: true } },
          customer: true,
        },
      });

      if (order.status !== 'SUBMITTED') {
        throw new InvalidStateTransitionError(order.status, 'EDIT');
      }

      const beforeState = {
        orderNumber: order.orderNumber,
        status: order.status,
        totalTaxable: order.totalTaxable.toString(),
        totalGst: order.totalGst.toString(),
        grandTotal: order.grandTotal.toString(),
        lines: order.lines.map((l) => ({
          packSizeId: l.packSizeId,
          quantity: l.quantity.toString(),
          unitPrice: l.unitPrice.toString(),
          lineTotal: l.lineTotal.toString(),
        })),
      };

      const settings = await tx.systemSettings.findFirstOrThrow();

      let totalTaxable = new Decimal(0);
      let totalGst = new Decimal(0);
      let grandTotal = new Decimal(0);
      const processedLines = [];

      for (const line of validated.lines) {
        const packSize = await tx.productPackSize.findUniqueOrThrow({
          where: { id: line.packSizeId },
        });

        const qty = toDecimal(line.quantity);
        if (qty.lte(0)) {
          throw new Error('Order line quantity must be strictly positive');
        }

        const unitPrice =
          line.unitPrice !== undefined ? roundPaise(toDecimal(line.unitPrice)) : toDecimal(packSize.sellingPrice);
        const lineTaxable = roundPaise(qty.times(unitPrice));

        const gstBreakdown = calculateGst({
          taxableAmount: lineTaxable,
          gstRate: packSize.gstRate,
          sellerStateCode: settings.companyStateCode,
          buyerStateCode: order.customer.stateCode,
        });

        const lineTotal = gstBreakdown.grandTotal;

        totalTaxable = totalTaxable.plus(lineTaxable);
        totalGst = totalGst.plus(gstBreakdown.totalGst);
        grandTotal = grandTotal.plus(lineTotal);

        processedLines.push({
          packSizeId: packSize.id,
          quantity: qty,
          unitPrice,
          lineTotal,
        });
      }

      // Delete existing lines and re-create updated lines
      await tx.orderLine.deleteMany({
        where: { orderId: order.id },
      });

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          totalTaxable,
          totalGst,
          grandTotal,
          lines: {
            create: processedLines.map((l) => ({
              packSizeId: l.packSizeId,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              lineTotal: l.lineTotal,
            })),
          },
        },
        include: {
          lines: { include: { packSize: { include: { product: true } } } },
          customer: true,
          salesman: { select: { id: true, name: true, email: true } },
        },
      });

      const afterState = {
        orderNumber: updatedOrder.orderNumber,
        status: updatedOrder.status,
        totalTaxable: updatedOrder.totalTaxable.toString(),
        totalGst: updatedOrder.totalGst.toString(),
        grandTotal: updatedOrder.grandTotal.toString(),
        lines: updatedOrder.lines.map((l) => ({
          packSizeId: l.packSizeId,
          quantity: l.quantity.toString(),
          unitPrice: l.unitPrice.toString(),
          lineTotal: l.lineTotal.toString(),
        })),
      };

      await writeAuditLog(tx, {
        userId: user.id,
        action: 'ORDER_EDIT',
        entity: 'Order',
        entityId: order.id,
        beforeState,
        afterState,
      });

      return updatedOrder;
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

export async function approveOrder(
  orderId: string,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  await requirePermission(user, 'order:verify_approve_reject');

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { lines: { include: { packSize: { include: { product: true } } } } },
      });

      if (order.status !== 'SUBMITTED') {
        throw new InvalidStateTransitionError(order.status, 'APPROVED');
      }

      // Stock check: show available stock, order quantity, remaining
      const stockStatus = await getOrderStockStatus(order.id, tx);

      if (stockStatus.hasShortage) {
        const shortLine = stockStatus.lines.find((l) => l.isShortage)!;
        throw new StockShortageError(
          shortLine.sku,
          shortLine.availableStock.toString(),
          shortLine.orderQuantity.toString(),
          shortLine.shortage.toString()
        );
      }

      const updated = await tx.order.update({
        where: { id: order.id },
        data: { status: 'APPROVED' },
        include: {
          lines: { include: { packSize: true } },
          customer: true,
        },
      });

      await writeAuditLog(tx, {
        userId: user.id,
        action: 'ORDER_APPROVE',
        entity: 'Order',
        entityId: order.id,
        beforeState: { status: order.status },
        afterState: { status: 'APPROVED', stockStatus },
      });

      return { order: updated, stockStatus };
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

export async function rejectOrder(
  input: RejectOrderInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  await requirePermission(user, 'order:verify_approve_reject');
  const validated = rejectOrderSchema.parse(input);

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      const order = await tx.order.findUniqueOrThrow({
        where: { id: validated.orderId },
      });

      if (order.status !== 'SUBMITTED') {
        throw new InvalidStateTransitionError(order.status, 'REJECTED');
      }

      const updated = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'REJECTED',
          rejectionReason: validated.rejectionReason,
        },
      });

      await writeAuditLog(tx, {
        userId: user.id,
        action: 'ORDER_REJECT',
        entity: 'Order',
        entityId: order.id,
        beforeState: { status: order.status },
        afterState: { status: 'REJECTED', reason: validated.rejectionReason },
      });

      return updated;
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

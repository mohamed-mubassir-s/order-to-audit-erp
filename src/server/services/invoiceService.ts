import { Decimal } from 'decimal.js';
import { Invoice, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { writeAuditLog } from '../audit/auditLog';
import { PrismaTransactionClient } from './ledgerService';
import { toDecimal, roundPaise } from '../../domain/money';
import { calculateGst } from '../../domain/gst';
import { getFinancialYear } from '../../domain/fiscalYear';
import { InvalidStateTransitionError } from '../../domain/errors';

export async function createInvoiceFromOrder(
  orderId: string,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<Invoice & { lines: any[]; customer: any; order: any }> {
  await requirePermission(user, 'invoice:create');

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      // 1. Fetch order with items and customer
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          lines: { include: { packSize: { include: { product: true } } } },
          customer: true,
          invoice: true,
        },
      });

      // 2. State validation: Order must be in APPROVED status
      if (order.status !== 'APPROVED') {
        throw new InvalidStateTransitionError(order.status, 'INVOICED');
      }

      if (order.invoice) {
        throw new Error(`Order ${order.orderNumber} is already invoiced as ${order.invoice.invoiceNumber}`);
      }

      // 3. System settings for seller legal details
      const settings = await tx.systemSettings.findFirstOrThrow();
      const customer = order.customer;
      const isInterState = settings.companyStateCode !== customer.stateCode;

      // 4. Financial year gapless sequence under row lock
      const fy = getFinancialYear();
      const [counterRow]: any = await tx.$queryRaw`
        SELECT id, "financialYear", "documentType", "currentSequence"
        FROM fiscal_year_counters
        WHERE "financialYear" = ${fy} AND "documentType" = 'INVOICE'
        FOR UPDATE;
      `;

      let nextSeq: number;
      if (counterRow) {
        nextSeq = Number(counterRow.currentSequence) + 1;
        await tx.fiscalYearCounter.update({
          where: { id: counterRow.id },
          data: { currentSequence: nextSeq },
        });
      } else {
        nextSeq = 1;
        await tx.fiscalYearCounter.create({
          data: {
            financialYear: fy,
            documentType: 'INVOICE',
            currentSequence: nextSeq,
          },
        });
      }

      const invoiceNumber = `INV/${fy}/${nextSeq.toString().padStart(4, '0')}`;

      // 5. Build line snapshots with GST domain calculation
      let totalTaxable = new Decimal(0);
      let cgstAmount = new Decimal(0);
      let sgstAmount = new Decimal(0);
      let igstAmount = new Decimal(0);
      let grandTotal = new Decimal(0);

      const processedLines = [];

      for (const line of order.lines) {
        const qty = toDecimal(line.quantity);
        const unitPrice = toDecimal(line.unitPrice);
        const lineTaxable = roundPaise(qty.times(unitPrice));

        const gst = calculateGst({
          taxableAmount: lineTaxable,
          gstRate: line.packSize.gstRate,
          sellerStateCode: settings.companyStateCode,
          buyerStateCode: customer.stateCode,
        });

        totalTaxable = totalTaxable.plus(lineTaxable);
        cgstAmount = cgstAmount.plus(gst.cgstAmount);
        sgstAmount = sgstAmount.plus(gst.sgstAmount);
        igstAmount = igstAmount.plus(gst.igstAmount);
        grandTotal = grandTotal.plus(gst.grandTotal);

        processedLines.push({
          packSizeId: line.packSizeId,
          productName: line.packSize.product.name,
          sku: line.packSize.sku,
          packWeightGrams: line.packSize.packWeightGrams,
          hsn: line.packSize.hsn,
          quantity: qty,
          unitPrice,
          taxableValue: lineTaxable,
          gstRate: gst.gstRate,
          cgstRate: gst.cgstRate,
          cgstAmount: gst.cgstAmount,
          sgstRate: gst.sgstRate,
          sgstAmount: gst.sgstAmount,
          igstRate: gst.igstRate,
          igstAmount: gst.igstAmount,
          lineTotal: gst.grandTotal,
        });
      }

      // 6. Create immutable snapshot invoice
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          orderId: order.id,
          customerId: customer.id,
          invoiceDate: new Date(),
          placeOfSupplyStateCode: customer.stateCode,
          isInterState,

          // Seller Snapshot
          sellerName: settings.companyName,
          sellerGstin: settings.companyGstin,
          sellerAddress: settings.companyAddress,
          sellerState: settings.companyState,
          sellerStateCode: settings.companyStateCode,
          sellerPhone: settings.companyPhone,

          // Buyer Snapshot
          buyerName: customer.name,
          buyerGstin: customer.gstin,
          buyerAddress: customer.address,
          buyerState: customer.state,
          buyerStateCode: customer.stateCode,
          buyerPhone: customer.phone,

          totalTaxable,
          cgstAmount,
          sgstAmount,
          igstAmount,
          grandTotal,
          status: 'POSTED',
          createdBy: user.id,

          lines: {
            create: processedLines,
          },
        },
        include: {
          lines: true,
          customer: true,
          order: true,
        },
      });

      // 7. Transition order status to INVOICED
      await tx.order.update({
        where: { id: order.id },
        data: { status: 'INVOICED' },
      });

      // 8. Write audit log
      await writeAuditLog(tx, {
        userId: user.id,
        action: 'INVOICE_CREATE',
        entity: 'Invoice',
        entityId: invoice.id,
        afterState: {
          invoiceNumber: invoice.invoiceNumber,
          orderId: invoice.orderId,
          customerId: invoice.customerId,
          totalTaxable: invoice.totalTaxable.toString(),
          grandTotal: invoice.grandTotal.toString(),
          linesCount: processedLines.length,
        },
      });

      return invoice;
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

export async function getInvoice(
  invoiceId: string,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  await requirePermission(user, 'invoice:read');

  return db.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: {
      lines: true,
      customer: true,
      order: {
        include: {
          salesman: { select: { id: true, name: true, email: true } },
        },
      },
      dispatchRecord: true,
      creditNote: true,
      payments: true,
    },
  });
}

export async function listInvoices(
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  await requirePermission(user, 'invoice:read');

  return db.invoice.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      lines: true,
      customer: true,
      dispatchRecord: true,
      payments: true,
      creditNote: true,
    },
  });
}

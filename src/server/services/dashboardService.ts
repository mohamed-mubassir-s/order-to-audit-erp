import { Decimal } from 'decimal.js';
import { ItemType, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { toDecimal, roundPaise } from '../../domain/money';

export interface OwnerDashboardData {
  generatedAt: Date;
  todayOrders: {
    count: number;
    totalValue: Decimal;
  };
  pendingOrders: {
    count: number;
    totalValue: Decimal;
  };
  finishedGoodsStock: {
    totalPackets: Decimal;
    items: {
      sku: string;
      productName: string;
      balancePackets: Decimal;
    }[];
  };
  rawMaterialAlerts: {
    count: number;
    alerts: {
      id: string;
      code: string;
      name: string;
      currentStock: Decimal;
      reorderLevel: Decimal;
      baseUnit: string;
    }[];
  };
  varianceAlerts: {
    count: number;
    alerts: {
      id: string;
      runNumber: string;
      metricType: string;
      variancePercent: Decimal;
      severity: string;
      createdAt: Date;
    }[];
  };
  outstandingDues: {
    totalOutstanding: Decimal;
    invoiceCount: number;
  };
  todayCollections: {
    count: number;
    totalAmount: Decimal;
  };
}

export async function getOwnerDashboardData(
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<OwnerDashboardData> {
  await requirePermission(user, 'dashboard:read');

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  // 1. Today's orders
  const todayOrders = await db.order.findMany({
    where: { createdAt: { gte: startOfToday } },
    select: { grandTotal: true },
  });
  const todayOrdersTotal = todayOrders.reduce((sum, o) => sum.plus(toDecimal(o.grandTotal)), new Decimal(0));

  // 2. Pending orders (SUBMITTED or APPROVED)
  const pendingOrders = await db.order.findMany({
    where: { status: { in: ['SUBMITTED', 'APPROVED'] } },
    select: { grandTotal: true },
  });
  const pendingOrdersTotal = pendingOrders.reduce((sum, o) => sum.plus(toDecimal(o.grandTotal)), new Decimal(0));

  // 3. Finished goods stock balances from ledger SUM
  const packSizes = await db.productPackSize.findMany({
    where: { active: true },
    include: { product: true },
  });

  let totalFinishedPackets = new Decimal(0);
  const finishedGoodsItems = [];

  for (const ps of packSizes) {
    const movements = await db.stockMovement.findMany({
      where: { itemId: ps.id, itemType: 'FINISHED' },
      select: { signedQuantity: true },
    });
    const balance = movements.reduce((sum, m) => sum.plus(toDecimal(m.signedQuantity)), new Decimal(0));
    totalFinishedPackets = totalFinishedPackets.plus(balance);

    finishedGoodsItems.push({
      sku: ps.sku,
      productName: `${ps.product.name} ${ps.packWeightGrams}g`,
      balancePackets: balance,
    });
  }

  // 4. Raw material stock alerts (current stock <= reorderLevel)
  const rawMaterials = await db.rawMaterial.findMany();
  const rawAlerts = [];

  for (const rm of rawMaterials) {
    const movements = await db.stockMovement.findMany({
      where: { itemId: rm.id, itemType: 'RAW' },
      select: { signedQuantity: true },
    });
    const currentStock = movements.reduce((sum, m) => sum.plus(toDecimal(m.signedQuantity)), new Decimal(0));
    const reorder = toDecimal(rm.reorderLevel);

    if (currentStock.lte(reorder)) {
      rawAlerts.push({
        id: rm.id,
        code: rm.code,
        name: rm.name,
        currentStock,
        reorderLevel: reorder,
        baseUnit: rm.baseUnit,
      });
    }
  }

  // 5. Variance alerts (isFlagged = true)
  const storedVariances = await db.storedVarianceResult.findMany({
    where: { isFlagged: true },
    orderBy: { createdAt: 'desc' },
    take: 10,
    include: { productionRun: true },
  });

  const varianceAlerts = storedVariances.map((v) => ({
    id: v.id,
    runNumber: v.productionRun.runNumber,
    metricType: v.metricType,
    variancePercent: toDecimal(v.variancePercent),
    severity: v.severity,
    createdAt: v.createdAt,
  }));

  // 6. Outstanding customer dues
  const postedInvoices = await db.invoice.findMany({
    where: { status: 'POSTED' },
    include: { payments: true, creditNote: true },
  });

  let totalOutstanding = new Decimal(0);
  let outstandingCount = 0;

  for (const inv of postedInvoices) {
    const grandTotal = toDecimal(inv.grandTotal);
    const paid = inv.payments.reduce((sum, p) => sum.plus(toDecimal(p.amount)), new Decimal(0));
    const credit = inv.creditNote ? toDecimal(inv.creditNote.grandTotal) : new Decimal(0);
    const rem = grandTotal.minus(paid).minus(credit);

    if (rem.gt(0)) {
      totalOutstanding = totalOutstanding.plus(rem);
      outstandingCount++;
    }
  }

  // 7. Today's collections
  const todayPayments = await db.payment.findMany({
    where: { createdAt: { gte: startOfToday } },
    select: { amount: true },
  });
  const todayCollectionsTotal = todayPayments.reduce((sum, p) => sum.plus(toDecimal(p.amount)), new Decimal(0));

  return {
    generatedAt: now,
    todayOrders: {
      count: todayOrders.length,
      totalValue: roundPaise(todayOrdersTotal),
    },
    pendingOrders: {
      count: pendingOrders.length,
      totalValue: roundPaise(pendingOrdersTotal),
    },
    finishedGoodsStock: {
      totalPackets: totalFinishedPackets,
      items: finishedGoodsItems,
    },
    rawMaterialAlerts: {
      count: rawAlerts.length,
      alerts: rawAlerts,
    },
    varianceAlerts: {
      count: varianceAlerts.length,
      alerts: varianceAlerts,
    },
    outstandingDues: {
      totalOutstanding: roundPaise(totalOutstanding),
      invoiceCount: outstandingCount,
    },
    todayCollections: {
      count: todayPayments.length,
      totalAmount: roundPaise(todayCollectionsTotal),
    },
  };
}

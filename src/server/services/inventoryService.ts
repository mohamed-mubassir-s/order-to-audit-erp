import { Decimal } from 'decimal.js';
import { ItemType, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { getBalance, getLedger, LedgerRunningBalanceRow } from './ledgerService';
import { toDecimal } from '../../domain/money';

export interface StockSummaryItem {
  id: string;
  name: string;
  codeOrSku: string;
  itemType: ItemType;
  baseUnit: string;
  inwardTotal: Decimal;
  outwardTotal: Decimal;
  closingBalance: Decimal;
}

export async function getStockSummary(
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<{
  rawMaterials: StockSummaryItem[];
  packagingMaterials: StockSummaryItem[];
  finishedGoods: StockSummaryItem[];
}> {
  await requirePermission(user, 'stock:read_balance');

  // Fetch all items across categories
  const rawList = await db.rawMaterial.findMany({ orderBy: { name: 'asc' } });
  const pkgList = await db.packagingMaterial.findMany({ orderBy: { name: 'asc' } });
  const finishedList = await db.productPackSize.findMany({
    orderBy: { sku: 'asc' },
    include: { product: true },
  });

  const getMovementsSummary = async (items: { id: string; name: string; code: string; unit: string; type: ItemType }[]) => {
    const results: StockSummaryItem[] = [];

    for (const item of items) {
      const movements = await db.stockMovement.findMany({
        where: { itemId: item.id, itemType: item.type },
        select: { signedQuantity: true },
      });

      let inward = new Decimal(0);
      let outward = new Decimal(0);

      for (const m of movements) {
        const qty = toDecimal(m.signedQuantity);
        if (qty.isPositive()) {
          inward = inward.plus(qty);
        } else {
          outward = outward.plus(qty.abs());
        }
      }

      results.push({
        id: item.id,
        name: item.name,
        codeOrSku: item.code,
        itemType: item.type,
        baseUnit: item.unit,
        inwardTotal: inward,
        outwardTotal: outward,
        closingBalance: inward.minus(outward),
      });
    }

    return results;
  };

  const rawMaterials = await getMovementsSummary(
    rawList.map((r) => ({ id: r.id, name: r.name, code: r.code, unit: r.baseUnit, type: 'RAW' as ItemType }))
  );

  const packagingMaterials = await getMovementsSummary(
    pkgList.map((p) => ({ id: p.id, name: p.name, code: p.code, unit: p.baseUnit, type: 'PACKAGING' as ItemType }))
  );

  const finishedGoods = await getMovementsSummary(
    finishedList.map((f) => ({
      id: f.id,
      name: `${f.product.name} ${f.packWeightGrams.toString()}g`,
      code: f.sku,
      unit: 'PACKET',
      type: 'FINISHED' as ItemType,
    }))
  );

  return {
    rawMaterials,
    packagingMaterials,
    finishedGoods,
  };
}

export async function getItemLedgerStatement(
  itemId: string,
  itemType: ItemType,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<LedgerRunningBalanceRow[]> {
  await requirePermission(user, 'stock:read_ledger');
  return getLedger(db, itemId, itemType);
}

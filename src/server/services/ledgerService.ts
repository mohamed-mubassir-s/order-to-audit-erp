import { Decimal } from 'decimal.js';
import { BaseUnit, ItemType, MovementType, Prisma, PrismaClient, SourceDocType, StockMovement } from '@prisma/client';
import { prisma } from '../db';
import { toDecimal, roundPaise, roundUnitRate } from '../../domain/money';
import { calculateMovingWeightedAverage } from '../../domain/costing';

export type PrismaTransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

export class InsufficientStockError extends Error {
  constructor(
    public readonly itemId: string,
    public readonly itemType: ItemType,
    public readonly currentStock: Decimal,
    public readonly requestedQuantity: Decimal
  ) {
    super(
      `Insufficient stock for ${itemType} item ${itemId}. Current stock: ${currentStock.toString()}, requested change: ${requestedQuantity.toString()}`
    );
    this.name = 'InsufficientStockError';
  }
}

export class ItemNotFoundError extends Error {
  constructor(public readonly itemId: string, public readonly itemType: ItemType) {
    super(`Item ${itemId} of type ${itemType} not found in master catalog`);
    this.name = 'ItemNotFoundError';
  }
}

export interface PostMovementInput {
  itemType: ItemType;
  itemId: string;
  signedQuantity: Decimal.Value;
  baseUnit: BaseUnit;
  movementType: MovementType;
  sourceDocType: SourceDocType;
  sourceDocId: string;
  unitCost: Decimal.Value;
  userId: string;
  reason: string;
}

export interface LedgerRunningBalanceRow {
  id: bigint;
  timestamp: Date;
  itemType: ItemType;
  itemId: string;
  movementType: MovementType;
  sourceDocType: SourceDocType;
  sourceDocId: string;
  signedQuantity: Decimal;
  baseUnit: BaseUnit;
  unitCost: Decimal;
  totalValue: Decimal;
  reason: string;
  userId: string;
  runningBalance: Decimal;
}

/**
 * Acquires an exclusive row lock on the master item record in PostgreSQL
 * to prevent concurrent inventory updates from overdrawing stock.
 */
async function lockItemRow(
  tx: PrismaTransactionClient,
  itemId: string,
  itemType: ItemType
): Promise<void> {
  let rows: { id: string }[] = [];

  if (itemType === 'RAW') {
    rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "raw_materials" WHERE id = ${itemId}::uuid FOR UPDATE
    `;
  } else if (itemType === 'PACKAGING') {
    rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "packaging_materials" WHERE id = ${itemId}::uuid FOR UPDATE
    `;
  } else if (itemType === 'FINISHED') {
    rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "product_pack_sizes" WHERE id = ${itemId}::uuid FOR UPDATE
    `;
  }

  if (!rows || rows.length === 0) {
    throw new ItemNotFoundError(itemId, itemType);
  }
}

/**
 * Appends a movement to the append-only stock ledger inside the caller's transaction.
 * Acquires a row lock on the master item row BEFORE calculating balance.
 * Strictly rejects negative resulting stock with InsufficientStockError.
 */
export async function postMovement(
  tx: PrismaTransactionClient,
  input: PostMovementInput
): Promise<StockMovement> {
  const signedQty = toDecimal(input.signedQuantity);
  if (signedQty.isZero()) {
    throw new Error('StockMovement signedQuantity cannot be zero');
  }

  // 1. Concurrency lock on master row before any balance check
  await lockItemRow(tx, input.itemId, input.itemType);

  // 2. Compute current stock from ledger under the lock
  const currentStock = await getBalance(tx, input.itemId, input.itemType);

  // 3. Prevent negative stock if outward movement
  if (signedQty.isNegative()) {
    const projectedBalance = currentStock.plus(signedQty);
    if (projectedBalance.isNegative()) {
      throw new InsufficientStockError(input.itemId, input.itemType, currentStock, signedQty);
    }
  }

  // 4. Calculate total value: signedQuantity * unitCost, rounded to paise
  const unitCostDecimal = toDecimal(input.unitCost);
  const totalValue = roundPaise(signedQty.times(unitCostDecimal));

  // 5. Append immutable ledger row
  return tx.stockMovement.create({
    data: {
      itemType: input.itemType,
      itemId: input.itemId,
      signedQuantity: signedQty,
      baseUnit: input.baseUnit,
      movementType: input.movementType,
      sourceDocType: input.sourceDocType,
      sourceDocId: input.sourceDocId,
      unitCost: unitCostDecimal,
      totalValue,
      userId: input.userId,
      reason: input.reason,
    },
  });
}

/**
 * Returns current stock balance for an item by summing the append-only ledger.
 */
export async function getBalance(
  db: PrismaTransactionClient | PrismaClient,
  itemId: string,
  itemType: ItemType
): Promise<Decimal> {
  const sumResult = await db.stockMovement.aggregate({
    where: { itemId, itemType },
    _sum: { signedQuantity: true },
  });

  return toDecimal(sumResult._sum.signedQuantity ?? 0);
}

/**
 * Returns the chronological ledger statement with cumulative running balances.
 */
export async function getLedger(
  db: PrismaTransactionClient | PrismaClient,
  itemId: string,
  itemType: ItemType
): Promise<LedgerRunningBalanceRow[]> {
  type RawRow = {
    id: bigint;
    timestamp: Date;
    itemType: ItemType;
    itemId: string;
    movementType: MovementType;
    sourceDocType: SourceDocType;
    sourceDocId: string;
    signedQuantity: Prisma.Decimal;
    baseUnit: BaseUnit;
    unitCost: Prisma.Decimal;
    totalValue: Prisma.Decimal;
    reason: string;
    userId: string;
    runningBalance: Prisma.Decimal;
  };

  const rows = await (db as PrismaClient).$queryRaw<RawRow[]>`
    SELECT 
      id,
      timestamp,
      "itemType",
      "itemId",
      "movementType",
      "sourceDocType",
      "sourceDocId",
      "signedQuantity",
      "baseUnit",
      "unitCost",
      "totalValue",
      reason,
      "userId",
      SUM("signedQuantity") OVER (
        PARTITION BY "itemId" 
        ORDER BY timestamp ASC, id ASC
      ) AS "runningBalance"
    FROM "stock_movements"
    WHERE "itemId" = ${itemId}::uuid AND "itemType" = ${itemType}::"ItemType"
    ORDER BY timestamp ASC, id ASC;
  `;

  return rows.map((r) => ({
    id: r.id,
    timestamp: r.timestamp,
    itemType: r.itemType,
    itemId: r.itemId,
    movementType: r.movementType,
    sourceDocType: r.sourceDocType,
    sourceDocId: r.sourceDocId,
    signedQuantity: toDecimal(r.signedQuantity),
    baseUnit: r.baseUnit,
    unitCost: toDecimal(r.unitCost),
    totalValue: toDecimal(r.totalValue),
    reason: r.reason,
    userId: r.userId,
    runningBalance: toDecimal(r.runningBalance),
  }));
}

/**
 * Derives current moving weighted-average cost directly from the ledger.
 */
export async function getWeightedAverageCost(
  db: PrismaTransactionClient | PrismaClient,
  itemId: string,
  itemType: ItemType
): Promise<Decimal> {
  const movements = await db.stockMovement.findMany({
    where: { itemId, itemType },
    orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
    select: {
      signedQuantity: true,
      unitCost: true,
    },
  });

  let currentQty = new Decimal(0);
  let currentWac = new Decimal(0);

  for (const m of movements) {
    const qty = toDecimal(m.signedQuantity);
    const rate = toDecimal(m.unitCost);

    if (qty.isPositive()) {
      currentWac = calculateMovingWeightedAverage({
        currentQuantity: currentQty,
        currentWeightedAvgCost: currentWac,
        receiptQuantity: qty,
        receiptUnitRate: rate,
      });
      currentQty = currentQty.plus(qty);
    } else if (qty.isNegative()) {
      currentQty = currentQty.plus(qty);
    }
  }

  return currentWac;
}

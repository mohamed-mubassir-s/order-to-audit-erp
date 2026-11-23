import { Decimal } from 'decimal.js';
import { ItemType, PrismaClient, PurchaseReceipt } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { writeAuditLog } from '../audit/auditLog';
import { postMovement, getBalance, getWeightedAverageCost, PrismaTransactionClient } from './ledgerService';
import { toDecimal, roundPaise, roundUnitRate } from '../../domain/money';
import { calculateMovingWeightedAverage } from '../../domain/costing';
import { CreatePurchaseReceiptInput, createPurchaseReceiptSchema } from '../../schemas/purchase.schema';

export async function createPurchaseReceipt(
  input: CreatePurchaseReceiptInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<PurchaseReceipt> {
  // 1. Authorize: Role must have purchase:record permission
  await requirePermission(user, 'purchase:record');

  const validated = createPurchaseReceiptSchema.parse(input);

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
    // 2. Validate supplier
    const supplier = await tx.supplier.findUniqueOrThrow({
      where: { id: validated.supplierId },
    });

    const receiptDate = validated.receiptDate ? new Date(validated.receiptDate) : new Date();
    const receiptNumber =
      validated.receiptNumber || `PUR/${new Date().getFullYear()}/${Date.now().toString().slice(-6)}`;

    // 3. Process line items
    let totalTaxable = new Decimal(0);
    let totalTax = new Decimal(0);
    let totalAmount = new Decimal(0);

    const processedLines = [];

    for (const line of validated.lines) {
      const qty = toDecimal(line.quantity);
      const rate = toDecimal(line.unitRate);
      const taxRate = toDecimal(line.taxRate ?? 0);

      const lineTaxable = roundPaise(qty.times(rate));
      const lineTax = roundPaise(lineTaxable.times(taxRate.dividedBy(100)));
      const lineTotal = lineTaxable.plus(lineTax);

      totalTaxable = totalTaxable.plus(lineTaxable);
      totalTax = totalTax.plus(lineTax);
      totalAmount = totalAmount.plus(lineTotal);

      // Verify item existence and determine base unit
      let baseUnit;
      if (line.itemType === 'RAW') {
        const raw = await tx.rawMaterial.findUniqueOrThrow({ where: { id: line.itemId } });
        baseUnit = raw.baseUnit;
      } else {
        const pkg = await tx.packagingMaterial.findUniqueOrThrow({ where: { id: line.itemId } });
        baseUnit = pkg.baseUnit;
      }

      processedLines.push({
        itemType: line.itemType as ItemType,
        itemId: line.itemId,
        quantity: qty,
        unitRate: roundUnitRate(rate),
        taxRate,
        taxAmount: lineTax,
        totalValue: lineTotal,
        baseUnit,
        rawMaterialId: line.itemType === 'RAW' ? line.itemId : null,
        packagingMaterialId: line.itemType === 'PACKAGING' ? line.itemId : null,
      });
    }

    // 4. Create PurchaseReceipt header
    const receipt = await tx.purchaseReceipt.create({
      data: {
        receiptNumber,
        supplierId: supplier.id,
        receiptDate,
        totalTaxable,
        totalTax,
        totalAmount,
        createdBy: user.id,
        lines: {
          create: processedLines.map((l) => ({
            itemType: l.itemType,
            itemId: l.itemId,
            quantity: l.quantity,
            unitRate: l.unitRate,
            taxRate: l.taxRate,
            taxAmount: l.taxAmount,
            totalValue: l.totalValue,
            rawMaterialId: l.rawMaterialId,
            packagingMaterialId: l.packagingMaterialId,
          })),
        },
      },
      include: {
        lines: true,
        supplier: true,
      },
    });

    // 5. Append StockMovement ledger rows & update WAC on material master
    for (const line of processedLines) {
      // Get current balance and WAC before this inward movement
      const oldStock = await getBalance(tx, line.itemId, line.itemType);
      const oldWac = await getWeightedAverageCost(tx, line.itemId, line.itemType);

      // Post PURCHASE_RECEIPT movement into the immutable append-only ledger
      await postMovement(tx, {
        itemType: line.itemType,
        itemId: line.itemId,
        signedQuantity: line.quantity,
        baseUnit: line.baseUnit,
        movementType: 'PURCHASE_RECEIPT',
        sourceDocType: 'PURCHASE',
        sourceDocId: receipt.id,
        unitCost: line.unitRate,
        userId: user.id,
        reason: `Purchase receipt ${receipt.receiptNumber} from ${supplier.name}`,
      });

      // Compute new moving weighted-average cost
      const newWac = calculateMovingWeightedAverage({
        currentQuantity: oldStock,
        currentWeightedAvgCost: oldWac,
        receiptQuantity: line.quantity,
        receiptUnitRate: line.unitRate,
      });

      // Update material master cached WAC
      if (line.itemType === 'RAW') {
        await tx.rawMaterial.update({
          where: { id: line.itemId },
          data: { currentWeightedAvgCost: newWac },
        });
      } else {
        await tx.packagingMaterial.update({
          where: { id: line.itemId },
          data: { currentWeightedAvgCost: newWac },
        });
      }
    }

    // 6. Audit log entry in the same transaction
    await writeAuditLog(tx, {
      userId: user.id,
      action: 'PURCHASE_RECEIPT_CREATE',
      entity: 'PurchaseReceipt',
      entityId: receipt.id,
      afterState: {
        receiptNumber: receipt.receiptNumber,
        supplierId: receipt.supplierId,
        totalAmount: receipt.totalAmount.toString(),
        linesCount: processedLines.length,
      },
    });

    return receipt;
  }, { maxWait: 10000, timeout: 20000 });
}

export async function listPurchaseReceipts(
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<PurchaseReceipt[]> {
  await requirePermission(user, 'purchase:read');

  return db.purchaseReceipt.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      supplier: true,
      lines: {
        include: {
          rawMaterial: true,
          packagingMaterial: true,
        },
      },
      user: {
        select: { id: true, name: true, email: true },
      },
    },
  });
}

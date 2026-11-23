import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';

describe('Phase 2 Integration: Seed, Ledger Aggregation & Trigger Enforcement', () => {
  beforeEach(async () => {
    // Reset test database cleanly via TRUNCATE before running seed
    await resetTestDb();
    // Run seed against the isolated test database
    await runSeed(testPrisma);
  }, 45000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('produces exact opening stock balances by SUM over the StockMovement ledger', async () => {
    // Flour: 100 kg
    const flour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-FLR' } });
    const flourSum = await testPrisma.stockMovement.aggregate({
      where: { itemId: flour.id, itemType: 'RAW' },
      _sum: { signedQuantity: true },
    });
    expect(Number(flourSum._sum.signedQuantity)).toBe(100.0);

    // Cooking oil: 30 L
    const oil = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-OIL' } });
    const oilSum = await testPrisma.stockMovement.aggregate({
      where: { itemId: oil.id, itemType: 'RAW' },
      _sum: { signedQuantity: true },
    });
    expect(Number(oilSum._sum.signedQuantity)).toBe(30.0);

    // Spice mix: 5 kg
    const spice = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-SPICE' } });
    const spiceSum = await testPrisma.stockMovement.aggregate({
      where: { itemId: spice.id, itemType: 'RAW' },
      _sum: { signedQuantity: true },
    });
    expect(Number(spiceSum._sum.signedQuantity)).toBe(5.0);

    // Pouches: 500 pcs
    const pouch = await testPrisma.packagingMaterial.findUniqueOrThrow({ where: { code: 'PKG-POUCH-200' } });
    const pouchSum = await testPrisma.stockMovement.aggregate({
      where: { itemId: pouch.id, itemType: 'PACKAGING' },
      _sum: { signedQuantity: true },
    });
    expect(Number(pouchSum._sum.signedQuantity)).toBe(500.0);

    // Cartons: 30 pcs
    const carton = await testPrisma.packagingMaterial.findUniqueOrThrow({ where: { code: 'PKG-CARTON-20' } });
    const cartonSum = await testPrisma.stockMovement.aggregate({
      where: { itemId: carton.id, itemType: 'PACKAGING' },
      _sum: { signedQuantity: true },
    });
    expect(Number(cartonSum._sum.signedQuantity)).toBe(30.0);

    // Finished Murukku 200 g: 50 packets
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({ where: { sku: 'MUR-200G' } });
    const finishedSum = await testPrisma.stockMovement.aggregate({
      where: { itemId: packSize.id, itemType: 'FINISHED' },
      _sum: { signedQuantity: true },
    });
    expect(Number(finishedSum._sum.signedQuantity)).toBe(50.0);
  });

  it('strictly rejects UPDATE and DELETE on StockMovement via append-only database trigger', async () => {
    const firstMovement = await testPrisma.stockMovement.findFirstOrThrow();

    // UPDATE must fail with append-only trigger exception
    await expect(
      testPrisma.$executeRawUnsafe(
        `UPDATE "stock_movements" SET "reason" = 'Unauthorized mutation' WHERE "id" = ${firstMovement.id}`
      )
    ).rejects.toThrow(/StockMovement is strictly append-only/);

    // DELETE must fail with append-only trigger exception
    await expect(
      testPrisma.$executeRawUnsafe(
        `DELETE FROM "stock_movements" WHERE "id" = ${firstMovement.id}`
      )
    ).rejects.toThrow(/StockMovement is strictly append-only/);
  });

  it('rejects invalid values violating database CHECK constraints', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
    const flour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-FLR' } });

    // Negative unit cost must violate chk_stock_movements_total_value_sign or chk_stock_movements_unit_cost_nonneg
    await expect(
      testPrisma.$executeRawUnsafe(
        `INSERT INTO "stock_movements" ("itemType", "itemId", "signedQuantity", "baseUnit", "movementType", "sourceDocType", "sourceDocId", "unitCost", "totalValue", "userId", "reason")
         VALUES ('RAW', '${flour.id}', 10, 'KG', 'PURCHASE_RECEIPT', 'PURCHASE', 'BAD-01', -10.0, -100.0, '${admin.id}', 'Negative rate')`
      )
    ).rejects.toThrow(/violates check constraint/);

    // Zero quantityChange in stock adjustment lines must violate chk_stock_adj_lines_quantity_nonzero
    const adj = await testPrisma.stockAdjustment.create({
      data: {
        adjustmentNumber: `ADJ-TEST-${Date.now()}`,
        adjustmentDate: new Date(),
        reason: 'Physical inventory audit',
      },
    });

    await expect(
      testPrisma.$executeRawUnsafe(
        `INSERT INTO "stock_adjustment_lines" ("id", "stockAdjustmentId", "itemType", "itemId", "quantityChange", "unitCost", "reason")
         VALUES (gen_random_uuid(), '${adj.id}', 'RAW', '${flour.id}', 0, 42.0, 'Zero qty change')`
      )
    ).rejects.toThrow(/violates check constraint/);
  });
});

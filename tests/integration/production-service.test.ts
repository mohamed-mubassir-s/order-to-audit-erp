import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { createPurchaseReceipt } from '@/server/services/purchaseService';
import { startRun, completeRun, recordRunOverhead, getRunVariances } from '@/server/services/productionService';
import { getBalance } from '@/server/services/ledgerService';
import { AuthenticatedUser } from '@/server/auth/session';

describe('Part 3: Production Service & Benchmark Steps 1-3, 8', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('runs benchmark steps 1 to 3 and 8 with exact closing balances, variances and cost per packet', async () => {
    const supervisor = await testPrisma.user.findFirstOrThrow({
      where: { role: 'PRODUCTION_SUPERVISOR' },
    });

    const supplier = await testPrisma.supplier.findFirstOrThrow();
    const flour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-FLR' } });
    const oil = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-OIL' } });
    const spice = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-SPICE' } });
    const pouch = await testPrisma.packagingMaterial.findUniqueOrThrow({ where: { code: 'PKG-POUCH-200' } });
    const carton = await testPrisma.packagingMaterial.findUniqueOrThrow({ where: { code: 'PKG-CARTON-20' } });
    const product = await testPrisma.product.findUniqueOrThrow({ where: { code: 'PRD-MUR' } });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({ where: { sku: 'MUR-200G' } });

    // -------------------------------------------------------------------------
    // Step 1: Purchase 60 kg flour at ₹45/kg
    // -------------------------------------------------------------------------
    await createPurchaseReceipt(
      {
        supplierId: supplier.id,
        receiptNumber: 'PUR-BENCH-STEP1',
        lines: [
          {
            itemType: 'RAW',
            itemId: flour.id,
            quantity: 60,
            unitRate: 45,
            taxRate: 5,
          },
        ],
      },
      supervisor,
      testPrisma
    );

    // -------------------------------------------------------------------------
    // Step 2: Start Murukku run (Issue flour 40 kg, oil 10.5 L, spice 1.2 kg)
    // -------------------------------------------------------------------------
    const run = await startRun(
      {
        productId: product.id,
        packSizeId: packSize.id,
        plannedBatches: 1,
        runNumber: 'RUN-BENCH-001',
        actualIssues: [
          { rawMaterialId: flour.id, actualQuantity: 40 },
          { rawMaterialId: oil.id, actualQuantity: 10.5 },
          { rawMaterialId: spice.id, actualQuantity: 1.2 },
        ],
      },
      supervisor,
      testPrisma
    );

    expect(run.status).toBe('IN_PROGRESS');

    // Verify raw material closing balances after Step 2
    // Flour: 100 + 60 - 40 = 120 kg
    const flourBal = await getBalance(testPrisma, flour.id, 'RAW');
    expect(flourBal.toNumber()).toBe(120);

    // Oil: 30 - 10.5 = 19.5 L
    const oilBal = await getBalance(testPrisma, oil.id, 'RAW');
    expect(oilBal.toNumber()).toBe(19.5);

    // Spice: 5 - 1.2 = 3.8 kg
    const spiceBal = await getBalance(testPrisma, spice.id, 'RAW');
    expect(spiceBal.toNumber()).toBe(3.8);

    // -------------------------------------------------------------------------
    // Step 3: Complete the run (188 good pkts, 6 damaged pouches, 9 cartons)
    // -------------------------------------------------------------------------
    const completed = await completeRun(
      {
        productionRunId: run.id,
        actualOutputPackets: 188,
        packagingConsumed: [
          { packagingMaterialId: pouch.id, actualQuantity: 188 },
          { packagingMaterialId: carton.id, actualQuantity: 9 },
        ],
        packagingWastage: [
          { packagingMaterialId: pouch.id, quantityScrapped: 6, reason: 'Damaged pouches during packaging' },
        ],
      },
      supervisor,
      testPrisma
    );

    expect(completed.status).toBe('COMPLETED');
    expect(Number(completed.actualOutputPackets)).toBe(188);

    // Verify packaging & finished goods closing balances after Step 3
    // Pouches: 500 - 188 - 6 = 306 pcs
    const pouchBal = await getBalance(testPrisma, pouch.id, 'PACKAGING');
    expect(pouchBal.toNumber()).toBe(306);

    // Cartons: 30 - 9 = 21 pcs
    const cartonBal = await getBalance(testPrisma, carton.id, 'PACKAGING');
    expect(cartonBal.toNumber()).toBe(21);

    // Finished Goods: 50 opening + 188 produced = 238 packets
    const finishedBal = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(finishedBal.toNumber()).toBe(238);

    // -------------------------------------------------------------------------
    // Variances Verification (Flagging & Severity checks)
    // -------------------------------------------------------------------------
    const variances = await getRunVariances(run.id, supervisor, testPrisma);

    // Yield: expected 200, actual 188 => -6%, flagged WARNING
    const yieldVar = variances.find((v) => v.metricType === 'YIELD');
    expect(yieldVar).toBeDefined();
    expect(Number(yieldVar?.variancePercent)).toBe(-6.0);
    expect(yieldVar?.severity).toBe('WARNING');
    expect(yieldVar?.isFlagged).toBe(true);

    // Oil: planned 10, actual 10.5 => +5%, flagged WARNING
    const oilVar = variances.find((v) => v.itemId === oil.id);
    expect(oilVar).toBeDefined();
    expect(Number(oilVar?.variancePercent)).toBe(5.0);
    expect(oilVar?.severity).toBe('WARNING');
    expect(oilVar?.isFlagged).toBe(true);

    // Pouches: planned 200, total actual 194 => -3%, NOT flagged (NORMAL)
    const pouchVar = variances.find((v) => v.itemId === pouch.id);
    expect(pouchVar).toBeDefined();
    expect(Number(pouchVar?.variancePercent)).toBe(-3.0);
    expect(pouchVar?.severity).toBe('NORMAL');
    expect(pouchVar?.isFlagged).toBe(false);

    // Cartons: planned 10, actual 9 => -10%, flagged CRITICAL
    const cartonVar = variances.find((v) => v.itemId === carton.id);
    expect(cartonVar).toBeDefined();
    expect(Number(cartonVar?.variancePercent)).toBe(-10.0);
    expect(cartonVar?.severity).toBe('CRITICAL');
    expect(cartonVar?.isFlagged).toBe(true);

    // -------------------------------------------------------------------------
    // Step 8: Overhead Entry (Labour ₹1,200, Gas/Power ₹600) & Cost Per Packet
    // -------------------------------------------------------------------------
    await recordRunOverhead(
      {
        productionRunId: run.id,
        overheadType: 'LABOUR',
        amount: 1200,
        notes: 'Line worker wages',
      },
      supervisor,
      testPrisma
    );

    await recordRunOverhead(
      {
        productionRunId: run.id,
        overheadType: 'POWER_GAS',
        amount: 600,
        notes: 'LPG gas and electricity',
      },
      supervisor,
      testPrisma
    );

    const finalRun = await testPrisma.productionRun.findUniqueOrThrow({
      where: { id: run.id },
    });

    // Run Cost = materials (4055) + labour (1200) + power/gas (600) = ₹5,855.00
    expect(Number(finalRun.totalRunCost)).toBe(5855);

    // Cost per packet = 5855 / 188 = 31.143617... => 31.14
    const costPerPktDisplay = Number(finalRun.costPerPacket).toFixed(2);
    expect(costPerPktDisplay).toBe('31.14');
  });

  it('a forced failure in completeRun leaves nothing committed', async () => {
    const supervisor = await testPrisma.user.findFirstOrThrow({
      where: { role: 'PRODUCTION_SUPERVISOR' },
    });

    const product = await testPrisma.product.findUniqueOrThrow({ where: { code: 'PRD-MUR' } });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({ where: { sku: 'MUR-200G' } });
    const flour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-FLR' } });
    const pouch = await testPrisma.packagingMaterial.findUniqueOrThrow({ where: { code: 'PKG-POUCH-200' } });

    // Start a run
    const testRun = await startRun(
      {
        productId: product.id,
        packSizeId: packSize.id,
        plannedBatches: 1,
        runNumber: `RUN-FAIL-${Date.now()}`,
        actualIssues: [{ rawMaterialId: flour.id, actualQuantity: 5 }],
      },
      supervisor,
      testPrisma
    );

    const finishedBefore = await getBalance(testPrisma, packSize.id, 'FINISHED');

    // Attempt completeRun with excessive packaging consumed (exceeding stock) to force an exception
    await expect(
      completeRun(
        {
          productionRunId: testRun.id,
          actualOutputPackets: 50,
          packagingConsumed: [
            { packagingMaterialId: pouch.id, actualQuantity: 999999 },
          ],
        },
        supervisor,
        testPrisma
      )
    ).rejects.toThrow();

    // Verify finished goods balance is completely unchanged
    const finishedAfter = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(finishedAfter.toNumber()).toBe(finishedBefore.toNumber());

    // Verify the run remains IN_PROGRESS and was not committed as completed
    const runCheck = await testPrisma.productionRun.findUniqueOrThrow({
      where: { id: testRun.id },
    });
    expect(runCheck.status).toBe('IN_PROGRESS');
  });
});

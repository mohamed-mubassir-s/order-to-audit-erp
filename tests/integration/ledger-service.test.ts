import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import {
  postMovement,
  getBalance,
  getLedger,
  getWeightedAverageCost,
  InsufficientStockError,
} from '@/server/services/ledgerService';
import { Decimal } from 'decimal.js';

describe('Part 1: Ledger Service & Concurrency Control', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('purchase of 60 kg at 45 gives 160 kg and moving average 43.125', async () => {
    const flour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-FLR' } });
    const admin = await testPrisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });

    // Initial state from seed: 100 kg @ 42
    const initialBalance = await getBalance(testPrisma, flour.id, 'RAW');
    expect(initialBalance.toNumber()).toBe(100);

    const initialWac = await getWeightedAverageCost(testPrisma, flour.id, 'RAW');
    expect(initialWac.toNumber()).toBe(42);

    // Record purchase receipt movement inside a transaction
    await testPrisma.$transaction(async (tx) => {
      await postMovement(tx, {
        itemType: 'RAW',
        itemId: flour.id,
        signedQuantity: new Decimal(60),
        baseUnit: 'KG',
        movementType: 'PURCHASE_RECEIPT',
        sourceDocType: 'PURCHASE',
        sourceDocId: 'PUR-BENCH-01',
        unitCost: new Decimal(45),
        userId: admin.id,
        reason: 'Purchase: 60 kg flour @ 45',
      });
    });

    // Check closing balance: 100 + 60 = 160 kg
    const closingBalance = await getBalance(testPrisma, flour.id, 'RAW');
    expect(closingBalance.toNumber()).toBe(160);

    // Check weighted-average cost: (100*42 + 60*45) / 160 = 6900 / 160 = 43.125
    const closingWac = await getWeightedAverageCost(testPrisma, flour.id, 'RAW');
    expect(closingWac.toString()).toBe('43.125');

    // Verify getLedger returns chronological statements with accurate running balances
    const ledger = await getLedger(testPrisma, flour.id, 'RAW');
    expect(ledger.length).toBe(2);
    expect(ledger[0].runningBalance.toNumber()).toBe(100);
    expect(ledger[1].runningBalance.toNumber()).toBe(160);
  });

  it('negative stock is rejected with a typed error', async () => {
    const oil = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-OIL' } });
    const admin = await testPrisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });

    const currentOil = await getBalance(testPrisma, oil.id, 'RAW');
    expect(currentOil.toNumber()).toBe(30);

    // Attempt to issue 35 L when only 30 L is available
    await expect(
      testPrisma.$transaction(async (tx) => {
        await postMovement(tx, {
          itemType: 'RAW',
          itemId: oil.id,
          signedQuantity: new Decimal(-35),
          baseUnit: 'LITRE',
          movementType: 'PRODUCTION_ISSUE',
          sourceDocType: 'PRODUCTION_RUN',
          sourceDocId: 'RUN-OVERDRAW-01',
          unitCost: new Decimal(140),
          userId: admin.id,
          reason: 'Excess issue test',
        });
      })
    ).rejects.toThrow(InsufficientStockError);

    // Verify balance is completely untouched
    const afterAttempt = await getBalance(testPrisma, oil.id, 'RAW');
    expect(afterAttempt.toNumber()).toBe(30);
  });

  it('two parallel issues of the last stock allow only one', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });

    // Create an isolated raw material with exactly 10 kg opening stock
    const testMaterial = await testPrisma.rawMaterial.create({
      data: {
        code: `RAW-RACE-${Date.now()}`,
        name: 'Race Condition Test Material',
        baseUnit: 'KG',
        reorderLevel: 0,
        currentWeightedAvgCost: 50,
      },
    });

    await testPrisma.$transaction(async (tx) => {
      await postMovement(tx, {
        itemType: 'RAW',
        itemId: testMaterial.id,
        signedQuantity: new Decimal(10),
        baseUnit: 'KG',
        movementType: 'OPENING',
        sourceDocType: 'PURCHASE',
        sourceDocId: 'OPEN-RACE',
        unitCost: new Decimal(50),
        userId: admin.id,
        reason: 'Opening 10 kg',
      });
    });

    const initial = await getBalance(testPrisma, testMaterial.id, 'RAW');
    expect(initial.toNumber()).toBe(10);

    // Launch two concurrent transactions trying to issue the last 10 kg simultaneously
    const issueCall = () =>
      testPrisma.$transaction(
        async (tx) => {
          await postMovement(tx, {
            itemType: 'RAW',
            itemId: testMaterial.id,
            signedQuantity: new Decimal(-10),
            baseUnit: 'KG',
            movementType: 'PRODUCTION_ISSUE',
            sourceDocType: 'PRODUCTION_RUN',
            sourceDocId: 'RUN-RACE-01',
            unitCost: new Decimal(50),
            userId: admin.id,
            reason: 'Race attempt to claim last 10 kg',
          });
        },
        { timeout: 10000 }
      );

    const [res1, res2] = await Promise.allSettled([issueCall(), issueCall()]);

    const successes = [res1, res2].filter((r) => r.status === 'fulfilled');
    const failures = [res1, res2].filter((r) => r.status === 'rejected');

    // Exactly one must succeed and exactly one must fail
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);

    const error = (failures[0] as PromiseRejectedResult).reason;
    const isInsufficientStock =
      error?.name === 'InsufficientStockError' ||
      (error instanceof Error && (error.message.includes('Insufficient stock') || error.message.includes('insufficient'))) ||
      String(error).includes('Insufficient stock');
    expect(isInsufficientStock).toBe(true);

    // Final balance must be exactly 0, never negative
    const finalBalance = await getBalance(testPrisma, testMaterial.id, 'RAW');
    expect(finalBalance.toNumber()).toBe(0);
  });

  it('a forced failure inside a transaction leaves no rows committed', async () => {
    const spice = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-SPICE' } });
    const admin = await testPrisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });

    const balanceBefore = await getBalance(testPrisma, spice.id, 'RAW');

    const rollbackReason = `Forced failure test ${Date.now()}`;

    await expect(
      testPrisma.$transaction(async (tx) => {
        await postMovement(tx, {
          itemType: 'RAW',
          itemId: spice.id,
          signedQuantity: new Decimal(10),
          baseUnit: 'KG',
          movementType: 'PURCHASE_RECEIPT',
          sourceDocType: 'PURCHASE',
          sourceDocId: 'PUR-FAIL-01',
          unitCost: new Decimal(200),
          userId: admin.id,
          reason: rollbackReason,
        });

        // Intentional exception to trigger transaction rollback
        throw new Error('FORCED_SIMULATED_FAILURE');
      })
    ).rejects.toThrow('FORCED_SIMULATED_FAILURE');

    // Balance must be unchanged
    const balanceAfter = await getBalance(testPrisma, spice.id, 'RAW');
    expect(balanceAfter.toNumber()).toBe(balanceBefore.toNumber());

    // Verify zero rows with rollbackReason exist in stockMovement
    const movements = await testPrisma.stockMovement.findMany({
      where: { reason: rollbackReason },
    });
    expect(movements.length).toBe(0);
  });
});

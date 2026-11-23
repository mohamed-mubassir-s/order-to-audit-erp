import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { createPurchaseReceipt, listPurchaseReceipts } from '@/server/services/purchaseService';
import { getBalance, getWeightedAverageCost } from '@/server/services/ledgerService';
import { ForbiddenError } from '@/server/auth/withAuth';
import { AuthenticatedUser } from '@/server/auth/session';

describe('Part 2: Purchase Receipt Service & Authorization', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('records purchase receipt, creates PURCHASE_RECEIPT ledger rows, updates moving WAC, and writes audit log', async () => {
    const supervisor = await testPrisma.user.findFirstOrThrow({
      where: { role: 'PRODUCTION_SUPERVISOR' },
    });
    const supplier = await testPrisma.supplier.findFirstOrThrow();
    const flour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-FLR' } });

    // Before receipt: flour balance = 100 kg, WAC = 42.0
    const beforeBal = await getBalance(testPrisma, flour.id, 'RAW');
    expect(beforeBal.toNumber()).toBe(100);

    // Record purchase receipt: 60 kg @ 45
    const receipt = await createPurchaseReceipt(
      {
        supplierId: supplier.id,
        receiptNumber: 'PUR-TEST-001',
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

    expect(receipt.id).toBeDefined();
    expect(receipt.receiptNumber).toBe('PUR-TEST-001');
    expect(Number(receipt.totalTaxable)).toBe(2700); // 60 * 45
    expect(Number(receipt.totalTax)).toBe(135); // 5% of 2700
    expect(Number(receipt.totalAmount)).toBe(2835);

    // Verify stock ledger movement
    const movement = await testPrisma.stockMovement.findFirst({
      where: { sourceDocId: receipt.id, movementType: 'PURCHASE_RECEIPT' },
    });
    expect(movement).not.toBeNull();
    expect(movement?.itemType).toBe('RAW');
    expect(Number(movement?.signedQuantity)).toBe(60);
    expect(Number(movement?.unitCost)).toBe(45);

    // Verify closing balance and moving WAC
    const afterBal = await getBalance(testPrisma, flour.id, 'RAW');
    expect(afterBal.toNumber()).toBe(160);

    const afterWac = await getWeightedAverageCost(testPrisma, flour.id, 'RAW');
    expect(afterWac.toString()).toBe('43.125');

    // Verify material master cached WAC was updated
    const updatedFlour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { id: flour.id } });
    expect(Number(updatedFlour.currentWeightedAvgCost)).toBe(43.125);

    // Verify AuditLog entry was created
    const audit = await testPrisma.auditLog.findFirst({
      where: { action: 'PURCHASE_RECEIPT_CREATE', entityId: receipt.id },
    });
    expect(audit).not.toBeNull();
    expect(audit?.userId).toBe(supervisor.id);
  });

  it('enforces role authorization: salesman is rejected with ForbiddenError', async () => {
    const salesman = await testPrisma.user.findFirstOrThrow({ where: { role: 'SALESMAN' } });
    const supplier = await testPrisma.supplier.findFirstOrThrow();
    const oil = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-OIL' } });

    await expect(
      createPurchaseReceipt(
        {
          supplierId: supplier.id,
          lines: [
            {
              itemType: 'RAW',
              itemId: oil.id,
              quantity: 10,
              unitRate: 140,
              taxRate: 0,
            },
          ],
        },
        salesman,
        testPrisma
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it('allows authorized roles to list purchase receipts', async () => {
    const auditor = await testPrisma.user.findFirstOrThrow({ where: { role: 'ACCOUNTANT_AUDITOR' } });
    const list = await listPurchaseReceipts(auditor, testPrisma);
    expect(list.length).toBeGreaterThan(0);
  });
});

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { createPurchaseReceipt } from '@/server/services/purchaseService';
import { startRun, completeRun } from '@/server/services/productionService';
import { createOrder, approveOrder, editOrder } from '@/server/services/orderService';
import { createInvoiceFromOrder, getInvoice } from '@/server/services/invoiceService';
import { recordDispatch } from '@/server/services/dispatchService';
import { getBalance } from '@/server/services/ledgerService';
import { InsufficientStockError } from '@/server/services/ledgerService';
import { Decimal } from 'decimal.js';

describe('Part 2: Invoice Service, Dispatch Service & Row-Locked Concurrency', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('runs Benchmark Steps 1 to 5: 188 output gives 238 stock, Retailer A 150 gives 88 finished goods and exact invoice totals', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({ where: { email: 'admin@demosnacks.dummy' } });
    const supervisor = await testPrisma.user.findFirstOrThrow({ where: { role: 'PRODUCTION_SUPERVISOR' } });
    const salesmanA = await testPrisma.user.findFirstOrThrow({ where: { email: 'salesman.a@demosnacks.dummy' } });
    const supplier = await testPrisma.supplier.findFirstOrThrow();
    const flour = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-FLR' } });
    const oil = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-OIL' } });
    const spice = await testPrisma.rawMaterial.findUniqueOrThrow({ where: { code: 'RAW-SPICE' } });
    const pouch = await testPrisma.packagingMaterial.findUniqueOrThrow({ where: { code: 'PKG-POUCH-200' } });
    const carton = await testPrisma.packagingMaterial.findUniqueOrThrow({ where: { code: 'PKG-CARTON-20' } });
    const product = await testPrisma.product.findUniqueOrThrow({ where: { code: 'PRD-MUR' } });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({ where: { sku: 'MUR-200G' } });
    const retailerA = await testPrisma.customer.findFirstOrThrow({ where: { name: 'Retailer A' } });

    // -------------------------------------------------------------------------
    // Step 1: Purchase 60 kg flour at ₹45
    // -------------------------------------------------------------------------
    await createPurchaseReceipt(
      {
        supplierId: supplier.id,
        receiptNumber: 'PUR-BENCH-1',
        lines: [{ itemType: 'RAW', itemId: flour.id, quantity: 60, unitRate: 45, taxRate: 5 }],
      },
      supervisor,
      testPrisma
    );

    // -------------------------------------------------------------------------
    // Step 2 & 3: Production run producing 188 good packets
    // -------------------------------------------------------------------------
    const run = await startRun(
      {
        productId: product.id,
        packSizeId: packSize.id,
        plannedBatches: 1,
        actualIssues: [
          { rawMaterialId: flour.id, actualQuantity: 40 },
          { rawMaterialId: oil.id, actualQuantity: 10.5 },
          { rawMaterialId: spice.id, actualQuantity: 1.2 },
        ],
      },
      supervisor,
      testPrisma
    );

    await completeRun(
      {
        productionRunId: run.id,
        actualOutputPackets: 188,
        packagingConsumed: [{ packagingMaterialId: carton.id, actualQuantity: 9 }],
        packagingWastage: [{ packagingMaterialId: pouch.id, quantityScrapped: 6, reason: 'Damaged pouches' }],
      },
      supervisor,
      testPrisma
    );

    // Verify finished goods after run: 50 opening + 188 = 238 packets
    const stockAfterRun = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(stockAfterRun.toNumber()).toBe(238);

    // -------------------------------------------------------------------------
    // Step 4: Salesman A orders 150 packets for Retailer A (Tamil Nadu)
    // -------------------------------------------------------------------------
    const orderA = await createOrder(
      {
        clientUuid: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 150 }],
      },
      salesmanA,
      testPrisma
    );
    expect(orderA.status).toBe('SUBMITTED');

    // -------------------------------------------------------------------------
    // Step 5: Admin approves, raises GST invoice, records dispatch
    // -------------------------------------------------------------------------
    const { order: approvedOrder } = await approveOrder(orderA.id, admin, testPrisma);
    expect(approvedOrder.status).toBe('APPROVED');

    // Raise GST Invoice
    const invoiceA = await createInvoiceFromOrder(orderA.id, admin, testPrisma);
    expect(invoiceA.invoiceNumber).toBe('INV/26-27/0001');
    expect(invoiceA.isInterState).toBe(false);

    // Retailer A invoice: ₹7,500 taxable + ₹187.50 CGST + ₹187.50 SGST = ₹7,875
    expect(new Decimal(invoiceA.totalTaxable.toString()).toFixed(2)).toBe('7500.00');
    expect(new Decimal(invoiceA.cgstAmount.toString()).toFixed(2)).toBe('187.50');
    expect(new Decimal(invoiceA.sgstAmount.toString()).toFixed(2)).toBe('187.50');
    expect(new Decimal(invoiceA.igstAmount.toString()).toFixed(2)).toBe('0.00');
    expect(new Decimal(invoiceA.grandTotal.toString()).toFixed(2)).toBe('7875.00');

    // Immutable snapshots verified
    expect(invoiceA.sellerStateCode).toBe('33');
    expect(invoiceA.buyerStateCode).toBe('33');
    expect(invoiceA.buyerName).toBe('Retailer A');

    // Record Dispatch
    const dispatchA = await recordDispatch({ invoiceId: invoiceA.id }, admin, testPrisma);
    expect(dispatchA).toBeDefined();

    // Finished goods after Retailer A dispatch: 88 packets (238 - 150)
    const stockAfterDispatch = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(stockAfterDispatch.toNumber()).toBe(88);

    // Order status is now DISPATCHED
    const finalOrder = await testPrisma.order.findUniqueOrThrow({ where: { id: orderA.id } });
    expect(finalOrder.status).toBe('DISPATCHED');
  }, 120000);

  it('inter-state invoice: reduced 88-packet order for Karnataka gives 4,400 + IGST 220 = 4,620 and gapless INV/26-27/0002', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({ where: { email: 'admin@demosnacks.dummy' } });
    const salesmanB = await testPrisma.user.findFirstOrThrow({ where: { email: 'salesman.b@demosnacks.dummy' } });
    const distributorB = await testPrisma.customer.findFirstOrThrow({ where: { name: 'Distributor B' } });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({ where: { sku: 'MUR-200G' } });

    // Step 6: Salesman B creates order for 88 packets for Distributor B (Karnataka - state 29)
    const orderB = await createOrder(
      {
        clientUuid: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        customerId: distributorB.id,
        lines: [{ packSizeId: packSize.id, quantity: 88 }],
      },
      salesmanB,
      testPrisma
    );

    await approveOrder(orderB.id, admin, testPrisma);
    const invoiceB = await createInvoiceFromOrder(orderB.id, admin, testPrisma);

    // Gapless sequential numbering
    expect(invoiceB.invoiceNumber).toBe('INV/26-27/0002');
    expect(invoiceB.isInterState).toBe(true);

    // Karnataka invoice: 88 * 50 = 4,400 taxable + 220 IGST (5%) = 4,620 total
    expect(new Decimal(invoiceB.totalTaxable.toString()).toFixed(2)).toBe('4400.00');
    expect(new Decimal(invoiceB.cgstAmount.toString()).toFixed(2)).toBe('0.00');
    expect(new Decimal(invoiceB.sgstAmount.toString()).toFixed(2)).toBe('0.00');
    expect(new Decimal(invoiceB.igstAmount.toString()).toFixed(2)).toBe('220.00');
    expect(new Decimal(invoiceB.grandTotal.toString()).toFixed(2)).toBe('4620.00');
  });

  it('concurrency test: two parallel dispatches of the last stock allow only one', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({ where: { email: 'admin@demosnacks.dummy' } });
    const salesmanA = await testPrisma.user.findFirstOrThrow({ where: { email: 'salesman.a@demosnacks.dummy' } });
    const retailerA = await testPrisma.customer.findFirstOrThrow({ where: { name: 'Retailer A' } });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({ where: { sku: 'MUR-200G' } });

    // Current stock is exactly 88 packets (since orderB wasn't dispatched yet).
    const currentStock = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(currentStock.toNumber()).toBe(88);

    // Create and approve two orders each wanting 50 packets (50 + 50 = 100 > 88)
    const order1 = await createOrder(
      {
        clientUuid: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 50 }],
      },
      salesmanA,
      testPrisma
    );
    const order2 = await createOrder(
      {
        clientUuid: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 50 }],
      },
      salesmanA,
      testPrisma
    );

    await approveOrder(order1.id, admin, testPrisma);
    await approveOrder(order2.id, admin, testPrisma);

    const inv1 = await createInvoiceFromOrder(order1.id, admin, testPrisma);
    const inv2 = await createInvoiceFromOrder(order2.id, admin, testPrisma);

    // Execute two concurrent dispatches against the shared database
    const results = await Promise.allSettled([
      recordDispatch({ invoiceId: inv1.id }, admin, testPrisma),
      recordDispatch({ invoiceId: inv2.id }, admin, testPrisma),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    // Exactly one must succeed and one must fail with InsufficientStockError
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(InsufficientStockError);

    // Stock must be 88 - 50 = 38 (never negative!)
    const finalStock = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(finalStock.toNumber()).toBe(38);
  });
});

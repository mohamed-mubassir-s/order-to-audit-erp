import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { createPurchaseReceipt } from '@/server/services/purchaseService';
import { startRun, completeRun } from '@/server/services/productionService';
import { createOrder, approveOrder } from '@/server/services/orderService';
import { createInvoiceFromOrder } from '@/server/services/invoiceService';
import { recordDispatch } from '@/server/services/dispatchService';
import {
  recordPayment,
  getInvoiceOutstanding,
  getCustomerOutstanding,
  createCreditNote,
  OverpaymentError,
} from '@/server/services/paymentService';
import { getBalance } from '@/server/services/ledgerService';
import { Decimal } from 'decimal.js';

describe('Part 4: Payment Service, Outstanding Balance & Credit Notes', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('runs Benchmark Step 7: ₹4,000 payment from Retailer A leaves outstanding ₹3,875 and rejects overpayment', async () => {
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

    // Step 1: Purchase
    await createPurchaseReceipt(
      {
        supplierId: supplier.id,
        receiptNumber: 'PUR-PAY-1',
        lines: [{ itemType: 'RAW', itemId: flour.id, quantity: 60, unitRate: 45, taxRate: 5 }],
      },
      supervisor,
      testPrisma
    );

    // Step 2 & 3: Production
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

    // Step 4 & 5: Order, Approve, Invoice, Dispatch
    const orderA = await createOrder(
      {
        clientUuid: '10101010-1010-1010-1010-101010101010',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 150 }],
      },
      salesmanA,
      testPrisma
    );

    await approveOrder(orderA.id, admin, testPrisma);
    const invoiceA = await createInvoiceFromOrder(orderA.id, admin, testPrisma);
    await recordDispatch({ invoiceId: invoiceA.id }, admin, testPrisma);

    // Step 7: Record a ₹4,000 payment from Retailer A
    const paymentClientUuid = '20202020-2020-2020-2020-202020202020';
    const payment = await recordPayment(
      {
        clientUuid: paymentClientUuid,
        invoiceId: invoiceA.id,
        amount: 4000,
        paymentMethod: 'NEFT_RTGS',
        referenceNumber: 'NEFT-RETAILER-A-001',
      },
      admin,
      testPrisma
    );

    expect(new Decimal(payment.amount.toString()).toFixed(2)).toBe('4000.00');

    // Retailer A outstanding check: 7,875 - 4,000 = 3,875
    const invoiceOut = await getInvoiceOutstanding(invoiceA.id, testPrisma);
    expect(invoiceOut.outstanding.toFixed(2)).toBe('3875.00');
    expect(invoiceOut.totalPaid.toFixed(2)).toBe('4000.00');

    const customerOut = await getCustomerOutstanding(retailerA.id, testPrisma);
    expect(customerOut.totalOutstanding.toFixed(2)).toBe('3875.00');

    // Idempotency: duplicate payment submit returns existing record
    const dupPayment = await recordPayment(
      {
        clientUuid: paymentClientUuid,
        invoiceId: invoiceA.id,
        amount: 4000,
        paymentMethod: 'NEFT_RTGS',
      },
      admin,
      testPrisma
    );
    expect(dupPayment.id).toBe(payment.id);

    // Overpayment rejection: trying to pay 4,000 when only 3,875 is outstanding
    await expect(
      recordPayment(
        {
          clientUuid: '30303030-3030-3030-3030-303030303030',
          invoiceId: invoiceA.id,
          amount: 4000,
          paymentMethod: 'UPI',
        },
        admin,
        testPrisma
      )
    ).rejects.toThrow(OverpaymentError);
  }, 120000);

  it('minimal credit note cancels invoice and reverses stock (SALES_RETURN) by default', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({ where: { email: 'admin@demosnacks.dummy' } });
    const salesmanA = await testPrisma.user.findFirstOrThrow({ where: { email: 'salesman.a@demosnacks.dummy' } });
    const retailerA = await testPrisma.customer.findFirstOrThrow({ where: { name: 'Retailer A' } });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({ where: { sku: 'MUR-200G' } });

    // Stock before new order
    const stockBefore = await getBalance(testPrisma, packSize.id, 'FINISHED');

    const order = await createOrder(
      {
        clientUuid: '40404040-4040-4040-4040-404040404040',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 10 }],
      },
      salesmanA,
      testPrisma
    );

    await approveOrder(order.id, admin, testPrisma);
    const invoice = await createInvoiceFromOrder(order.id, admin, testPrisma);
    await recordDispatch({ invoiceId: invoice.id }, admin, testPrisma);

    const stockAfterDispatch = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(stockAfterDispatch.toNumber()).toBe(stockBefore.toNumber() - 10);

    // Cancel invoice with Credit Note (reverses stock by default)
    const creditNote = await createCreditNote(
      {
        invoiceId: invoice.id,
        reason: 'Goods returned by customer due to transit damage',
        reverseStock: true,
      },
      admin,
      testPrisma
    );

    expect(creditNote.creditNoteNumber).toContain('CRN/');
    expect(creditNote.reverseStock).toBe(true);

    // Invoice status changed to CANCELLED
    const cancelledInvoice = await testPrisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(cancelledInvoice.status).toBe('CANCELLED');

    // Stock reversed back via SALES_RETURN
    const stockAfterReturn = await getBalance(testPrisma, packSize.id, 'FINISHED');
    expect(stockAfterReturn.toNumber()).toBe(stockBefore.toNumber());

    // Outstanding on cancelled invoice is 0
    const out = await getInvoiceOutstanding(invoice.id, testPrisma);
    expect(out.outstanding.toNumber()).toBe(0);

    // Switching reversal off requires written reason
    await expect(
      createCreditNote(
        {
          invoiceId: invoice.id,
          reason: 'Test cancellation',
          reverseStock: false,
          reasonForNoStockReversal: '', // empty reason must throw
        },
        admin,
        testPrisma
      )
    ).rejects.toThrow();
  });
});

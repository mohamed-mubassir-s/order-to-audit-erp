import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { createPurchaseReceipt } from '@/server/services/purchaseService';
import { startRun, completeRun } from '@/server/services/productionService';
import { createOrder, approveOrder } from '@/server/services/orderService';
import { createInvoiceFromOrder } from '@/server/services/invoiceService';
import { generateInvoicePdf, getWhatsAppShareLink } from '@/server/services/pdfService';
import { PDFParse } from 'pdf-parse';

describe('Part 3: Invoice PDF Generation, Text Extraction & WhatsApp Share Link', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('generates an auditor-grade PDF from invoice snapshot and extracts exact financial totals', async () => {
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
        receiptNumber: 'PUR-PDF-1',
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

    // Step 4 & 5: Order & Invoice for Retailer A
    const orderA = await createOrder(
      {
        clientUuid: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 150 }],
      },
      salesmanA,
      testPrisma
    );

    await approveOrder(orderA.id, admin, testPrisma);
    const invoice = await createInvoiceFromOrder(orderA.id, admin, testPrisma);

    // Generate PDF Buffer
    const pdfBuffer = await generateInvoicePdf(invoice);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.length).toBeGreaterThan(1000);

    // Extract text from PDF buffer using PDFParse
    const parser = new PDFParse({ data: pdfBuffer });
    const parsed = await parser.getText();
    const text = parsed.text;

    // Verify key fields and totals in PDF
    expect(text).toContain('TAX INVOICE');
    expect(text).toContain('INV/26-27/0001');
    expect(text).toContain('Retailer A');
    expect(text).toContain('33AAAAA0000A1Z5'); // Seller GSTIN
    expect(text).toContain('33RETA1234A1Z2'); // Buyer GSTIN
    expect(text).toContain('7500.00'); // Total Taxable
    expect(text).toContain('187.50'); // CGST / SGST
    expect(text).toContain('7875.00'); // Grand Total
    expect(text).toContain('Seven Thousand Eight Hundred Seventy Five Rupees Only');

    // Test WhatsApp share link
    const waLink = getWhatsAppShareLink(invoice);
    expect(waLink).toContain('https://wa.me/');
    expect(waLink).toContain('INV%2F26-27%2F0001');
    expect(waLink).toContain('7875.00');
  }, 120000);
});

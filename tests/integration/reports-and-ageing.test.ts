import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { testPrisma, resetTestDb } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { classifyAgeingBucket, calculateDaysBetween } from '@/domain/ageing';
import {
  getSalesReport,
  exportSalesReportCsv,
  getGstSummaryReport,
  exportGstSummaryCsv,
  getStockSummaryReport,
  exportStockSummaryCsv,
  getOutstandingAgeingReport,
  exportOutstandingAgeingCsv,
} from '@/server/services/reportService';
import { AuthenticatedUser } from '@/server/auth/session';
import { createInvoiceFromOrder } from '@/server/services/invoiceService';
import { createOrder, approveOrder } from '@/server/services/orderService';
import { Decimal } from 'decimal.js';

describe('Reports, Ageing & CSV Exports (Stage D Part 1)', () => {
  let auditorUser: AuthenticatedUser;
  let adminUser: AuthenticatedUser;
  let ownerUser: AuthenticatedUser;
  let salesmanUser: AuthenticatedUser;
  let supervisorUser: AuthenticatedUser;

  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);

    const users = await testPrisma.user.findMany();
    const auditor = users.find((u) => u.role === 'ACCOUNTANT_AUDITOR')!;
    const admin = users.find((u) => u.role === 'ADMIN')!;
    const owner = users.find((u) => u.role === 'OWNER')!;
    const salesman = users.find((u) => u.role === 'SALESMAN')!;
    const supervisor = users.find((u) => u.role === 'PRODUCTION_SUPERVISOR')!;

    auditorUser = { id: auditor.id, name: auditor.name, email: auditor.email, role: 'ACCOUNTANT_AUDITOR', active: auditor.active, createdAt: auditor.createdAt };
    adminUser = { id: admin.id, name: admin.name, email: admin.email, role: 'ADMIN', active: admin.active, createdAt: admin.createdAt };
    ownerUser = { id: owner.id, name: owner.name, email: owner.email, role: 'OWNER', active: owner.active, createdAt: owner.createdAt };
    salesmanUser = { id: salesman.id, name: salesman.name, email: salesman.email, role: 'SALESMAN', active: salesman.active, createdAt: salesman.createdAt };
    supervisorUser = { id: supervisor.id, name: supervisor.name, email: supervisor.email, role: 'PRODUCTION_SUPERVISOR', active: supervisor.active, createdAt: supervisor.createdAt };
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  // 1. Ageing bucket edge tests
  describe('Ageing Bucket Edge Classification', () => {
    it('correctly classifies boundary days: 30, 31, 60, 61, 90, 91', () => {
      expect(classifyAgeingBucket(0)).toBe('0-30');
      expect(classifyAgeingBucket(15)).toBe('0-30');
      expect(classifyAgeingBucket(30)).toBe('0-30'); // Boundary 30

      expect(classifyAgeingBucket(31)).toBe('31-60'); // Boundary 31
      expect(classifyAgeingBucket(45)).toBe('31-60');
      expect(classifyAgeingBucket(60)).toBe('31-60'); // Boundary 60

      expect(classifyAgeingBucket(61)).toBe('61-90'); // Boundary 61
      expect(classifyAgeingBucket(75)).toBe('61-90');
      expect(classifyAgeingBucket(90)).toBe('61-90'); // Boundary 90

      expect(classifyAgeingBucket(91)).toBe('90+'); // Boundary 91
      expect(classifyAgeingBucket(120)).toBe('90+');
    });

    it('correctly calculates elapsed days between dates', () => {
      const invDate = new Date('2026-10-01');
      const asOfDate = new Date('2026-10-31');
      expect(calculateDaysBetween(invDate, asOfDate)).toBe(30);

      const asOfDate31 = new Date('2026-11-01');
      expect(calculateDaysBetween(invDate, asOfDate31)).toBe(31);
    });
  });

  // 2. Permission checks
  describe('Permission Checks on Reports', () => {
    it('allows ADMIN, ACCOUNTANT_AUDITOR, and OWNER to access reports', async () => {
      await expect(getSalesReport(undefined, auditorUser, testPrisma)).resolves.toBeDefined();
      await expect(getSalesReport(undefined, adminUser, testPrisma)).resolves.toBeDefined();
      await expect(getSalesReport(undefined, ownerUser, testPrisma)).resolves.toBeDefined();
    });

    it('denies SALESMAN and PRODUCTION_SUPERVISOR with permission error', async () => {
      await expect(getSalesReport(undefined, salesmanUser, testPrisma)).rejects.toThrow();
      await expect(getSalesReport(undefined, supervisorUser, testPrisma)).rejects.toThrow();
    });
  });

  // 3. Reconciliation: Sales Register totals equal GST Summary totals
  describe('Reconciliation: Sales Register totals vs GST Summary totals', () => {
    it('sales register totals exactly equal GST summary totals', async () => {
      // Create an order and invoice for Retailer A
      const customer = await testPrisma.customer.findFirstOrThrow({ where: { name: { contains: 'Retailer A' } } });
      const packSize = await testPrisma.productPackSize.findFirstOrThrow();

      const order = await createOrder(
        {
          clientUuid: crypto.randomUUID(),
          customerId: customer.id,
          lines: [{ packSizeId: packSize.id, quantity: 150 }],
        },
        salesmanUser,
        testPrisma
      );

      // Approve order
      await testPrisma.order.update({
        where: { id: order.id },
        data: { status: 'APPROVED' },
      });

      // Raise invoice
      await createInvoiceFromOrder(order.id, adminUser, testPrisma);

      const salesReport = await getSalesReport(undefined, auditorUser, testPrisma);
      const gstReport = await getGstSummaryReport(undefined, auditorUser, testPrisma);

      // Assert equality of financial totals
      expect(salesReport.totals.totalTaxable.toString()).toBe(gstReport.totals.grossTaxable.toString());
      expect(salesReport.totals.totalCgst.toString()).toBe(gstReport.totals.grossCgst.toString());
      expect(salesReport.totals.totalSgst.toString()).toBe(gstReport.totals.grossSgst.toString());
      expect(salesReport.totals.totalIgst.toString()).toBe(gstReport.totals.grossIgst.toString());
      expect(salesReport.totals.grandTotal.toString()).toBe(gstReport.totals.grossGrandTotal.toString());
    });
  });

  // 4. Reconciliation: Stock Summary closing equals the Ledger SUM
  describe('Reconciliation: Stock Summary Closing vs Ledger SUM', () => {
    it('stock summary closing balance matches ledger SUM for each item', async () => {
      const stockReport = await getStockSummaryReport(undefined, auditorUser, testPrisma);

      for (const item of stockReport.items) {
        // Query direct ledger sum from database
        const ledgerRows = await testPrisma.stockMovement.findMany({
          where: { itemId: item.id, itemType: item.itemType },
          select: { signedQuantity: true },
        });

        const directSum = ledgerRows.reduce(
          (sum, row) => sum.plus(new Decimal(row.signedQuantity.toString())),
          new Decimal(0)
        );

        expect(item.closingBalance.toString()).toBe(directSum.toString());
      }
    });
  });

  // 5. CSV Exports formatting and metadata header/totals verification
  describe('CSV Exports Header & Totals Validation', () => {
    it('sales register CSV contains report name, date range, timestamp, and TOTALS row', async () => {
      const report = await getSalesReport(undefined, auditorUser, testPrisma);
      const csv = exportSalesReportCsv(report, 'invoices');

      expect(csv).toContain('Report Name: Sales Register');
      expect(csv).toContain('Date Range:');
      expect(csv).toContain('Generated At:');
      expect(csv).toContain('Invoice Number,Date,Customer Name');
      expect(csv).toContain('TOTALS');
    });

    it('gst summary CSV contains report name, date range, timestamp, and NET OUTWARD SUPPLIES row', async () => {
      const report = await getGstSummaryReport(undefined, auditorUser, testPrisma);
      const csv = exportGstSummaryCsv(report);

      expect(csv).toContain('Report Name: GST Summary (Outward Supplies GSTR-1 / GSTR-3B)');
      expect(csv).toContain('Date Range:');
      expect(csv).toContain('Generated At:');
      expect(csv).toContain('B2B Outward Supplies (Registered)');
      expect(csv).toContain('NET OUTWARD SUPPLIES');
    });

    it('stock summary CSV contains header and TOTALS row', async () => {
      const report = await getStockSummaryReport(undefined, auditorUser, testPrisma);
      const csv = exportStockSummaryCsv(report);

      expect(csv).toContain('Report Name: Stock Summary Report');
      expect(csv).toContain('Date Range:');
      expect(csv).toContain('Generated At:');
      expect(csv).toContain('TOTALS');
    });

    it('outstanding ageing CSV contains header and TOTALS row', async () => {
      const report = await getOutstandingAgeingReport(new Date(), auditorUser, testPrisma);
      const csv = exportOutstandingAgeingCsv(report);

      expect(csv).toContain('Report Name: Outstanding and Invoice Ageing Report');
      expect(csv).toContain('Date Range: As of');
      expect(csv).toContain('Generated At:');
      expect(csv).toContain('TOTALS');
    });
  });
});

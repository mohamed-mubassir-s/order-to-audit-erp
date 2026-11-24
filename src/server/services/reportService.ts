import { Decimal } from 'decimal.js';
import { ItemType, MovementType, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { toDecimal, roundPaise } from '../../domain/money';
import { classifyInvoiceAge, AgeingBucket } from '../../domain/ageing';
import { buildAuditorCsv } from '../../domain/csv';

export interface DateRangeFilter {
  startDate?: Date | string;
  endDate?: Date | string;
}

function parseDates(filter?: DateRangeFilter): { start?: Date; end?: Date; dateRangeStr: string } {
  let start: Date | undefined;
  let end: Date | undefined;

  if (filter?.startDate) {
    start = new Date(filter.startDate);
  }
  if (filter?.endDate) {
    end = new Date(filter.endDate);
    // Include the entire end day if time was not specified
    if (typeof filter.endDate === 'string' && filter.endDate.length === 10) {
      end.setHours(23, 59, 59, 999);
    }
  }

  const startStr = start ? start.toISOString().split('T')[0] : 'Beginning';
  const endStr = end ? end.toISOString().split('T')[0] : 'Current';
  return { start, end, dateRangeStr: `${startStr} to ${endStr}` };
}

// ==============================================================================
// 1. Sales Register Report
// ==============================================================================

export interface SalesRegisterInvoiceRow {
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerGstin: string;
  placeOfSupply: string;
  isInterState: boolean;
  taxableValue: Decimal;
  cgstAmount: Decimal;
  sgstAmount: Decimal;
  igstAmount: Decimal;
  grandTotal: Decimal;
  status: string;
}

export interface SalesRegisterCustomerSummary {
  customerName: string;
  customerGstin: string;
  invoiceCount: number;
  totalTaxable: Decimal;
  totalCgst: Decimal;
  totalSgst: Decimal;
  totalIgst: Decimal;
  grandTotal: Decimal;
}

export interface SalesRegisterProductSummary {
  sku: string;
  productName: string;
  quantity: Decimal;
  totalTaxable: Decimal;
  totalCgst: Decimal;
  totalSgst: Decimal;
  totalIgst: Decimal;
  grandTotal: Decimal;
}

export interface SalesRegisterReportResult {
  dateRangeStr: string;
  generatedAt: Date;
  invoices: SalesRegisterInvoiceRow[];
  customerSummary: SalesRegisterCustomerSummary[];
  productSummary: SalesRegisterProductSummary[];
  totals: {
    totalTaxable: Decimal;
    totalCgst: Decimal;
    totalSgst: Decimal;
    totalIgst: Decimal;
    grandTotal: Decimal;
  };
}

export async function getSalesReport(
  filter: DateRangeFilter | undefined,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<SalesRegisterReportResult> {
  await requirePermission(user, 'reports:read_export');
  const { start, end, dateRangeStr } = parseDates(filter);

  const whereClause: any = {};
  if (start || end) {
    whereClause.createdAt = {};
    if (start) whereClause.createdAt.gte = start;
    if (end) whereClause.createdAt.lte = end;
  }

  const invoices = await db.invoice.findMany({
    where: whereClause,
    orderBy: { createdAt: 'asc' },
    include: {
      customer: true,
      lines: true,
      creditNote: true,
    },
  });

  let totalTaxable = new Decimal(0);
  let totalCgst = new Decimal(0);
  let totalSgst = new Decimal(0);
  let totalIgst = new Decimal(0);
  let grandTotal = new Decimal(0);

  const invoiceRows: SalesRegisterInvoiceRow[] = [];
  const customerMap = new Map<string, SalesRegisterCustomerSummary>();
  const productMap = new Map<string, SalesRegisterProductSummary>();

  for (const inv of invoices) {
    const taxable = toDecimal(inv.totalTaxable);
    const cgst = toDecimal(inv.cgstAmount);
    const sgst = toDecimal(inv.sgstAmount);
    const igst = toDecimal(inv.igstAmount);
    const total = toDecimal(inv.grandTotal);

    totalTaxable = totalTaxable.plus(taxable);
    totalCgst = totalCgst.plus(cgst);
    totalSgst = totalSgst.plus(sgst);
    totalIgst = totalIgst.plus(igst);
    grandTotal = grandTotal.plus(total);

    invoiceRows.push({
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate.toISOString().split('T')[0],
      customerName: inv.buyerName,
      customerGstin: inv.buyerGstin || 'URP',
      placeOfSupply: inv.placeOfSupplyStateCode,
      isInterState: inv.isInterState,
      taxableValue: taxable,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      grandTotal: total,
      status: inv.status,
    });

    // Customer group
    const custKey = inv.customerId;
    const existingCust = customerMap.get(custKey);
    if (!existingCust) {
      customerMap.set(custKey, {
        customerName: inv.buyerName,
        customerGstin: inv.buyerGstin || 'URP',
        invoiceCount: 1,
        totalTaxable: taxable,
        totalCgst: cgst,
        totalSgst: sgst,
        totalIgst: igst,
        grandTotal: total,
      });
    } else {
      existingCust.invoiceCount += 1;
      existingCust.totalTaxable = existingCust.totalTaxable.plus(taxable);
      existingCust.totalCgst = existingCust.totalCgst.plus(cgst);
      existingCust.totalSgst = existingCust.totalSgst.plus(sgst);
      existingCust.totalIgst = existingCust.totalIgst.plus(igst);
      existingCust.grandTotal = existingCust.grandTotal.plus(total);
    }

    // Product group from invoice lines
    for (const line of inv.lines) {
      const prodKey = line.sku;
      const lineTaxable = toDecimal(line.taxableValue);
      const lineCgst = toDecimal(line.cgstAmount);
      const lineSgst = toDecimal(line.sgstAmount);
      const lineIgst = toDecimal(line.igstAmount);
      const lineTotal = toDecimal(line.lineTotal);
      const lineQty = toDecimal(line.quantity);

      const existingProd = productMap.get(prodKey);
      if (!existingProd) {
        productMap.set(prodKey, {
          sku: line.sku,
          productName: line.productName,
          quantity: lineQty,
          totalTaxable: lineTaxable,
          totalCgst: lineCgst,
          totalSgst: lineSgst,
          totalIgst: lineIgst,
          grandTotal: lineTotal,
        });
      } else {
        existingProd.quantity = existingProd.quantity.plus(lineQty);
        existingProd.totalTaxable = existingProd.totalTaxable.plus(lineTaxable);
        existingProd.totalCgst = existingProd.totalCgst.plus(lineCgst);
        existingProd.totalSgst = existingProd.totalSgst.plus(lineSgst);
        existingProd.totalIgst = existingProd.totalIgst.plus(lineIgst);
        existingProd.grandTotal = existingProd.grandTotal.plus(lineTotal);
      }
    }
  }

  return {
    dateRangeStr,
    generatedAt: new Date(),
    invoices: invoiceRows,
    customerSummary: Array.from(customerMap.values()),
    productSummary: Array.from(productMap.values()),
    totals: {
      totalTaxable: roundPaise(totalTaxable),
      totalCgst: roundPaise(totalCgst),
      totalSgst: roundPaise(totalSgst),
      totalIgst: roundPaise(totalIgst),
      grandTotal: roundPaise(grandTotal),
    },
  };
}

export function exportSalesReportCsv(
  report: SalesRegisterReportResult,
  view: 'invoices' | 'customer' | 'product' = 'invoices'
): string {
  if (view === 'customer') {
    const headers = ['Customer Name', 'GSTIN', 'Invoices Count', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Grand Total'];
    const rows = report.customerSummary.map((c) => [
      c.customerName,
      c.customerGstin,
      c.invoiceCount,
      c.totalTaxable.toFixed(2),
      c.totalCgst.toFixed(2),
      c.totalSgst.toFixed(2),
      c.totalIgst.toFixed(2),
      c.grandTotal.toFixed(2),
    ]);
    const totalsRow = [
      'TOTALS',
      '',
      report.invoices.length,
      report.totals.totalTaxable.toFixed(2),
      report.totals.totalCgst.toFixed(2),
      report.totals.totalSgst.toFixed(2),
      report.totals.totalIgst.toFixed(2),
      report.totals.grandTotal.toFixed(2),
    ];
    return buildAuditorCsv({
      reportName: 'Sales Register (Customer-wise View)',
      dateRange: report.dateRangeStr,
      generatedAt: report.generatedAt,
      headers,
      rows,
      totalsRow,
    });
  }

  if (view === 'product') {
    const headers = ['SKU', 'Product Name', 'Quantity', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Grand Total'];
    const rows = report.productSummary.map((p) => [
      p.sku,
      p.productName,
      p.quantity.toString(),
      p.totalTaxable.toFixed(2),
      p.totalCgst.toFixed(2),
      p.totalSgst.toFixed(2),
      p.totalIgst.toFixed(2),
      p.grandTotal.toFixed(2),
    ]);
    const totalsRow = [
      'TOTALS',
      '',
      '',
      report.totals.totalTaxable.toFixed(2),
      report.totals.totalCgst.toFixed(2),
      report.totals.totalSgst.toFixed(2),
      report.totals.totalIgst.toFixed(2),
      report.totals.grandTotal.toFixed(2),
    ];
    return buildAuditorCsv({
      reportName: 'Sales Register (Product-wise View)',
      dateRange: report.dateRangeStr,
      generatedAt: report.generatedAt,
      headers,
      rows,
      totalsRow,
    });
  }

  // Default 'invoices' view
  const headers = [
    'Invoice Number',
    'Date',
    'Customer Name',
    'GSTIN',
    'State Code',
    'Inter-State',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Grand Total',
    'Status',
  ];
  const rows = report.invoices.map((inv) => [
    inv.invoiceNumber,
    inv.invoiceDate,
    inv.customerName,
    inv.customerGstin,
    inv.placeOfSupply,
    inv.isInterState ? 'YES' : 'NO',
    inv.taxableValue.toFixed(2),
    inv.cgstAmount.toFixed(2),
    inv.sgstAmount.toFixed(2),
    inv.igstAmount.toFixed(2),
    inv.grandTotal.toFixed(2),
    inv.status,
  ]);
  const totalsRow = [
    'TOTALS',
    '',
    '',
    '',
    '',
    '',
    report.totals.totalTaxable.toFixed(2),
    report.totals.totalCgst.toFixed(2),
    report.totals.totalSgst.toFixed(2),
    report.totals.totalIgst.toFixed(2),
    report.totals.grandTotal.toFixed(2),
    '',
  ];
  return buildAuditorCsv({
    reportName: 'Sales Register',
    dateRange: report.dateRangeStr,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

// ==============================================================================
// 2. GST Summary Report (GSTR-1 / GSTR-3B Outward Supplies)
// ==============================================================================

export interface GstTaxBreakdown {
  count: number;
  taxableValue: Decimal;
  cgstAmount: Decimal;
  sgstAmount: Decimal;
  igstAmount: Decimal;
  totalTax: Decimal;
  grandTotal: Decimal;
}

export interface GstHsnSummaryRow {
  hsn: string;
  description: string;
  totalQuantity: Decimal;
  taxableValue: Decimal;
  cgstAmount: Decimal;
  sgstAmount: Decimal;
  igstAmount: Decimal;
  totalTax: Decimal;
  totalValue: Decimal;
}

export interface GstSummaryReportResult {
  dateRangeStr: string;
  generatedAt: Date;
  b2b: GstTaxBreakdown;
  b2c: GstTaxBreakdown;
  creditNotes: GstTaxBreakdown;
  netOutwardSupplies: GstTaxBreakdown;
  hsnSummary: GstHsnSummaryRow[];
  totals: {
    grossTaxable: Decimal;
    grossCgst: Decimal;
    grossSgst: Decimal;
    grossIgst: Decimal;
    grossTotalTax: Decimal;
    grossGrandTotal: Decimal;
  };
}

export async function getGstSummaryReport(
  filter: DateRangeFilter | undefined,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<GstSummaryReportResult> {
  await requirePermission(user, 'reports:read_export');
  const { start, end, dateRangeStr } = parseDates(filter);

  const invoiceWhere: any = {};
  if (start || end) {
    invoiceWhere.createdAt = {};
    if (start) invoiceWhere.createdAt.gte = start;
    if (end) invoiceWhere.createdAt.lte = end;
  }

  const invoices = await db.invoice.findMany({
    where: invoiceWhere,
    include: { lines: true, creditNote: true },
  });

  const emptyBreakdown = (): GstTaxBreakdown => ({
    count: 0,
    taxableValue: new Decimal(0),
    cgstAmount: new Decimal(0),
    sgstAmount: new Decimal(0),
    igstAmount: new Decimal(0),
    totalTax: new Decimal(0),
    grandTotal: new Decimal(0),
  });

  const b2b = emptyBreakdown();
  const b2c = emptyBreakdown();
  const hsnMap = new Map<string, GstHsnSummaryRow>();

  for (const inv of invoices) {
    const taxable = toDecimal(inv.totalTaxable);
    const cgst = toDecimal(inv.cgstAmount);
    const sgst = toDecimal(inv.sgstAmount);
    const igst = toDecimal(inv.igstAmount);
    const totalTax = cgst.plus(sgst).plus(igst);
    const total = toDecimal(inv.grandTotal);

    // B2B if valid 15-char GSTIN, else B2C
    const isB2B = Boolean(inv.buyerGstin && inv.buyerGstin.trim().length === 15);
    const target = isB2B ? b2b : b2c;

    target.count += 1;
    target.taxableValue = target.taxableValue.plus(taxable);
    target.cgstAmount = target.cgstAmount.plus(cgst);
    target.sgstAmount = target.sgstAmount.plus(sgst);
    target.igstAmount = target.igstAmount.plus(igst);
    target.totalTax = target.totalTax.plus(totalTax);
    target.grandTotal = target.grandTotal.plus(total);

    // HSN breakdown
    for (const line of inv.lines) {
      const hsnCode = line.hsn || '2106';
      const lineTaxable = toDecimal(line.taxableValue);
      const lineCgst = toDecimal(line.cgstAmount);
      const lineSgst = toDecimal(line.sgstAmount);
      const lineIgst = toDecimal(line.igstAmount);
      const lineTax = lineCgst.plus(lineSgst).plus(lineIgst);
      const lineTotal = toDecimal(line.lineTotal);
      const lineQty = toDecimal(line.quantity);

      const existing = hsnMap.get(hsnCode);
      if (!existing) {
        hsnMap.set(hsnCode, {
          hsn: hsnCode,
          description: line.productName,
          totalQuantity: lineQty,
          taxableValue: lineTaxable,
          cgstAmount: lineCgst,
          sgstAmount: lineSgst,
          igstAmount: lineIgst,
          totalTax: lineTax,
          totalValue: lineTotal,
        });
      } else {
        existing.totalQuantity = existing.totalQuantity.plus(lineQty);
        existing.taxableValue = existing.taxableValue.plus(lineTaxable);
        existing.cgstAmount = existing.cgstAmount.plus(lineCgst);
        existing.sgstAmount = existing.sgstAmount.plus(lineSgst);
        existing.igstAmount = existing.igstAmount.plus(lineIgst);
        existing.totalTax = existing.totalTax.plus(lineTax);
        existing.totalValue = existing.totalValue.plus(lineTotal);
      }
    }
  }

  // Credit notes
  const creditNotes = emptyBreakdown();
  const crnWhere: any = {};
  if (start || end) {
    crnWhere.createdAt = {};
    if (start) crnWhere.createdAt.gte = start;
    if (end) crnWhere.createdAt.lte = end;
  }
  const dbCreditNotes = await db.creditNote.findMany({ where: crnWhere });

  for (const crn of dbCreditNotes) {
    creditNotes.count += 1;
    creditNotes.taxableValue = creditNotes.taxableValue.plus(toDecimal(crn.totalTaxable));
    const gst = toDecimal(crn.totalGst);
    // Split GST between CGST/SGST/IGST proportionally or aggregate
    creditNotes.totalTax = creditNotes.totalTax.plus(gst);
    creditNotes.grandTotal = creditNotes.grandTotal.plus(toDecimal(crn.grandTotal));
  }

  const grossTaxable = b2b.taxableValue.plus(b2c.taxableValue);
  const grossCgst = b2b.cgstAmount.plus(b2c.cgstAmount);
  const grossSgst = b2b.sgstAmount.plus(b2c.sgstAmount);
  const grossIgst = b2b.igstAmount.plus(b2c.igstAmount);
  const grossTotalTax = grossCgst.plus(grossSgst).plus(grossIgst);
  const grossGrandTotal = b2b.grandTotal.plus(b2c.grandTotal);

  const netOutwardSupplies: GstTaxBreakdown = {
    count: b2b.count + b2c.count - creditNotes.count,
    taxableValue: roundPaise(grossTaxable.minus(creditNotes.taxableValue)),
    cgstAmount: roundPaise(grossCgst),
    sgstAmount: roundPaise(grossSgst),
    igstAmount: roundPaise(grossIgst),
    totalTax: roundPaise(grossTotalTax.minus(creditNotes.totalTax)),
    grandTotal: roundPaise(grossGrandTotal.minus(creditNotes.grandTotal)),
  };

  return {
    dateRangeStr,
    generatedAt: new Date(),
    b2b,
    b2c,
    creditNotes,
    netOutwardSupplies,
    hsnSummary: Array.from(hsnMap.values()),
    totals: {
      grossTaxable: roundPaise(grossTaxable),
      grossCgst: roundPaise(grossCgst),
      grossSgst: roundPaise(grossSgst),
      grossIgst: roundPaise(grossIgst),
      grossTotalTax: roundPaise(grossTotalTax),
      grossGrandTotal: roundPaise(grossGrandTotal),
    },
  };
}

export function exportGstSummaryCsv(report: GstSummaryReportResult): string {
  const headers = ['Category', 'Doc Count', 'Taxable Value (₹)', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Total Tax (₹)', 'Grand Total (₹)'];
  const rows = [
    [
      'B2B Outward Supplies (Registered)',
      report.b2b.count,
      report.b2b.taxableValue.toFixed(2),
      report.b2b.cgstAmount.toFixed(2),
      report.b2b.sgstAmount.toFixed(2),
      report.b2b.igstAmount.toFixed(2),
      report.b2b.totalTax.toFixed(2),
      report.b2b.grandTotal.toFixed(2),
    ],
    [
      'B2C Outward Supplies (Unregistered)',
      report.b2c.count,
      report.b2c.taxableValue.toFixed(2),
      report.b2c.cgstAmount.toFixed(2),
      report.b2c.sgstAmount.toFixed(2),
      report.b2c.igstAmount.toFixed(2),
      report.b2c.totalTax.toFixed(2),
      report.b2c.grandTotal.toFixed(2),
    ],
    [
      'Credit Notes / Reversals',
      report.creditNotes.count,
      report.creditNotes.taxableValue.toFixed(2),
      '0.00',
      '0.00',
      '0.00',
      report.creditNotes.totalTax.toFixed(2),
      report.creditNotes.grandTotal.toFixed(2),
    ],
  ];

  const totalsRow = [
    'NET OUTWARD SUPPLIES',
    report.netOutwardSupplies.count,
    report.netOutwardSupplies.taxableValue.toFixed(2),
    report.netOutwardSupplies.cgstAmount.toFixed(2),
    report.netOutwardSupplies.sgstAmount.toFixed(2),
    report.netOutwardSupplies.igstAmount.toFixed(2),
    report.netOutwardSupplies.totalTax.toFixed(2),
    report.netOutwardSupplies.grandTotal.toFixed(2),
  ];

  return buildAuditorCsv({
    reportName: 'GST Summary (Outward Supplies GSTR-1 / GSTR-3B)',
    dateRange: report.dateRangeStr,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

// ==============================================================================
// 3. Purchase Register Report
// ==============================================================================

export interface PurchaseRegisterRow {
  receiptNumber: string;
  receiptDate: string;
  supplierName: string;
  itemType: string;
  itemCode: string;
  itemName: string;
  quantity: Decimal;
  unitRate: Decimal;
  taxRate: Decimal;
  taxAmount: Decimal;
  totalValue: Decimal;
}

export interface PurchaseRegisterReportResult {
  dateRangeStr: string;
  generatedAt: Date;
  lines: PurchaseRegisterRow[];
  totals: {
    totalQuantity: Decimal;
    totalTax: Decimal;
    grandTotal: Decimal;
  };
}

export async function getPurchaseRegisterReport(
  filter: DateRangeFilter | undefined,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<PurchaseRegisterReportResult> {
  await requirePermission(user, 'reports:read_export');
  const { start, end, dateRangeStr } = parseDates(filter);

  const whereClause: any = {};
  if (start || end) {
    whereClause.receiptDate = {};
    if (start) whereClause.receiptDate.gte = start;
    if (end) whereClause.receiptDate.lte = end;
  }

  const receipts = await db.purchaseReceipt.findMany({
    where: whereClause,
    orderBy: { receiptDate: 'asc' },
    include: {
      supplier: true,
      lines: {
        include: {
          rawMaterial: true,
          packagingMaterial: true,
        },
      },
    },
  });

  const lines: PurchaseRegisterRow[] = [];
  let totalQuantity = new Decimal(0);
  let totalTax = new Decimal(0);
  let grandTotal = new Decimal(0);

  for (const receipt of receipts) {
    for (const l of receipt.lines) {
      const qty = toDecimal(l.quantity);
      const rate = toDecimal(l.unitRate);
      const tax = toDecimal(l.taxAmount);
      const total = toDecimal(l.totalValue);

      totalQuantity = totalQuantity.plus(qty);
      totalTax = totalTax.plus(tax);
      grandTotal = grandTotal.plus(total);

      lines.push({
        receiptNumber: receipt.receiptNumber,
        receiptDate: receipt.receiptDate.toISOString().split('T')[0],
        supplierName: receipt.supplier.name,
        itemType: l.itemType,
        itemCode: l.rawMaterial?.code || l.packagingMaterial?.code || 'N/A',
        itemName: l.rawMaterial?.name || l.packagingMaterial?.name || 'Material',
        quantity: qty,
        unitRate: rate,
        taxRate: toDecimal(l.taxRate),
        taxAmount: tax,
        totalValue: total,
      });
    }
  }

  return {
    dateRangeStr,
    generatedAt: new Date(),
    lines,
    totals: {
      totalQuantity,
      totalTax: roundPaise(totalTax),
      grandTotal: roundPaise(grandTotal),
    },
  };
}

export function exportPurchaseRegisterCsv(report: PurchaseRegisterReportResult): string {
  const headers = [
    'Receipt #',
    'Date',
    'Supplier',
    'Type',
    'Item Code',
    'Item Name',
    'Quantity',
    'Unit Rate (₹)',
    'Tax Rate %',
    'Tax Amount (₹)',
    'Total Value (₹)',
  ];
  const rows = report.lines.map((l) => [
    l.receiptNumber,
    l.receiptDate,
    l.supplierName,
    l.itemType,
    l.itemCode,
    l.itemName,
    l.quantity.toString(),
    l.unitRate.toFixed(4),
    `${l.taxRate.toFixed(2)}%`,
    l.taxAmount.toFixed(2),
    l.totalValue.toFixed(2),
  ]);
  const totalsRow = [
    'TOTALS',
    '',
    '',
    '',
    '',
    '',
    report.totals.totalQuantity.toString(),
    '',
    '',
    report.totals.totalTax.toFixed(2),
    report.totals.grandTotal.toFixed(2),
  ];
  return buildAuditorCsv({
    reportName: 'Purchase Register',
    dateRange: report.dateRangeStr,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

// ==============================================================================
// 4. Stock Summary & Stock Ledger Reports
// ==============================================================================

export interface StockSummaryRow {
  id: string;
  itemType: ItemType;
  itemCode: string;
  itemName: string;
  baseUnit: string;
  openingBalance: Decimal;
  inwardQuantity: Decimal;
  outwardQuantity: Decimal;
  adjustments: Decimal;
  closingBalance: Decimal;
}

export interface StockSummaryReportResult {
  dateRangeStr: string;
  generatedAt: Date;
  items: StockSummaryRow[];
  totals: {
    totalOpening: Decimal;
    totalInward: Decimal;
    totalOutward: Decimal;
    totalClosing: Decimal;
  };
}

export async function getStockSummaryReport(
  filter: DateRangeFilter | undefined,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<StockSummaryReportResult> {
  await requirePermission(user, 'reports:read_export');
  const { start, end, dateRangeStr } = parseDates(filter);

  // Fetch all items
  const rawList = await db.rawMaterial.findMany({ orderBy: { name: 'asc' } });
  const pkgList = await db.packagingMaterial.findMany({ orderBy: { name: 'asc' } });
  const finishedList = await db.productPackSize.findMany({
    orderBy: { sku: 'asc' },
    include: { product: true },
  });

  const allItems: { id: string; type: ItemType; code: string; name: string; unit: string }[] = [
    ...rawList.map((r) => ({ id: r.id, type: 'RAW' as ItemType, code: r.code, name: r.name, unit: r.baseUnit })),
    ...pkgList.map((p) => ({ id: p.id, type: 'PACKAGING' as ItemType, code: p.code, name: p.name, unit: p.baseUnit })),
    ...finishedList.map((f) => ({
      id: f.id,
      type: 'FINISHED' as ItemType,
      code: f.sku,
      name: `${f.product.name} ${f.packWeightGrams.toString()}g`,
      unit: 'PACKET',
    })),
  ];

  const rows: StockSummaryRow[] = [];
  let totalOpening = new Decimal(0);
  let totalInward = new Decimal(0);
  let totalOutward = new Decimal(0);
  let totalClosing = new Decimal(0);

  for (const item of allItems) {
    // 1. Opening balance: movements strictly before start date
    let opening = new Decimal(0);
    if (start) {
      const priorMovements = await db.stockMovement.findMany({
        where: {
          itemId: item.id,
          itemType: item.type,
          timestamp: { lt: start },
        },
        select: { signedQuantity: true },
      });
      for (const m of priorMovements) {
        opening = opening.plus(toDecimal(m.signedQuantity));
      }
    }

    // 2. Movements in range
    const rangeWhere: any = {
      itemId: item.id,
      itemType: item.type,
    };
    if (start || end) {
      rangeWhere.timestamp = {};
      if (start) rangeWhere.timestamp.gte = start;
      if (end) rangeWhere.timestamp.lte = end;
    }

    const periodMovements = await db.stockMovement.findMany({
      where: rangeWhere,
      select: { signedQuantity: true, movementType: true },
    });

    let inward = new Decimal(0);
    let outward = new Decimal(0);
    let adj = new Decimal(0);

    for (const m of periodMovements) {
      const qty = toDecimal(m.signedQuantity);
      if (m.movementType === 'ADJUSTMENT') {
        adj = adj.plus(qty);
      } else if (qty.isPositive()) {
        inward = inward.plus(qty);
      } else {
        outward = outward.plus(qty.abs());
      }
    }

    // Closing = opening + inward - outward + adj
    const closing = opening.plus(inward).minus(outward).plus(adj);

    totalOpening = totalOpening.plus(opening);
    totalInward = totalInward.plus(inward);
    totalOutward = totalOutward.plus(outward);
    totalClosing = totalClosing.plus(closing);

    rows.push({
      id: item.id,
      itemType: item.type,
      itemCode: item.code,
      itemName: item.name,
      baseUnit: item.unit,
      openingBalance: opening,
      inwardQuantity: inward,
      outwardQuantity: outward,
      adjustments: adj,
      closingBalance: closing,
    });
  }

  return {
    dateRangeStr,
    generatedAt: new Date(),
    items: rows,
    totals: {
      totalOpening,
      totalInward,
      totalOutward,
      totalClosing,
    },
  };
}

export function exportStockSummaryCsv(report: StockSummaryReportResult): string {
  const headers = ['Type', 'Item Code', 'Item Name', 'Unit', 'Opening', 'Inward (+)', 'Outward (-)', 'Adjustments', 'Closing Balance'];
  const rows = report.items.map((i) => [
    i.itemType,
    i.itemCode,
    i.itemName,
    i.baseUnit,
    i.openingBalance.toString(),
    i.inwardQuantity.toString(),
    i.outwardQuantity.toString(),
    i.adjustments.toString(),
    i.closingBalance.toString(),
  ]);
  const totalsRow = [
    'TOTALS',
    '',
    '',
    '',
    report.totals.totalOpening.toString(),
    report.totals.totalInward.toString(),
    report.totals.totalOutward.toString(),
    '',
    report.totals.totalClosing.toString(),
  ];
  return buildAuditorCsv({
    reportName: 'Stock Summary Report',
    dateRange: report.dateRangeStr,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

export interface StockLedgerRow {
  timestamp: string;
  itemType: string;
  itemCode: string;
  itemName: string;
  movementType: string;
  signedQuantity: Decimal;
  baseUnit: string;
  unitCost: Decimal;
  totalValue: Decimal;
  sourceDocType: string;
  sourceDocId: string;
  reason: string;
  runningBalance: Decimal;
}

export interface StockLedgerReportResult {
  dateRangeStr: string;
  generatedAt: Date;
  lines: StockLedgerRow[];
  totals: {
    netQuantity: Decimal;
    totalValue: Decimal;
  };
}

export async function getStockLedgerReport(
  filter: (DateRangeFilter & { itemId?: string; itemType?: ItemType }) | undefined,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<StockLedgerReportResult> {
  await requirePermission(user, 'reports:read_export');
  const { start, end, dateRangeStr } = parseDates(filter);

  const whereClause: any = {};
  if (filter?.itemId) whereClause.itemId = filter.itemId;
  if (filter?.itemType) whereClause.itemType = filter.itemType;
  if (start || end) {
    whereClause.timestamp = {};
    if (start) whereClause.timestamp.gte = start;
    if (end) whereClause.timestamp.lte = end;
  }

  // Load catalog maps for item details (StockMovement uses polymorphic itemId)
  const rawList = await db.rawMaterial.findMany({ select: { id: true, code: true, name: true } });
  const pkgList = await db.packagingMaterial.findMany({ select: { id: true, code: true, name: true } });
  const packList = await db.productPackSize.findMany({
    select: { id: true, sku: true, packWeightGrams: true, product: { select: { name: true } } },
  });

  const rawMap = new Map(rawList.map((r) => [r.id, r]));
  const pkgMap = new Map(pkgList.map((p) => [p.id, p]));
  const packMap = new Map(packList.map((f) => [f.id, f]));

  const movements = await db.stockMovement.findMany({
    where: whereClause,
    orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
  });

  const lines: StockLedgerRow[] = [];
  let runningBalance = new Decimal(0);
  let netQuantity = new Decimal(0);
  let totalValue = new Decimal(0);

  for (const m of movements) {
    const qty = toDecimal(m.signedQuantity);
    const val = toDecimal(m.totalValue);
    runningBalance = runningBalance.plus(qty);
    netQuantity = netQuantity.plus(qty);
    totalValue = totalValue.plus(val);

    let itemCode = 'N/A';
    let itemName = 'Item';
    if (m.itemType === 'RAW') {
      const r = rawMap.get(m.itemId);
      if (r) { itemCode = r.code; itemName = r.name; }
    } else if (m.itemType === 'PACKAGING') {
      const p = pkgMap.get(m.itemId);
      if (p) { itemCode = p.code; itemName = p.name; }
    } else if (m.itemType === 'FINISHED') {
      const f = packMap.get(m.itemId);
      if (f) { itemCode = f.sku; itemName = `${f.product.name} ${f.packWeightGrams}g`; }
    }

    lines.push({
      timestamp: m.timestamp.toISOString(),
      itemType: m.itemType,
      itemCode,
      itemName,
      movementType: m.movementType,
      signedQuantity: qty,
      baseUnit: m.baseUnit,
      unitCost: toDecimal(m.unitCost),
      totalValue: val,
      sourceDocType: m.sourceDocType,
      sourceDocId: m.sourceDocId,
      reason: m.reason,
      runningBalance,
    });
  }

  return {
    dateRangeStr,
    generatedAt: new Date(),
    lines,
    totals: {
      netQuantity,
      totalValue: roundPaise(totalValue),
    },
  };
}

export function exportStockLedgerCsv(report: StockLedgerReportResult): string {
  const headers = [
    'Timestamp',
    'Type',
    'Code',
    'Name',
    'Movement Type',
    'Signed Qty',
    'Unit',
    'Unit Cost (₹)',
    'Total Value (₹)',
    'Source Doc',
    'Source ID',
    'Running Balance',
    'Reason',
  ];
  const rows = report.lines.map((l) => [
    l.timestamp,
    l.itemType,
    l.itemCode,
    l.itemName,
    l.movementType,
    l.signedQuantity.toString(),
    l.baseUnit,
    l.unitCost.toFixed(4),
    l.totalValue.toFixed(2),
    l.sourceDocType,
    l.sourceDocId,
    l.runningBalance.toString(),
    l.reason,
  ]);
  const totalsRow = [
    'TOTALS',
    '',
    '',
    '',
    '',
    report.totals.netQuantity.toString(),
    '',
    '',
    report.totals.totalValue.toFixed(2),
    '',
    '',
    '',
    '',
  ];
  return buildAuditorCsv({
    reportName: 'Stock Ledger (Audit Statement)',
    dateRange: report.dateRangeStr,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

// ==============================================================================
// 5. Production Report
// ==============================================================================

export interface ProductionReportRow {
  runNumber: string;
  date: string;
  productName: string;
  sku: string;
  plannedBatches: Decimal;
  expectedOutput: Decimal;
  actualOutput: Decimal;
  rawMaterialCost: Decimal;
  packagingCost: Decimal;
  directOverheadCost: Decimal;
  totalRunCost: Decimal;
  costPerPacket: Decimal;
  status: string;
}

export interface ProductionReportResult {
  dateRangeStr: string;
  generatedAt: Date;
  runs: ProductionReportRow[];
  totals: {
    totalRuns: number;
    totalExpectedOutput: Decimal;
    totalActualOutput: Decimal;
    totalRunCost: Decimal;
  };
}

export async function getProductionReport(
  filter: DateRangeFilter | undefined,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<ProductionReportResult> {
  await requirePermission(user, 'reports:read_export');
  const { start, end, dateRangeStr } = parseDates(filter);

  const whereClause: any = {};
  if (start || end) {
    whereClause.startedAt = {};
    if (start) whereClause.startedAt.gte = start;
    if (end) whereClause.startedAt.lte = end;
  }

  const runs = await db.productionRun.findMany({
    where: whereClause,
    orderBy: { startedAt: 'asc' },
    include: {
      product: true,
      packSize: true,
      variances: true,
    },
  });

  const rows: ProductionReportRow[] = [];
  let totalExpected = new Decimal(0);
  let totalActual = new Decimal(0);
  let totalCost = new Decimal(0);

  for (const r of runs) {
    const exp = toDecimal(r.expectedOutputPackets);
    const act = toDecimal(r.actualOutputPackets);
    const cost = toDecimal(r.totalRunCost);

    totalExpected = totalExpected.plus(exp);
    totalActual = totalActual.plus(act);
    totalCost = totalCost.plus(cost);

    rows.push({
      runNumber: r.runNumber,
      date: r.startedAt.toISOString().split('T')[0],
      productName: r.product.name,
      sku: r.packSize.sku,
      plannedBatches: toDecimal(r.plannedBatches),
      expectedOutput: exp,
      actualOutput: act,
      rawMaterialCost: toDecimal(r.rawMaterialTotalCost),
      packagingCost: toDecimal(r.packagingTotalCost),
      directOverheadCost: toDecimal(r.directOverheadTotalCost),
      totalRunCost: cost,
      costPerPacket: toDecimal(r.costPerPacket),
      status: r.status,
    });
  }

  return {
    dateRangeStr,
    generatedAt: new Date(),
    runs: rows,
    totals: {
      totalRuns: rows.length,
      totalExpectedOutput: totalExpected,
      totalActualOutput: totalActual,
      totalRunCost: roundPaise(totalCost),
    },
  };
}

export function exportProductionReportCsv(report: ProductionReportResult): string {
  const headers = [
    'Run #',
    'Date',
    'Product',
    'SKU',
    'Batches',
    'Expected Output',
    'Actual Output',
    'Raw Material (₹)',
    'Packaging (₹)',
    'Overheads (₹)',
    'Total Cost (₹)',
    'Cost/Pkt (₹)',
    'Status',
  ];
  const rows = report.runs.map((r) => [
    r.runNumber,
    r.date,
    r.productName,
    r.sku,
    r.plannedBatches.toString(),
    r.expectedOutput.toString(),
    r.actualOutput.toString(),
    r.rawMaterialCost.toFixed(2),
    r.packagingCost.toFixed(2),
    r.directOverheadCost.toFixed(2),
    r.totalRunCost.toFixed(2),
    r.costPerPacket.toFixed(4),
    r.status,
  ]);
  const totalsRow = [
    'TOTALS',
    '',
    '',
    '',
    report.totals.totalRuns,
    report.totals.totalExpectedOutput.toString(),
    report.totals.totalActualOutput.toString(),
    '',
    '',
    '',
    report.totals.totalRunCost.toFixed(2),
    '',
    '',
  ];
  return buildAuditorCsv({
    reportName: 'Production Report (Costing & Yield)',
    dateRange: report.dateRangeStr,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

// ==============================================================================
// 6. Payments and Collections Report
// ==============================================================================

export interface PaymentReportRow {
  paymentDate: string;
  paymentMethod: string;
  customerName: string;
  invoiceNumber: string;
  amount: Decimal;
  referenceNumber: string;
  notes: string;
}

export interface PaymentReportResult {
  dateRangeStr: string;
  generatedAt: Date;
  payments: PaymentReportRow[];
  totals: {
    totalCollections: Decimal;
    count: number;
  };
}

export async function getPaymentsReport(
  filter: DateRangeFilter | undefined,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<PaymentReportResult> {
  await requirePermission(user, 'reports:read_export');
  const { start, end, dateRangeStr } = parseDates(filter);

  const whereClause: any = {};
  if (start || end) {
    whereClause.paymentDate = {};
    if (start) whereClause.paymentDate.gte = start;
    if (end) whereClause.paymentDate.lte = end;
  }

  const payments = await db.payment.findMany({
    where: whereClause,
    orderBy: { paymentDate: 'asc' },
    include: {
      customer: true,
      invoice: true,
    },
  });

  const rows: PaymentReportRow[] = [];
  let totalCollections = new Decimal(0);

  for (const p of payments) {
    const amt = toDecimal(p.amount);
    totalCollections = totalCollections.plus(amt);

    rows.push({
      paymentDate: p.paymentDate.toISOString().split('T')[0],
      paymentMethod: p.paymentMethod,
      customerName: p.customer.name,
      invoiceNumber: p.invoice.invoiceNumber,
      amount: amt,
      referenceNumber: p.referenceNumber || 'N/A',
      notes: p.notes || '',
    });
  }

  return {
    dateRangeStr,
    generatedAt: new Date(),
    payments: rows,
    totals: {
      totalCollections: roundPaise(totalCollections),
      count: rows.length,
    },
  };
}

export function exportPaymentsReportCsv(report: PaymentReportResult): string {
  const headers = ['Date', 'Method', 'Customer Name', 'Invoice #', 'Amount (₹)', 'Reference', 'Notes'];
  const rows = report.payments.map((p) => [
    p.paymentDate,
    p.paymentMethod,
    p.customerName,
    p.invoiceNumber,
    p.amount.toFixed(2),
    p.referenceNumber,
    p.notes,
  ]);
  const totalsRow = ['TOTALS', '', '', report.totals.count, report.totals.totalCollections.toFixed(2), '', ''];
  return buildAuditorCsv({
    reportName: 'Payments and Collections Register',
    dateRange: report.dateRangeStr,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

// ==============================================================================
// 7. Outstanding with Ageing Report
// ==============================================================================

export interface OutstandingInvoiceRow {
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerGstin: string;
  grandTotal: Decimal;
  paidAmount: Decimal;
  outstandingAmount: Decimal;
  ageDays: number;
  ageingBucket: AgeingBucket;
}

export interface CustomerAgeingSummary {
  customerName: string;
  customerGstin: string;
  phone: string;
  totalOutstanding: Decimal;
  bucket0_30: Decimal;
  bucket31_60: Decimal;
  bucket61_90: Decimal;
  bucket90Plus: Decimal;
}

export interface OutstandingAgeingReportResult {
  asOfDateStr: string;
  generatedAt: Date;
  invoices: OutstandingInvoiceRow[];
  customerSummaries: CustomerAgeingSummary[];
  totals: {
    totalOutstanding: Decimal;
    total0_30: Decimal;
    total31_60: Decimal;
    total61_90: Decimal;
    total90Plus: Decimal;
  };
}

export async function getOutstandingAgeingReport(
  asOfDate: Date = new Date(),
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<OutstandingAgeingReportResult> {
  await requirePermission(user, 'reports:read_export');

  // Fetch all POSTED invoices with customer and payments
  const invoices = await db.invoice.findMany({
    where: { status: 'POSTED' },
    orderBy: { invoiceDate: 'asc' },
    include: {
      customer: true,
      payments: true,
      creditNote: true,
    },
  });

  const invoiceRows: OutstandingInvoiceRow[] = [];
  const customerMap = new Map<string, CustomerAgeingSummary>();

  let totalOutstanding = new Decimal(0);
  let total0_30 = new Decimal(0);
  let total31_60 = new Decimal(0);
  let total61_90 = new Decimal(0);
  let total90Plus = new Decimal(0);

  for (const inv of invoices) {
    const grandTotal = toDecimal(inv.grandTotal);
    const paid = inv.payments.reduce((sum, p) => sum.plus(toDecimal(p.amount)), new Decimal(0));
    const creditNoteTotal = inv.creditNote ? toDecimal(inv.creditNote.grandTotal) : new Decimal(0);
    const outstanding = grandTotal.minus(paid).minus(creditNoteTotal);

    if (outstanding.isPositive() && !outstanding.isZero()) {
      const { days, bucket } = classifyInvoiceAge(inv.invoiceDate, asOfDate);

      totalOutstanding = totalOutstanding.plus(outstanding);
      if (bucket === '0-30') total0_30 = total0_30.plus(outstanding);
      else if (bucket === '31-60') total31_60 = total31_60.plus(outstanding);
      else if (bucket === '61-90') total61_90 = total61_90.plus(outstanding);
      else if (bucket === '90+') total90Plus = total90Plus.plus(outstanding);

      invoiceRows.push({
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate.toISOString().split('T')[0],
        customerName: inv.buyerName,
        customerGstin: inv.buyerGstin || 'URP',
        grandTotal,
        paidAmount: paid,
        outstandingAmount: outstanding,
        ageDays: days,
        ageingBucket: bucket,
      });

      // Customer summary
      const custKey = inv.customerId;
      const existing = customerMap.get(custKey);
      if (!existing) {
        customerMap.set(custKey, {
          customerName: inv.buyerName,
          customerGstin: inv.buyerGstin || 'URP',
          phone: inv.buyerPhone || '',
          totalOutstanding: outstanding,
          bucket0_30: bucket === '0-30' ? outstanding : new Decimal(0),
          bucket31_60: bucket === '31-60' ? outstanding : new Decimal(0),
          bucket61_90: bucket === '61-90' ? outstanding : new Decimal(0),
          bucket90Plus: bucket === '90+' ? outstanding : new Decimal(0),
        });
      } else {
        existing.totalOutstanding = existing.totalOutstanding.plus(outstanding);
        if (bucket === '0-30') existing.bucket0_30 = existing.bucket0_30.plus(outstanding);
        else if (bucket === '31-60') existing.bucket31_60 = existing.bucket31_60.plus(outstanding);
        else if (bucket === '61-90') existing.bucket61_90 = existing.bucket61_90.plus(outstanding);
        else if (bucket === '90+') existing.bucket90Plus = existing.bucket90Plus.plus(outstanding);
      }
    }
  }

  return {
    asOfDateStr: asOfDate.toISOString().split('T')[0],
    generatedAt: new Date(),
    invoices: invoiceRows,
    customerSummaries: Array.from(customerMap.values()),
    totals: {
      totalOutstanding: roundPaise(totalOutstanding),
      total0_30: roundPaise(total0_30),
      total31_60: roundPaise(total31_60),
      total61_90: roundPaise(total61_90),
      total90Plus: roundPaise(total90Plus),
    },
  };
}

export function exportOutstandingAgeingCsv(report: OutstandingAgeingReportResult): string {
  const headers = [
    'Customer Name',
    'GSTIN',
    'Phone',
    'Total Outstanding (₹)',
    '0-30 Days (₹)',
    '31-60 Days (₹)',
    '61-90 Days (₹)',
    '90+ Days (₹)',
  ];
  const rows = report.customerSummaries.map((c) => [
    c.customerName,
    c.customerGstin,
    c.phone,
    c.totalOutstanding.toFixed(2),
    c.bucket0_30.toFixed(2),
    c.bucket31_60.toFixed(2),
    c.bucket61_90.toFixed(2),
    c.bucket90Plus.toFixed(2),
  ]);
  const totalsRow = [
    'TOTALS',
    '',
    '',
    report.totals.totalOutstanding.toFixed(2),
    report.totals.total0_30.toFixed(2),
    report.totals.total31_60.toFixed(2),
    report.totals.total61_90.toFixed(2),
    report.totals.total90Plus.toFixed(2),
  ];
  return buildAuditorCsv({
    reportName: 'Outstanding and Invoice Ageing Report',
    dateRange: `As of ${report.asOfDateStr}`,
    generatedAt: report.generatedAt,
    headers,
    rows,
    totalsRow,
  });
}

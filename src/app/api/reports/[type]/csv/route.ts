import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/server/auth/currentUser';
import {
  getSalesReport,
  exportSalesReportCsv,
  getGstSummaryReport,
  exportGstSummaryCsv,
  getPurchaseRegisterReport,
  exportPurchaseRegisterCsv,
  getStockSummaryReport,
  exportStockSummaryCsv,
  getStockLedgerReport,
  exportStockLedgerCsv,
  getProductionReport,
  exportProductionReportCsv,
  getPaymentsReport,
  exportPaymentsReportCsv,
  getOutstandingAgeingReport,
  exportOutstandingAgeingCsv,
} from '@/server/services/reportService';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ type: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const { type } = await params;
  const searchParams = req.nextUrl.searchParams;
  const startDate = searchParams.get('startDate') || undefined;
  const endDate = searchParams.get('endDate') || undefined;
  const view = (searchParams.get('view') as 'invoices' | 'customer' | 'product') || 'invoices';

  try {
    let csvContent = '';
    let filename = `report-${type}-${new Date().toISOString().split('T')[0]}.csv`;

    switch (type) {
      case 'sales': {
        const report = await getSalesReport({ startDate, endDate }, user);
        csvContent = exportSalesReportCsv(report, view);
        filename = `sales-register-${view}-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      case 'gst': {
        const report = await getGstSummaryReport({ startDate, endDate }, user);
        csvContent = exportGstSummaryCsv(report);
        filename = `gst-summary-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      case 'purchase': {
        const report = await getPurchaseRegisterReport({ startDate, endDate }, user);
        csvContent = exportPurchaseRegisterCsv(report);
        filename = `purchase-register-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      case 'stock-summary': {
        const report = await getStockSummaryReport({ startDate, endDate }, user);
        csvContent = exportStockSummaryCsv(report);
        filename = `stock-summary-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      case 'stock-ledger': {
        const itemId = searchParams.get('itemId') || undefined;
        const itemType = (searchParams.get('itemType') as any) || undefined;
        const report = await getStockLedgerReport({ startDate, endDate, itemId, itemType }, user);
        csvContent = exportStockLedgerCsv(report);
        filename = `stock-ledger-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      case 'production': {
        const report = await getProductionReport({ startDate, endDate }, user);
        csvContent = exportProductionReportCsv(report);
        filename = `production-report-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      case 'payments': {
        const report = await getPaymentsReport({ startDate, endDate }, user);
        csvContent = exportPaymentsReportCsv(report);
        filename = `payments-collections-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      case 'outstanding': {
        const asOf = searchParams.get('asOfDate') ? new Date(searchParams.get('asOfDate')!) : new Date();
        const report = await getOutstandingAgeingReport(asOf, user);
        csvContent = exportOutstandingAgeingCsv(report);
        filename = `outstanding-ageing-${new Date().toISOString().split('T')[0]}.csv`;
        break;
      }
      default:
        return new NextResponse(`Unknown report type: ${type}`, { status: 404 });
    }

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err: any) {
    if (err.message?.includes('Forbidden') || err.message?.includes('Missing permission')) {
      return new NextResponse(err.message, { status: 403 });
    }
    return new NextResponse(err.message || 'Server error', { status: 500 });
  }
}

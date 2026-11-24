import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import {
  getSalesReport,
  getGstSummaryReport,
  getPurchaseRegisterReport,
  getStockSummaryReport,
  getPaymentsReport,
  getOutstandingAgeingReport,
  getProductionReport,
} from '@/server/services/reportService';

export default async function ReportsHubPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string; startDate?: string; endDate?: string; view?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const canAccess = ['ADMIN', 'ACCOUNTANT_AUDITOR', 'OWNER'].includes(user.role);
  if (!canAccess) {
    redirect('/dashboard');
  }

  const params = await searchParams;
  const activeTab = params?.tab || 'sales';
  const startDate = params?.startDate || '';
  const endDate = params?.endDate || '';
  const view = (params?.view as 'invoices' | 'customer' | 'product') || 'invoices';

  const filter = {
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  };

  // Fetch report based on active tab
  let salesData = null;
  let gstData = null;
  let purchaseData = null;
  let stockData = null;
  let paymentsData = null;
  let outstandingData = null;
  let productionData = null;

  try {
    if (activeTab === 'sales') {
      salesData = await getSalesReport(filter, user);
    } else if (activeTab === 'gst') {
      gstData = await getGstSummaryReport(filter, user);
    } else if (activeTab === 'purchase') {
      purchaseData = await getPurchaseRegisterReport(filter, user);
    } else if (activeTab === 'stock') {
      stockData = await getStockSummaryReport(filter, user);
    } else if (activeTab === 'payments') {
      paymentsData = await getPaymentsReport(filter, user);
    } else if (activeTab === 'outstanding') {
      outstandingData = await getOutstandingAgeingReport(new Date(), user);
    } else if (activeTab === 'production') {
      productionData = await getProductionReport(filter, user);
    }
  } catch (err: any) {
    console.error('Error fetching report:', err);
  }

  const exportUrl = `/api/reports/${activeTab === 'stock' ? 'stock-summary' : activeTab}/csv?startDate=${startDate}&endDate=${endDate}&view=${view}`;

  const tabs = [
    { id: 'sales', label: 'Sales Register' },
    { id: 'gst', label: 'GST Summary (GSTR-1)' },
    { id: 'purchase', label: 'Purchase Register' },
    { id: 'stock', label: 'Stock Summary' },
    { id: 'production', label: 'Production Cost & Yield' },
    { id: 'payments', label: 'Collections' },
    { id: 'outstanding', label: 'Outstanding & Ageing' },
  ];

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-7xl mx-auto">
        {/* Navigation & Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between border-b pb-4 mb-6 gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight">Auditor & Financial Reports</h1>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                Auditor Grade
              </span>
            </div>
            <p className="text-sm text-zinc-500 mt-1">
              Live reconciled registers, GST outward supplies, inventory balance & ageing statements
            </p>
          </div>
          <Link
            href="/dashboard"
            className="self-start md:self-auto px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
          >
            ← Main Dashboard
          </Link>
        </div>

        {/* Date Filter & Tab Switcher Bar */}
        <div className="bg-white border rounded-2xl p-5 shadow-sm mb-6 flex flex-col lg:flex-row items-center justify-between gap-4">
          <div className="flex items-center flex-wrap gap-2 w-full lg:w-auto">
            {tabs.map((t) => (
              <Link
                key={t.id}
                href={`/reports?tab=${t.id}&startDate=${startDate}&endDate=${endDate}`}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  activeTab === t.id
                    ? 'bg-zinc-900 text-white shadow'
                    : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                }`}
              >
                {t.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-3 w-full lg:w-auto justify-end">
            <form method="GET" className="flex items-center gap-2">
              <input type="hidden" name="tab" value={activeTab} />
              <input
                type="date"
                name="startDate"
                defaultValue={startDate}
                className="px-2.5 py-1.5 border rounded-lg text-xs bg-zinc-50"
              />
              <span className="text-xs text-zinc-400">to</span>
              <input
                type="date"
                name="endDate"
                defaultValue={endDate}
                className="px-2.5 py-1.5 border rounded-lg text-xs bg-zinc-50"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-zinc-800 text-white text-xs font-semibold rounded-lg hover:bg-black transition cursor-pointer"
              >
                Filter
              </button>
            </form>

            <a
              href={exportUrl}
              download
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition inline-flex items-center gap-1.5"
            >
              📥 Export CSV
            </a>
          </div>
        </div>

        {/* 1. SALES REGISTER TAB */}
        {activeTab === 'sales' && salesData && (
          <div className="bg-white border rounded-2xl p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="text-xl font-bold text-zinc-900">Sales Register</h2>
                <p className="text-xs text-zinc-500 mt-0.5">Period: {salesData.dateRangeStr}</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-zinc-500">View:</span>
                <Link
                  href={`/reports?tab=sales&startDate=${startDate}&endDate=${endDate}&view=invoices`}
                  className={`px-3 py-1 rounded-lg ${view === 'invoices' ? 'bg-zinc-800 text-white font-bold' : 'bg-zinc-100 text-zinc-700'}`}
                >
                  By Invoice
                </Link>
                <Link
                  href={`/reports?tab=sales&startDate=${startDate}&endDate=${endDate}&view=customer`}
                  className={`px-3 py-1 rounded-lg ${view === 'customer' ? 'bg-zinc-800 text-white font-bold' : 'bg-zinc-100 text-zinc-700'}`}
                >
                  Customer-wise
                </Link>
                <Link
                  href={`/reports?tab=sales&startDate=${startDate}&endDate=${endDate}&view=product`}
                  className={`px-3 py-1 rounded-lg ${view === 'product' ? 'bg-zinc-800 text-white font-bold' : 'bg-zinc-100 text-zinc-700'}`}
                >
                  Product-wise
                </Link>
              </div>
            </div>

            {/* Totals Banner */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6 p-4 bg-zinc-50 rounded-xl border">
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">Taxable Value</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">₹{salesData.totals.totalTaxable.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">CGST</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">₹{salesData.totals.totalCgst.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">SGST</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">₹{salesData.totals.totalSgst.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">IGST</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">₹{salesData.totals.totalIgst.toFixed(2)}</p>
              </div>
              <div className="col-span-2 md:col-span-1">
                <p className="text-xs text-emerald-800 uppercase font-bold">Grand Total</p>
                <p className="text-xl font-black text-emerald-700 mt-0.5">₹{salesData.totals.grandTotal.toFixed(2)}</p>
              </div>
            </div>

            {view === 'invoices' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                      <th className="p-3">Invoice #</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Customer</th>
                      <th className="p-3">GSTIN</th>
                      <th className="p-3 text-right">Taxable (₹)</th>
                      <th className="p-3 text-right">CGST</th>
                      <th className="p-3 text-right">SGST</th>
                      <th className="p-3 text-right">IGST</th>
                      <th className="p-3 text-right">Total (₹)</th>
                      <th className="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-zinc-800">
                    {salesData.invoices.map((inv) => (
                      <tr key={inv.invoiceNumber} className="hover:bg-zinc-50">
                        <td className="p-3 font-mono font-bold text-indigo-700">{inv.invoiceNumber}</td>
                        <td className="p-3">{inv.invoiceDate}</td>
                        <td className="p-3 font-semibold text-zinc-900">{inv.customerName}</td>
                        <td className="p-3 font-mono text-xs text-zinc-500">{inv.customerGstin}</td>
                        <td className="p-3 text-right font-mono font-medium">{inv.taxableValue.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{inv.cgstAmount.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{inv.sgstAmount.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{inv.igstAmount.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono font-bold text-zinc-900">{inv.grandTotal.toFixed(2)}</td>
                        <td className="p-3 text-center">
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800">
                            {inv.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {view === 'customer' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                      <th className="p-3">Customer</th>
                      <th className="p-3">GSTIN</th>
                      <th className="p-3 text-center">Invoices</th>
                      <th className="p-3 text-right">Taxable (₹)</th>
                      <th className="p-3 text-right">CGST</th>
                      <th className="p-3 text-right">SGST</th>
                      <th className="p-3 text-right">IGST</th>
                      <th className="p-3 text-right">Total (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-zinc-800">
                    {salesData.customerSummary.map((c, idx) => (
                      <tr key={idx} className="hover:bg-zinc-50">
                        <td className="p-3 font-bold text-zinc-900">{c.customerName}</td>
                        <td className="p-3 font-mono text-xs text-zinc-500">{c.customerGstin}</td>
                        <td className="p-3 text-center font-bold">{c.invoiceCount}</td>
                        <td className="p-3 text-right font-mono">{c.totalTaxable.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{c.totalCgst.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{c.totalSgst.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{c.totalIgst.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono font-black text-zinc-900">{c.grandTotal.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {view === 'product' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                      <th className="p-3">SKU</th>
                      <th className="p-3">Product Name</th>
                      <th className="p-3 text-right">Quantity</th>
                      <th className="p-3 text-right">Taxable (₹)</th>
                      <th className="p-3 text-right">CGST</th>
                      <th className="p-3 text-right">SGST</th>
                      <th className="p-3 text-right">IGST</th>
                      <th className="p-3 text-right">Total (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-zinc-800">
                    {salesData.productSummary.map((p, idx) => (
                      <tr key={idx} className="hover:bg-zinc-50">
                        <td className="p-3 font-mono font-bold text-indigo-700">{p.sku}</td>
                        <td className="p-3 font-semibold text-zinc-900">{p.productName}</td>
                        <td className="p-3 text-right font-bold">{p.quantity.toString()}</td>
                        <td className="p-3 text-right font-mono">{p.totalTaxable.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{p.totalCgst.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{p.totalSgst.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{p.totalIgst.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono font-black text-zinc-900">{p.grandTotal.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 2. GST SUMMARY TAB */}
        {activeTab === 'gst' && gstData && (
          <div className="bg-white border rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-bold text-zinc-900 mb-1">GST Summary (Outward Supplies)</h2>
            <p className="text-xs text-zinc-500 mb-6">Mappable to GSTR-1 & GSTR-3B monthly declarations</p>

            <div className="overflow-x-auto mb-8">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Category</th>
                    <th className="p-3 text-center">Invoices / Docs</th>
                    <th className="p-3 text-right">Taxable (₹)</th>
                    <th className="p-3 text-right">CGST (₹)</th>
                    <th className="p-3 text-right">SGST (₹)</th>
                    <th className="p-3 text-right">IGST (₹)</th>
                    <th className="p-3 text-right">Total Tax (₹)</th>
                    <th className="p-3 text-right font-black">Grand Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  <tr className="hover:bg-zinc-50">
                    <td className="p-3 font-bold text-zinc-900">B2B Outward Supplies (Registered GSTIN)</td>
                    <td className="p-3 text-center">{gstData.b2b.count}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2b.taxableValue.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2b.cgstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2b.sgstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2b.igstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold">{gstData.b2b.totalTax.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-black">{gstData.b2b.grandTotal.toFixed(2)}</td>
                  </tr>
                  <tr className="hover:bg-zinc-50">
                    <td className="p-3 font-bold text-zinc-900">B2C Outward Supplies (Unregistered)</td>
                    <td className="p-3 text-center">{gstData.b2c.count}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2c.taxableValue.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2c.cgstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2c.sgstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.b2c.igstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold">{gstData.b2c.totalTax.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-black">{gstData.b2c.grandTotal.toFixed(2)}</td>
                  </tr>
                  <tr className="hover:bg-zinc-50 text-red-700 bg-red-50/20">
                    <td className="p-3 font-bold">Credit Notes / Cancellations</td>
                    <td className="p-3 text-center">{gstData.creditNotes.count}</td>
                    <td className="p-3 text-right font-mono">-{gstData.creditNotes.taxableValue.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">0.00</td>
                    <td className="p-3 text-right font-mono">0.00</td>
                    <td className="p-3 text-right font-mono">0.00</td>
                    <td className="p-3 text-right font-mono font-bold">-{gstData.creditNotes.totalTax.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-black">-{gstData.creditNotes.grandTotal.toFixed(2)}</td>
                  </tr>
                  <tr className="bg-zinc-100 font-bold border-t-2 border-zinc-300">
                    <td className="p-3 text-zinc-900 uppercase">Net Outward Supplies</td>
                    <td className="p-3 text-center">{gstData.netOutwardSupplies.count}</td>
                    <td className="p-3 text-right font-mono">{gstData.netOutwardSupplies.taxableValue.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.netOutwardSupplies.cgstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.netOutwardSupplies.sgstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.netOutwardSupplies.igstAmount.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{gstData.netOutwardSupplies.totalTax.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-black text-emerald-800">
                      {gstData.netOutwardSupplies.grandTotal.toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h3 className="text-lg font-bold text-zinc-900 mb-3">HSN / SAC Summary</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">HSN Code</th>
                    <th className="p-3">Description</th>
                    <th className="p-3 text-right">Total Quantity</th>
                    <th className="p-3 text-right">Taxable (₹)</th>
                    <th className="p-3 text-right">CGST</th>
                    <th className="p-3 text-right">SGST</th>
                    <th className="p-3 text-right">IGST</th>
                    <th className="p-3 text-right">Total Tax (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {gstData.hsnSummary.map((h, idx) => (
                    <tr key={idx} className="hover:bg-zinc-50">
                      <td className="p-3 font-mono font-bold text-indigo-700">{h.hsn}</td>
                      <td className="p-3 font-semibold text-zinc-900">{h.description}</td>
                      <td className="p-3 text-right font-bold">{h.totalQuantity.toString()}</td>
                      <td className="p-3 text-right font-mono">{h.taxableValue.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">{h.cgstAmount.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">{h.sgstAmount.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">{h.igstAmount.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-black">{h.totalTax.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. PURCHASE REGISTER TAB */}
        {activeTab === 'purchase' && purchaseData && (
          <div className="bg-white border rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-bold text-zinc-900 mb-1">Purchase Register</h2>
            <p className="text-xs text-zinc-500 mb-6">Inward raw materials and packaging materials receipts</p>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Receipt #</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Supplier</th>
                    <th className="p-3">Item</th>
                    <th className="p-3 text-right">Quantity</th>
                    <th className="p-3 text-right">Rate (₹)</th>
                    <th className="p-3 text-right">Tax (₹)</th>
                    <th className="p-3 text-right font-bold">Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {purchaseData.lines.map((l, idx) => (
                    <tr key={idx} className="hover:bg-zinc-50">
                      <td className="p-3 font-mono font-bold text-indigo-700">{l.receiptNumber}</td>
                      <td className="p-3">{l.receiptDate}</td>
                      <td className="p-3 font-semibold text-zinc-900">{l.supplierName}</td>
                      <td className="p-3">
                        {l.itemName} <span className="text-xs text-zinc-400">({l.itemCode})</span>
                      </td>
                      <td className="p-3 text-right font-bold">{l.quantity.toString()}</td>
                      <td className="p-3 text-right font-mono">{l.unitRate.toFixed(4)}</td>
                      <td className="p-3 text-right font-mono">{l.taxAmount.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-black text-zinc-900">{l.totalValue.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. STOCK SUMMARY TAB */}
        {activeTab === 'stock' && stockData && (
          <div className="bg-white border rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-bold text-zinc-900 mb-1">Stock Summary Statement</h2>
            <p className="text-xs text-zinc-500 mb-6">
              Equation: Opening + Inward Receipts − Outward Consumption/Sales ± Adjustments = Closing Balance
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Type</th>
                    <th className="p-3">Code</th>
                    <th className="p-3">Item Name</th>
                    <th className="p-3 text-right">Opening</th>
                    <th className="p-3 text-right text-emerald-700">Inward (+)</th>
                    <th className="p-3 text-right text-red-700">Outward (−)</th>
                    <th className="p-3 text-right">Adjustments</th>
                    <th className="p-3 text-right font-black">Closing Balance</th>
                    <th className="p-3 text-center">Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {stockData.items.map((i) => (
                    <tr key={i.id} className="hover:bg-zinc-50">
                      <td className="p-3 font-bold text-xs uppercase text-zinc-500">{i.itemType}</td>
                      <td className="p-3 font-mono font-bold text-indigo-700">{i.itemCode}</td>
                      <td className="p-3 font-semibold text-zinc-900">{i.itemName}</td>
                      <td className="p-3 text-right font-mono">{i.openingBalance.toString()}</td>
                      <td className="p-3 text-right font-mono font-semibold text-emerald-700">{i.inwardQuantity.toString()}</td>
                      <td className="p-3 text-right font-mono font-semibold text-red-700">{i.outwardQuantity.toString()}</td>
                      <td className="p-3 text-right font-mono">{i.adjustments.toString()}</td>
                      <td className="p-3 text-right font-mono font-black text-zinc-900">{i.closingBalance.toString()}</td>
                      <td className="p-3 text-center text-xs text-zinc-500 uppercase">{i.baseUnit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 5. PRODUCTION REPORT TAB */}
        {activeTab === 'production' && productionData && (
          <div className="bg-white border rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-bold text-zinc-900 mb-1">Production Runs & Costing Report</h2>
            <p className="text-xs text-zinc-500 mb-6">Planned vs actual output yield, material costs and direct overheads</p>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Run #</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Product (SKU)</th>
                    <th className="p-3 text-right">Planned (pkts)</th>
                    <th className="p-3 text-right">Actual Good</th>
                    <th className="p-3 text-right">Material (₹)</th>
                    <th className="p-3 text-right">Overheads (₹)</th>
                    <th className="p-3 text-right">Total Run (₹)</th>
                    <th className="p-3 text-right font-black">Cost/Pkt (₹)</th>
                    <th className="p-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {productionData.runs.map((r, idx) => (
                    <tr key={idx} className="hover:bg-zinc-50">
                      <td className="p-3 font-mono font-bold text-indigo-700">{r.runNumber}</td>
                      <td className="p-3">{r.date}</td>
                      <td className="p-3 font-semibold text-zinc-900">
                        {r.productName} <span className="text-xs text-zinc-400">({r.sku})</span>
                      </td>
                      <td className="p-3 text-right font-mono">{r.expectedOutput.toString()}</td>
                      <td className="p-3 text-right font-mono font-bold">{r.actualOutput.toString()}</td>
                      <td className="p-3 text-right font-mono">
                        {(r.rawMaterialCost.toNumber() + r.packagingCost.toNumber()).toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-mono">{r.directOverheadCost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-bold">{r.totalRunCost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-black text-emerald-700">{r.costPerPacket.toFixed(2)}</td>
                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800">
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. PAYMENTS & COLLECTIONS TAB */}
        {activeTab === 'payments' && paymentsData && (
          <div className="bg-white border rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-bold text-zinc-900 mb-1">Payments & Collections Register</h2>
            <p className="text-xs text-zinc-500 mb-6">Settled customer payments with method and reference codes</p>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Date</th>
                    <th className="p-3">Method</th>
                    <th className="p-3">Customer</th>
                    <th className="p-3">Invoice #</th>
                    <th className="p-3 text-right font-bold">Amount (₹)</th>
                    <th className="p-3">Reference</th>
                    <th className="p-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {paymentsData.payments.map((p, idx) => (
                    <tr key={idx} className="hover:bg-zinc-50">
                      <td className="p-3">{p.paymentDate}</td>
                      <td className="p-3 font-semibold text-xs uppercase">{p.paymentMethod}</td>
                      <td className="p-3 font-bold text-zinc-900">{p.customerName}</td>
                      <td className="p-3 font-mono font-bold text-indigo-700">{p.invoiceNumber}</td>
                      <td className="p-3 text-right font-mono font-black text-emerald-700">{p.amount.toFixed(2)}</td>
                      <td className="p-3 font-mono text-xs">{p.referenceNumber}</td>
                      <td className="p-3 text-xs text-zinc-500">{p.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 7. OUTSTANDING & AGEING TAB */}
        {activeTab === 'outstanding' && outstandingData && (
          <div className="bg-white border rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-bold text-zinc-900 mb-1">Customer Outstanding & Ageing Statement</h2>
            <p className="text-xs text-zinc-500 mb-6">
              Unsettled invoices grouped by standard credit buckets (0–30, 31–60, 61–90, 90+ days)
            </p>

            {/* Totals Banner */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6 p-4 bg-zinc-50 rounded-xl border">
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">Total Outstanding</p>
                <p className="text-xl font-black text-red-600 mt-0.5">
                  ₹{outstandingData.totals.totalOutstanding.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">0–30 Days</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">₹{outstandingData.totals.total0_30.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">31–60 Days</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">₹{outstandingData.totals.total31_60.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">61–90 Days</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">₹{outstandingData.totals.total61_90.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">90+ Days</p>
                <p className="text-lg font-black text-red-700 mt-0.5">₹{outstandingData.totals.total90Plus.toFixed(2)}</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Customer</th>
                    <th className="p-3">GSTIN</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3 text-right font-black text-red-600">Total Dues (₹)</th>
                    <th className="p-3 text-right">0–30 D</th>
                    <th className="p-3 text-right">31–60 D</th>
                    <th className="p-3 text-right">61–90 D</th>
                    <th className="p-3 text-right text-red-700">90+ D</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {outstandingData.customerSummaries.map((c, idx) => (
                    <tr key={idx} className="hover:bg-zinc-50">
                      <td className="p-3 font-bold text-zinc-900">{c.customerName}</td>
                      <td className="p-3 font-mono text-xs text-zinc-500">{c.customerGstin}</td>
                      <td className="p-3 text-xs">{c.phone}</td>
                      <td className="p-3 text-right font-mono font-black text-red-600">
                        {c.totalOutstanding.toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-mono">{c.bucket0_30.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">{c.bucket31_60.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">{c.bucket61_90.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-bold text-red-700">{c.bucket90Plus.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

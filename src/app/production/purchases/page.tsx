import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import { listPurchaseReceipts } from '@/server/services/purchaseService';
import Link from 'next/link';
import { createPurchaseReceiptAction } from '@/app/actions/purchase';

export default async function PurchasesPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const canRecord = user.role === 'ADMIN' || user.role === 'PRODUCTION_SUPERVISOR';
  const canRead = ['ADMIN', 'PRODUCTION_SUPERVISOR', 'ACCOUNTANT_AUDITOR', 'OWNER'].includes(user.role);

  if (!canRead) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold text-red-600">Access Denied</h1>
        <p className="mt-2 text-zinc-600">You do not have permission to view purchase receipts.</p>
        <Link href="/dashboard" className="mt-4 inline-block text-blue-600 hover:underline">
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const suppliers = await prisma.supplier.findMany({ orderBy: { name: 'asc' } });
  const rawMaterials = await prisma.rawMaterial.findMany({ orderBy: { name: 'asc' } });
  const packagingMaterials = await prisma.packagingMaterial.findMany({ orderBy: { name: 'asc' } });
  const receipts = await listPurchaseReceipts(user);

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-5xl mx-auto">
        {/* Navigation & Header */}
        <div className="flex items-center justify-between border-b pb-4 mb-6">
          <div>
            <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight">Purchase Receipts</h1>
            <p className="text-sm text-zinc-500 mt-1">Record and inspect goods received from suppliers</p>
          </div>
          <div className="flex gap-3">
            <Link
              href="/production"
              className="px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
            >
              Floor Overview
            </Link>
            <Link
              href="/dashboard"
              className="px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
            >
              Dashboard
            </Link>
          </div>
        </div>

        {/* Purchase Entry Form (Supervisor & Admin) */}
        {canRecord && (
          <div className="bg-white border rounded-xl p-6 shadow-sm mb-8">
            <h2 className="text-xl font-bold text-zinc-800 mb-4">Record New Goods Receipt</h2>
            <form action={createPurchaseReceiptAction} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-600 uppercase mb-1">Supplier</label>
                <select
                  name="supplierId"
                  required
                  className="w-full h-12 px-3 border rounded-lg bg-zinc-50 focus:bg-white text-base"
                >
                  <option value="">Select Supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.state})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 uppercase mb-1">Item Category</label>
                <select
                  name="itemType"
                  required
                  defaultValue="RAW"
                  className="w-full h-12 px-3 border rounded-lg bg-zinc-50 focus:bg-white text-base"
                >
                  <option value="RAW">Raw Material (Flour, Oil, Spices)</option>
                  <option value="PACKAGING">Packaging (Pouches, Cartons)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-600 uppercase mb-1">Material / Item</label>
                <select
                  name="itemId"
                  required
                  className="w-full h-12 px-3 border rounded-lg bg-zinc-50 focus:bg-white text-base"
                >
                  <option value="">Select Item...</option>
                  <optgroup label="Raw Materials">
                    {rawMaterials.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.baseUnit})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Packaging Materials">
                    {packagingMaterials.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.baseUnit})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 uppercase mb-1">Quantity Received</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  name="quantity"
                  required
                  placeholder="e.g. 60.000"
                  className="w-full h-12 px-3 border rounded-lg bg-zinc-50 focus:bg-white text-base"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 uppercase mb-1">Unit Rate (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.00"
                  name="unitRate"
                  required
                  placeholder="e.g. 45.00"
                  className="w-full h-12 px-3 border rounded-lg bg-zinc-50 focus:bg-white text-base"
                />
              </div>

              <div className="md:col-span-2 mt-2">
                <button
                  type="submit"
                  className="w-full h-14 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg rounded-xl shadow transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  Confirm & Post Goods Receipt
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Existing Receipts Register */}
        <div className="bg-white border rounded-xl p-6 shadow-sm">
          <h2 className="text-xl font-bold text-zinc-800 mb-4">Receipt History</h2>
          {receipts.length === 0 ? (
            <p className="text-zinc-500 text-sm">No purchase receipts recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Receipt #</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Supplier</th>
                    <th className="p-3">Items</th>
                    <th className="p-3 text-right">Taxable (₹)</th>
                    <th className="p-3 text-right">Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {receipts.map((r: any) => (
                    <tr key={r.id} className="hover:bg-zinc-50">
                      <td className="p-3 font-semibold">{r.receiptNumber}</td>
                      <td className="p-3">{new Date(r.receiptDate).toLocaleDateString()}</td>
                      <td className="p-3">{r.supplier.name}</td>
                      <td className="p-3">
                        {r.lines.map((l: any, i: number) => (
                          <div key={i}>
                            {l.rawMaterial?.name || l.packagingMaterial?.name}: {Number(l.quantity)}{' '}
                            @ ₹{Number(l.unitRate)}
                          </div>
                        ))}
                      </td>
                      <td className="p-3 text-right">₹{Number(r.totalTaxable).toFixed(2)}</td>
                      <td className="p-3 text-right font-bold text-emerald-700">₹{Number(r.totalAmount).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

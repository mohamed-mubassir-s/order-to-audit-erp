import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import { getStockSummary } from '@/server/services/inventoryService';
import Link from 'next/link';

export default async function StockSummaryPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const summary = await getStockSummary(user);

  const renderTable = (title: string, items: typeof summary.rawMaterials) => (
    <div className="bg-white border rounded-2xl p-6 shadow-sm mb-8">
      <h2 className="text-xl font-bold text-zinc-900 mb-4">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
              <th className="p-3">Item Name</th>
              <th className="p-3">Code / SKU</th>
              <th className="p-3 text-right">Inward Total</th>
              <th className="p-3 text-right">Outward Total</th>
              <th className="p-3 text-right">Closing Balance</th>
              <th className="p-3 text-center">Unit</th>
              <th className="p-3 text-center">Ledger</th>
            </tr>
          </thead>
          <tbody className="divide-y text-zinc-800">
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-zinc-50">
                <td className="p-3 font-bold text-zinc-900">{item.name}</td>
                <td className="p-3 font-mono text-zinc-500 text-xs">{item.codeOrSku}</td>
                <td className="p-3 text-right font-mono text-emerald-700">+{Number(item.inwardTotal)}</td>
                <td className="p-3 text-right font-mono text-red-700">-{Number(item.outwardTotal)}</td>
                <td className="p-3 text-right font-mono font-black text-lg text-zinc-900">
                  {Number(item.closingBalance)}
                </td>
                <td className="p-3 text-center text-xs font-semibold text-zinc-500">{item.baseUnit}</td>
                <td className="p-3 text-center">
                  <Link
                    href={`/production/stock-ledger?itemId=${item.id}&itemType=${item.itemType}`}
                    className="px-2.5 py-1 bg-purple-50 text-purple-700 hover:bg-purple-100 rounded-lg text-xs font-semibold transition"
                  >
                    View Ledger →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b pb-4 mb-6">
          <div>
            <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight">Warehouse Stock Summary</h1>
            <p className="text-sm text-zinc-500 mt-1">Live inventory aggregated directly from the append-only ledger</p>
          </div>
          <Link
            href="/production"
            className="px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
          >
            ← Floor Console
          </Link>
        </div>

        {renderTable('Raw Materials', summary.rawMaterials)}
        {renderTable('Packaging Materials', summary.packagingMaterials)}
        {renderTable('Finished Goods (Snacks)', summary.finishedGoods)}
      </div>
    </div>
  );
}

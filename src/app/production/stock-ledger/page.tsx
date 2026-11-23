import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import { getItemLedgerStatement } from '@/server/services/inventoryService';
import Link from 'next/link';
import { ItemType } from '@prisma/client';

export default async function StockLedgerPage({
  searchParams,
}: {
  searchParams?: Promise<{ itemId?: string; itemType?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const canAccess = ['ADMIN', 'PRODUCTION_SUPERVISOR', 'ACCOUNTANT_AUDITOR', 'OWNER'].includes(user.role);
  if (!canAccess) redirect('/dashboard');

  const params = await searchParams;

  // Fetch available items for selector
  const rawList = await prisma.rawMaterial.findMany({ orderBy: { name: 'asc' } });
  const pkgList = await prisma.packagingMaterial.findMany({ orderBy: { name: 'asc' } });
  const finishedList = await prisma.productPackSize.findMany({
    orderBy: { sku: 'asc' },
    include: { product: true },
  });

  const defaultItem = rawList[0];
  const selectedItemId = params?.itemId || defaultItem?.id;
  const selectedItemType = (params?.itemType || 'RAW') as ItemType;

  let selectedItemName = '';
  if (selectedItemType === 'RAW') {
    selectedItemName = rawList.find((r) => r.id === selectedItemId)?.name || 'Flour';
  } else if (selectedItemType === 'PACKAGING') {
    selectedItemName = pkgList.find((p) => p.id === selectedItemId)?.name || 'Packaging';
  } else {
    const f = finishedList.find((p) => p.id === selectedItemId);
    selectedItemName = f ? `${f.product.name} ${f.sku}` : 'Finished Good';
  }

  let ledgerEntries: any[] = [];
  if (selectedItemId) {
    try {
      ledgerEntries = await getItemLedgerStatement(selectedItemId, selectedItemType, user);
    } catch {
      ledgerEntries = [];
    }
  }

  const getSourceLink = (docType: string, docId: string) => {
    switch (docType) {
      case 'PRODUCTION_RUN':
        return (
          <Link
            href={`/production/runs/${docId}/variances`}
            className="text-blue-600 hover:underline font-mono text-xs"
          >
            Run #{docId.slice(-6)} →
          </Link>
        );
      case 'PURCHASE':
        return (
          <Link href="/production/purchases" className="text-emerald-600 hover:underline font-mono text-xs">
            Purchase ({docId.slice(-6)}) →
          </Link>
        );
      default:
        return <span className="font-mono text-zinc-500 text-xs">{docType}: {docId.slice(-6)}</span>;
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between border-b pb-4 mb-6 gap-3">
          <div>
            <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight">Append-Only Stock Ledger</h1>
            <p className="text-sm text-zinc-500 mt-1">
              Audit click-through statement with cumulative running balances
            </p>
          </div>
          <Link
            href="/production"
            className="self-start md:self-auto px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
          >
            ← Floor Console
          </Link>
        </div>

        {/* Item Selector */}
        <div className="bg-white border rounded-2xl p-6 shadow-sm mb-8">
          <form method="GET" action="/production/stock-ledger" className="flex flex-col md:flex-row gap-4 items-end">
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-zinc-600 uppercase mb-2">
                Select Item to Inspect Ledger
              </label>
              <select
                name="itemId"
                defaultValue={selectedItemId}
                className="w-full h-12 px-3 border rounded-xl bg-zinc-50 text-base font-medium"
              >
                <optgroup label="Raw Materials">
                  {rawList.map((r) => (
                    <option key={r.id} value={r.id}>
                      [RAW] {r.name} ({r.code})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Packaging Materials">
                  {pkgList.map((p) => (
                    <option key={p.id} value={p.id}>
                      [PKG] {p.name} ({p.code})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Finished Goods">
                  {finishedList.map((f) => (
                    <option key={f.id} value={f.id}>
                      [FINISHED] {f.product.name} ({f.sku})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div className="w-full md:w-48">
              <label className="block text-xs font-semibold text-zinc-600 uppercase mb-2">Item Category</label>
              <select
                name="itemType"
                defaultValue={selectedItemType}
                className="w-full h-12 px-3 border rounded-xl bg-zinc-50 text-base font-medium"
              >
                <option value="RAW">RAW</option>
                <option value="PACKAGING">PACKAGING</option>
                <option value="FINISHED">FINISHED</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full md:w-36 h-12 bg-zinc-800 hover:bg-zinc-900 text-white font-bold rounded-xl text-sm transition cursor-pointer"
            >
              Load Ledger
            </button>
          </form>
        </div>

        {/* Ledger Statement Table */}
        <div className="bg-white border rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4 pb-2 border-b">
            <div>
              <h2 className="text-xl font-bold text-zinc-900">{selectedItemName}</h2>
              <p className="text-xs text-zinc-500 mt-0.5">Category: {selectedItemType}</p>
            </div>
            <div className="text-right">
              <span className="text-xs font-semibold text-zinc-500 uppercase block">Total Transactions</span>
              <span className="font-mono font-bold text-zinc-900">{ledgerEntries.length}</span>
            </div>
          </div>

          {ledgerEntries.length === 0 ? (
            <p className="text-zinc-500 text-sm py-4">No ledger transactions recorded for this item.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Timestamp</th>
                    <th className="p-3">Movement Type</th>
                    <th className="p-3">Source Ref</th>
                    <th className="p-3 text-right">In / Out</th>
                    <th className="p-3 text-right">Unit Rate (₹)</th>
                    <th className="p-3 text-right">Total Value (₹)</th>
                    <th className="p-3 text-right">Running Balance</th>
                    <th className="p-3">Audited Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {ledgerEntries.map((row: any) => {
                    const isPositive = Number(row.signedQuantity) > 0;
                    return (
                      <tr key={row.id.toString()} className="hover:bg-zinc-50">
                        <td className="p-3 text-xs text-zinc-500 whitespace-nowrap">
                          {new Date(row.timestamp).toLocaleString()}
                        </td>
                        <td className="p-3 font-semibold text-xs">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              isPositive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {row.movementType}
                          </span>
                        </td>
                        <td className="p-3">{getSourceLink(row.sourceDocType, row.sourceDocId)}</td>
                        <td
                          className={`p-3 text-right font-mono font-bold ${
                            isPositive ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isPositive ? `+${Number(row.signedQuantity)}` : Number(row.signedQuantity)} {row.baseUnit}
                        </td>
                        <td className="p-3 text-right font-mono">₹{Number(row.unitCost).toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">₹{Math.abs(Number(row.totalValue)).toFixed(2)}</td>
                        <td className="p-3 text-right font-mono font-black text-zinc-900 bg-zinc-50">
                          {Number(row.runningBalance)} {row.baseUnit}
                        </td>
                        <td className="p-3 text-xs text-zinc-600 max-w-xs truncate" title={row.reason}>
                          {row.reason}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

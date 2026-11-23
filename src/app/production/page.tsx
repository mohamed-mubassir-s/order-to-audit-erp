import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import Link from 'next/link';

export default async function ProductionHubPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const canAccess = ['ADMIN', 'PRODUCTION_SUPERVISOR', 'ACCOUNTANT_AUDITOR', 'OWNER'].includes(user.role);
  if (!canAccess) {
    redirect('/dashboard');
  }

  const isSupervisorOrAdmin = user.role === 'ADMIN' || user.role === 'PRODUCTION_SUPERVISOR';

  // Fetch recent production runs
  const runs = await prisma.productionRun.findMany({
    orderBy: { startedAt: 'desc' },
    take: 10,
    include: {
      product: true,
      packSize: true,
    },
  });

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between border-b pb-6 mb-8 gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold text-zinc-900 tracking-tight">
              Production Floor Console
            </h1>
            <p className="text-base text-zinc-500 mt-1">
              Logged in as <span className="font-semibold text-zinc-800">{user.name}</span> ({user.role})
            </p>
          </div>
          <Link
            href="/dashboard"
            className="self-start md:self-auto px-5 py-2.5 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-xl text-sm font-semibold transition"
          >
            ← Main Dashboard
          </Link>
        </div>

        {/* Tablet-Friendly Large Action Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
          {isSupervisorOrAdmin && (
            <>
              <Link
                href="/production/purchases"
                className="p-6 bg-white border border-zinc-200 rounded-2xl shadow-sm hover:shadow-md hover:border-emerald-500 transition flex flex-col justify-between group h-44"
              >
                <div>
                  <div className="text-2xl mb-2">📦</div>
                  <h3 className="text-xl font-bold text-zinc-900 group-hover:text-emerald-600 transition">
                    Goods Receipt
                  </h3>
                  <p className="text-sm text-zinc-500 mt-1">Record inward raw materials or packaging from suppliers</p>
                </div>
                <span className="text-xs font-semibold text-emerald-600 tracking-wide uppercase">Open Form →</span>
              </Link>

              <Link
                href="/production/start-run"
                className="p-6 bg-white border border-zinc-200 rounded-2xl shadow-sm hover:shadow-md hover:border-blue-500 transition flex flex-col justify-between group h-44"
              >
                <div>
                  <div className="text-2xl mb-2">⚡</div>
                  <h3 className="text-xl font-bold text-zinc-900 group-hover:text-blue-600 transition">
                    Start Production Run
                  </h3>
                  <p className="text-sm text-zinc-500 mt-1">Issue ingredients against recipe BOM to initiate batch</p>
                </div>
                <span className="text-xs font-semibold text-blue-600 tracking-wide uppercase">Initiate Run →</span>
              </Link>

              <Link
                href="/production/complete-run"
                className="p-6 bg-white border border-zinc-200 rounded-2xl shadow-sm hover:shadow-md hover:border-amber-500 transition flex flex-col justify-between group h-44"
              >
                <div>
                  <div className="text-2xl mb-2">✅</div>
                  <h3 className="text-xl font-bold text-zinc-900 group-hover:text-amber-600 transition">
                    Complete Run
                  </h3>
                  <p className="text-sm text-zinc-500 mt-1">Post good packets, packaging scrap & stock completion</p>
                </div>
                <span className="text-xs font-semibold text-amber-600 tracking-wide uppercase">Post Output →</span>
              </Link>
            </>
          )}

          <Link
            href="/production/stock-summary"
            className="p-6 bg-white border border-zinc-200 rounded-2xl shadow-sm hover:shadow-md hover:border-indigo-500 transition flex flex-col justify-between group h-44"
          >
            <div>
              <div className="text-2xl mb-2">📊</div>
              <h3 className="text-xl font-bold text-zinc-900 group-hover:text-indigo-600 transition">
                Stock Summary
              </h3>
              <p className="text-sm text-zinc-500 mt-1">Live balances across raw, packaging & finished snacks</p>
            </div>
            <span className="text-xs font-semibold text-indigo-600 tracking-wide uppercase">View Balances →</span>
          </Link>

          <Link
            href="/production/stock-ledger"
            className="p-6 bg-white border border-zinc-200 rounded-2xl shadow-sm hover:shadow-md hover:border-purple-500 transition flex flex-col justify-between group h-44"
          >
            <div>
              <div className="text-2xl mb-2">📜</div>
              <h3 className="text-xl font-bold text-zinc-900 group-hover:text-purple-600 transition">
                Stock Ledger
              </h3>
              <p className="text-sm text-zinc-500 mt-1">Append-only chronological audit log with running balance</p>
            </div>
            <span className="text-xs font-semibold text-purple-600 tracking-wide uppercase">Audit Ledger →</span>
          </Link>
        </div>

        {/* Production Runs Register */}
        <div className="bg-white border rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-zinc-900">Recent Batch Runs</h2>
          </div>

          {runs.length === 0 ? (
            <p className="text-zinc-500 text-sm py-4">No production runs initiated yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                    <th className="p-3">Run #</th>
                    <th className="p-3">Product</th>
                    <th className="p-3">Started</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Output (pkts)</th>
                    <th className="p-3 text-right">Cost / Pkt</th>
                    <th className="p-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-zinc-800">
                  {runs.map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-50">
                      <td className="p-3 font-semibold">{r.runNumber}</td>
                      <td className="p-3">
                        {r.product.name} ({r.packSize.sku})
                      </td>
                      <td className="p-3 text-zinc-500">{new Date(r.startedAt).toLocaleString()}</td>
                      <td className="p-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            r.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono font-medium">
                        {Number(r.actualOutputPackets)} / {Number(r.expectedOutputPackets)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-zinc-900">
                        {r.status === 'COMPLETED' ? `₹${Number(r.costPerPacket).toFixed(2)}` : '—'}
                      </td>
                      <td className="p-3 text-center">
                        <Link
                          href={`/production/runs/${r.id}/variances`}
                          className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold rounded-lg text-xs transition"
                        >
                          Variances & Costing →
                        </Link>
                      </td>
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

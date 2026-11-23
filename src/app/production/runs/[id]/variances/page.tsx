import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import Link from 'next/link';
import { recordRunOverheadAction } from '@/app/actions/production';

export default async function RunVariancesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { id } = await params;

  const run = await prisma.productionRun.findUniqueOrThrow({
    where: { id },
    include: {
      product: true,
      packSize: true,
      issueLines: { include: { rawMaterial: true } },
      packagingLines: { include: { packagingMaterial: true } },
      wastageLines: { include: { packagingMaterial: true } },
      overheads: { include: { user: true }, orderBy: { recordedAt: 'asc' } },
      variances: { orderBy: { createdAt: 'asc' } },
    },
  });

  const canRecordOverhead = user.role === 'ADMIN' || user.role === 'PRODUCTION_SUPERVISOR';

  // Severity styling helper with TEXT as well as COLOUR
  const getSeverityBadge = (severity: string, isFlagged: boolean) => {
    switch (severity) {
      case 'CRITICAL':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-red-100 text-red-900 border border-red-300">
            <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse"></span>
            CRITICAL ({isFlagged ? 'FLAGGED' : 'PASS'})
          </span>
        );
      case 'WARNING':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
            WARNING ({isFlagged ? 'FLAGGED' : 'PASS'})
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            NORMAL (WITHIN TOLERANCE)
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-5xl mx-auto">
        {/* Navigation & Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between border-b pb-4 mb-6 gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight">Batch Analysis: {run.runNumber}</h1>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  run.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {run.status}
              </span>
            </div>
            <p className="text-sm text-zinc-500 mt-1">
              Product: <span className="font-semibold text-zinc-800">{run.product.name}</span> ({run.packSize.sku}) —
              Standard Tolerance: 3.00%
            </p>
          </div>
          <Link
            href="/production"
            className="self-start md:self-auto px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
          >
            ← Floor Console
          </Link>
        </div>

        {/* Costing & Output Summary Card */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white border rounded-xl p-4 shadow-sm">
            <p className="text-xs font-semibold text-zinc-500 uppercase">Good Packets</p>
            <p className="text-2xl font-black text-zinc-900 mt-1">{Number(run.actualOutputPackets)}</p>
            <p className="text-xs text-zinc-400">Planned: {Number(run.expectedOutputPackets)} pkts</p>
          </div>
          <div className="bg-white border rounded-xl p-4 shadow-sm">
            <p className="text-xs font-semibold text-zinc-500 uppercase">Material Cost</p>
            <p className="text-2xl font-black text-zinc-900 mt-1">
              ₹{(Number(run.rawMaterialTotalCost) + Number(run.packagingTotalCost)).toFixed(2)}
            </p>
            <p className="text-xs text-zinc-400">
              Raw: ₹{Number(run.rawMaterialTotalCost).toFixed(0)} | Pkg: ₹{Number(run.packagingTotalCost).toFixed(0)}
            </p>
          </div>
          <div className="bg-white border rounded-xl p-4 shadow-sm">
            <p className="text-xs font-semibold text-zinc-500 uppercase">Direct Overheads</p>
            <p className="text-2xl font-black text-indigo-700 mt-1">₹{Number(run.directOverheadTotalCost).toFixed(2)}</p>
            <p className="text-xs text-zinc-400">Labour, power, gas</p>
          </div>
          <div className="bg-white border-2 border-emerald-400 rounded-xl p-4 shadow-sm bg-emerald-50/40">
            <p className="text-xs font-bold text-emerald-900 uppercase">Cost Per Packet</p>
            <p className="text-3xl font-black text-emerald-700 mt-1">₹{Number(run.costPerPacket).toFixed(2)}</p>
            <p className="text-xs text-emerald-800 font-medium">
              Selling: ₹{Number(run.packSize.sellingPrice).toFixed(2)} (Margin: ₹
              {(Number(run.packSize.sellingPrice) - Number(run.costPerPacket)).toFixed(2)})
            </p>
          </div>
        </div>

        {/* Variances Table (Severity as Text and Colour) */}
        <div className="bg-white border rounded-2xl p-6 shadow-sm mb-8">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-bold text-zinc-900">Planned vs Actual Variance Engine</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Lines exceeding ±3.00% are flagged with warning or critical audit severity.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b bg-zinc-100 text-zinc-600 uppercase text-xs">
                  <th className="p-3">Category</th>
                  <th className="p-3">Item / Metric</th>
                  <th className="p-3 text-right">Planned Std</th>
                  <th className="p-3 text-right">Actual</th>
                  <th className="p-3 text-right">Variance %</th>
                  <th className="p-3 text-center">Severity & Status</th>
                </tr>
              </thead>
              <tbody className="divide-y text-zinc-800">
                {run.variances.map((v) => (
                  <tr key={v.id} className={`hover:bg-zinc-50 ${v.isFlagged ? 'bg-amber-50/20' : ''}`}>
                    <td className="p-3 font-semibold text-xs text-zinc-500 uppercase">{v.metricType}</td>
                    <td className="p-3 font-bold text-zinc-900">
                      {v.metricType === 'YIELD'
                        ? 'Finished Goods Yield'
                        : run.issueLines.find((il) => il.rawMaterialId === v.itemId)?.rawMaterial.name ||
                          run.packagingLines.find((pl) => pl.packagingMaterialId === v.itemId)?.packagingMaterial.name ||
                          'Material'}
                    </td>
                    <td className="p-3 text-right font-mono font-medium">{Number(v.plannedQuantity)}</td>
                    <td className="p-3 text-right font-mono font-bold">{Number(v.actualQuantity)}</td>
                    <td
                      className={`p-3 text-right font-mono font-black ${
                        v.isFlagged ? (v.severity === 'CRITICAL' ? 'text-red-600' : 'text-amber-600') : 'text-zinc-600'
                      }`}
                    >
                      {Number(v.variancePercent) > 0 ? `+${Number(v.variancePercent)}%` : `${Number(v.variancePercent)}%`}
                    </td>
                    <td className="p-3 text-center">{getSeverityBadge(v.severity, v.isFlagged)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Step 8: Direct Overheads Entry */}
        <div className="bg-white border rounded-2xl p-6 shadow-sm mb-8">
          <h2 className="text-xl font-bold text-zinc-900 mb-1">Direct Production Overheads</h2>
          <p className="text-xs text-zinc-500 mb-4">
            Record direct labour wages and power/gas consumption for this batch run.
          </p>

          {/* Existing Overheads */}
          {run.overheads.length > 0 && (
            <div className="mb-6 divide-y border rounded-xl overflow-hidden">
              {run.overheads.map((o) => (
                <div key={o.id} className="p-3 flex items-center justify-between bg-zinc-50 text-sm">
                  <div>
                    <span className="font-bold text-zinc-800">{o.overheadType}</span>
                    {o.notes && <span className="text-xs text-zinc-500 ml-2">({o.notes})</span>}
                  </div>
                  <div className="font-mono font-bold text-zinc-900">₹{Number(o.amount).toFixed(2)}</div>
                </div>
              ))}
            </div>
          )}

          {canRecordOverhead && (
            <form action={recordRunOverheadAction} className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
              <input type="hidden" name="productionRunId" value={run.id} />
              <div>
                <select name="overheadType" required className="w-full h-12 px-3 border rounded-xl bg-zinc-50 text-sm">
                  <option value="LABOUR">LABOUR (Wages)</option>
                  <option value="POWER_GAS">POWER_GAS (LPG / Elec)</option>
                  <option value="MAINTENANCE">MAINTENANCE</option>
                  <option value="OTHER">OTHER</option>
                </select>
              </div>
              <div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  name="amount"
                  required
                  placeholder="Amount (₹)"
                  className="w-full h-12 px-3 border rounded-xl bg-zinc-50 text-sm"
                />
              </div>
              <div>
                <input
                  type="text"
                  name="notes"
                  placeholder="Notes / worker count"
                  className="w-full h-12 px-3 border rounded-xl bg-zinc-50 text-sm"
                />
              </div>
              <div>
                <button
                  type="submit"
                  className="w-full h-12 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm transition cursor-pointer"
                >
                  + Add Overhead
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import Link from 'next/link';
import { completeRunAction } from '@/app/actions/production';

export default async function CompleteRunPage({
  searchParams,
}: {
  searchParams?: Promise<{ runId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user || (user.role !== 'ADMIN' && user.role !== 'PRODUCTION_SUPERVISOR')) {
    redirect('/production');
  }

  const params = await searchParams;
  const targetRunId = params?.runId;

  // Fetch in-progress production runs
  const activeRuns = await prisma.productionRun.findMany({
    where: { status: 'IN_PROGRESS' },
    orderBy: { startedAt: 'desc' },
    include: {
      product: true,
      packSize: true,
    },
  });

  const selectedRunId = targetRunId || activeRuns[0]?.id;

  let selectedRun = null;
  let packagingMaterials = await prisma.packagingMaterial.findMany({ orderBy: { name: 'asc' } });

  if (selectedRunId) {
    selectedRun = await prisma.productionRun.findUnique({
      where: { id: selectedRunId },
      include: {
        product: true,
        packSize: true,
        bomVersion: {
          include: {
            packagingLines: {
              include: { packagingMaterial: true },
            },
          },
        },
      },
    });
  }

  const packagingLines = selectedRun?.bomVersion?.packagingLines.filter(
    (pl) => pl.packSizeId === selectedRun?.packSizeId
  );

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between border-b pb-4 mb-6">
          <div>
            <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight">Stage 2: Complete Production Run</h1>
            <p className="text-sm text-zinc-500 mt-1">Record actual output packets, packaging consumed & damaged scrap</p>
          </div>
          <Link
            href="/production"
            className="px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
          >
            ← Back to Floor
          </Link>
        </div>

        {activeRuns.length === 0 ? (
          <div className="bg-white border rounded-2xl p-10 text-center shadow-sm">
            <h3 className="text-xl font-bold text-zinc-800 mb-2">No Runs In Progress</h3>
            <p className="text-sm text-zinc-500 mb-6">Start a new run first by issuing ingredients from the warehouse.</p>
            <Link
              href="/production/start-run"
              className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition"
            >
              Start New Run →
            </Link>
          </div>
        ) : (
          <div className="bg-white border rounded-2xl p-6 md:p-8 shadow-sm">
            <form action={completeRunAction}>
              {/* Select active run */}
              <div className="mb-6">
                <label className="block text-xs font-semibold text-zinc-600 uppercase mb-2">
                  Select Active Run to Complete
                </label>
                <select
                  name="productionRunId"
                  defaultValue={selectedRunId}
                  required
                  className="w-full h-14 px-4 border rounded-xl bg-zinc-50 font-bold text-lg text-zinc-900"
                >
                  {activeRuns.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.runNumber} — {r.product.name} ({r.packSize.sku}) — Started:{' '}
                      {new Date(r.startedAt).toLocaleTimeString()}
                    </option>
                  ))}
                </select>
              </div>

              {/* Output Yield */}
              <div className="p-5 border rounded-2xl bg-amber-50/60 border-amber-200 mb-6">
                <label className="block text-xs font-bold text-amber-900 uppercase mb-1">
                  Actual Good Output (Packets)
                </label>
                <p className="text-xs text-amber-700 mb-3">
                  Expected standard yield: {selectedRun ? Number(selectedRun.expectedOutputPackets) : 200} packets
                </p>
                <input
                  type="number"
                  step="1"
                  min="0"
                  name="actualOutputPackets"
                  defaultValue={selectedRun ? Number(selectedRun.expectedOutputPackets) : 188}
                  required
                  placeholder="e.g. 188"
                  className="w-full h-14 px-4 border-2 border-amber-300 rounded-xl bg-white font-mono font-bold text-2xl text-amber-950"
                />
              </div>

              {/* Packaging Consumed */}
              <h3 className="text-lg font-bold text-zinc-800 mb-3">Packaging Consumed (Good Packets)</h3>
              <div className="space-y-4 mb-6">
                {packagingLines?.map((pl) => (
                  <div
                    key={pl.id}
                    className="p-4 border rounded-xl bg-zinc-50 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <input type="hidden" name="packagingMaterialId" value={pl.packagingMaterialId} />
                    <div>
                      <h4 className="font-bold text-zinc-900">{pl.packagingMaterial.name}</h4>
                      <p className="text-xs text-zinc-500">
                        Standard BOM: {Number(pl.standardQuantityPerBatch)} {pl.unit}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-zinc-500">Actual Consumed:</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        name="packagingConsumedQuantity"
                        defaultValue={pl.packagingMaterial.code.includes('POUCH') ? 188 : 9}
                        required
                        className="w-32 h-12 px-3 border rounded-xl bg-white font-mono font-bold text-lg text-right"
                      />
                      <span className="text-sm font-semibold text-zinc-600 w-12">{pl.unit}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Scrap & Wastage */}
              <h3 className="text-lg font-bold text-zinc-800 mb-3">Defective Packaging Scrap / Wastage</h3>
              <p className="text-xs text-zinc-500 mb-3">
                Explicit scrap is absorbed into product cost. (Benchmark: 6 damaged pouches).
              </p>

              <div className="space-y-3 mb-8">
                {packagingLines?.map((pl) => (
                  <div
                    key={`scrap-${pl.id}`}
                    className="p-4 border rounded-xl bg-red-50/40 border-red-200 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <input type="hidden" name="scrapPackagingMaterialId" value={pl.packagingMaterialId} />
                    <div>
                      <h4 className="font-bold text-zinc-900">{pl.packagingMaterial.name}</h4>
                      <p className="text-xs text-zinc-500">Scrapped pieces during packing</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        step="1"
                        min="0"
                        name="scrapQuantity"
                        defaultValue={pl.packagingMaterial.code.includes('POUCH') ? 6 : 0}
                        className="w-24 h-12 px-3 border rounded-xl bg-white font-mono font-bold text-base text-right text-red-700"
                      />
                      <input
                        type="text"
                        name="scrapReason"
                        defaultValue={pl.packagingMaterial.code.includes('POUCH') ? 'Damaged pouches during packaging' : ''}
                        placeholder="Reason for scrap"
                        className="w-56 h-12 px-3 border rounded-xl bg-white text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="w-full h-16 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xl rounded-2xl shadow-md transition flex items-center justify-center gap-3 cursor-pointer"
              >
                ✅ Post Output & Complete Run
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

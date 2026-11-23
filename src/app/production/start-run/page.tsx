import { getCurrentUser } from '@/server/auth/currentUser';
import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import Link from 'next/link';
import { startRunAction } from '@/app/actions/production';

export default async function StartRunPage() {
  const user = await getCurrentUser();
  if (!user || (user.role !== 'ADMIN' && user.role !== 'PRODUCTION_SUPERVISOR')) {
    redirect('/production');
  }

  // Fetch product, pack sizes, active BOM and recipe lines
  const product = await prisma.product.findFirstOrThrow({
    where: { code: 'PRD-MUR' },
    include: {
      packSizes: true,
      boms: {
        include: {
          versions: {
            where: { isCurrent: true },
            include: {
              recipeLines: { include: { rawMaterial: true } },
              packagingLines: { include: { packagingMaterial: true } },
            },
          },
        },
      },
    },
  });

  const activeBom = product.boms[0]?.versions[0];
  const packSize = product.packSizes[0];

  return (
    <div className="min-h-screen bg-zinc-50 p-6 md:p-10 font-sans">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between border-b pb-4 mb-6">
          <div>
            <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight">Stage 1: Start Production Run</h1>
            <p className="text-sm text-zinc-500 mt-1">Issue ingredients from warehouse to shop floor against BOM</p>
          </div>
          <Link
            href="/production"
            className="px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-semibold transition"
          >
            ← Back to Floor
          </Link>
        </div>

        <div className="bg-white border rounded-2xl p-6 md:p-8 shadow-sm">
          <form action={startRunAction}>
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="packSizeId" value={packSize.id} />

            {/* Run Parameters */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-6 border-b mb-6">
              <div>
                <label className="block text-xs font-semibold text-zinc-500 uppercase mb-1">Product</label>
                <div className="p-3 bg-zinc-100 rounded-xl font-bold text-zinc-800">{product.name}</div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-500 uppercase mb-1">Pack Size</label>
                <div className="p-3 bg-zinc-100 rounded-xl font-bold text-zinc-800">
                  {packSize.sku} ({Number(packSize.packWeightGrams)}g)
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-500 uppercase mb-1">Batches</label>
                <input
                  type="number"
                  name="plannedBatches"
                  defaultValue="1"
                  min="1"
                  required
                  className="w-full h-12 px-3 border rounded-xl bg-zinc-50 font-bold text-lg text-zinc-800"
                />
              </div>
            </div>

            {/* Recipe Issues */}
            <h3 className="text-lg font-bold text-zinc-800 mb-3">Raw Material Issues (Stage 1)</h3>
            <p className="text-xs text-zinc-500 mb-4">
              Review standard recipe quantities and record actual ingredient weights issued to the dough mixer.
            </p>

            <div className="space-y-4 mb-8">
              {activeBom?.recipeLines.map((line) => (
                <div
                  key={line.id}
                  className="p-4 border rounded-xl bg-zinc-50 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <input type="hidden" name="rawMaterialId" value={line.rawMaterialId} />
                  <div>
                    <h4 className="font-bold text-zinc-900 text-base">{line.rawMaterial.name}</h4>
                    <p className="text-xs text-zinc-500">
                      Standard Recipe: {Number(line.standardQuantityPerBatch)} {line.unit} per batch
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-zinc-500">Actual Issue:</span>
                    <input
                      type="number"
                      step="0.001"
                      name="actualQuantity"
                      defaultValue={Number(line.standardQuantityPerBatch)}
                      required
                      className="w-32 h-12 px-3 border rounded-xl bg-white font-mono font-bold text-lg text-right"
                    />
                    <span className="text-sm font-semibold text-zinc-600 w-12">{line.unit}</span>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              className="w-full h-16 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xl rounded-2xl shadow-md transition flex items-center justify-center gap-3 cursor-pointer"
            >
              ⚡ Confirm Raw Issues & Start Run
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

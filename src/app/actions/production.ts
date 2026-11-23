'use server';

import { getCurrentUser } from '@/server/auth/currentUser';
import { startRun, completeRun, recordRunOverhead } from '@/server/services/productionService';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

export async function startRunAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const productId = formData.get('productId') as string;
  const packSizeId = formData.get('packSizeId') as string;
  const plannedBatches = formData.get('plannedBatches') as string;

  // Raw issues
  const rawMaterialIds = formData.getAll('rawMaterialId') as string[];
  const actualQuantities = formData.getAll('actualQuantity') as string[];

  const actualIssues = rawMaterialIds.map((id, idx) => ({
    rawMaterialId: id,
    actualQuantity: Number(actualQuantities[idx]),
  }));

  const run = await startRun(
    {
      productId,
      packSizeId,
      plannedBatches: Number(plannedBatches || 1),
      actualIssues,
    },
    user
  );

  revalidatePath('/production');
  redirect(`/production/complete-run?runId=${run.id}`);
}

export async function completeRunAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const productionRunId = formData.get('productionRunId') as string;
  const actualOutputPackets = formData.get('actualOutputPackets') as string;

  const pkgIds = formData.getAll('packagingMaterialId') as string[];
  const pkgQuantities = formData.getAll('packagingConsumedQuantity') as string[];

  const packagingConsumed = pkgIds.map((id, idx) => ({
    packagingMaterialId: id,
    actualQuantity: Number(pkgQuantities[idx]),
  }));

  const scrapPkgIds = formData.getAll('scrapPackagingMaterialId') as string[];
  const scrapQuantities = formData.getAll('scrapQuantity') as string[];
  const scrapReasons = formData.getAll('scrapReason') as string[];

  const packagingWastage = scrapPkgIds
    .map((id, idx) => ({
      packagingMaterialId: id,
      quantityScrapped: Number(scrapQuantities[idx] || 0),
      reason: scrapReasons[idx] || 'Defective scrap',
    }))
    .filter((w) => w.quantityScrapped > 0);

  await completeRun(
    {
      productionRunId,
      actualOutputPackets: Number(actualOutputPackets),
      packagingConsumed,
      packagingWastage,
    },
    user
  );

  revalidatePath('/production');
  revalidatePath(`/production/runs/${productionRunId}/variances`);
  redirect(`/production/runs/${productionRunId}/variances`);
}

export async function recordRunOverheadAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const productionRunId = formData.get('productionRunId') as string;
  const overheadType = formData.get('overheadType') as 'LABOUR' | 'POWER_GAS' | 'MAINTENANCE' | 'OTHER';
  const amount = formData.get('amount') as string;
  const notes = (formData.get('notes') as string) || undefined;

  await recordRunOverhead(
    {
      productionRunId,
      overheadType,
      amount: Number(amount),
      notes,
    },
    user
  );

  revalidatePath('/production');
  revalidatePath(`/production/runs/${productionRunId}/variances`);
  redirect(`/production/runs/${productionRunId}/variances`);
}

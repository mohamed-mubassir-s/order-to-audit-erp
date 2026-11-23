'use server';

import { getCurrentUser } from '@/server/auth/currentUser';
import { createPurchaseReceipt } from '@/server/services/purchaseService';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

export async function createPurchaseReceiptAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const supplierId = formData.get('supplierId') as string;
  const itemType = formData.get('itemType') as 'RAW' | 'PACKAGING';
  const itemId = formData.get('itemId') as string;
  const quantity = formData.get('quantity') as string;
  const unitRate = formData.get('unitRate') as string;
  const taxRate = (formData.get('taxRate') as string) || '0';

  if (!supplierId || !itemType || !itemId || !quantity || !unitRate) {
    throw new Error('All fields (Supplier, Item, Quantity, Unit Rate) are required.');
  }

  await createPurchaseReceipt(
    {
      supplierId,
      lines: [
        {
          itemType,
          itemId,
          quantity: Number(quantity),
          unitRate: Number(unitRate),
          taxRate: Number(taxRate),
        },
      ],
    },
    user
  );

  revalidatePath('/production/purchases');
  revalidatePath('/production');
  redirect('/production/purchases');
}

import { z } from 'zod';

export const purchaseReceiptLineSchema = z.object({
  itemType: z.enum(['RAW', 'PACKAGING']),
  itemId: z.string().uuid(),
  quantity: z.union([z.number().positive(), z.string()]),
  unitRate: z.union([z.number().nonnegative(), z.string()]),
  taxRate: z.union([z.number().nonnegative(), z.string()]).optional().default(0),
});

export const createPurchaseReceiptSchema = z.object({
  supplierId: z.string().uuid(),
  receiptDate: z.union([z.string(), z.date()]).optional(),
  receiptNumber: z.string().max(50).optional(),
  lines: z.array(purchaseReceiptLineSchema).min(1, 'At least one line item is required'),
});

export type CreatePurchaseReceiptInput = z.infer<typeof createPurchaseReceiptSchema>;

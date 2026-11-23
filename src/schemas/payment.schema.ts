import { z } from 'zod';

export const recordPaymentSchema = z.object({
  clientUuid: z.string().uuid(),
  invoiceId: z.string().uuid(),
  amount: z.union([z.number().positive(), z.string()]),
  paymentMethod: z.enum(['CASH', 'NEFT_RTGS', 'UPI', 'CHEQUE']),
  paymentDate: z.string().optional(),
  referenceNumber: z.string().max(100).optional(),
  notes: z.string().optional(),
});

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const createCreditNoteSchema = z.object({
  invoiceId: z.string().uuid(),
  reason: z.string().min(1, 'Reason for cancellation is required'),
  reverseStock: z.boolean().default(true),
  reasonForNoStockReversal: z.string().optional(),
});

export type CreateCreditNoteInput = z.infer<typeof createCreditNoteSchema>;

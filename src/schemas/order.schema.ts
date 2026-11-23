import { z } from 'zod';

export const orderLineInputSchema = z.object({
  packSizeId: z.string().uuid(),
  quantity: z.union([z.number().positive(), z.string()]),
});

export const createOrderSchema = z.object({
  clientUuid: z.string().uuid(),
  customerId: z.string().uuid(),
  lines: z.array(orderLineInputSchema).min(1, 'At least one line item is required'),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const editOrderLineSchema = z.object({
  id: z.string().uuid().optional(),
  packSizeId: z.string().uuid(),
  quantity: z.union([z.number().positive(), z.string()]),
  unitPrice: z.union([z.number().nonnegative(), z.string()]).optional(),
});

export const editOrderSchema = z.object({
  orderId: z.string().uuid(),
  lines: z.array(editOrderLineSchema).min(1, 'At least one line item is required'),
});

export type EditOrderInput = z.infer<typeof editOrderSchema>;

export const rejectOrderSchema = z.object({
  orderId: z.string().uuid(),
  rejectionReason: z.string().min(1, 'Rejection reason is required'),
});

export type RejectOrderInput = z.infer<typeof rejectOrderSchema>;

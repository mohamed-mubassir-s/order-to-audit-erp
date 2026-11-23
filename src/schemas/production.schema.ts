import { z } from 'zod';

export const startRunSchema = z.object({
  productId: z.string().uuid(),
  packSizeId: z.string().uuid(),
  plannedBatches: z.union([z.number().positive(), z.string()]).default(1),
  runNumber: z.string().max(50).optional(),
  actualIssues: z.array(
    z.object({
      rawMaterialId: z.string().uuid(),
      actualQuantity: z.union([z.number().nonnegative(), z.string()]),
    })
  ).min(1, 'At least one raw material issue is required'),
});

export type StartRunInput = z.infer<typeof startRunSchema>;

export const completeRunSchema = z.object({
  productionRunId: z.string().uuid(),
  actualOutputPackets: z.union([z.number().nonnegative(), z.string()]),
  packagingConsumed: z.array(
    z.object({
      packagingMaterialId: z.string().uuid(),
      actualQuantity: z.union([z.number().nonnegative(), z.string()]),
    })
  ).min(1, 'At least one packaging consumption item is required'),
  packagingWastage: z
    .array(
      z.object({
        packagingMaterialId: z.string().uuid(),
        quantityScrapped: z.union([z.number().nonnegative(), z.string()]),
        reason: z.string().min(1, 'Reason for wastage is required'),
      })
    )
    .optional(),
});

export type CompleteRunInput = z.infer<typeof completeRunSchema>;

export const recordOverheadSchema = z.object({
  productionRunId: z.string().uuid(),
  overheadType: z.enum(['LABOUR', 'POWER_GAS', 'MAINTENANCE', 'OTHER']),
  amount: z.union([z.number().positive(), z.string()]),
  notes: z.string().optional(),
});

export type RecordOverheadInput = z.infer<typeof recordOverheadSchema>;

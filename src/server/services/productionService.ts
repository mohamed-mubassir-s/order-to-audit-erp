import { Decimal } from 'decimal.js';
import {
  ItemType,
  OverheadType,
  PrismaClient,
  ProductionRun,
  ProductionRunOverhead,
  ProductionStatus,
  VarianceSeverity,
} from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { writeAuditLog } from '../audit/auditLog';
import { postMovement, getWeightedAverageCost, PrismaTransactionClient } from './ledgerService';
import { toDecimal, roundPaise, roundUnitRate } from '../../domain/money';
import { calculateVariance } from '../../domain/variance';
import {
  StartRunInput,
  startRunSchema,
  CompleteRunInput,
  completeRunSchema,
  RecordOverheadInput,
  recordOverheadSchema,
} from '../../schemas/production.schema';

export async function startRun(
  input: StartRunInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<ProductionRun> {
  // 1. Authorize: Role must have production:start
  await requirePermission(user, 'production:start');

  const validated = startRunSchema.parse(input);
  const plannedBatches = toDecimal(validated.plannedBatches);

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      // 2. Fetch product, pack size and active BOM version
      const packSize = await tx.productPackSize.findUniqueOrThrow({
        where: { id: validated.packSizeId },
      });

      const bom = await tx.bom.findFirstOrThrow({
        where: { productId: validated.productId },
        include: {
          versions: {
            where: { isCurrent: true },
            include: {
              recipeLines: {
                include: { rawMaterial: true },
              },
              packagingLines: {
                include: { packagingMaterial: true },
              },
            },
          },
        },
      });

      const activeVersion = bom.versions[0];
      if (!activeVersion) {
        throw new Error(`No active BOM version found for product ${validated.productId}`);
      }

      // Find packaging line for the specified pack size to get expected output
      const pkgLineForPack = activeVersion.packagingLines.find(
        (pl) => pl.packSizeId === validated.packSizeId
      );
      if (!pkgLineForPack) {
        throw new Error(
          `BOM version ${activeVersion.versionNumber} does not define packaging for pack size ${validated.packSizeId}`
        );
      }

      const expectedOutputPackets = toDecimal(pkgLineForPack.expectedPacketsPerBatch).times(plannedBatches);
      const runNumber =
        validated.runNumber || `RUN/${new Date().getFullYear()}/${Date.now().toString().slice(-6)}`;

      // 3. Process raw material issues against BOM recipe lines
      const actualIssuesMap = new Map<string, Decimal>();
      for (const issue of validated.actualIssues) {
        actualIssuesMap.set(issue.rawMaterialId, toDecimal(issue.actualQuantity));
      }

      let rawMaterialTotalCost = new Decimal(0);
      const issueLineData = [];

      for (const recipeLine of activeVersion.recipeLines) {
        const plannedQty = toDecimal(recipeLine.standardQuantityPerBatch).times(plannedBatches);
        const actualQty = actualIssuesMap.get(recipeLine.rawMaterialId) ?? plannedQty;

        // Obtain moving weighted-average cost from the ledger
        let unitCost = await getWeightedAverageCost(tx, recipeLine.rawMaterialId, 'RAW');
        if (unitCost.isZero()) {
          unitCost = toDecimal(recipeLine.rawMaterial.currentWeightedAvgCost);
        }

        const lineCost = roundPaise(actualQty.times(unitCost));
        rawMaterialTotalCost = rawMaterialTotalCost.plus(lineCost);

        const variance = calculateVariance({
          plannedQuantity: plannedQty,
          actualQuantity: actualQty,
          tolerancePercent: 3.0,
        });

        issueLineData.push({
          rawMaterialId: recipeLine.rawMaterialId,
          plannedQuantity: plannedQty,
          actualQuantity: actualQty,
          unitCost: roundUnitRate(unitCost),
          totalCost: lineCost,
          varianceQuantity: variance.varianceQuantity,
          variancePercent: variance.variancePercent,
          severity: variance.severity as VarianceSeverity,
          baseUnit: recipeLine.unit,
        });
      }

      // 4. Create ProductionRun record
      const run = await tx.productionRun.create({
        data: {
          runNumber,
          productId: validated.productId,
          packSizeId: validated.packSizeId,
          bomVersionId: activeVersion.id,
          plannedBatches,
          expectedOutputPackets,
          actualOutputPackets: new Decimal(0),
          status: 'IN_PROGRESS',
          rawMaterialTotalCost,
          packagingTotalCost: new Decimal(0),
          directOverheadTotalCost: new Decimal(0),
          totalRunCost: rawMaterialTotalCost,
          costPerPacket: new Decimal(0),
          createdBy: user.id,
          issueLines: {
            create: issueLineData.map((l) => ({
              rawMaterialId: l.rawMaterialId,
              plannedQuantity: l.plannedQuantity,
              actualQuantity: l.actualQuantity,
              unitCost: l.unitCost,
              totalCost: l.totalCost,
              varianceQuantity: l.varianceQuantity,
              variancePercent: l.variancePercent,
              severity: l.severity,
            })),
          },
        },
        include: {
          issueLines: true,
          product: true,
          packSize: true,
        },
      });

      // 5. Append PRODUCTION_ISSUE stock movements (validates stock under lock)
      for (const line of issueLineData) {
        await postMovement(tx, {
          itemType: 'RAW',
          itemId: line.rawMaterialId,
          signedQuantity: line.actualQuantity.negated(),
          baseUnit: line.baseUnit,
          movementType: 'PRODUCTION_ISSUE',
          sourceDocType: 'PRODUCTION_RUN',
          sourceDocId: run.id,
          unitCost: line.unitCost,
          userId: user.id,
          reason: `Raw material issue for production run ${run.runNumber}`,
        });
      }

      // 6. Write AuditLog entry
      await writeAuditLog(tx, {
        userId: user.id,
        action: 'PRODUCTION_RUN_START',
        entity: 'ProductionRun',
        entityId: run.id,
        afterState: {
          runNumber: run.runNumber,
          status: run.status,
          rawMaterialTotalCost: run.rawMaterialTotalCost.toString(),
        },
      });

      return run;
    },
    { maxWait: 10000, timeout: 25000 }
  );
}

export async function completeRun(
  input: CompleteRunInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<ProductionRun> {
  // 1. Authorize: Role must have production:complete
  await requirePermission(user, 'production:complete');

  const validated = completeRunSchema.parse(input);
  const actualOutputPackets = toDecimal(validated.actualOutputPackets);

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      // 2. Fetch production run and active BOM version
      const run = await tx.productionRun.findUniqueOrThrow({
        where: { id: validated.productionRunId },
        include: {
          issueLines: true,
          bomVersion: {
            include: {
              packagingLines: {
                where: { packSizeId: undefined },
                include: { packagingMaterial: true },
              },
            },
          },
        },
      });

      if (run.status !== 'IN_PROGRESS') {
        throw new Error(`Production run ${run.runNumber} cannot be completed from status '${run.status}'`);
      }

      const bomPackagingLines = await tx.bomPackagingLine.findMany({
        where: {
          bomVersionId: run.bomVersionId,
          packSizeId: run.packSizeId,
        },
        include: { packagingMaterial: true },
      });

      // 3. Process packaging consumption
      const packagingConsumedMap = new Map<string, Decimal>();
      for (const pc of validated.packagingConsumed) {
        packagingConsumedMap.set(pc.packagingMaterialId, toDecimal(pc.actualQuantity));
      }

      const packagingWastageMap = new Map<string, Decimal>();
      for (const pw of validated.packagingWastage ?? []) {
        const existing = packagingWastageMap.get(pw.packagingMaterialId) ?? new Decimal(0);
        packagingWastageMap.set(pw.packagingMaterialId, existing.plus(toDecimal(pw.quantityScrapped)));
      }

      let packagingTotalCost = new Decimal(0);
      const packagingLinesToInsert = [];
      const wastageLinesToInsert = [];
      const storedVariancesToInsert = [];

      // Loop over BOM packaging requirements
      for (const pl of bomPackagingLines) {
        const plannedQty = toDecimal(pl.standardQuantityPerBatch).times(toDecimal(run.plannedBatches));
        const actualConsumedQty = packagingConsumedMap.get(pl.packagingMaterialId) ?? plannedQty;
        const scrappedQty = packagingWastageMap.get(pl.packagingMaterialId) ?? new Decimal(0);

        // Benchmark Rule: Total packaging removed from warehouse is consumed + scrapped
        const totalActualPackaging = actualConsumedQty.plus(scrappedQty);

        let unitCost = await getWeightedAverageCost(tx, pl.packagingMaterialId, 'PACKAGING');
        if (unitCost.isZero()) {
          unitCost = toDecimal(pl.packagingMaterial.currentWeightedAvgCost);
        }

        const consumedCost = roundPaise(actualConsumedQty.times(unitCost));
        packagingTotalCost = packagingTotalCost.plus(consumedCost);

        const variance = calculateVariance({
          plannedQuantity: plannedQty,
          actualQuantity: totalActualPackaging,
          tolerancePercent: 3.0,
        });

        packagingLinesToInsert.push({
          packagingMaterialId: pl.packagingMaterialId,
          plannedQuantity: plannedQty,
          actualQuantity: actualConsumedQty,
          unitCost: roundUnitRate(unitCost),
          totalCost: consumedCost,
          varianceQuantity: variance.varianceQuantity,
          variancePercent: variance.variancePercent,
          severity: variance.severity as VarianceSeverity,
        });

        storedVariancesToInsert.push({
          metricType: 'PACKAGING' as const,
          itemId: pl.packagingMaterialId,
          toleranceUsed: new Decimal(3.0),
          plannedQuantity: plannedQty,
          actualQuantity: totalActualPackaging,
          varianceQuantity: variance.varianceQuantity,
          variancePercent: variance.variancePercent,
          severity: variance.severity as VarianceSeverity,
          isFlagged: variance.isFlagged,
        });

        // Append PRODUCTION_CONSUMPTION ledger movement
        await postMovement(tx, {
          itemType: 'PACKAGING',
          itemId: pl.packagingMaterialId,
          signedQuantity: actualConsumedQty.negated(),
          baseUnit: pl.unit,
          movementType: 'PRODUCTION_CONSUMPTION',
          sourceDocType: 'PRODUCTION_RUN',
          sourceDocId: run.id,
          unitCost,
          userId: user.id,
          reason: `Packaging consumed for production run ${run.runNumber}`,
        });
      }

      // Process explicit scrap/wastage
      for (const pw of validated.packagingWastage ?? []) {
        const scrapQty = toDecimal(pw.quantityScrapped);
        if (scrapQty.isPositive()) {
          let unitCost = await getWeightedAverageCost(tx, pw.packagingMaterialId, 'PACKAGING');
          if (unitCost.isZero()) {
            const pkg = await tx.packagingMaterial.findUniqueOrThrow({
              where: { id: pw.packagingMaterialId },
            });
            unitCost = toDecimal(pkg.currentWeightedAvgCost);
          }

          const scrapCost = roundPaise(scrapQty.times(unitCost));
          packagingTotalCost = packagingTotalCost.plus(scrapCost);

          wastageLinesToInsert.push({
            packagingMaterialId: pw.packagingMaterialId,
            quantityScrapped: scrapQty,
            unitCost: roundUnitRate(unitCost),
            totalCost: scrapCost,
            reason: pw.reason,
          });

          // Append PRODUCTION_WASTAGE ledger movement
          await postMovement(tx, {
            itemType: 'PACKAGING',
            itemId: pw.packagingMaterialId,
            signedQuantity: scrapQty.negated(),
            baseUnit: 'PIECE',
            movementType: 'PRODUCTION_WASTAGE',
            sourceDocType: 'PRODUCTION_RUN',
            sourceDocId: run.id,
            unitCost,
            userId: user.id,
            reason: `Damaged packaging scrap for run ${run.runNumber}: ${pw.reason}`,
          });
        }
      }

      // 4. Output Finished Goods: Valued at materials + packaging only
      const rawCost = toDecimal(run.rawMaterialTotalCost);
      const directMaterialsCost = rawCost.plus(packagingTotalCost);
      const unitCostOutput = actualOutputPackets.isZero()
        ? new Decimal(0)
        : roundUnitRate(directMaterialsCost.dividedBy(actualOutputPackets));

      // Append PRODUCTION_OUTPUT ledger movement (+actualOutputPackets)
      await postMovement(tx, {
        itemType: 'FINISHED',
        itemId: run.packSizeId,
        signedQuantity: actualOutputPackets,
        baseUnit: 'PACKET',
        movementType: 'PRODUCTION_OUTPUT',
        sourceDocType: 'PRODUCTION_RUN',
        sourceDocId: run.id,
        unitCost: unitCostOutput,
        userId: user.id,
        reason: `Finished goods output from production run ${run.runNumber}`,
      });

      // 5. Calculate Yield Variance & Store Variance Snapshots
      const yieldVariance = calculateVariance({
        plannedQuantity: toDecimal(run.expectedOutputPackets),
        actualQuantity: actualOutputPackets,
        tolerancePercent: 3.0,
      });

      storedVariancesToInsert.push({
        metricType: 'YIELD' as const,
        itemId: run.packSizeId,
        toleranceUsed: new Decimal(3.0),
        plannedQuantity: toDecimal(run.expectedOutputPackets),
        actualQuantity: actualOutputPackets,
        varianceQuantity: yieldVariance.varianceQuantity,
        variancePercent: yieldVariance.variancePercent,
        severity: yieldVariance.severity as VarianceSeverity,
        isFlagged: yieldVariance.isFlagged,
      });

      // Also record raw material variances from stage 1 into stored variances
      for (const il of run.issueLines) {
        const isFlagged = il.severity !== 'NORMAL';
        storedVariancesToInsert.push({
          metricType: 'RAW_MATERIAL' as const,
          itemId: il.rawMaterialId,
          toleranceUsed: new Decimal(3.0),
          plannedQuantity: toDecimal(il.plannedQuantity),
          actualQuantity: toDecimal(il.actualQuantity),
          varianceQuantity: toDecimal(il.varianceQuantity),
          variancePercent: toDecimal(il.variancePercent),
          severity: il.severity,
          isFlagged,
        });
      }

      // Insert packaging lines, wastage lines, and stored variances
      if (packagingLinesToInsert.length > 0) {
        await tx.productionPackagingLine.createMany({
          data: packagingLinesToInsert.map((pl) => ({
            productionRunId: run.id,
            ...pl,
          })),
        });
      }

      if (wastageLinesToInsert.length > 0) {
        await tx.productionWastageLine.createMany({
          data: wastageLinesToInsert.map((wl) => ({
            productionRunId: run.id,
            ...wl,
          })),
        });
      }

      await tx.storedVarianceResult.createMany({
        data: storedVariancesToInsert.map((sv) => ({
          productionRunId: run.id,
          ...sv,
        })),
      });

      // 6. Update ProductionRun status to COMPLETED
      const totalRunCost = directMaterialsCost;
      const costPerPacket = actualOutputPackets.isZero()
        ? new Decimal(0)
        : roundUnitRate(totalRunCost.dividedBy(actualOutputPackets));

      const updatedRun = await tx.productionRun.update({
        where: { id: run.id },
        data: {
          status: 'COMPLETED',
          actualOutputPackets,
          packagingTotalCost,
          totalRunCost,
          costPerPacket,
          completedAt: new Date(),
        },
        include: {
          issueLines: true,
          packagingLines: true,
          wastageLines: true,
          overheads: true,
          variances: true,
        },
      });

      // 7. Write AuditLog entry
      await writeAuditLog(tx, {
        userId: user.id,
        action: 'PRODUCTION_RUN_COMPLETE',
        entity: 'ProductionRun',
        entityId: run.id,
        afterState: {
          actualOutputPackets: actualOutputPackets.toString(),
          packagingTotalCost: packagingTotalCost.toString(),
          totalRunCost: totalRunCost.toString(),
          costPerPacket: costPerPacket.toString(),
        },
      });

      return updatedRun;
    },
    { maxWait: 10000, timeout: 25000 }
  );
}

export async function recordRunOverhead(
  input: RecordOverheadInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<ProductionRunOverhead> {
  // 1. Authorize: Role must have production:overhead
  await requirePermission(user, 'production:overhead');

  const validated = recordOverheadSchema.parse(input);
  const amount = roundPaise(toDecimal(validated.amount));

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      const run = await tx.productionRun.findUniqueOrThrow({
        where: { id: validated.productionRunId },
        include: { overheads: true },
      });

      const overhead = await tx.productionRunOverhead.create({
        data: {
          productionRunId: run.id,
          overheadType: validated.overheadType as OverheadType,
          amount,
          notes: validated.notes,
          recordedBy: user.id,
        },
      });

      // Recalculate run overheads and total cost
      const existingOverheadTotal = run.overheads.reduce(
        (sum, o) => sum.plus(toDecimal(o.amount)),
        new Decimal(0)
      );
      const newDirectOverheadTotal = existingOverheadTotal.plus(amount);

      const materialsCost = toDecimal(run.rawMaterialTotalCost).plus(toDecimal(run.packagingTotalCost));
      const newTotalRunCost = materialsCost.plus(newDirectOverheadTotal);

      const actualGoodPackets = toDecimal(run.actualOutputPackets);
      const newCostPerPacket = actualGoodPackets.isZero()
        ? new Decimal(0)
        : roundUnitRate(newTotalRunCost.dividedBy(actualGoodPackets));

      await tx.productionRun.update({
        where: { id: run.id },
        data: {
          directOverheadTotalCost: newDirectOverheadTotal,
          totalRunCost: newTotalRunCost,
          costPerPacket: newCostPerPacket,
        },
      });

      await writeAuditLog(tx, {
        userId: user.id,
        action: 'PRODUCTION_RUN_OVERHEAD',
        entity: 'ProductionRunOverhead',
        entityId: overhead.id,
        afterState: {
          runId: run.id,
          overheadType: overhead.overheadType,
          amount: amount.toString(),
          newTotalRunCost: newTotalRunCost.toString(),
          newCostPerPacket: newCostPerPacket.toString(),
        },
      });

      return overhead;
    },
    { maxWait: 10000, timeout: 25000 }
  );
}

export async function getRunVariances(
  productionRunId: string,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
) {
  await requirePermission(user, 'production:read');

  return db.storedVarianceResult.findMany({
    where: { productionRunId },
    orderBy: { createdAt: 'asc' },
  });
}

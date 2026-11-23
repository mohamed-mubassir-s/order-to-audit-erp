import { Decimal } from 'decimal.js';
import { toDecimal, roundPaise, roundUnitRate } from './money';

export interface WeightedAverageInput {
  currentQuantity: Decimal.Value;
  currentWeightedAvgCost: Decimal.Value;
  receiptQuantity: Decimal.Value;
  receiptUnitRate: Decimal.Value;
}

/**
 * Calculates new moving weighted-average cost (WAC) upon goods receipt.
 * Formula: (oldValue + receiptValue) / (oldQty + receiptQty)
 * Keeps full precision internally, rounded to 6 decimal places for rate storage.
 */
export function calculateMovingWeightedAverage(input: WeightedAverageInput): Decimal {
  const oldQty = toDecimal(input.currentQuantity);
  const oldRate = toDecimal(input.currentWeightedAvgCost);
  const newQty = toDecimal(input.receiptQuantity);
  const newRate = toDecimal(input.receiptUnitRate);

  const totalQty = oldQty.plus(newQty);
  if (totalQty.isZero()) {
    return newRate;
  }

  const oldValue = oldQty.times(oldRate);
  const receiptValue = newQty.times(newRate);
  const newTotalValue = oldValue.plus(receiptValue);

  return roundUnitRate(newTotalValue.dividedBy(totalQty));
}

export interface ProductionRunCostInput {
  rawMaterialCost: Decimal.Value;
  packagingCost: Decimal.Value;
  labourCost?: Decimal.Value;
  powerGasCost?: Decimal.Value;
  otherOverheads?: Decimal.Value;
  goodOutputPackets: Decimal.Value;
  sellingPricePerPacket?: Decimal.Value;
}

export interface ProductionRunCostResult {
  rawMaterialTotalCost: Decimal;
  packagingTotalCost: Decimal;
  directMaterialsCost: Decimal; // raw + packaging
  directOverheadCost: Decimal; // labour + power/gas + other
  totalRunCost: Decimal;
  goodOutputPackets: Decimal;
  costPerPacketFull: Decimal; // 6 decimals
  costPerPacketDisplay: Decimal; // 2 decimals (paise)
  sellingPricePerPacket?: Decimal;
  marginPerPacket?: Decimal;
}

/**
 * Computes run cost and cost per good packet.
 * Wastage packaging cost is absorbed by good packets.
 */
export function calculateProductionRunCost(input: ProductionRunCostInput): ProductionRunCostResult {
  const rawCost = roundPaise(toDecimal(input.rawMaterialCost));
  const pkgCost = roundPaise(toDecimal(input.packagingCost));
  const labour = roundPaise(toDecimal(input.labourCost ?? 0));
  const power = roundPaise(toDecimal(input.powerGasCost ?? 0));
  const other = roundPaise(toDecimal(input.otherOverheads ?? 0));
  const goodPackets = toDecimal(input.goodOutputPackets);

  const directMaterialsCost = rawCost.plus(pkgCost);
  const directOverheadCost = labour.plus(power).plus(other);
  const totalRunCost = directMaterialsCost.plus(directOverheadCost);

  if (goodPackets.isZero()) {
    return {
      rawMaterialTotalCost: rawCost,
      packagingTotalCost: pkgCost,
      directMaterialsCost,
      directOverheadCost,
      totalRunCost,
      goodOutputPackets: goodPackets,
      costPerPacketFull: new Decimal(0),
      costPerPacketDisplay: new Decimal(0),
    };
  }

  const costPerPacketFull = roundUnitRate(totalRunCost.dividedBy(goodPackets));
  const costPerPacketDisplay = roundPaise(costPerPacketFull);

  let marginPerPacket: Decimal | undefined;
  let sellingPrice: Decimal | undefined;
  if (input.sellingPricePerPacket !== undefined) {
    sellingPrice = roundPaise(toDecimal(input.sellingPricePerPacket));
    marginPerPacket = sellingPrice.minus(costPerPacketDisplay);
  }

  return {
    rawMaterialTotalCost: rawCost,
    packagingTotalCost: pkgCost,
    directMaterialsCost,
    directOverheadCost,
    totalRunCost,
    goodOutputPackets: goodPackets,
    costPerPacketFull,
    costPerPacketDisplay,
    sellingPricePerPacket: sellingPrice,
    marginPerPacket,
  };
}

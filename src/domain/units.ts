import { Decimal } from 'decimal.js';
import { toDecimal, roundQuantity } from './money';

export class InvalidUnitConversionError extends Error {
  constructor(public readonly fromUnit: string, public readonly toUnit: string, reason?: string) {
    super(reason ?? `Cannot convert from unit '${fromUnit}' to '${toUnit}'. Cross-dimension conversions are strictly prohibited.`);
    this.name = 'InvalidUnitConversionError';
  }
}

export type StandardUnit = 'KG' | 'GRAM' | 'LITRE' | 'ML' | 'PIECE' | 'PACKET' | 'CARTON';

export interface UnitConversionOptions {
  packetsPerCarton?: number;
}

/**
 * Single source of truth for all unit conversions.
 * Supports:
 * - Mass: KG <-> GRAM (1 KG = 1000 GRAM)
 * - Volume: LITRE <-> ML (1 LITRE = 1000 ML)
 * - Packaging count: CARTON <-> PACKET (using product-specific packetsPerCarton rule)
 * Throws InvalidUnitConversionError on cross-dimension attempts (e.g. KG -> PACKET).
 */
export function convertUnit(
  quantity: Decimal.Value,
  fromUnit: string,
  toUnit: string,
  options?: UnitConversionOptions
): Decimal {
  const from = fromUnit.trim().toUpperCase();
  const to = toUnit.trim().toUpperCase();
  const qty = toDecimal(quantity);

  if (from === to) {
    return roundQuantity(qty);
  }

  // 1. Mass conversions (KG <-> GRAM)
  if (from === 'KG' && (to === 'G' || to === 'GRAM' || to === 'GRAMS')) {
    return roundQuantity(qty.times(1000));
  }
  if ((from === 'G' || from === 'GRAM' || from === 'GRAMS') && to === 'KG') {
    return roundQuantity(qty.dividedBy(1000));
  }

  // 2. Volume conversions (LITRE <-> ML)
  if ((from === 'LITRE' || from === 'L' || from === 'LITER') && (to === 'ML' || to === 'MILLILITRE')) {
    return roundQuantity(qty.times(1000));
  }
  if ((from === 'ML' || from === 'MILLILITRE') && (to === 'LITRE' || to === 'L' || to === 'LITER')) {
    return roundQuantity(qty.dividedBy(1000));
  }

  // 3. Packaging conversions (CARTON <-> PACKET)
  if (from === 'CARTON' && (to === 'PACKET' || to === 'PIECE')) {
    const ratio = options?.packetsPerCarton ?? 20;
    if (ratio <= 0) {
      throw new InvalidUnitConversionError(from, to, 'packetsPerCarton must be greater than zero');
    }
    return roundQuantity(qty.times(ratio));
  }
  if ((from === 'PACKET' || from === 'PIECE') && to === 'CARTON') {
    const ratio = options?.packetsPerCarton ?? 20;
    if (ratio <= 0) {
      throw new InvalidUnitConversionError(from, to, 'packetsPerCarton must be greater than zero');
    }
    return roundQuantity(qty.dividedBy(ratio));
  }

  // Cross-dimension conversions are forbidden
  throw new InvalidUnitConversionError(from, to);
}

import { Decimal } from 'decimal.js';

// Global precision configuration for monetary and rate calculations
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function toDecimal(value: Decimal.Value): Decimal {
  return value instanceof Decimal ? value : new Decimal(value);
}

/**
 * Rounds a monetary amount half-up to paise (2 decimal places).
 */
export function roundPaise(value: Decimal.Value): Decimal {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Format Decimal money for UI display (e.g. "7,875.00" or "31.14").
 */
export function formatMoney(value: Decimal.Value): string {
  const d = roundPaise(value);
  return d.toFixed(2);
}

/**
 * Quantities are kept to 3 decimal places (e.g. 10.500 L, 40.000 kg).
 */
export function roundQuantity(value: Decimal.Value): Decimal {
  return toDecimal(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

/**
 * Unit rates are kept to 6 decimal places (e.g. ₹43.125000/kg).
 */
export function roundUnitRate(value: Decimal.Value): Decimal {
  return toDecimal(value).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

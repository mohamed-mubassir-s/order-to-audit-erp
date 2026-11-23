import { Decimal } from 'decimal.js';
import { toDecimal } from './money';

export type VarianceSeverity = 'NORMAL' | 'WARNING' | 'CRITICAL';

export interface VarianceCalculationInput {
  plannedQuantity: Decimal.Value;
  actualQuantity: Decimal.Value;
  tolerancePercent?: Decimal.Value; // default 3.00
}

export interface VarianceCalculationResult {
  plannedQuantity: Decimal;
  actualQuantity: Decimal;
  varianceQuantity: Decimal;
  variancePercent: Decimal;
  tolerancePercent: Decimal;
  severity: VarianceSeverity;
  isFlagged: boolean;
}

/**
 * Calculates variance percentage and audit severity.
 * Formula: variance % = ((actual - planned) / planned) * 100
 *
 * Rules:
 * - A line is flagged ONLY when |variance %| is STRICTLY greater than tolerance.
 * - Exactly tolerance (e.g. -3.00% or +3.00%) is NOT flagged.
 * - Severity:
 *   - NORMAL: |variance| <= tolerance
 *   - WARNING: tolerance < |variance| <= 2 * tolerance
 *   - CRITICAL: |variance| > 2 * tolerance
 */
export function calculateVariance(input: VarianceCalculationInput): VarianceCalculationResult {
  const planned = toDecimal(input.plannedQuantity);
  const actual = toDecimal(input.actualQuantity);
  const tolerance = toDecimal(input.tolerancePercent ?? 3.00);

  const varianceQuantity = actual.minus(planned);

  let variancePercent: Decimal;
  if (planned.isZero()) {
    if (actual.isZero()) {
      variancePercent = new Decimal(0);
    } else {
      variancePercent = new Decimal(100);
    }
  } else {
    // Keep 4 decimal places for variance percentage precision (e.g. -6.0000, 5.0000, -3.0000)
    variancePercent = actual
      .minus(planned)
      .dividedBy(planned)
      .times(100)
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  }

  const absVariance = variancePercent.abs();
  const doubleTolerance = tolerance.times(2);

  let severity: VarianceSeverity;
  let isFlagged: boolean;

  if (absVariance.lessThanOrEqualTo(tolerance)) {
    severity = 'NORMAL';
    isFlagged = false;
  } else if (absVariance.lessThanOrEqualTo(doubleTolerance)) {
    severity = 'WARNING';
    isFlagged = true;
  } else {
    severity = 'CRITICAL';
    isFlagged = true;
  }

  return {
    plannedQuantity: planned,
    actualQuantity: actual,
    varianceQuantity,
    variancePercent,
    tolerancePercent: tolerance,
    severity,
    isFlagged,
  };
}

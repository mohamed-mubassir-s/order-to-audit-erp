import { Decimal } from 'decimal.js';
import { toDecimal, roundPaise } from './money';

export interface GstCalculationInput {
  taxableAmount: Decimal.Value;
  gstRate: Decimal.Value; // e.g. 5.00 for 5%
  sellerStateCode: string; // e.g. "33" for Tamil Nadu
  buyerStateCode: string; // e.g. "33" (intra-state) or "29" (inter-state)
}

export interface GstCalculationResult {
  taxableAmount: Decimal;
  gstRate: Decimal;
  isInterState: boolean;
  cgstRate: Decimal;
  cgstAmount: Decimal;
  sgstRate: Decimal;
  sgstAmount: Decimal;
  igstRate: Decimal;
  igstAmount: Decimal;
  totalGst: Decimal;
  grandTotal: Decimal;
}

/**
 * Pure function computing GST breakdown.
 * - Intra-State (seller state == buyer state): CGST (half) + SGST (half)
 * - Inter-State (seller state != buyer state): IGST (full)
 * Rounds each line tax half-up to paise.
 */
export function calculateGst(input: GstCalculationInput): GstCalculationResult {
  const taxable = roundPaise(toDecimal(input.taxableAmount));
  const rate = toDecimal(input.gstRate);
  const sellerCode = input.sellerStateCode.trim();
  const buyerCode = input.buyerStateCode.trim();
  const isInterState = sellerCode !== buyerCode;

  if (isInterState) {
    const igstRate = rate;
    const igstAmount = roundPaise(taxable.times(igstRate).dividedBy(100));
    const totalGst = igstAmount;
    const grandTotal = taxable.plus(totalGst);

    return {
      taxableAmount: taxable,
      gstRate: rate,
      isInterState: true,
      cgstRate: new Decimal(0),
      cgstAmount: new Decimal(0),
      sgstRate: new Decimal(0),
      sgstAmount: new Decimal(0),
      igstRate,
      igstAmount,
      totalGst,
      grandTotal,
    };
  } else {
    const halfRate = rate.dividedBy(2);
    const cgstAmount = roundPaise(taxable.times(halfRate).dividedBy(100));
    const sgstAmount = roundPaise(taxable.times(halfRate).dividedBy(100));
    const totalGst = cgstAmount.plus(sgstAmount);
    const grandTotal = taxable.plus(totalGst);

    return {
      taxableAmount: taxable,
      gstRate: rate,
      isInterState: false,
      cgstRate: halfRate,
      cgstAmount,
      sgstRate: halfRate,
      sgstAmount,
      igstRate: new Decimal(0),
      igstAmount: new Decimal(0),
      totalGst,
      grandTotal,
    };
  }
}

import { Decimal } from 'decimal.js';

export type AgeingBucket = '0-30' | '31-60' | '61-90' | '90+';

export interface AgeingClassification {
  days: number;
  bucket: AgeingBucket;
}

/**
 * Calculates days between an invoice date and an as-of date (ignoring time).
 */
export function calculateDaysBetween(invoiceDate: Date, asOfDate: Date): number {
  const inv = new Date(invoiceDate.getFullYear(), invoiceDate.getMonth(), invoiceDate.getDate());
  const asOf = new Date(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate());
  const diffTime = asOf.getTime() - inv.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

/**
 * Classifies elapsed days into strict ageing buckets:
 * - 0 to 30 days: '0-30' (days <= 30)
 * - 31 to 60 days: '31-60' (days >= 31 && days <= 60)
 * - 61 to 90 days: '61-90' (days >= 61 && days <= 90)
 * - > 90 days: '90+' (days >= 91)
 *
 * Edge cases:
 * - 30 -> '0-30'
 * - 31 -> '31-60'
 * - 60 -> '31-60'
 * - 61 -> '61-90'
 * - 90 -> '61-90'
 * - 91 -> '90+'
 */
export function classifyAgeingBucket(days: number): AgeingBucket {
  if (days <= 30) {
    return '0-30';
  }
  if (days <= 60) {
    return '31-60';
  }
  if (days <= 90) {
    return '61-90';
  }
  return '90+';
}

/**
 * Calculates days and ageing bucket for an invoice.
 */
export function classifyInvoiceAge(invoiceDate: Date, asOfDate: Date = new Date()): AgeingClassification {
  const days = calculateDaysBetween(invoiceDate, asOfDate);
  const bucket = classifyAgeingBucket(days);
  return { days, bucket };
}

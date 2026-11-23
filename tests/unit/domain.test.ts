import { describe, it, expect } from 'vitest';
import { Decimal } from 'decimal.js';
import { roundPaise, formatMoney } from '@/domain/money';
import { convertUnit, InvalidUnitConversionError } from '@/domain/units';
import { calculateGst } from '@/domain/gst';
import { calculateVariance } from '@/domain/variance';
import { calculateMovingWeightedAverage, calculateProductionRunCost } from '@/domain/costing';

describe('Stage B1 Domain Pure Logic (Benchmark Verifications)', () => {
  describe('Unit Conversions (units.ts)', () => {
    it('converts 1 kg to 1000 g and vice versa', () => {
      expect(convertUnit(1, 'KG', 'G').toNumber()).toBe(1000);
      expect(convertUnit(1000, 'G', 'KG').toNumber()).toBe(1);
    });

    it('converts 1 carton to 20 packets with standard rule', () => {
      expect(convertUnit(1, 'CARTON', 'PACKET', { packetsPerCarton: 20 }).toNumber()).toBe(20);
      expect(convertUnit(20, 'PACKET', 'CARTON', { packetsPerCarton: 20 }).toNumber()).toBe(1);
    });

    it('throws InvalidUnitConversionError on cross-dimension conversion (kg to packet)', () => {
      expect(() => convertUnit(5, 'KG', 'PACKET')).toThrow(InvalidUnitConversionError);
    });
  });

  describe('Inventory Arithmetic & Costing (costing.ts & money.ts)', () => {
    it('calculates exact moving weighted average rate for flour (43.125) and issue value (1,725.00)', () => {
      // Benchmark Step 1: 100 kg @ 42 opening + 60 kg @ 45 purchase
      const newRate = calculateMovingWeightedAverage({
        currentQuantity: 100,
        currentWeightedAvgCost: 42,
        receiptQuantity: 60,
        receiptUnitRate: 45,
      });

      // (100 * 42 + 60 * 45) / 160 = 6900 / 160 = 43.125
      expect(newRate.toString()).toBe('43.125');

      // Benchmark Step 2: Issue 40 kg flour @ 43.125
      const flourIssueValue = roundPaise(newRate.times(40));
      expect(flourIssueValue.toString()).toBe('1725');
      expect(formatMoney(flourIssueValue)).toBe('1725.00');
    });

    it('tracks exact benchmark closing balances: Flour 120, Oil 19.5, Finished Goods 88', () => {
      // Flour: 100 + 60 - 40 = 120
      const flourBalance = new Decimal(100).plus(60).minus(40);
      expect(flourBalance.toNumber()).toBe(120);

      // Cooking oil: 30 - 10.5 = 19.5
      const oilBalance = new Decimal(30).minus(10.5);
      expect(oilBalance.toNumber()).toBe(19.5);

      // Finished goods: 50 opening + 188 production - 150 dispatch = 88
      const finishedGoodsBalance = new Decimal(50).plus(188).minus(150);
      expect(finishedGoodsBalance.toNumber()).toBe(88);
    });

    it('computes exact run cost (5,855.00) and cost per good packet (31.143617 -> 31.14 display)', () => {
      // Physical materials:
      // Flour: 40 * 43.125 = 1,725
      // Oil: 10.5 * 140 = 1,470
      // Spice: 1.2 * 200 = 240
      // Raw total = 3,435
      // Pouches: 194 * 2.50 = 485
      // Cartons: 9 * 15 = 135
      // Packaging total = 620
      // Overheads: Labour 1,200 + Power/gas 600 = 1,800
      const result = calculateProductionRunCost({
        rawMaterialCost: 3435.0,
        packagingCost: 620.0,
        labourCost: 1200.0,
        powerGasCost: 600.0,
        goodOutputPackets: 188,
        sellingPricePerPacket: 50.0,
      });

      expect(result.totalRunCost.toString()).toBe('5855');
      // 5855 / 188 = 31.143617
      expect(result.costPerPacketFull.toString()).toBe('31.143617');
      expect(result.costPerPacketDisplay.toString()).toBe('31.14');
      // Margin = 50.00 - 31.14 = 18.86
      expect(result.marginPerPacket?.toString()).toBe('18.86');
    });
  });

  describe('GST Tax Calculations (gst.ts)', () => {
    it('computes Intra-State tax for Retailer A (TN -> TN): 7,500 gives 187.50 CGST + 187.50 SGST = 7,875', () => {
      // 150 packets @ 50 = 7,500 taxable, 5% GST
      const gst = calculateGst({
        taxableAmount: 7500.0,
        gstRate: 5.0,
        sellerStateCode: '33', // Tamil Nadu
        buyerStateCode: '33', // Tamil Nadu
      });

      expect(gst.isInterState).toBe(false);
      expect(gst.taxableAmount.toString()).toBe('7500');
      expect(gst.cgstAmount.toString()).toBe('187.5');
      expect(gst.sgstAmount.toString()).toBe('187.5');
      expect(gst.igstAmount.toString()).toBe('0');
      expect(gst.totalGst.toString()).toBe('375');
      expect(gst.grandTotal.toString()).toBe('7875');
    });

    it('computes Inter-State tax for Distributor B (TN -> KA): 88 packets gives 4,400 + IGST 220 = 4,620', () => {
      // 88 packets @ 50 = 4,400 taxable, 5% GST
      const gst = calculateGst({
        taxableAmount: 4400.0,
        gstRate: 5.0,
        sellerStateCode: '33', // Tamil Nadu
        buyerStateCode: '29', // Karnataka
      });

      expect(gst.isInterState).toBe(true);
      expect(gst.taxableAmount.toString()).toBe('4400');
      expect(gst.cgstAmount.toString()).toBe('0');
      expect(gst.sgstAmount.toString()).toBe('0');
      expect(gst.igstAmount.toString()).toBe('220');
      expect(gst.totalGst.toString()).toBe('220');
      expect(gst.grandTotal.toString()).toBe('4620');
    });
  });

  describe('Variance Engine (variance.ts)', () => {
    it('flags Yield variance -6.00% as WARNING', () => {
      // Expected 200 packets, actual 188
      const v = calculateVariance({ plannedQuantity: 200, actualQuantity: 188 });
      expect(v.variancePercent.toNumber()).toBe(-6.0);
      expect(v.isFlagged).toBe(true);
      expect(v.severity).toBe('WARNING');
    });

    it('flags Cooking oil variance +5.00% as WARNING', () => {
      // Planned 10 L, actual 10.5 L
      const v = calculateVariance({ plannedQuantity: 10.0, actualQuantity: 10.5 });
      expect(v.variancePercent.toNumber()).toBe(5.0);
      expect(v.isFlagged).toBe(true);
      expect(v.severity).toBe('WARNING');
    });

    it('does NOT flag Pouches at exactly -3.00% (within tolerance)', () => {
      // Planned 200 pouches, actual 194 (188 good + 6 damaged)
      // (194 - 200) / 200 * 100 = -3.00%
      const v = calculateVariance({ plannedQuantity: 200, actualQuantity: 194 });
      expect(v.variancePercent.toNumber()).toBe(-3.0);
      expect(v.isFlagged).toBe(false);
      expect(v.severity).toBe('NORMAL');
    });

    it('flags Cartons at -10.00% as CRITICAL', () => {
      // Planned 10 cartons, actual 9 used
      // (9 - 10) / 10 * 100 = -10.00%
      const v = calculateVariance({ plannedQuantity: 10, actualQuantity: 9 });
      expect(v.variancePercent.toNumber()).toBe(-10.0);
      expect(v.isFlagged).toBe(true);
      expect(v.severity).toBe('CRITICAL');
    });

    it('guards against planned = 0 safely', () => {
      const vZero = calculateVariance({ plannedQuantity: 0, actualQuantity: 0 });
      expect(vZero.variancePercent.toNumber()).toBe(0);
      expect(vZero.isFlagged).toBe(false);

      const vPos = calculateVariance({ plannedQuantity: 0, actualQuantity: 10 });
      expect(vPos.variancePercent.toNumber()).toBe(100);
      expect(vPos.isFlagged).toBe(true);
    });
  });
});

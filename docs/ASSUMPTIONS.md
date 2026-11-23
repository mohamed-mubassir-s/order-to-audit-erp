# Project Assumptions

This document records all domain, technical, and operational assumptions made in the Order-to-Audit system where the problem statement is silent or allows discretion.

## 1. Statutory & GST
1. **Seller Details:**
   - Legal Name: Sri Murugan Food Products (Dummy)
   - State: Tamil Nadu (State Code: 33)
   - Dummy GSTIN: `33AAAAA0000A1Z5`
2. **HSN Code:**
   - Snack foods / Murukku / Namkeen classified under HSN `2106` (Food preparations not elsewhere specified).
   - Editable in master data.
3. **Tax Rates:**
   - Benchmark scenario prescribes 5% GST for Murukku 200 g.
   - Intra-state (Tamil Nadu to Tamil Nadu): CGST 2.5% + SGST 2.5%.
   - Inter-state (Tamil Nadu to Karnataka, etc.): IGST 5.0%.
4. **GSTIN State Validation:**
   - First 2 digits of a buyer's GSTIN must match the customer state code.
   - Unregistered customers are allowed (no GSTIN) and treated as B2C for reporting.
5. **Invoice Numbering:**
   - Financial year follows the Indian calendar (1 April to 31 March in Asia/Kolkata timezone).
   - Sequence format: `INV/YY-YY/XXXX` (e.g. `INV/26-27/0001`), capped at 16 characters per GST rules.

## 2. Inventory & Production
1. **Movement Types:**
   - Append-only `StockMovement` table with database-level triggers blocking UPDATE and DELETE.
   - Opening stock is entered as `OPENING` ledger movements, never an ad-hoc mutable column.
2. **Unit Conversion:**
   - Base units: kg (mass), litre (volume), piece / packet (count).
   - Conversions: 1 kg = 1,000 g; 1 L = 1,000 ml; 1 carton = 20 packets (product-pack-size specific). Cross-dimensional conversion without a pack rule is forbidden.
3. **Valuation Method:**
   - Weighted Average Moving Cost. On receipt, new rate = `(old_qty * old_rate + new_qty * new_rate) / (old_qty + new_qty)`.
   - Production issues are valued at the weighted average rate at the time of issue.
4. **Variance Tolerance:**
   - Default 3.00% absolute variance threshold.
   - Exactly 3.00% is considered NORMAL (within tolerance).
   - $> 3.00\%$ up to $6.00\%$ is WARNING.
   - $> 6.00\%$ is CRITICAL.
5. **Damaged Packaging Absorption:**
   - Explicit packaging scrap (e.g., damaged pouches) is recorded as `PRODUCTION_WASTAGE` and absorbed into the batch cost of the good packets produced.

## 3. Sales & Customer Terms
1. **Payment & Credit Terms:**
   - Default assumption: net due upon receipt (no explicit credit terms), ageing buckets calculated strictly from invoice date (0–30, 31–60, 61–90, 90+ days).
2. **Stock Reservation:**
   - Order approval confirms price and quantity but does not lock physical stock.
   - Stock check and row-level locking (`SELECT ... FOR UPDATE`) occur atomically during dispatch. If insufficient stock is available at dispatch, the transaction fails with an explicit error.
3. **Salesman Isolation:**
   - A salesman has access only to customers assigned to them and orders created by them.
4. **Salesman Price Controls:**
   - Selling prices are read-only for the Salesman (derived from `ProductPackSize`). Price modification is restricted to the Admin during the verification step.
5. **Shortage Handling on Admin Approval:**
   - In case of a stock shortage, Admin reduces the order line quantity to match available stock (e.g. reducing Distributor B order to 88 packets) before approval, logging the adjustment.

## 4. Technical & Concurrency
1. **Decimal Precision:**
   - Postgres `NUMERIC`: Quantities stored with 3 decimal places (`NUMERIC(12,3)`), monetary amounts with 2 decimal places (`NUMERIC(12,2)`), unit costs/rates with 6 decimal places (`NUMERIC(14,6)`).
   - Floating-point types (`float`, `double`) are strictly prohibited in calculation code.
2. **Idempotency:**
   - Every order submission and payment transaction includes a client-generated UUID idempotency key to prevent double submissions.
3. **Credit Note Reversals:**
   - Credit note retains a `reverseStock` boolean flag that defaults to `true`, posting a `SALES_RETURN` inventory ledger row unless explicitly unchecked for scrap/transit loss.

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
5. **Invoice Numbering & Immutable Snapshot:**
   - Financial year follows the Indian calendar (1 April to 31 March in Asia/Kolkata timezone).
   - Sequence format: `INV/YY-YY/XXXX` (e.g. `INV/26-27/0001`), capped at 16 characters per GST rules.
   - Invoices snapshot full seller and buyer master data (legal names, GSTINs, addresses, phones, state codes) and line data (HSN, unit price, tax split) at posting time. PDFs are streamed on the fly from this snapshot, guaranteeing reprints maintain identical content and totals even if customer or company details change later. (Note: generation timestamps differ, so automated reprint tests compare extracted text and financial totals rather than raw byte hashes).

## 2. Inventory, Production & Costing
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
6. **Inventory Valuation Principle (Materials + Packaging Only):**
   - Inventory valuation in `StockMovement` is strictly **materials plus packaging only** for all finished goods.
   - Overheads (labour, power/gas, fixed factory overheads) are never embedded into `StockMovement` unit costs, preserving the strict append-only nature of the ledger when overheads are logged after physical completion.
   - Comprehensive cost per packet (absorbing overheads) and product margins are computed dynamically by the costing domain service (`costingService.ts`) for management and audit reports.
7. **Opening Finished-Goods Stock Valuation (50 Packets):**
   - Opening finished goods stock (50 packets of Murukku 200 g) requires a unit cost for its initial `OPENING` row in `StockMovement`.
   - Valuation assumption: standard material cost at opening purchase rates:
     $$\text{Flour } (40 \times 42) + \text{Oil } (10 \times 140) + \text{Spice } (1.2 \times 200) + \text{Pouches } (200 \times 2.50) + \text{Cartons } (10 \times 15) = ₹3,970.00$$
     $$\text{Standard Unit Cost} = \frac{₹3,970.00}{200 \text{ packets}} = \mathbf{₹19.85}/\text{packet} \quad (\text{Total Opening Value: } ₹992.50)$$
   - This assumption is recorded to complete the opening balance sheet in the ledger and does not affect any benchmark check (the benchmark verifies closing quantities, variances, invoice amounts, customer outstanding, and the cost per packet of the new production run).
8. **Late Overheads & Run Cost Calculation:**
   - When a production run completes (benchmark Step 3), the `PRODUCTION_OUTPUT` ledger row is valued at direct physical materials plus packaging cost only ($₹4,055.00$ for 188 packets $\implies ₹21.569149$/packet).
   - Direct run overheads (labour ₹1,200, power/gas ₹600 added at benchmark Step 8) are recorded in `ProductionRunOverhead`.
   - Comprehensive cost per packet ($₹31.14$) and profit margin ($₹18.86$) are computed on demand by `costingService.ts` absorbing direct overheads into good output packets without mutating past ledger rows.
9. **Monthly Common Overhead Allocation:**
   - Factory-wide common overheads not tied to an individual production run (e.g., rent, fixed factory administration) are allocated across products based on the total good packets produced in the calendar month (Tagged `Should`).
   - Formula: $\text{OverheadPerPacket} = \frac{\text{TotalMonthlyCommonOverhead}}{\sum \text{GoodPacketsProducedInMonth}}$.
10. **500 g Pack Size Demonstration (Invented Example):**
   - The 500 g pack size specifications (80 pouches, 8 cartons holding 10 packets each, expected yield 80 packets per batch) is an **invented hypothetical example** to satisfy the interview defense requirement of "add a second pack size sharing the same BOM via data only", and is NOT a benchmark scenario fact. The benchmark scenario strictly uses Murukku 200 g.

## 3. Sales, Orders & Customer Terms
1. **Payment & Credit Terms:**
   - Default assumption: net due upon receipt (no explicit credit terms), ageing buckets calculated strictly from invoice date (0–30, 31–60, 61–90, 90+ days).
2. **Stock Reservation:**
   - Order approval confirms price and quantity but does not lock physical stock.
   - Stock check and row-level locking (`SELECT ... FOR UPDATE`) occur atomically during dispatch. If insufficient stock is available at dispatch, the transaction fails with an explicit error.
3. **Salesman Isolation:**
   - A salesman has access only to customers assigned to them and orders created by them.
4. **Salesman Price Controls & Customer Price Overrides:**
   - In mobile order entry, selling prices default to `ProductPackSize.sellingPrice`.
   - If a customer-specific price is configured in `CustomerPrice` for that customer and SKU, it automatically overrides the master price (Tagged `Should`).
   - The price field remains strictly read-only for the Salesman.
   - Only the Admin has authority to edit quantities or prices during verification, and all edits are recorded in `AuditLog`.
5. **Stock Shortage Handling:**
   - In case of a stock shortage (e.g., Distributor B ordering 120 packets when only 88 are available), the Admin reduces the order line quantity to the available stock (88 packets) before approval.
   - No backorder or waitlist is maintained.
6. **Credit Note Stock Reversals & Default UI:**
   - When an invoice is cancelled via a Credit Note, physical stock is reversed by default (`reverseStock: true`, Must) creating a `SALES_RETURN` ledger movement.
   - In the Admin UI, the "Reverse Stock to Inventory" checkbox is checked by default.
   - The Admin may switch off stock reversal (`reverseStock: false`) only by providing a mandatory written reason (e.g., goods destroyed/damaged in transit, Should).

## 4. Technical & Concurrency
1. **Decimal Precision:**
   - Postgres `NUMERIC`: Quantities stored with 3 decimal places (`NUMERIC(12,3)`), monetary amounts with 2 decimal places (`NUMERIC(12,2)`), unit costs/rates with 6 decimal places (`NUMERIC(14,6)`).
   - Floating-point types (`float`, `double`) are strictly prohibited in calculation code.
2. **Idempotency:**
   - Every order submission and payment transaction includes a client-generated UUID idempotency key to prevent double submissions.

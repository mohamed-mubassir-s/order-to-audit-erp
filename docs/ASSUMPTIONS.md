# Project Assumptions: Order-to-Audit System

This document formally records all domain, technical, accounting, and operational assumptions adopted in the Order-to-Audit prototype where specifications allow discretion or require precise implementation parameters.

---

## 1. Statutory, GST & Invoicing
1. **Seller Master Configuration:**
   - Legal Entity: *Demo Snacks Pvt Ltd* (dummy manufacturer)
   - Factory Location: Tiruchirappalli, Tamil Nadu
   - State Code: `33`
   - Dummy GSTIN: `33AAAAA0000A1Z5` (standard 15-character format)
2. **HSN Classification:**
   - Packaged namkeen, murukku, and savory snacks are classified under HSN code **`2106`** (*Food preparations not elsewhere specified*).
   - Sourced from `SystemSettings` / `ProductPackSize` as editable master data.
3. **GST Place of Supply & Rates:**
   - Standard tax rate is **5.00%** on snacks.
   - Intra-state supplies (customer state code `33`): **CGST 2.50% + SGST 2.50%**.
   - Inter-state supplies (customer state code $\ne$ `33`, e.g., Karnataka `29`): **IGST 5.00%**.
   - First 2 digits of buyer GSTIN must match the customer's registered state code.
   - Unregistered customers (no GSTIN) are permitted and reported as B2C outward supplies in GSTR-1 summaries.
4. **Gapless Invoice Numbering & Snapshots:**
   - Follows the Indian Financial Year (1 April to 31 March in `Asia/Kolkata` timezone).
   - Format: `INV/YY-YY/XXXX` (e.g. `INV/26-27/0001`), capped at 14 characters (within the 16-character GST limit).
   - Enforced by a concurrency-safe counter row locked inside the invoice transaction (`SELECT ... FOR UPDATE`).
   - Invoices store an **immutable snapshot** of buyer, seller, and line data at the moment of posting. PDF invoices are streamed dynamically on the fly from this snapshot, guaranteeing identical financial content and totals on reprint even if master records change later.

---

## 2. Inventory, Production & Costing
1. **Append-Only Stock Ledger:**
   - Inventory is tracked strictly via `StockMovement`. Direct manual edits or SQL `UPDATE` / `DELETE` operations are permanently blocked by a PostgreSQL database trigger (`trg_protect_stock_movements`).
   - Balance is computed dynamically as $\sum(\text{signedQuantity})$.
   - Opening balances are initialized via `OPENING` ledger movements, never mutable columns.
2. **Moving Weighted-Average Costing (WAC):**
   - Valuation method: Moving weighted-average cost.
   - On raw or packaging material receipt:
     $$\text{New WAC} = \frac{(\text{Existing Quantity} \times \text{Current WAC}) + (\text{Receipt Quantity} \times \text{Purchase Rate})}{\text{Existing Quantity} + \text{Receipt Quantity}}$$
   - Raw material issues to production runs are valued at the moving average rate at the moment of issue.
   - Unit rates are stored with 6 decimal places (`NUMERIC(14,6)`) to eliminate rounding drift across multi-step conversions.
3. **Absorption of Defective Packaging Scrap:**
   - Packaging damaged on the factory floor (e.g., burst pouches during heat-sealing) is recorded as `PRODUCTION_WASTAGE` in the ledger.
   - Its monetary cost is fully absorbed into the good packets produced, ensuring cost per good packet reflects total production expenditure.
4. **Finished Goods Valuation in Ledger vs Comprehensive Costing:**
   - Finished goods ledger rows (`PRODUCTION_OUTPUT`) are valued strictly at **physical materials plus packaging consumed** (including scrap).
   - Factory operating overheads (labour, fuel, electricity) logged after batch completion are tracked in `ProductionRunOverhead`.
   - Comprehensive cost per packet (materials + direct overheads) is computed dynamically by the costing domain service (`src/domain/costing.ts`), ensuring historical ledger movements remain immutable while financial reporting reflects economic reality.
5. **Overhead Allocation Rules:**
   - **Direct batch overheads:** Labour wages and power/gas fuel entered against a specific production run are absorbed directly by that run's good packets:
     $$\text{Cost Per Good Packet} = \frac{\text{Materials Cost} + \text{Direct Overheads}}{\text{Good Packets Produced}}$$
   - **Common monthly overheads:** Fixed factory overheads not tied to a single run (e.g., factory rent, factory administration) are allocated across products based on the proportion of total good packets produced in that calendar month:
     $$\text{Overhead Per Packet} = \frac{\text{Total Monthly Common Overhead}}{\sum \text{Good Packets Produced In Month}}$$
6. **Variance Tolerances & Severity Rules:**
   - Configurable tolerance threshold (default **3.00%**).
   - Formulas:
     $$\text{Consumption Variance \%} = \frac{\text{Actual} - \text{Planned}}{\text{Planned}} \times 100$$
     $$\text{Yield Variance \%} = \frac{\text{Actual Output} - \text{Expected Output}}{\text{Expected Output}} \times 100$$
   - A line is flagged **only** when $|\text{variance \%}| > 3.00\%$. An exact $3.00\%$ variance is classified as `NORMAL` (not flagged).
   - Severity:
     - $|\text{variance \%}| \le 3.00\% \implies$ `NORMAL` (within tolerance, unflagged).
     - $3.00\% < |\text{variance \%}| \le 6.00\% \implies$ `WARNING` (flagged, yellow).
     - $|\text{variance \%}| > 6.00\% \implies$ `CRITICAL` (flagged, red).
7. **Extensibility for 500 g Pack Size (Data-Only):**
   - The bulk recipe (flour, oil, spice mix) is defined at the `Product` level.
   - A new pack size (e.g., Murukku 500 g) requires **zero code changes**: simply insert a new `ProductPackSize` record, its packaging BOM lines (500 g pouches, cartons), and expected packets per batch (80 packets).

---

## 3. Sales, Orders & Receivables
1. **Payment & Credit Terms for Ageing:**
   - Default assumption: Net due on invoice date (no extended credit terms).
   - Invoices age strictly from `Invoice.invoiceDate` against the reporting date into four fixed buckets:
     - `0–30 days`
     - `31–60 days`
     - `61–90 days`
     - `90+ days`
2. **Order Approval vs Physical Stock Reservation:**
   - Order approval by Admin validates pricing, customer credit, and order quantities, but does not lock stock.
   - Physical stock check and row-level locking (`SELECT ... FOR UPDATE`) occur atomically during **Dispatch**. If stock is insufficient, the dispatch transaction fails with `InsufficientStockError`.
3. **Shortage Handling:**
   - When an order exceeds available inventory (e.g., Distributor B ordering 120 pkts when 88 are in stock), the Admin reduces the order line quantity to match available stock (88 pkts) or rejects the order. No silent overdraw or negative balance is permitted.
4. **Credit Note Reversal Default:**
   - Cancelling an invoice generates an immutable `CreditNote`. By default, physical stock is returned to inventory (`reverseStock: true`), emitting a `SALES_RETURN` ledger row. Unchecking reversal requires a mandatory written reason.
5. **Salesman Isolation:**
   - Salesmen access only assigned customers and orders created by themselves. Server-side object-level checks prevent viewing other sales data even with direct IDs.

---

## 4. Technical, Concurrency & Security
1. **Decimal Precision & Zero Floating-Point Arithmetic:**
   - All arithmetic uses `decimal.js` and PostgreSQL `NUMERIC`:
     - Quantities: `NUMERIC(12,3)` (3 decimal places, e.g. 40.000 kg).
     - Currency / totals: `NUMERIC(12,2)` (2 decimal places, rounded half-up to paise).
     - Unit rates / costs: `NUMERIC(14,6)` (6 decimal places, e.g. ₹43.125000/kg).
   - JavaScript native `number` floating-point math is strictly prohibited in financial/inventory logic.
2. **Request Idempotency:**
   - Every order submission and payment transaction requires a client-generated UUID idempotency key enforced by unique database constraints to prevent double submissions on network retries.
3. **Development Seed & Demo Password:**
   - A single development password (`Password123!`) is hashed with bcrypt cost 10 and assigned across all 6 demo test accounts.
   - Seeding and demo resets are guarded by `ALLOW_DEMO_SEED=true` and `ALLOW_DEMO_RESET=true` and are strictly rejected in `NODE_ENV=production`.

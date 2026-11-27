# Order-to-Audit System: System Design Document
**Project:** CDI Internship Submission · **Author:** @Mohamed Mubassir S  
**Stack:** Next.js (App Router), TypeScript Strict, PostgreSQL 16, Prisma ORM, Decimal.js, Tailwind CSS

---

## 1. Relational Architecture & Entity Model

The system is designed as a single modular monolith where transactional integrity, append-only ledgers, and exact decimal arithmetic govern the flow between sales, production, inventory, and accounts.

```mermaid
erDiagram
    PRODUCT ||--o{ PRODUCT_PACK_SIZE : "offered_as"
    PRODUCT ||--o{ BOM : "formulated_by"
    BOM ||--o{ BOM_VERSION : "versioned_as"
    BOM_VERSION ||--o{ BOM_RECIPE_LINE : "consumes_raw"
    BOM_VERSION ||--o{ BOM_PACKAGING_LINE : "specifies_pack"
    RAW_MATERIAL ||--o{ BOM_RECIPE_LINE : "ingredient"
    PACKAGING_MATERIAL ||--o{ BOM_PACKAGING_LINE : "packaging"

    PRODUCTION_RUN ||--o{ PRODUCTION_ISSUE_LINE : "raw_issues"
    PRODUCTION_RUN ||--o{ PRODUCTION_PACKAGING_LINE : "pkg_used"
    PRODUCTION_RUN ||--o{ PRODUCTION_WASTAGE_LINE : "pkg_scrap"
    PRODUCTION_RUN ||--o{ PRODUCTION_RUN_OVERHEAD : "absorbs_expenses"
    PRODUCTION_RUN ||--o{ STORED_VARIANCE_RESULT : "records_variance"

    CUSTOMER ||--o{ ORDER : "places"
    ORDER ||--o{ ORDER_LINE : "contains"
    ORDER ||--o| INVOICE : "generates"
    INVOICE ||--o{ INVOICE_LINE : "snapshots"
    INVOICE ||--o| DISPATCH_RECORD : "dispatches"
    INVOICE ||--o| CREDIT_NOTE : "cancels"
    INVOICE ||--o{ PAYMENT : "settles"

    STOCK_MOVEMENT }o--|| USER : "logged_by"
```

---

## 2. Inventory Ledger & Two-Stage Production Engine

1. **Append-Only Stock Ledger (`StockMovement`):**
   - Direct SQL `UPDATE` and `DELETE` are permanently blocked by a PostgreSQL trigger (`trg_protect_stock_movements`).
   - Every physical stock event appends a signed row: `OPENING`, `PURCHASE_RECEIPT`, `PRODUCTION_ISSUE` (-), `PRODUCTION_CONSUMPTION` (-), `PRODUCTION_WASTAGE` (-), `PRODUCTION_OUTPUT` (+), `SALES_DISPATCH` (-), `SALES_RETURN` (+), `ADJUSTMENT` ($\pm$).
   - Current balance is strictly $\sum(\text{signedQuantity})$.
2. **Stage 1 — Start Run (`startRun`):**
   - Row-locks raw materials (`FOR UPDATE`), checks stock availability, issues recipe ingredients at the current moving weighted-average cost, and writes `PRODUCTION_ISSUE` rows. Status: `IN_PROGRESS`.
3. **Stage 2 — Complete Run (`completeRun`):**
   - Records actual good packets, packaging consumed, and scrap (e.g. damaged pouches).
   - Scrap is logged as `PRODUCTION_WASTAGE` and absorbed into good packet cost. Emits `PRODUCTION_OUTPUT` finished goods row. Status: `COMPLETED`.

---

## 3. Data-Only 500 g Pack-Size Extensibility

The BOM separates bulk recipe ingredients from retail packaging:
- **Shared Recipe:** Murukku bulk dough (40 kg flour, 10 L oil, 1.2 kg spices) is formulated at the `Product` level.
- **Adding Murukku 500 g:** Requires **zero code changes** and **zero schema migrations**. Inserting one `ProductPackSize` record, its packaging lines (80 pouches, 8 cartons holding 10 packets each), and expected output per batch (80 packets) immediately activates the SKU across order entry, billing, and production runs.

---

## 4. Strict Unit Conversion & Rounding Rules

1. **Centralized Service (`src/domain/units.ts`):**
   - Base units: `KG`, `LITRE`, `PIECE`, `PACKET`.
   - Linear conversions: $1\text{ kg} = 1,000\text{ g}$; $1\text{ L} = 1,000\text{ ml}$; $1\text{ carton} = 20\text{ packets}$ (per-SKU rule).
   - Incompatible cross-dimension conversions (e.g. kg to packet without a BOM pack rule) throw typed `UnitConversionError`.
2. **Numeric Precision (`src/domain/money.ts`):**
   - Zero floating-point math: all values computed using `decimal.js` and stored as Postgres `NUMERIC`.
   - Quantities: `NUMERIC(12,3)` (3 decimals).
   - Money: `NUMERIC(12,2)` (paise). Round half-up to paise applied only at line tax and invoice totals.
   - Unit rates/costs: `NUMERIC(14,6)` (6 decimals) to prevent cumulative rounding loss during weighted averaging.

---

## 5. Variance Engine & Severity Rules

$$\text{variance \%} = \frac{\text{actual} - \text{planned}}{\text{planned}} \times 100$$
- Standard tolerance: $3.00\%$ (`SystemSettings`).
- A line is flagged **only** if $|\text{variance \%}| > 3.00\%$. Exactly $3.00\%$ is `NORMAL` (unflagged).
- **Severity Hierarchy:**
  - $\le 3.00\% \implies$ `NORMAL` (Within tolerance, unflagged).
  - $> 3.00\%$ up to $6.00\% \implies$ `WARNING` (Audit flag, yellow).
  - $> 6.00\% \implies$ `CRITICAL` (Audit flag, red).

---

## 6. Moving Weighted-Average Costing & Overhead Allocation

1. **Valuation on Receipt:**
   $$\text{New Rate} = \frac{(\text{Current Qty} \times \text{Current Rate}) + (\text{Receipt Qty} \times \text{Purchase Rate})}{\text{Current Qty} + \text{Receipt Qty}}$$
2. **Batch Costing (`src/domain/costing.ts`):**
   $$\text{Run Cost} = \text{Raw Materials Issued} + \text{Packaging Consumed} + \text{Damaged Scrap} + \text{Direct Labour} + \text{Power/Gas}$$
   $$\text{Cost Per Good Packet} = \frac{\text{Total Run Cost}}{\text{Actual Good Packets Produced}} \qquad \text{Margin} = \text{Selling Price} - \text{Cost Per Packet}$$
3. **Monthly Overhead Allocation:** Common fixed expenses not tied to a run are allocated based on good packets produced in the month.

---

## 7. GST Place-of-Supply Engine

- **Seller State:** Tamil Nadu (`stateCode = '33'`). Buyer state from `Customer.stateCode`.
- **Intra-State (`buyer.stateCode === '33'`):** CGST $2.5\%$, SGST $2.5\%$, IGST $0\%$.
- **Inter-State (`buyer.stateCode !== '33'`):** CGST $0\%$, SGST $0\%$, IGST $5.0\%$.
- GSTIN prefix (first 2 digits) validated against state code. Unregistered buyers tagged B2C.

---

## 8. Audit Trail, Concurrency & Security

1. **Audit Logging (`AuditLog`):** Insert-only table recorded in the same database transaction: user, action, entity, entity ID, timestamp, before/after JSON snapshot.
2. **Concurrency-Safe Dispatch:** Physical inventory check and deduction run inside an isolated transaction locking the item row (`SELECT ... FOR UPDATE`). Two concurrent dispatches of scarce stock cannot overdraw; the second fails with `InsufficientStockError`.
3. **Idempotency:** Client-generated UUIDs on orders and payments enforce unique database constraints, preventing duplicates on network retry.

---

## 9. Caching & Scaling Decisions

- **Zero Caching of Stock, Financials, or Reports:** Inventory balances, ledger rows, customer receivables, and KPI figures are queried live directly from PostgreSQL. Caching financial or inventory balances risks showing stale data during critical dispatch or audit decisions.
- **Scaling:** The app is stateless (session tokens in DB, PDF streaming on the fly); concurrency correctness is handled by PostgreSQL row locks. Scale horizontally by deploying multiple container instances behind a reverse proxy.

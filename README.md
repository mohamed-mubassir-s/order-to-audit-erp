# Order-to-Audit Management System
**Individual Submission for Centre for Digital Infrastructure (CDI), NIT Tiruchirappalli — Winter Internship 2026**  
**Author:** @Mohamed Mubassir S · **Date:** November 2026 · **Status:** Production-Ready & Benchmark Verified (100% Pass)

---

## 1. Executive Summary & Purpose
This system is an enterprise Order-to-Audit prototype built for a hypothetical packaged food manufacturer in Tamil Nadu (producing Murukku, Mixture, Chips, and Sweets). 

Every transaction is captured once at its physical source and flows automatically across two intersecting operational loops:
1. **The Sales Loop:** Mobile order capture $\rightarrow$ Admin review $\rightarrow$ Gapless GST tax invoice $\rightarrow$ Physical dispatch (with concurrency-safe stock deduction) $\rightarrow$ Customer accounts receivable $\rightarrow$ Payment collection.
2. **The Production Loop:** Raw material purchase (moving weighted-average valuation) $\rightarrow$ BOM recipe issue $\rightarrow$ Two-stage batch production $\rightarrow$ Packaging scrap absorption $\rightarrow$ Finished goods stock increment $\rightarrow$ Planned vs actual variance analysis $\rightarrow$ Cost per packet calculation.

Both loops converge at finished-goods stock and feed monthly auditor reconciliation registers (Sales Register, GSTR-1 GST Summary, Stock Summary, and Ageing Statements).

---

## 2. Technology Stack & 2–3 Sentence Architectural Justification
- **App & UI:** Next.js 15 (App Router), React 19, TypeScript (Strict), Tailwind CSS.  
  *Justification:* Provides a single unified codebase supporting high-speed mobile touch ordering for field salesmen and dense, responsive administrative dashboards for factory desktops.
- **Database:** PostgreSQL 16 (Relational Engine).  
  *Justification:* Guarantees ACID transactional isolation, row-level concurrency locking (`SELECT ... FOR UPDATE`), exact arbitrary-precision `NUMERIC` types, and native SQL triggers to enforce an immutable, append-only stock ledger directly at the database engine level.
- **ORM & Migrations:** Prisma Client + Hand-written SQL Migrations.  
  *Justification:* Combines compile-time TypeScript type safety with native SQL migration scripts required for table triggers and domain CHECK constraints that ORMs cannot declare natively.
- **Precision Arithmetic:** Decimal.js (`decimal.js`).  
  *Justification:* Eliminates IEEE 754 binary floating-point drift, ensuring that unit rates, tax splits, and inventory values round half-up to paise with zero precision loss.
- **PDF Generation:** PDFKit (`pdfkit`).  
  *Justification:* Streams compliant GST tax invoice PDFs dynamically on the fly from immutable database snapshots without disk storage overhead or headless browser fragility.

---

## 3. Quick Start & Setup Instructions

### Option A: Local Development Setup (Recommended)
**Prerequisites:** Node.js v20+, PostgreSQL 16 running locally or on a cloud provider (e.g. Neon).

1. **Clone & Install Dependencies:**
   ```bash
   git clone <repo-url>
   cd NITproject
   npm ci
   ```
2. **Configure Environment Variables:**
   ```bash
   cp .env.example .env
   # Edit .env with your local or cloud PostgreSQL connection strings
   ```
3. **Deploy Database Migrations & Triggers:**
   ```bash
   npx prisma migrate deploy
   ```
4. **Seed Master Data & Opening Inventory:**
   ```bash
   npm run seed
   ```
5. **Start Development Server:**
   ```bash
   npm run dev
   # Open http://localhost:3000 in your browser
   ```

### Option B: Single-Command Docker Compose Setup
**Prerequisites:** Docker and Docker Compose installed.

```bash
docker compose up --build
```
- Starts PostgreSQL 16 with health check and runs the multi-stage Next.js production container as a non-privileged `nextjs` user.
- Accessible at: **`http://localhost:3000`**

---

## 4. Feature Matrix by Implementation Tier

| Feature | Tier | Status | Verification & Implementation Notes |
| :--- | :---: | :---: | :--- |
| **Authentication & RBAC** | `Must` | ✅ Built | Session cookies, bcrypt password hashing, server-side permission checks. |
| **Master Catalogs & Pack-Size BOM** | `Must` | ✅ Built | Product, PackSize, Raw Materials, Packaging, Suppliers, Customers. |
| **Append-Only Stock Ledger** | `Must` | ✅ Built | Database trigger blocks `UPDATE` & `DELETE`; balance is $\sum(\text{signedQuantity})$. |
| **Mobile Order Entry** | `Must` | ✅ Built | Fast (< 60s) mobile touch interface with big steppers and customer price lookup. |
| **Admin Verification & Shortage Check** | `Must` | ✅ Built | Admin verifies quantities/prices; warns on inventory shortages. |
| **Gapless GST Tax Invoicing** | `Must` | ✅ Built | Concurrency-safe counter (`INV/26-27/0001`), immutable snapshots, PDF streaming. |
| **Concurrency-Safe Dispatch** | `Must` | ✅ Built | Atomic `SELECT ... FOR UPDATE` locks; prevents negative stock overdrawing. |
| **Two-Stage Production Engine** | `Must` | ✅ Built | Stage 1 (Issue) $\rightarrow$ Stage 2 (Output & Scrap absorption). |
| **Variance Engine** | `Must` | ✅ Built | Consumption & yield variance %, 3.00% standard tolerance, NORMAL/WARNING/CRITICAL. |
| **Auditor Reports & CSV Exports** | `Must` | ✅ Built | Sales Register, GST Summary, Purchase Register, Stock Summary, Ageing. |
| **Automated Benchmark Runner** | `Must` | ✅ Built | `npm run benchmark` replays steps 1–9 through real services with 100% pass. |
| **Moving Weighted-Average Costing** | `Should` | ✅ Built | Dynamically recalculated on goods receipt; material issues carry moving rate. |
| **Payments & Ageing Statement** | `Should` | ✅ Built | Duplicate payment prevention, overpayment rejection, 0–30/31–60/61–90/90+ buckets. |
| **Credit Notes & Stock Reversal** | `Should` | ✅ Built | Immutable invoice cancellation with default `SALES_RETURN` inventory reversal. |
| **Executive Owner Dashboard** | `Should` | ✅ Built | Live SQL queries (today's orders, pending orders, finished goods, alerts, collections). |
| **Offline Order Capture (Sync)** | `Stretch` | ⏳ Deferred | Architecture prepared with client UUIDs; full IndexedDB sync deferred to Stage F. |
| **Tamil Language Localization** | `Stretch` | ⏳ Deferred | Translation dictionary scaffolding ready; English UI prioritized for benchmark. |
| **Tally XML / E-Way Bill Mock** | `Stretch` | ⏳ Deferred | Export CSV registers structured for standard accounting software import. |

---

## 5. Security Roles & Access Control Matrix

Permissions are enforced on the server for every server action and API route (`src/server/auth/withAuth.ts`), never by merely hiding frontend buttons:

| Feature / Domain Action | SALESMAN | ADMIN | PRODUCTION_SUPERVISOR | ACCOUNTANT_AUDITOR | OWNER |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Order Entry (`order:create`)** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **View Own Orders (`order:read_own`)** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **View All Orders (`order:read_all`)** | ❌ | ✅ | ❌ | ✅ | ✅ |
| **Verify / Approve / Reject Orders** | ❌ | ✅ | ❌ | ❌ | ❌ |
| **Raise GST Invoice (`invoice:create`)** | ❌ | ✅ | ❌ | ❌ | ❌ |
| **Cancel Invoice / Credit Note** | ❌ | ✅ | ❌ | ❌ | ❌ |
| **Physical Dispatch (`dispatch:record`)** | ❌ | ✅ | ❌ | ❌ | ❌ |
| **Customer Payments (`payment:record`)** | ❌ | ✅ | ❌ | ❌ | ❌ |
| **Start Production Run (`production:start`)** | ❌ | ❌ | ✅ | ❌ | ❌ |
| **Complete Run (`production:complete`)** | ❌ | ❌ | ✅ | ❌ | ❌ |
| **Record Overheads (`production:overhead`)** | ❌ | ✅ | ✅ | ❌ | ❌ |
| **Purchase Receipt (`purchase:record`)** | ❌ | ✅ | ✅ | ❌ | ❌ |
| **Read Inventory Balances** | ❌ | ✅ | ✅ | ✅ | ✅ |
| **View Audit Stock Ledger** | ❌ | ✅ | ❌ | ✅ | ✅ |
| **Auditor Reports & CSV Exports** | ❌ | ✅ | ❌ | ✅ | ✅ |
| **Executive Owner Dashboard** | ❌ | ✅ | ❌ | ❌ | ✅ |

*Object-Level Enforcement:* Salesmen are strictly restricted to assigned customers and orders where `salesmanId === user.id`. Querying other records returns HTTP 403.

---

## 6. Inventory Ledger & Database Architecture

### The Append-Only Movement Table (`StockMovement`)
Direct `UPDATE` and `DELETE` queries are blocked by PostgreSQL trigger `trg_protect_stock_movements`. Corrections must be posted as new signed `ADJUSTMENT` rows with an explicit audit reason.

```sql
-- Trigger installed via prisma/migrations/20261123160000_constraints_and_triggers/migration.sql
CREATE OR REPLACE FUNCTION protect_stock_movements()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'StockMovement is strictly append-only. UPDATE and DELETE operations are forbidden.';
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
```

### Movement Types
- `OPENING`: Initial stock ledger rows.
- `PURCHASE_RECEIPT` (+): Supplier receipts valued at purchase rate.
- `PRODUCTION_ISSUE` (-): Raw materials issued to batches at current moving WAC.
- `PRODUCTION_CONSUMPTION` (-): Packaging materials consumed in packing good packets.
- `PRODUCTION_WASTAGE` (-): Packaging scrap (e.g. damaged pouches) absorbed into packet cost.
- `PRODUCTION_OUTPUT` (+): Finished packets added to stock (materials + packaging).
- `SALES_DISPATCH` (-): Concurrency-locked physical deduction against posted invoice.
- `SALES_RETURN` (+): Credit note stock reversal back into inventory.
- `ADJUSTMENT` ($\pm$): Physical count discrepancies with mandatory reason.

---

## 7. BOM Design & 500 g Pack-Size Extensibility

The Bill of Materials is split into two layers:
1. **Shared Recipe BOM:** Formulates bulk dough at the `Product` level (flour 40 kg, oil 10 L, spice mix 1.2 kg per batch).
2. **Pack-Size Packaging BOM:** Formulates retail packaging per `ProductPackSize`:
   - Murukku 200 g: 200 pouches (200 pcs), 10 cartons (20 pkts/ctn), expected yield: 200 packets.
   - Murukku 500 g: 80 pouches (80 pcs), 8 cartons (10 pkts/ctn), expected yield: 80 packets.

**Data-Only Live Change:** Adding Murukku 500 g during an evaluation requires **zero code changes** and **zero schema migrations**. Inserting a `ProductPackSize` record and its packaging lines immediately activates the SKU across order entry, billing, and production runs.

---

## 8. Costing Methodology & FIFO Comparison

### Moving Weighted-Average Costing Formula
Upon each goods receipt:
$$\text{New Average Rate} = \frac{(\text{Prior Quantity} \times \text{Prior Average Rate}) + (\text{Receipt Quantity} \times \text{Receipt Rate})}{\text{Prior Quantity} + \text{Receipt Quantity}}$$

### Benchmark Step-by-Step Valuation
1. **Flour Opening Stock:** 100 kg @ ₹42.00 = ₹4,200.00.
2. **Flour Purchase Receipt:** 60 kg @ ₹45.00 = ₹2,700.00.
3. **New Weighted Average:** $\frac{4200 + 2700}{100 + 60} = \frac{6900}{160} = \mathbf{₹43.125000 / kg}$.
4. **Batch Material Cost:**
   - Flour: $40\text{ kg} \times ₹43.125 = ₹1,725.00$
   - Cooking Oil: $10.5\text{ L} \times ₹140.00 = ₹1,470.00$
   - Spice Mix: $1.2\text{ kg} \times ₹200.00 = ₹240.00$
   - 200 g Pouches (188 good + 6 scrap = 194 pcs): $194 \times ₹2.50 = ₹485.00$
   - Cartons (9 pcs): $9 \times ₹15.00 = ₹135.00$
   - *Total Material Expenditure:* $\mathbf{₹4,055.00}$
5. **Direct Operating Overheads:** Labour ₹1,200.00 + Power/Gas ₹600.00 = ₹1,800.00.
6. **Total Batch Cost:** $4055 + 1800 = \mathbf{₹5,855.00}$.
7. **Cost Per Good Packet:** $\frac{₹5,855.00}{188\text{ packets}} = \mathbf{₹31.143617} \approx \mathbf{₹31.14}$.
8. **Gross Margin:** $₹50.00 - ₹31.14 = \mathbf{₹18.86} \quad (37.72\%)$.

### Comparison: Moving Weighted-Average vs FIFO
- **Under Moving Weighted Average:** Flour issue = $40\text{ kg} \times ₹43.125 = ₹1,725.00 \implies$ Total Run Cost = ₹5,855.00 $\implies$ **₹31.14 per packet**.
- **Under First-In-First-Out (FIFO):** Flour issue consumed from opening 100 kg batch ($40\text{ kg} \times ₹42.00 = ₹1,680.00$) $\implies$ Total Run Cost = ₹5,810.00 $\implies$ **₹30.90 per packet**.
- *Design Note:* Moving weighted average is preferred because food manufacturing involves pouring dry ingredients into shared silos where physical FIFO tracking is artificial and error-prone.

---

## 9. Statutory GST & Invoicing Engine

- **Place of Supply:** Customer state code determines GST split:
  - **Intra-State (`stateCode === '33'`):** CGST 2.50% + SGST 2.50%, IGST 0.00%.
  - **Inter-State (`stateCode !== '33'`):** CGST 0.00%, SGST 0.00%, IGST 5.00%.
- **Gapless Sequence Locking:** Counter in `fiscal_year_counters` locked via `SELECT ... FOR UPDATE` inside the invoice transaction, formatted as `INV/26-27/0001` (14 chars).
- **Immutable Snapshot & On-The-Fly PDF:** Seller and buyer names, GSTINs, addresses, line items, and tax amounts are snapshotted in the database at posting time. PDFs are streamed on the fly via PDFKit, guaranteeing reprints produce identical content and totals.

---

## 10. Benchmark Verification Results (AGENTS.md Section 6)

Every metric in the official benchmark scenario is verified live through real domain service calls via `npm run benchmark`:

| # | Benchmark Check | Expected | Actual System Value | Result | Mathematical Derivation |
|:---:|:---|:---:|:---:|:---:|:---|
| **1** | Flour closing stock | `120.000` kg | `120.000` kg | ✅ **PASS** | 100 opening + 60 purchase − 40 production issue |
| **2** | Cooking oil closing stock | `19.500` L | `19.500` L | ✅ **PASS** | 30 opening − 10.5 production issue |
| **3** | Salt & spice mix closing stock | `3.800` kg | `3.800` kg | ✅ **PASS** | 5 opening − 1.2 production issue |
| **4** | 200 g pouches closing stock | `306.000` pcs | `306.000` pcs | ✅ **PASS** | 500 opening − 188 used − 6 defective scrap |
| **5** | Cartons closing stock | `21.000` pcs | `21.000` pcs | ✅ **PASS** | 30 opening − 9 cartons consumed |
| **6** | Finished goods after run | `238.000` pkts | `238.000` pkts | ✅ **PASS** | 50 opening + 188 production output |
| **7** | Finished goods after dispatch | `88.000` pkts | `88.000` pkts | ✅ **PASS** | 238 balance − 150 dispatched to Retailer A |
| **8** | Finished yield variance % | `-6%` | `-6%` | ✅ **PASS** | 188 actual vs 200 planned (-6.00%) |
| **9** | Finished yield variance flagged | `FLAGGED` | `FLAGGED` | ✅ **PASS** | Exceeds standard 3.00% tolerance threshold |
| **10** | Cooking oil variance % | `+5%` | `+5%` | ✅ **PASS** | 10.5 L actual vs 10.0 L planned (+5.00%) |
| **11** | Cooking oil variance flagged | `FLAGGED` | `FLAGGED` | ✅ **PASS** | Exceeds standard 3.00% tolerance threshold |
| **12** | Retailer A invoice taxable value | `7500.00` | `7500.00` | ✅ **PASS** | 150 packets $\times$ ₹50.00 unit price |
| **13** | Retailer A invoice CGST | `187.50` | `187.50` | ✅ **PASS** | ₹7,500.00 $\times$ 2.50% |
| **14** | Retailer A invoice SGST | `187.50` | `187.50` | ✅ **PASS** | ₹7,500.00 $\times$ 2.50% |
| **15** | Retailer A invoice grand total | `7875.00` | `7875.00` | ✅ **PASS** | ₹7,500 + ₹187.50 + ₹187.50 |
| **16** | Retailer A outstanding after payment | `3875.00` | `3875.00` | ✅ **PASS** | ₹7,875 total − ₹4,000 partial payment |
| **17** | Distributor B shortage flagged | `true` | `true` | ✅ **PASS** | Balance: 88, Order qty: 120 (Deficit: 32) |
| **18** | Distributor B shortage quantity | `32.000` pkts | `32.000` pkts | ✅ **PASS** | Prevents negative stock overdrawing |
| **19** | Cost per good packet | `31.14` | `31.14` | ✅ **PASS** | Run cost ₹5,855 / 188 pkts = ₹31.143617 |

*Overall Benchmark Score:* **19 / 19 Checks Passed (100.0%)**. See [`docs/BENCHMARK.md`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/docs/BENCHMARK.md).

---

## 11. Test Accounts & Credentials (Seeded for Demo)

The seed script loads 6 demo accounts with a shared development password:  
**Password:** `Password123!`

| Role | Account Email | Purpose & Context |
| :--- | :--- | :--- |
| **ADMIN** | `admin@demosnacks.dummy` | Verification desk, invoice creation, dispatch, payment, masters |
| **SALESMAN** | `salesman.a@demosnacks.dummy` | Salesman A (Tamil Nadu) — Mobile touch ordering |
| **SALESMAN** | `salesman.b@demosnacks.dummy` | Salesman B (Karnataka) — Mobile touch ordering |
| **PRODUCTION_SUPERVISOR**| `production@demosnacks.dummy` | Goods receipt, 2-stage production runs, scrap posting |
| **ACCOUNTANT_AUDITOR** | `auditor@demosnacks.dummy` | Read-only auditor registers, GST summary, stock ledger, CSV |
| **OWNER** | `owner@demosnacks.dummy` | Executive KPI dashboard (live queries, zero caching) |

---

## 12. Environment Variables Configuration

Copy `.env.example` to `.env`. All environment variables are validated at runtime via Zod (`src/schemas/env.schema.ts`):

```bash
PORT=3000
NODE_ENV=development
ALLOW_DEMO_SEED=true
ALLOW_DEMO_RESET=true
SESSION_SECRET=a-very-secure-random-secret-key-at-least-32-chars-long
DATABASE_URL=postgresql://user:password@localhost:5432/ordertoaudit?sslmode=disable
TEST_DATABASE_URL=postgresql://user:password@localhost:5432/ordertoaudit_test?sslmode=disable
```
*Security Guard:* Integration tests refuse to execute if `TEST_DATABASE_URL` equals `DATABASE_URL`. Demo reset and seeding refuse to execute in production unless explicitly enabled.

---

## 13. Testing & Verification Suite

```bash
# Run unit and integration tests (PostgreSQL required)
npm test

# Run TypeScript strict type-check
npm run type-check

# Run Next.js ESLint
npm run lint

# Reset database to opening seed state
npm run demo:reset

# Replay benchmark scenario (Steps 1–9) and generate docs/BENCHMARK.md
npm run benchmark

# Production build
npm run build
```

---

## 14. Documented Assumptions & Known Gaps

### Documented Assumptions
See full register in [`docs/ASSUMPTIONS.md`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/docs/ASSUMPTIONS.md):
- GST HSN `2106` standard for packaged savories.
- Default payment terms: Net due on invoice date (ageing calculated strictly from invoice date).
- Inventory valuation in `StockMovement` carries materials and packaging only; direct operating overheads are recorded in `ProductionRunOverhead` to preserve append-only ledger immutability.
- Moving weighted-average cost calculated to 6 decimal places (`NUMERIC(14,6)`).

### Known Gaps & Future Improvements
1. **Offline PWA Sync:** Client UUID idempotency is implemented on the server; full service-worker IndexedDB sync queue is deferred to Stage F.
2. **Barcode Scanning:** Manual barcode entry supported; camera-based scanning deferred.
3. **Multi-Language UI:** Field console currently rendered in English; Tamil dictionary scaffolding prepared for factory floor tablets.
4. **Direct Government E-Invoice / E-Way Bill Integration:** Not claimed or integrated; invoice numbers and PDF format adhere to GST 16-character sequence standards for third-party filing.

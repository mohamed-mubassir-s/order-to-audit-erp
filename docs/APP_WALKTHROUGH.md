# Order-to-Audit System: Complete Application Walkthrough & Video Script
**Author:** Mohamed Mubassir S  
**Purpose:** Comprehensive guide (in Simple English + Tanglish) covering every single route in `src/app/` for video demo recording and technical interview defense.

---

## Quick Navigation / Screen Index
1. [`/` & `/login`](#1-root---login-page) — Root Redirect & Role-Based Authentication
2. [`/dashboard`](#2-dashboard---executive-factory-dashboard--role-workspace) — Executive Live KPI Console & Role Workspaces
3. [`/production/purchases`](#3-productionpurchases---raw-material--packaging-goods-receipt) — Step 1: Raw Material & Packaging Inward (Moving Weighted Average)
4. [`/production`](#4-production---production-floor-console) — Shop Floor Hub & Batch Registers
5. [`/production/start-run`](#5-productionstart-run---stage-1-raw-material-issue) — Step 2: Stage 1 Raw Material Issue against BOM v1
6. [`/production/complete-run`](#6-productioncomplete-run---stage-2-output-packaging--scrap) — Step 3: Stage 2 Good Output, Packaging & Pouch Scrap
7. [`/production/runs/[id]/variances`](#7-productionrunsidvariances---batch-analysis-variance-engine--costing) — Step 8: Variances (±3% Tolerance), Overheads & Cost per Packet
8. [`/production/stock-summary`](#8-productionstock-summary---warehouse-stock-balances) — Real-Time Stock Aggregation ($\sum$ Ledger)
9. [`/production/stock-ledger`](#9-productionstock-ledger---append-only-audit-ledger) — Immutable Chronological Audit Trail & Source Links
10. [`/orders/new`](#10-ordersnew---salesman-mobile-order-entry) — Step 4 & Step 6: Mobile Salesman Quick Order Capture
11. [`/orders`](#11-orders---orders-desk--admin-verification) — Step 5 & Step 6: Admin Verification, Shortage Detection & Approval
12. [`/invoices`](#12-invoices---gst-tax-invoicing-streaming-pdf--cancellation) — Step 5: Gapless GST Invoice, Streaming PDF, WhatsApp Share & Credit Notes
13. [`/dispatch`](#13-dispatch---concurrency-safe-physical-dispatch-desk) — Step 5: Concurrency-Safe Warehouse Stock Release (`FOR UPDATE`)
14. [`/payments`](#14-payments---collections--receipt-recording) — Step 7: Overpayment-Guarded Customer Receipts & Outstanding Settlement
15. [`/reports`](#15-reports---auditor--financial-reports-hub) — Step 9: Reconciled Outward Registers, GSTR-1 Summary & Ageing Statements

---

## Video Recording Strategy & Presentation Flow

> **Demo Tip / Spoken Intro:**  
> *"Hello everyone! I am Mohamed Mubassir S. Today I am walking you through my individual prototype for the Order-to-Audit system built for a small packaged South Indian snack manufacturer in Tamil Nadu (Demo Snacks Pvt Ltd). The whole architecture is designed around two golden loops that intersect at finished goods stock: the **Production Loop** and the **Sales Loop**, feeding directly into an **Append-Only Stock Ledger** and **Monthly Auditor Reports**."*

---

## 1. Root (`/`) & Login Page (`/login`)

### 1. Who uses it & Why (Real Factory Use Case)
- **Roles:** All 5 factory roles — `Salesman A`, `Admin`, `Production Supervisor`, `Accountant / Auditor`, and `Owner`.
- **Factory Scenario:** Factory staff access the application from different devices: Salesmen login from low-end mobile phones on weak 4G networks in the field; Production Supervisors use rugged tablets on the hot shop floor; Admins, Accountants, and Owners use desktop computers in the office.

### 2. UI Elements, Input Fields, Buttons & Alerts
- **Email Address Input:** Clean input field accepting user email (e.g., `admin@demosnacks.dummy`).
- **Password Input:** Masked input field (`Password123!`).
- **Sign In Button:** Form submit button with loading spinner state (`Signing in...`).
- **Quick Demo Fill Badges:** 5 one-click pill buttons (`Salesman A`, `Admin`, `Production`, `Auditor`, `Owner`) that auto-fill credentials instantly for demo recording.
- **Error Alert Box:** Red alert box rendering server-side authentication error messages (e.g., invalid password, non-existent user).

### 3. Database & System Actions
- Validates credentials using `bcrypt` (cost factor 12) or Argon2id against the `User` table.
- Issues a stateless, secure, HTTP-only, SameSite session cookie (`demosnacks_session`).
- The root route `/` checks `getCurrentUser()`: if authenticated, redirects to `/dashboard`; if unauthenticated, redirects to `/login`.

### 4. Benchmark Connection
- Allows rapid switching between roles during the 9-step benchmark without manually re-typing credentials.

---

## 2. Dashboard (`/dashboard`) — Executive Factory Dashboard & Role Workspace

### 2.1 Who uses it & Why
- **Roles:** All roles see their personalized workspace navigation tiles; `OWNER` and `ADMIN` additionally see the live **Factory Executive KPI Console**.
- **Factory Scenario:** In traditional snack factories, the owner calls five different people every evening to ask: *"How many packets produced today? How much flour is left? Did Retailer A pay?"*. This dashboard eliminates phone calls by querying transactional tables directly in real-time.

### 2.2 UI Elements, Input Fields, Buttons & Alerts
- **Top Header:** Company branding (`Demo Snacks Pvt Ltd`), logged-in user name, active role badge (e.g. `OWNER`), and "Sign Out" button.
- **Live Queries Badge:** Green badge confirming zero caching—every number is computed dynamically.
- **7 Live Metric Cards:**
  1. *Today's Orders:* Total count and monetary value of orders placed today.
  2. *Pending Orders:* Orders in `SUBMITTED` status awaiting admin verification.
  3. *Finished Goods Stock:* Warehouse total packet count derived directly from the stock ledger.
  4. *Raw Material Alert Card:* Highlighted in red if any ingredient stock falls below its reorder level.
  5. *Variance Alerts Card:* Count of batch metrics exceeding the $\pm 3.00\%$ tolerance limit.
  6. *Outstanding Receivables:* Total unpaid customer dues and count of overdue invoices.
  7. *Today's Collections:* Total cash/bank receipts collected today.
- **Alert Feed Callouts:**
  - *Raw Material Low Stock Warning:* Red callout showing item name, current stock, and reorder threshold.
  - *Production Variance Callout:* Amber/red callout listing batch run number, metric name, variance %, and severity (`WARNING` or `CRITICAL`).
- **Role Workspace Cards:** Role-authorized workflow tiles (filtered via `getVisibleNavItems(user.role)`).

### 2.3 Database & System Actions
- Executes live SQL aggregations in `dashboardService.ts`:
  - `prisma.order.aggregate(...)` for today's and pending orders.
  - `prisma.stockMovement.groupBy(...)` for real-time warehouse packet balance.
  - `prisma.productionVariance.count({ where: { isFlagged: true } })` for batch anomalies.
  - `prisma.invoice.aggregate(...)` minus payments for net outstanding balance.

### 2.4 Tanglish Spoken Cues
> *"Inga Owner dashboard-la paatha, 7 real-time KPI cards irukku. Indha figures edhumae hardcode pannala, zero caching. Direct-ah PostgreSQL ledger and order tables-la irundhu live aggregate aagudhu. Raw material reorder level keela pona red alert kaatum, batch variance 3% thandina alert feed-la instant-ah trigger aagum."*

---

## 3. `/production/purchases` — Raw Material & Packaging Goods Receipt

### 3.1 Who uses it & Why (Real Factory Use Case)
- **Roles:** `PRODUCTION_SUPERVISOR` & `ADMIN`.
- **Factory Scenario (Step 1 of Benchmark):** A lorry arrives at the factory gate with 60 kg of flour from Annapoorna Flour Mills. The supervisor checks the delivery challan, weighs the bags, and enters the receipt directly into the system before the flour is unloaded into the storage silo.

### 3.2 UI Elements, Input Fields, Buttons & Alerts
- **Supplier Dropdown:** Lists active vendors with state (e.g. `Annapoorna Flour Mills (Tamil Nadu)`).
- **Item Category Dropdown:** `RAW` (Flour, Oil, Spices) or `PACKAGING` (Pouches, Cartons).
- **Material / Item Selector:** Dropdown grouped by category (`Raw Materials` and `Packaging Materials`).
- **Quantity Received Input:** Numeric input with 3 decimal precision (e.g., `60.000` kg).
- **Unit Rate Input:** Numeric input for purchase rate in rupees (e.g., `₹45.00`).
- **Confirm & Post Goods Receipt Button:** Green action button that posts the inward movement atomically.
- **Receipt History Register:** Table showing `Receipt #`, `Date`, `Supplier`, `Items Received`, `Taxable Value`, and `Total Amount`.

### 3.3 Database & Ledger Actions
- Executed inside a single **Prisma transaction**:
  1. Inserts a `PurchaseReceipt` and `PurchaseReceiptLine` record.
  2. Inserts an append-only row into `StockMovement`:
     - `movementType: 'PURCHASE_RECEIPT'`
     - `quantity: +60.000`
     - `unitCost: 45.000000`
     - `totalValue: 2700.00`
  3. **Moving Weighted Average Recalculation:**
     $$\text{Old: } 100\text{ kg} \times ₹42 = ₹4,200 \quad | \quad \text{New: } 60\text{ kg} \times ₹45 = ₹2,700$$
     $$\text{New Average} = \frac{4200 + 2700}{100 + 60} = \frac{6900}{160} = \mathbf{₹43.125000/kg}$$
     Updates `RawMaterial.currentMovingAverageCost` to exactly `43.125000`.

### 3.4 Benchmark Connection (Step 1)
- **Input:** Purchase 60 kg flour @ ₹45/kg.
- **Verification:** Flour stock goes from 100 kg to 160 kg. Weighted average cost shifts from ₹42.00 to ₹43.125/kg.

---

## 4. `/production` — Production Floor Console

### 4.1 Who uses it & Why
- **Roles:** `PRODUCTION_SUPERVISOR`, `ADMIN`, `OWNER`.
- **Factory Scenario:** The tablet landing screen mounted on the factory wall near the dough mixing station. Supervisors tap large touch-friendly tiles to issue materials, complete batches, and inspect runs.

### 4.2 UI Elements, Input Fields, Buttons & Alerts
- **Large Action Tiles (Tablet-Optimized):**
  - `📦 Goods Receipt` $\rightarrow$ Links to `/production/purchases`
  - `⚡ Start Production Run` $\rightarrow$ Links to `/production/start-run`
  - `✅ Complete Run` $\rightarrow$ Links to `/production/complete-run`
  - `📊 Stock Summary` $\rightarrow$ Links to `/production/stock-summary`
  - `📜 Stock Ledger` $\rightarrow$ Links to `/production/stock-ledger`
- **Recent Batch Runs Register Table:**
  - *Columns:* `Run #`, `Product`, `Started At`, `Status` (`IN_PROGRESS` or `COMPLETED`), `Output (pkts)` (e.g. `188 / 200`), `Cost / Pkt` (e.g. `₹31.14`), and `Actions`.
  - *Actions Button:* `Variances & Costing →` linking to `/production/runs/[id]/variances`.

---

## 5. `/production/start-run` — Stage 1 Raw Material Issue

### 5.1 Who uses it & Why
- **Roles:** `PRODUCTION_SUPERVISOR` & `ADMIN`.
- **Factory Scenario (Step 2 of Benchmark):** The mixing operator begins a fresh batch of Murukku. The supervisor opens Stage 1 on the tablet, loads the master BOM v1 recipe, checks flour, cooking oil, and spice stock, enters actual weighed quantities, and authorizes issuing ingredients to the mixing vessel.

### 5.2 UI Elements, Input Fields, Buttons & Alerts
- **Product Display:** Read-only card showing `Murukku`.
- **Pack Size Display:** Read-only card showing `Murukku 200g` (`MUR-200G`).
- **Batches Input:** Integer input for number of planned batches (default `1`).
- **Raw Material Issues List (Stage 1):**
  - *Flour Line:* Standard BOM = 40 kg per batch. Actual Issue input (default `40.000` kg).
  - *Cooking Oil Line:* Standard BOM = 10.0 L per batch. Actual Issue input (set to `10.500` L — 0.5 L over standard).
  - *Salt & Spice Mix Line:* Standard BOM = 1.2 kg per batch. Actual Issue input (`1.200` kg).
- **Confirm Raw Issues & Start Run Button:** Large blue button to initiate batch.

### 5.3 Database & Ledger Actions
- Atomic transaction in `productionService.ts` (`startRun()`):
  1. Creates `ProductionRun` with status `IN_PROGRESS` and pins `bomVersionId`.
  2. For each issued ingredient, acquires a row lock on inventory and verifies available balance.
  3. Inserts negative `StockMovement` rows:
     - `movementType: 'PRODUCTION_ISSUE'`
     - Flour: `-40.000 kg` @ ₹43.125 = ₹1,725.00
     - Cooking Oil: `-10.500 L` @ ₹140.00 = ₹1,470.00
     - Spice Mix: `-1.200 kg` @ ₹200.00 = ₹240.00
  4. Total issued raw material cost = ₹3,435.00.

### 5.4 Benchmark Connection (Step 2)
- Flour issued: 40 kg @ ₹43.125.
- Cooking oil issued: 10.5 L (+5% over standard).
- Spice mix issued: 1.2 kg.

---

## 6. `/production/complete-run` — Stage 2 Output, Packaging & Scrap

### 6.1 Who uses it & Why
- **Roles:** `PRODUCTION_SUPERVISOR` & `ADMIN`.
- **Factory Scenario (Step 3 of Benchmark):** Frying and packing are finished. The supervisor counts the finished packets sealed in the cooling area, counts cartons packed, and tallies pouches torn or rejected during sealing.

### 6.2 UI Elements, Input Fields, Buttons & Alerts
- **Select Active Run Dropdown:** Dropdown showing all batches currently `IN_PROGRESS`.
- **Actual Good Output (Packets) Input:** Amber highlighted box showing standard expected output (200 pkts) with input for actual good yield (entered as `188`).
- **Packaging Consumed Section:**
  - *200g Pouch:* BOM expects 200 pcs $\rightarrow$ Actual consumed input entered as `188` pcs.
  - *Carton (holds 20 pkts):* BOM expects 10 pcs $\rightarrow$ Actual consumed input entered as `9` pcs.
- **Defective Packaging Scrap / Wastage Section:**
  - *Scrap Quantity:* Input entered as `6` damaged pouches.
  - *Scrap Reason:* Text input (`Damaged pouches during packaging`).
- **Post Output & Complete Run Button:** Large button confirming Stage 2 completion.

### 6.3 Database & Ledger Actions
- Transaction in `productionService.ts` (`completeRun()`):
  1. Inserts positive finished goods `StockMovement`:
     - `movementType: 'PRODUCTION_OUTPUT'`
     - Quantity: `+188 packets`
  2. Inserts packaging `StockMovement` rows:
     - `movementType: 'PRODUCTION_CONSUMPTION'` for 188 pouches and 9 cartons.
     - `movementType: 'PRODUCTION_WASTAGE'` for 6 damaged pouches (₹15.00 absorbed into run cost).
  3. Computes variances and inserts audit rows in `ProductionVariance`:
     - Yield: 188 vs 200 = $-6.00\%$ (`WARNING`, `isFlagged: true`)
     - Oil: 10.5 vs 10.0 = $+5.00\%$ (`WARNING`, `isFlagged: true`)
     - Pouch: 194 total consumed vs 200 = $-3.00\%$ (`NORMAL`, not flagged)
     - Cartons: 9 vs 10 = $-10.00\%$ (`CRITICAL`, `isFlagged: true`)
  4. Updates `ProductionRun` status to `COMPLETED`.

### 6.4 Tanglish Spoken Cues
> *"Stage 2 complete panrappo, 188 good packets output poduvom. 6 pouches machine packing-la damage aachu nu wastage section-la poduvom. System enna pannum na, indha 6 damaged pouches oda cost ₹15-ai good packets cost koodavae absorb pannikkum! Cartons 9 used. Finished goods stock instant-ah 50 opening + 188 = 238 packets aaidum."*

---

## 7. `/production/runs/[id]/variances` — Batch Analysis, Variance Engine & Costing

### 7.1 Who uses it & Why
- **Roles:** `PRODUCTION_SUPERVISOR`, `ADMIN`, `OWNER`, `ACCOUNTANT_AUDITOR`.
- **Factory Scenario (Step 8 of Benchmark):** At shift end, the supervisor records the frying master's wages and LPG gas meter reading against this specific batch to review the exact cost per packet and unit margin.

### 7.2 UI Elements, Input Fields, Buttons & Alerts
- **Batch Header:** Run number, completion badge, product SKU, and tolerance threshold statement (3.00%).
- **Batch Costing & Profitability Breakdown:**
  - *Raw Material Cost:* ₹3,435.00
  - *Packaging Cost:* ₹620.00 (₹470 good pouches + ₹15 scrap + ₹135 cartons)
  - *Direct Labour Wages:* ₹1,200.00
  - *Power & Gas:* ₹600.00
  - *Total Run Cost:* **₹5,855.00**
  - *Good Packets Yield:* 188 pkts
  - *Cost Per Packet:* **₹31.14** (exact ₹31.143617)
  - *Selling Price:* ₹50.00
  - *Unit Margin:* **₹18.86 (37.7% margin)**
- **Planned vs Actual Variance Engine Table:**
  - *Columns:* `Category`, `Item / Metric`, `Planned Std`, `Actual`, `Variance %`, `Severity & Status`.
  - *Severity Badges (Text + Colour):*
    - `NORMAL (WITHIN TOLERANCE)` — Green (e.g., Pouch $-3.00\%$)
    - `WARNING (FLAGGED)` — Amber (e.g., Oil $+5.00\%$, Yield $-6.00\%$)
    - `CRITICAL (FLAGGED)` — Red pulsing badge (e.g., Cartons $-10.00\%$)
- **Direct Overheads Form:**
  - Dropdown: `LABOUR`, `POWER_GAS`, `MAINTENANCE`, `OTHER`.
  - Amount Input: e.g. `1200.00` and `600.00`.
  - Notes Input: e.g. `Shift frying wages`, `LPG gas cylinder`.
  - Button: `Record Batch Expense`.

### 7.3 Benchmark Connection (Step 8)
- Verifies exact batch cost ₹5,855.00 and unit cost ₹31.14.
- Proves edge-case compliance: Pouch $-3.00\%$ is unflagged; Oil $+5.00\%$ and Yield $-6.00\%$ are flagged warnings; Cartons $-10.00\%$ is flagged critical.

---

## 8. `/production/stock-summary` — Warehouse Stock Balances

### 8.1 Who uses it & Why
- **Roles:** All roles (`ADMIN`, `PRODUCTION_SUPERVISOR`, `ACCOUNTANT_AUDITOR`, `OWNER`).
- **Factory Scenario:** Routine physical inventory check. The storekeeper compares bags physically present in the warehouse against the system's live closing balance.

### 8.2 UI Elements, Input Fields, Buttons & Alerts
- Divided into 3 dedicated sections:
  1. **Raw Materials Table:** Flour, Cooking Oil, Salt & Spice Mix.
  2. **Packaging Materials Table:** 200g Pouches, Cartons.
  3. **Finished Goods Table:** Murukku 200g.
- **Table Columns:** `Item Name`, `Code / SKU`, `Inward Total`, `Outward Total`, `Closing Balance`, `Unit`, and `Ledger Link`.
- **View Ledger Button:** Deep-links directly to the item's append-only ledger statement.

### 8.3 Database & System Actions
- **Zero mutable balance column:** Closing balance is calculated dynamically using:
  $$\text{Closing Balance} = \sum(\text{StockMovement.signedQuantity})$$
  This eliminates race conditions and ensures mathematical integrity.

### 8.4 Benchmark Connection
- Shows Flour closing = `120.000 kg` (100 + 60 - 40).
- Cooking Oil closing = `19.500 L` (30 - 10.5).
- Spice Mix closing = `3.800 kg` (5 - 1.2).
- Pouches closing = `306 pcs` (500 - 188 - 6).
- Cartons closing = `21 pcs` (30 - 9).
- Finished Goods after run = `238 pkts` (50 + 188).
- Finished Goods after dispatch = `88 pkts` (238 - 150).

---

## 9. `/production/stock-ledger` — Append-Only Audit Ledger

### 9.1 Who uses it & Why (Auditor's Golden Screen)
- **Roles:** `ACCOUNTANT_AUDITOR`, `ADMIN`, `OWNER`.
- **Factory Scenario:** The statutory tax auditor inspects inventory records and asks: *"Prove to me why the flour balance is 120 kg and not 160 kg."* The auditor opens this page, selects Flour, and traces every transaction row-by-row.

### 9.2 UI Elements, Input Fields, Buttons & Alerts
- **Item Selector Form:** Dropdown to select any Raw Material, Packaging Material, or Finished Snack.
- **Audit Ledger Statement Table:**
  - *Columns:* `Date & Time`, `Movement Type`, `Reference / Source Document`, `Inward (+)`, `Outward (-)`, `Cumulative Balance`, `Unit Cost (₹)`, `User`.
- **Click-Through Reference Links:**
  - `Run #xxxxxx →` links to the exact production batch variance screen.
  - `Purchase (xxxxxx) →` links to the purchase receipt record.
  - `Invoice INV/26-27/0001 →` links to the customer tax invoice.

### 9.3 Database & Engine Protection
- Backed by PostgreSQL trigger `trg_protect_stock_movements`.
- Any direct `UPDATE` or `DELETE` query against `StockMovement` is blocked at the database engine level, throwing an exception. Corrections must be booked as new `ADJUSTMENT` rows.

---

## 10. `/orders/new` — Salesman Mobile Order Entry

### 10.1 Who uses it & Why
- **Roles:** `SALESMAN` (e.g. Salesman A, Salesman B) & `ADMIN`.
- **Factory Scenario (Step 4 & Step 6 of Benchmark):** Salesman A visits Retailer A in Madurai. While standing in the shop, he pulls out his phone, opens this screen, selects Retailer A, taps `+` to add 150 packets, and submits the order in under 20 seconds.

### 10.2 UI Elements, Input Fields, Buttons & Alerts
- **Mobile Header:** Back arrow, title `New Order Entry`, and green `Fast Mode` pill.
- **Customer Dropdown:** Displays assigned retailers with state (e.g., `Retailer A (Tamil Nadu)`). Displays GSTIN and state code (`33`).
- **Product Catalog Cards with Steppers:**
  - Murukku 200g card showing price (₹50.00 + 5% GST).
  - Quick touch steppers: `-10` and `+10` buttons and packet quantity display.
- **Live Cart Summary (Sticky Bottom Bar):**
  - Live Taxable value: e.g. `₹7,500.00`
  - Live GST (5%): e.g. `₹387.50`
  - Estimated Grand Total: e.g. `₹7,875.00`
- **Submit Order Button:** Large green touch button with packet count badge.
- **Idempotency Guard:** Automatically generates a client UUID (`crypto.randomUUID()`) on submission.
- **Success Screen:** Green checkmark, order number (e.g. `ORD-2627-0001`), and quick actions (`Take Another Order`, `View My Orders`).

### 10.3 Benchmark Connection
- **Step 4:** Salesman A orders 150 packets for Retailer A (Tamil Nadu).
- **Step 6:** Salesman B orders 120 packets for Distributor B (Karnataka).

---

## 11. `/orders` — Orders Desk & Admin Verification

### 11.1 Who uses it & Why
- **Roles:** `ADMIN` (approver) & `SALESMAN` (read own orders).
- **Factory Scenario (Step 5 & Step 6 of Benchmark):** In the factory billing office, the admin monitors incoming orders submitted by field salesmen. The admin checks warehouse stock availability, detects shortages, adjusts quantities if agreed with the customer, approves the order, or raises a GST tax invoice.

### 11.2 UI Elements, Input Fields, Buttons & Alerts
- **Status Badges:** `Submitted` (Amber), `Approved` (Blue), `Invoiced` (Purple), `Dispatched` (Emerald), `Rejected` (Rose).
- **Order Card Top Bar:** Order number, date/time, salesman name, customer name, customer state, and grand total.
- **Line Items Summary:** SKU, quantity, unit price, and line total.
- **Stock Availability Verification Panel (Admin Only):**
  - When stock is sufficient: Green badge `Stock Available`.
  - When stock is insufficient: Red badge `Shortage of 32 packets`. Displays: `Available: 88 | Ordered: 120 | Remaining after dispatch: -32`.
- **Admin Action Buttons:**
  - `Approve Order` Button (auto-disabled if shortage exists).
  - `Edit Quantity` Button (allows admin to adjust quantity down to available stock, e.g., from 120 to 88).
  - `Reject Order` Button (opens rejection reason prompt).
  - `Raise Tax Invoice` Button (creates legal gapless GST invoice).

### 11.3 Database & Concurrency Rules
- **Non-reservation rule:** Approving an order verifies credit but does *not* lock or deduct warehouse stock. Stock deduction is deferred to physical dispatch under a pessimistic row lock (`FOR UPDATE`), preventing ghost stock reservations.

### 11.4 Benchmark Connection
- **Step 5:** Admin inspects Retailer A's order of 150 pkts (Available stock: 238 pkts). Approves and clicks `Raise Tax Invoice`.
- **Step 6:** Admin inspects Distributor B's order of 120 pkts (Available stock: 88 pkts). System flags an explicit shortage of 32 packets and prevents accidental approval in full.

---

## 12. `/invoices` — GST Tax Invoicing, Streaming PDF & Cancellation

### 12.1 Who uses it & Why
- **Roles:** `ADMIN`, `ACCOUNTANT_AUDITOR`, `OWNER`.
- **Factory Scenario (Step 5 of Benchmark):** Once an order is approved, the billing clerk generates the official legal tax invoice for the delivery vehicle to carry.

### 12.2 UI Elements, Input Fields, Buttons & Alerts
- **Invoice Card Header:**
  - Gapless Invoice Number (e.g., `INV/26-27/0001`).
  - Status Badge: `Posted` or `Cancelled (CRN/26-27/0001)`.
  - GST Classification Badge: Green for intra-state CGST+SGST, Blue for `IGST Inter-State`.
- **Financial Details:** Taxable Value, CGST/SGST or IGST tax amounts, Grand Total.
- **Payment & Dispatch Status Strip:**
  - Amount Paid, Outstanding balance.
  - Dispatch Status: `Dispatched` or `Pending Dispatch`.
- **Action Buttons:**
  - `Stream PDF`: Opens dynamically rendered legal PDF invoice with amount in words.
  - `Share WhatsApp`: Launches pre-filled `wa.me` message with invoice details.
  - `Record Payment`: Shortcut to settle dues.
  - `Go to Dispatch Desk`: Shortcut to release goods from warehouse.
  - `Cancel Invoice`: Opens Credit Note cancellation modal.
- **Credit Note Cancellation Modal:**
  - Input: Reason for cancellation (mandatory).
  - Checkbox: `Reverse dispatched finished goods back to warehouse stock (SALES_RETURN)`. Checked by default.
  - Input: Reason required if unchecking stock reversal (e.g. destroyed in transit).

### 12.3 Legal GST Rules Enforced
- **Place of Supply:**
  - Seller state code: `33` (Tamil Nadu).
  - Retailer A (`33`): Intra-state $\rightarrow$ CGST 2.5% (₹187.50) + SGST 2.5% (₹187.50). Total = ₹7,875.00.
  - Distributor B (`29` Karnataka): Inter-state $\rightarrow$ IGST 5.0% (₹220.00 on 88 pkts). Total = ₹4,620.00.
- **Gapless Sequence Counter:** Uses atomic `SELECT ... FOR UPDATE` on `fiscal_year_counters` table. No numbers skipped even during concurrent billing.

---

## 13. `/dispatch` — Concurrency-Safe Physical Dispatch Desk

### 13.1 Who uses it & Why
- **Roles:** `ADMIN` & `PRODUCTION_SUPERVISOR`.
- **Factory Scenario (Step 5 of Benchmark):** The tempo is parked at the loading dock. The dispatch clerk confirms that 150 packets of Murukku have been physically loaded onto the truck and clicks confirm.

### 13.2 UI Elements, Input Fields, Buttons & Alerts
- **Awaiting Dispatch Section:**
  - Cards for all posted invoices not yet dispatched.
  - Invoice number, buyer name, order quantity vs warehouse stock.
  - Warning/Status indicator: `Current Warehouse Stock: 238 pkts (Available)`.
  - `Confirm Physical Dispatch` Button (with purple truck icon).
- **Recent Dispatch History Table:**
  - Columns: `Invoice No`, `Buyer`, `Packets`, `Dispatch Date`, `Handled By`.

### 13.3 Database Concurrency & Race Condition Defense
- Executed inside an atomic database transaction in `dispatchService.ts`:
  ```sql
  SELECT * FROM "ProductPackSize" WHERE id = :id FOR UPDATE;
  ```
- Locks the SKU row. Calculates live balance. If $\text{balance} < \text{dispatchQty}$, rolls back and throws `InsufficientStockError`.
- If two admins simultaneously attempt to dispatch the last 88 packets, only one succeeds; the second receives an explicit shortage error message.
- Inserts negative `StockMovement` row:
  - `movementType: 'SALES_DISPATCH'`
  - Quantity: `-150 packets`

### 13.4 Benchmark Connection
- Dispatches 150 packets for Retailer A. Finished goods stock drops from 238 to exactly **88 packets**.

---

## 14. `/payments` — Collections & Receipt Recording

### 14.1 Who uses it & Why
- **Roles:** `ADMIN` & `ACCOUNTANT_AUDITOR`.
- **Factory Scenario (Step 7 of Benchmark):** Retailer A pays ₹4,000 via NEFT against invoice `INV/26-27/0001` (Total ₹7,875). The accountant records the payment UTR to update accounts and reduce outstanding receivables.

### 14.2 UI Elements, Input Fields, Buttons & Alerts
- **Select Invoice Dropdown:** Lists all unpaid invoices with buyer name and remaining outstanding balance.
- **Invoice Overview Box:** Displays Invoice Total, Previously Paid amount, and Remaining Outstanding in bold.
- **Amount Input:** Numeric input for collection amount.
- **Pay Full Button:** One-click shortcut to auto-fill the full remaining outstanding amount.
- **Payment Method Dropdown:** `NEFT_RTGS`, `UPI`, `CHEQUE`, `CASH`.
- **Reference / UTR Number Input:** e.g. `UTR987654321`.
- **Notes Input:** Optional remarks.
- **Record Payment Receipt Button:** Emerald button with receipt icon.
- **Recent Receipts Table:** Shows `Invoice`, `Customer`, `Amount`, `Method`, `Reference`, `Date`, and `Received By`.

### 14.3 Database & Idempotency Rules
- **Overpayment Prevention:** If the user enters ₹8,000 against a ₹7,875 invoice, the submission is rejected with an explicit error.
- **Idempotency Key:** Carries client-generated UUID backed by a database unique constraint to prevent double-charging on network retry.
- Updates invoice `totalPaid` and recalculates customer outstanding balance in real time.

### 14.4 Benchmark Connection (Step 7)
- Payment of ₹4,000 recorded for Retailer A.
- Retailer A outstanding drops from ₹7,875 to exactly **₹3,875.00**.

---

## 15. `/reports` — Auditor & Financial Reports Hub

### 15.1 Who uses it & Why (Auditor Grade Console)
- **Roles:** `ACCOUNTANT_AUDITOR`, `ADMIN`, `OWNER`.
- **Factory Scenario (Step 9 of Benchmark):** At the end of the month, the chartered accountant reviews financial registers, reconciles sales with GST outward supplies, verifies inventory valuation, and exports CSV reports for GSTR-1 and GSTR-3B filings.

### 15.2 UI Elements, Tabs & CSV Exports
- **Date Range Filter Bar:** `startDate` to `endDate` inputs with a `Filter` button.
- **One-Click CSV Export Button:** Downloads auditor-formatted CSV files with metadata headers, timestamps, and column totals.
- **7 Dedicated Report Tabs:**
  1. **Sales Register:** Switchable views (`By Invoice`, `Customer-wise`, `Product-wise`). Shows Taxable value, CGST, SGST, IGST, and Grand Total.
  2. **GST Summary (GSTR-1 Format):**
     - Section B2B (registered buyers with GSTIN).
     - Section B2C (unregistered buyers).
     - HSN Summary table (HSN `2106`, taxable, tax rates).
     - Credit Notes summary.
  3. **Purchase Register:** Detailed supplier-wise inward receipts and purchases.
  4. **Stock Summary Report:** Opening stock, inward receipts, production issues, consumptions, scrap, and closing stock for every raw material and finished snack.
  5. **Production Cost & Yield Report:** Batch-by-batch actual vs standard consumption, yield variance %, direct overheads, and cost per packet.
  6. **Collections Report:** Chronological receipt of payments by method (NEFT, UPI, Cash).
  7. **Outstanding Dues & Ageing Report:** Customer-wise debt broken down into standard ageing buckets: `0–30 Days`, `31–60 Days`, `61–90 Days`, and `90+ Days`.

### 15.3 Reconciliation Proof
- A built-in mathematical invariant cross-check guarantees that:
  $$\sum \text{Sales Register Grand Total} = \sum \text{GST Summary Total Outward Supplies}$$
  Every paisa reconciles across registers without discrepancies.

---

## Summary of the 9-Step Benchmark Flow for Video Recording

| Step | Page to Open | Action to Perform | Key Spoken Point / Number to Highlight |
|:---:|:---|:---|:---|
| **1** | `/production/purchases` | Purchase 60 kg flour @ ₹45/kg | *"Flour stock becomes 160 kg. Moving weighted average updates to ₹43.125/kg."* |
| **2** | `/production/start-run` | Start Run: Issue 40 kg flour, 10.5 L oil, 1.2 kg spices | *"Stage 1 issue. Negative ledger rows. Cooking oil is 0.5 L over standard (+5%)."* |
| **3** | `/production/complete-run` | Complete Run: 188 pkts output, 9 cartons, 6 damaged pouches | *"Stage 2 output. 6 damaged pouches absorbed into cost. Finished stock = 238 pkts."* |
| **4** | `/orders/new` (Salesman A) | Order 150 pkts for Retailer A (Tamil Nadu) | *"Mobile fast entry under 20 seconds. Client UUID prevents duplicate orders."* |
| **5** | `/orders` $\rightarrow$ `/invoices` $\rightarrow$ `/dispatch` | Admin approves, raises invoice, dispatches 150 pkts | *"CGST+SGST ₹375. Invoice ₹7,875. Concurrency lock releases 150 pkts $\rightarrow$ Stock = 88 pkts."* |
| **6** | `/orders/new` (Salesman B) $\rightarrow$ `/orders` | Order 120 pkts for Distributor B (Karnataka) | *"Shortage detection! Stock has only 88 packets. System flags 32-packet deficit."* |
| **7** | `/payments` | Record ₹4,000 payment from Retailer A | *"Overpayment check active. Retailer A outstanding becomes exactly ₹3,875.00."* |
| **8** | `/production/runs/[id]/variances` | Add ₹1,200 labour & ₹600 power/gas | *"Total cost ₹5,855. Cost/pkt = ₹31.14. Unit margin = ₹18.86 (37.7%)."* |
| **9** | `/reports` | Inspect Sales Register, GST Summary & Stock Report | *"Zero discrepancies. Reconciled registers. Ready for GSTR-1 & auditor CSV export."* |

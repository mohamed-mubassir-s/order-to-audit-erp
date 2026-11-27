# Interview Notes & Architectural Defense (Order-to-Audit System)

This document provides spoken plain-English answers for the 14 core architectural questions, naming the exact implementation file and function for each.

---

### 1. Why PostgreSQL?
- **File:** [`prisma/schema.prisma`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/prisma/schema.prisma) and [`prisma/migrations/20261123160000_constraints_and_triggers/migration.sql`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/prisma/migrations/20261123160000_constraints_and_triggers/migration.sql)
- **Spoken Answer:** *"We chose PostgreSQL because manufacturing and audit compliance require strict ACID guarantees, row-level concurrency locking (`SELECT ... FOR UPDATE`), and arbitrary-precision `NUMERIC` types. Crucially, PostgreSQL supports native triggers (`trg_protect_stock_movements`), allowing us to enforce an immutable, append-only stock ledger directly at the database engine level, immune to ORM or code bugs."*

---

### 2. Why a ledger-based stock rather than a stored balance column?
- **File:** [`src/server/services/ledgerService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/ledgerService.ts) (`postMovement()`, `getBalance()`)
- **Spoken Answer:** *"A mutable balance column (`balance = balance - qty`) loses history, hides theft or waste, and causes lost updates under concurrency. Our `StockMovement` table is append-only: every transaction (purchase, run issue, pouch scrap, output, dispatch, return) inserts a signed row with timestamps, user IDs, unit costs, and document references. Current stock is simply $\sum(\text{signedQuantity})$. An auditor can trace every gram from raw purchase to invoice."*

---

### 3. Why Decimal.js and not standard JavaScript Numbers/floats?
- **File:** [`src/domain/money.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/domain/money.ts) (`toDecimal()`, `roundPaise()`, `roundUnitRate()`)
- **Spoken Answer:** *"JavaScript numbers are IEEE 754 binary floats that introduce drift on basic decimal arithmetic—for instance $0.1 + 0.2 \ne 0.3$, or our flour weighted average of ₹$43.125$. In GST and statutory accounting, a one-paisa rounding error breaks ledger reconciliation. We use `decimal.js` mapped to Postgres `NUMERIC`, maintaining 6 decimal places for rates and rounding half-up to paise only at invoice lines and totals."*

---

### 4. Why Weighted Average Costing (and how does it compare to FIFO)?
- **File:** [`src/domain/costing.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/domain/costing.ts) (`calculateMovingWeightedAverage()`, `calculateProductionRunCost()`)
- **Spoken Answer:** *"In small snack manufacturing, flour and cooking oil are poured into shared drums and silos, making physical FIFO batch tracking on the floor impractical. Moving weighted average recalculates cost dynamically upon each goods receipt. In our benchmark, purchasing 60 kg flour @ ₹45 combined with 100 kg opening @ ₹42 yields exactly ₹43.125/kg. Cost per packet is ₹31.14 under WAC vs ₹30.90 under FIFO."*

---

### 5. How does BOM versioning and the 500g pack size work?
- **File:** [`src/server/services/productionService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/productionService.ts) (`startRun()`, `completeRun()`)
- **Spoken Answer:** *"We decouple bulk recipe dough from retail packaging. Bulk ingredients (flour, oil, spices) are formulated at the Product level in `BomRecipeLine`. Adding Murukku 500 g is 100% data-only: insert one `ProductPackSize` row, its packaging lines (80 pouches, 8 cartons), and expected output (80 packets). Zero code changes or migrations. Each production run pins the active `bomVersionId` so future recipe changes never alter past batch costs."*

---

### 6. How is CGST/SGST vs IGST determined?
- **File:** [`src/domain/gst.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/domain/gst.ts) (`calculateGstSplits()`, `validateGstin()`)
- **Spoken Answer:** *"We compare the seller's state code (`33` for Tamil Nadu) with the customer's state code (`placeOfSupplyStateCode`). For intra-state buyers like Retailer A (`33`), GST is split equally into CGST 2.5% and SGST 2.5%. For inter-state buyers like Distributor B (`29` Karnataka), IGST applies at the full 5.0%. GSTIN state code prefixes are strictly validated, and unregistered customers are captured as B2C."*

---

### 7. How are negative stock and race conditions prevented during concurrent dispatch?
- **File:** [`src/server/services/dispatchService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/dispatchService.ts) (`recordDispatch()`) & [`src/server/services/ledgerService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/ledgerService.ts) (`lockItemRow()`)
- **Spoken Answer:** *"Order approval verifies credit and quantities but does not reserve inventory. Physical stock check happens during dispatch inside an atomic database transaction that locks the SKU row via `SELECT ... FOR UPDATE`. If balance is less than required, the transaction throws `InsufficientStockError` and rolls back. Two admins dispatching the last 88 packets in parallel cannot overdraw; the second receives an explicit shortage error."*

---

### 8. How does idempotency prevent duplicate orders and payments?
- **File:** [`src/server/services/orderService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/orderService.ts) (`createOrder()`) & [`src/server/services/paymentService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/paymentService.ts) (`recordPayment()`)
- **Spoken Answer:** *"Every order placement and payment carries a client-generated UUID `clientUuid` backed by a database unique constraint. If a salesman on a weak mobile network experiences a timeout and retries, the server catches the unique key collision and returns the existing record rather than double-booking inventory or charging the customer twice."*

---

### 9. How is the gapless invoice sequence guaranteed under concurrency?
- **File:** [`src/server/services/invoiceService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/invoiceService.ts) (`generateNextInvoiceNumber()`)
- **Spoken Answer:** *"Indian GST law strictly mandates gapless invoice numbers per financial year. Inside the invoice transaction, we lock the current sequence counter in `fiscal_year_counters` using `SELECT ... FOR UPDATE`, increment by 1, and format as `INV/26-27/0001` (14 chars, well within the 16-char GST limit). If any part of invoice creation fails, the counter rolls back with the transaction, preventing gaps."*

---

### 10. Why is PDF generation streamed on-the-fly from an immutable snapshot rather than saved to disk?
- **File:** [`src/server/services/pdfService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/pdfService.ts) (`generateInvoicePdf()`) & [`src/app/api/invoices/[id]/pdf/route.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/app/api/invoices/[id]/pdf/route.ts)
- **Spoken Answer:** *"When an invoice is posted, we capture an immutable snapshot of buyer details, seller details, HSN, rates, and tax splits into the database. PDFs are generated dynamically on demand using PDFKit. This eliminates storing files on disk, avoids stale document links, and guarantees that reprinting an invoice five years later reproduces identical legal content and totals."*

---

### 11. How does the variance engine calculate variance and assign severity?
- **File:** [`src/domain/variance.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/domain/variance.ts) (`calculateVariance()`)
- **Spoken Answer:** *"Variance is $\frac{\text{actual} - \text{planned}}{\text{planned}} \times 100$. A line is flagged only if absolute variance strictly exceeds the 3.00% tolerance. Exactly 3.00% (like pouch consumption 194 vs 200 = -3.00%) is `NORMAL` and unflagged. Between 3% and 6% (oil +5.00%, yield -6.00%) is `WARNING` (yellow). Above 6% (cartons -10.00%) is `CRITICAL` (red). Both text labels and colors are displayed for floor readability."*

---

### 12. How does the system handle credit notes and stock reversals?
- **File:** [`src/server/services/paymentService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/paymentService.ts) (`createCreditNote()`)
- **Spoken Answer:** *"Posted invoices are legally immutable and cannot be updated or deleted. Cancellation creates a sequential `CreditNote` linked to the invoice. By default, physical stock is reversed back to inventory (`reverseStock: true`) emitting a `SALES_RETURN` ledger row. An admin can disable stock return only by providing a mandatory audit reason (e.g., packets destroyed in rain during transit)."*

---

### 13. How are object-level authorization and role permissions enforced?
- **File:** [`src/server/auth/withAuth.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/auth/withAuth.ts) (`requirePermission()`) & [`src/server/auth/permissions.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/auth/permissions.ts)
- **Spoken Answer:** *"Security is enforced on the server inside every route handler and server action, never by merely hiding frontend buttons. Roles (Salesman, Admin, Supervisor, Auditor, Owner) are mapped to explicit permissions. In addition, object resolvers verify ownership: a salesman cannot view another salesman's orders or customer pricing even if they guess the order UUID in the request."*

---

### 14. What are your caching and scaling decisions (why no caching of stock or financials)?
- **File:** [`src/server/services/dashboardService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/dashboardService.ts) (`getOwnerDashboardData()`) & [`src/server/services/reportService.ts`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/src/server/services/reportService.ts)
- **Spoken Answer:** *"We deliberately cache zero inventory balances, customer receivables, or financial reports. A cached stock number risks overselling during concurrent dispatch, and cached receivables risk duplicate collection. Our queries run directly against indexed PostgreSQL tables in under 15 milliseconds. Because sessions and PDFs are stateless, horizontal scaling is achieved simply by running multiple app containers behind a reverse proxy."*

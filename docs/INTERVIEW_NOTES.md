# Interview Notes & Architectural Defense

This document captures plain-English explanations for interview defense during the 30-minute evaluation.

---

### 1. Why PostgreSQL?
We chose PostgreSQL because food manufacturing and sales require strict ACID compliance, relational integrity, row-level concurrency locking (`SELECT ... FOR UPDATE`), and exact `NUMERIC` types to avoid decimal drift. Furthermore, PostgreSQL supports raw SQL triggers and CHECK constraints which guarantee that our inventory ledger is strictly append-only even against accidental ORM mutations.

### 2. Why a ledger-based stock rather than a stored balance column?
A stored balance column (`stock = stock - qty`) is prone to lost updates, race conditions, and provides zero traceability for an auditor. An append-only ledger (`StockMovement`) records every single event (opening balance, purchase receipt, production issue/scrap/output, sales dispatch, adjustments) with timestamps, users, unit costs, and references. The balance is the sum of ledger movements. If an adjustment is needed, it must be recorded as a new signed adjustment row with an audit reason.

### 3. Why Decimal and not standard JavaScript Numbers/floats?
JavaScript numbers are IEEE 754 double-precision floats, which cannot accurately represent fractions like $0.1$ or weighted averages like ₹$43.125$/kg without rounding errors. In financial accounting and GST compliance, 1 paisa of rounding drift breaks audit reconciliation between the sales register and the GST summary. We use `decimal.js` and Postgres `NUMERIC` with precise rounding rules applied only at invoice line and invoice total levels.

### 4. Why Weighted Average Costing?
In small-scale food manufacturing, raw materials like flour or oil are purchased in varying quantities and prices and poured into common storage silos/drums. Tracking physical FIFO batches at the flour-bag level on the floor is impractical and error-prone for workers. Moving weighted average dynamically adjusts cost with each purchase receipt, providing accurate, stable batch costing without artificial batch tracking.

### 5. How does BOM versioning and the 500g pack size work?
We decouple recipe ingredients from packaging materials:
- **Shared Recipe BOM:** Flour, cooking oil, and spice mix are defined per bulk dough batch at the Product level.
- **Pack-size specific packaging:** Murukku 200g specifies 200g pouches (200 pcs) and cartons (10 pcs). Murukku 500g specifies 500g pouches (80 pcs) and cartons (8 pcs, 10 pkts/ctn).
- Every production run records the specific BOM version ID used, ensuring that modifying future recipes does not alter historic batch costs or variance calculations.

### 6. How is CGST/SGST vs IGST determined?
By comparing the Seller's State Code (`33` for Tamil Nadu) with the Buyer's Place of Supply (Customer state code). If matching (intra-state), GST is split equally into CGST (2.5%) and SGST (2.5%). If different (e.g. Karnataka `29`), IGST (5.0%) applies at the full rate.

### 7. How are negative stock and duplicate orders prevented?
- **Negative stock:** Dispatch operations run inside an atomic database transaction using `SELECT ... FOR UPDATE` on finished-goods stock. If `available < required`, the transaction aborts with an insufficient stock error.
- **Duplicates:** Every order submission and payment includes a client-generated UUID idempotency key enforced by a unique index in PostgreSQL. Resubmitting returns the existing record rather than double-charging or double-dispatching.

# Project State: Order-to-Audit System

**Last Updated:** Nov 23, 2026  
**Current Phase:** Phase 2 (Foundation) — Scope Override Applied (Time-Critical Benchmark Focus)

## 1. Scope Override & Streamlined Plan
Per user scope override, build strictly what the benchmark scenario and Must-have list require:
- **Skipped unless requested:** Dashboard, XLSX/PDF reports (CSV only, except GST invoice PDF), PriceList/CustomerPrice, MonthlyOverheadAllocation, StockAdjustment UI, StoredVarianceResult (variance calculated on read), DB rate limiting (use in-memory), Playwright e2e, all Stretch goals.
- **Kept (Core Non-Negotiables):** Append-only stock ledger, ACID transactions with row locks, Decimal arithmetic, server-side RBAC, audit logging on key actions, GST invoice PDF streaming, minimal credit note, tests for stock, tax and variance.
- **Execution Phases:**
  - **A) Finish Phase 2:** Migrations committed, seed script with benchmark masters & opening ledger rows, test suite for opening stock sum and append-only constraints.
  - **B) Domain & Core Backend 1:** Auth, Master data APIs, Ledger service, Purchase receipt, Production run (two-stage issue & completion).
  - **C) Core Backend 2 & Sales:** Orders, Approval, GST Invoice + PDF streaming, Dispatch with stock locks, Payments.
  - **D) Costing & Reporting:** Cost per packet engine, CSV exports, automated benchmark runner script (`npm run benchmark`), cross-check tests.
  - **E) Documentation & Final Delivery:** README, DESIGN.md, interview defense guide, Docker verify. UI remains functional and mobile-friendly for salesman with zero decorative polish.

## 2. Current Status
- Database migrations (`init` and `constraints_and_triggers`) applied to dev and test databases (`d3dc76f`).
- Append-only trigger and domain CHECK constraints verified live on Postgres.
- `resetTestDb()` helper active and tested.
- Proceeding with seed script and Phase 2 test suite.

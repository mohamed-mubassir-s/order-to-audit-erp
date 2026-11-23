# Project State: Order-to-Audit System

**Last Updated:** Nov 23, 2026  
**Current Phase:** Phase 1 (Architecture) - Finalized (v1.2.0), Awaiting Final User Review & Approval to Start Phase 2

## 1. Status Overview
- Repository initialized with git.
- Master brief established at `AGENTS.md`.
- Problem statement established at `docs/PROBLEM_STATEMENT.md`.
- System Requirements Specification completed at `docs/REQUIREMENTS.md`.
- Domain assumptions finalized and updated at `docs/ASSUMPTIONS.md`.
- System Architecture Specification finalized at `docs/ARCHITECTURE.md` (v1.2.0).
- Plain-English interview defense notes maintained at `docs/INTERVIEW_NOTES.md`.
- Exhaustive 12-point contradiction review across `PROBLEM_STATEMENT.md`, `AGENTS.md`, and `REQUIREMENTS.md` completed (zero conflicts found).
- Exit gate for Phase 1: User review and approval of finalized `docs/ARCHITECTURE.md` before starting Phase 2 (Database schema & migrations).

## 2. Key Decisions & Rationale
- **Late Overheads & Material-Only Stock Valuation:** `StockMovement` is strictly append-only. Finished-goods inventory valuation is materials plus packaging only. At Step 3 run completion, the `PRODUCTION_OUTPUT` ledger row is valued at $₹4,055.00$ for 188 pkts ($₹21.569149$/pkt). In Step 8, direct run overheads (labour ₹1,200, power/gas ₹600) are entered into `ProductionRunOverhead`. Comprehensive cost per packet ($₹31.14$) and margin ($₹18.86$) are computed dynamically by `costingService.ts` without mutating historical ledger rows.
- **Opening Stock Valuation (50 Packets):** Valued at standard BOM material cost at opening rates: $₹3,970 / 200 = \mathbf{₹19.85}$ per packet (total ₹992.50). Recorded in `docs/ASSUMPTIONS.md` as an assumption that does not affect any benchmark check.
- **Entity Tiering & Phase 2 Creation Plan:** Every entity tagged as `[Must]`, `[Should]`, or `[Stretch]`. Phase 2 will create all `Must` entities plus the `Should` entities that the benchmark scenario directly executes (`SUPPLIER`, `PURCHASE_RECEIPT`, `PURCHASE_RECEIPT_LINE`, `PAYMENT`, `PRODUCTION_RUN_OVERHEAD`, `RATE_LIMIT_BUCKET`). Entities deferred to later phases: `PRICE_LIST`, `CUSTOMER_PRICE` (Phase 6), `MONTHLY_OVERHEAD_ALLOCATION` (Phase 8).
- **Atomic Stored Variance Capture:** `StoredVarianceResult` is written in the **same transaction** as run completion (`completeRun`), capturing the tolerance used (snapshotted from `SystemSettings`, 3.00%), severity (`NORMAL`, `WARNING`, `CRITICAL`), and variance percentages.
- **Immutable Invoice Snapshot & On-the-Fly PDF Streaming:** Invoices snapshot full seller and buyer master data and line details at posting. The PDF route `/api/invoices/[id]/pdf` streams dynamically on-the-fly via `@react-pdf/renderer` with no local disk file dependencies. Reprints have **identical content and totals** (automated reprint tests compare extracted text and financial totals rather than raw binary hashes due to PDF timestamps).
- **Salesman Pricing Controls & Customer Price Overrides:** In mobile order entry, unit price defaults to `ProductPackSize.sellingPrice` or overrides to `CustomerPrice` if configured for that customer. The price remains strictly read-only for the salesman. Admin modifies price/qty only during verification (audited).
- **Credit Note UI & Stock Reversals:** Credit note cancellation modal has "Reverse Stock to Inventory" checked by default (`reverseStock: true`, Must). Unchecking it requires a mandatory written justification (Should).
- **500 g Carton Packaging Assumption:** The 500 g pack size specifications (80 pouches, 8 cartons holding 10 packets each, expected yield 80 packets per batch) is explicitly recorded in `docs/ASSUMPTIONS.md` as an **invented example for interview demonstration of data-only extensibility**, not a benchmark scenario fact.
- **10 Production-Hardening Rules:** Mapped to exact decisions (Build for rate limiting, CI/CD, Docker, API gateway; Light for circuit breaker; Limited for caching; Optional for reverse proxy; Document only for load balancing; Do not build for service discovery and Kubernetes).

## 3. Open Questions & Risks
- All architectural and operational questions have been resolved with the user.
- Zero open contradictions across project documents.
- Ready to proceed to Phase 2 (Database Schema & Migrations) upon user exit-gate approval.

## 4. How to Run & Test
- Documentation phase: no application or database code yet.
- Git status: uncommitted documentation changes awaiting user commit.

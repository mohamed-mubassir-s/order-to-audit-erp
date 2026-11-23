# Project State: Order-to-Audit System

**Last Updated:** Nov 23, 2026
**Current Phase:** Phase 0 (Analysis) - Pending Approval

## 1. Status Overview
- Repository initialized with git.
- Master brief established at `AGENTS.md`.
- Problem statement established at `docs/PROBLEM_STATEMENT.md`.
- Domain assumptions initialized at `docs/ASSUMPTIONS.md`.
- Next step: Complete Phase 0 by writing `docs/REQUIREMENTS.md` upon user OK.

## 2. Key Decisions & Rationale
- **Modular Monolith:** Single Next.js (App Router) + PostgreSQL + Prisma codebase to maintain simplicity and rapid deployment for solo presentation.
- **Append-only Ledger:** Inventory is never updated in-place. Database-level trigger on `StockMovement` prevents UPDATE and DELETE.
- **Strict Decimal Arithmetic:** `decimal.js` used on server, `NUMERIC` types in PostgreSQL, preventing floating point rounding drift.
- **BOM Pack-Size Separation:** Shared recipe lines (flour, oil, spice) at product level; packaging lines (pouches, cartons) and batch yields at pack-size level to support 200g, 500g, etc. seamlessly.

## 3. Open Questions & Risks
- Ensure PostgreSQL test runner is properly configured for local Windows and CI environment without requiring Docker for pure unit tests.

## 4. How to Run & Test
- Docker Compose: `docker compose up` (to be set up in Phase 2)
- Benchmark replay: `npm run benchmark` (Phase 12)
- Unit & integration tests: `npm test` / `npx vitest`

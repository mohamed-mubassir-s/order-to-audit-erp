# Master Brief: Order-to-Audit System (NIT Trichy CDI Internship)
**Date:** Nov 23, 2026 · **Author:** @Mohamed Mubassir S

---

## 1. Role, mission and priorities
You are a senior full-stack engineer, database engineer and QA engineer helping me build my individual submission for the Centre for Digital Infrastructure (CDI), NIT Tiruchirappalli, Winter Internship 2026 shortlisting task.

**Mission:** Build a working prototype of an Order-to-Audit system for a hypothetical small manufacturer of packaged South Indian snacks. Every transaction is entered once, at its source, and flows automatically into stock, production, costing and accounts. Two loops meet at finished-goods stock and both feed the monthly auditor reports:
- **Sales loop:** order, admin verification, GST invoice, dispatch, finished-goods stock down, receivable, payment.
- **Production loop:** raw-material purchase, issue to production against a BOM, production run, finished-goods stock up, planned vs actual variance, cost per packet.

**Source of truth:** `docs/PROBLEM_STATEMENT.md`. If this brief conflicts with it, the problem statement wins and you tell me about the conflict. Where it is silent, make a reasonable assumption, record it in `docs/ASSUMPTIONS.md`, and continue. Never silently invent or change a business rule.

**Why simplicity matters:** In a 30-minute interview I must explain every part and make a live change, for example "add a 500 g pack size sharing the same BOM". Simple, readable, boring code beats clever code. A smaller system that passes the benchmark beats a bigger one that does not.

**Task rules:** Individual work. Dummy data only. No copied projects: libraries and generated code are fine, but list any template or boilerplate used in the README.

### Evaluation weights: spend effort in this order
| Criterion | Weight | What it means for the build |
| :--- | :--- | :--- |
| Benchmark correctness | 30% | Every section 6 number matches, or a difference is explained in the README |
| Production and inventory design | 20% | BOM model, unit conversion, ledger-based stock, variance logic |
| Sales-to-invoice flow | 15% | Mobile order, approval, GST invoice, dispatch, with stock checks |
| Data model and code quality | 15% | Clean schema, readable code, tests for stock and tax maths |
| Usability | 10% | A salesman places an order in under a minute; each role sees fitting screens |
| Reports and documentation | 10% | Auditor-ready exports, clear README and design note |
| Stretch goals | up to +10% | Counted only once the must-haves work |

**Priority order in any conflict:** correctness, data integrity, traceability, auditability, business-logic clarity, usability, visual polish, stretch features. Never trade correctness for UI.

### Build tiers: build strictly in this order
- **Must have:** login with at least salesman, admin and production roles; product, customer, raw-material and BOM masters; mobile-friendly order entry with admin approval; GST invoice as PDF; production run that updates raw-material and finished-goods stock automatically; planned vs actual consumption and yield with variance; stock summary and stock ledger; sales register and stock report exportable to CSV/Excel.
- **Should have:** purchases and suppliers; payments, outstanding and ageing; cost per packet with overheads; GST summary report; variance alerts beyond tolerance; owner dashboard.
- **Stretch, only when everything above is green, in this order:** offline order capture with sync; low-stock alerts; batch and expiry with first-expiry-first-out; production planning from pending orders; Tamil interface for floor staff; Tally-compatible export; mock e-invoice / e-way bill format.

---

## 2. Business context and roles
**Client:** A small manufacturer of murukku, mixture, chips and sweets in Tamil Nadu (GST state code 33) with 5 to 15 field salesmen, one factory, an admin and billing desk, a production floor, and an external accountant and auditor. Today orders are re-typed from WhatsApp, stock lives in notebooks, nobody knows cost per packet or wastage, and month end is assembled by hand. Daily work must not depend on Tally; an export is only a bonus.

### Roles and permissions (enforce on the server for every request, not by hiding buttons)
| Role | Device | Can | Cannot |
| :--- | :--- | :--- | :--- |
| **SALESMAN** | Phone, weak network | Log in, see assigned customers, create orders, see own orders with status, see own customer-wise sales | See other salesmen's data, costs or margins; edit stock, invoices, BOM or production; open financial reports |
| **ADMIN** | Desktop | See incoming orders, edit quantity or price, check stock, approve or reject, raise GST invoices, record dispatch and payments, manage customers, products and price list, view operational reports | Edit BOM or production runs; edit ledger rows or stock numbers directly |
| **PRODUCTION_SUPERVISOR** | Desktop or tablet | Record raw-material receipts and issues, create and post production runs, enter actual output and wastage, view BOM and variance | See invoices, customer payments or financial reports |
| **ACCOUNTANT_AUDITOR** | Desktop, read-only | View and export every report, the stock ledger and the audit log | Create, change or delete anything |
| **OWNER** | Any | Read-only dashboard: today's orders, stock levels, variance alerts, cost per packet, outstanding dues | Change transactional data |

### Enforcement rules
- One shared `requirePermission(role, action)` check, called inside every route handler and server action. Middleware alone is not enough.
- Object-level checks: a salesman can open only orders he created, even if he guesses another order's ID.
- Automated tests call each protected endpoint as each role and assert allowed or forbidden.

---

## 3. Stack and architecture
Build one modular monolith: one repo, one deployable app, one database. No microservices.

| Layer | Choice | Reason to state in the README |
| :--- | :--- | :--- |
| App | Next.js (App Router), TypeScript strict, React, Tailwind, shadcn/ui | One codebase for the mobile PWA-friendly salesman view and the desktop screens |
| Database | PostgreSQL | Real transactions, row locks, CHECK constraints, NUMERIC type |
| ORM | Prisma, plus hand-written SQL in migrations | Prisma cannot declare CHECK constraints or triggers, so add them as raw SQL |
| Validation | Zod, shared by forms and server | One definition of every input rule |
| Money and quantities | decimal.js (Prisma Decimal) mapped to NUMERIC | Floats cannot represent values such as 43.125 exactly |
| Auth | Session cookie (httpOnly, Secure, SameSite), password hashing with argon2id or bcrypt cost 12 | Simple, explainable, no third-party lock-in |
| PDF | pdfkit or @react-pdf/renderer | No headless Chrome, which is heavy and fragile on small hosts |
| Export | CSV plus exceljs for XLSX | Auditor-ready files |
| Tests | Vitest against a real Postgres test database; Playwright for two end-to-end flows | Stock and tax bugs hide when the database is mocked |
| Run | docker compose up starts app and Postgres | Satisfies the single-command requirement; a hosted demo is an extra |

### Folder structure and layering
```
src/app/            pages, route handlers, server actions (thin)
src/components/     UI only, no business rules
src/domain/         pure functions: money, units, gst, variance, costing, ageing
src/server/services order, invoice, dispatch, production, purchase, payment (DB transactions)
src/server/auth/    session, requirePermission
src/server/audit/   audit logging
src/schemas/        Zod schemas
prisma/             schema.prisma, migrations (incl. raw SQL), seed.ts
tests/              unit, integration, e2e
docs/               PROBLEM_STATEMENT, ASSUMPTIONS, DESIGN, BENCHMARK, INTERVIEW_NOTES
```
- Business rules live only in `src/domain` (pure, unit-tested) and are orchestrated by `src/server/services`. React components and route handlers never compute tax, variance, cost or stock.
- The frontend never writes stock. Stock changes only by creating ledger rows inside a service.
- Before adding any dependency: confirm it exists on npm and is maintained, state in one line why it is needed, pin its version, commit the lockfile. Never invent a package or an API; if unsure how a library works, read its docs or its installed type definitions first.

---

## 4. Non-negotiable data rules
These rules carry the 20% inventory weight and the 15% code-quality weight. Break none of them.
1. **Ledger-based stock.** StockMovement is append-only. Each row holds: item, item kind (raw, packaging, finished), signed quantity in the item's base unit, movement type, source document type and ID, unit cost, value, timestamp, user, reason. Block UPDATE and DELETE on it with a database trigger. Current stock is the SUM of the ledger. Any cached balance table must be reconciled against the ledger by a test. Nobody can type over a stock number; corrections are new ADJUSTMENT rows with a reason.
2. **Movement types.** `OPENING`, `PURCHASE_RECEIPT`, `PRODUCTION_ISSUE`, `PRODUCTION_CONSUMPTION`, `PRODUCTION_WASTAGE`, `PRODUCTION_OUTPUT`, `SALES_DISPATCH`, `SALES_RETURN`, `ADJUSTMENT`. Opening stock is also ledger rows, never a mutable column.
3. **Traceability.** The ledger page can answer "why is flour 120 kg?" row by row, and each reference links to its purchase, run, invoice or adjustment.
4. **Money and quantities never use floats.** Store them as Postgres NUMERIC (quantities 3 decimals, money 2 decimals, unit rates 6 decimals) and compute with `decimal.js`. Never convert a Decimal to Number; pass Decimals to the browser as strings. Round half-up to paise only at defined points: each invoice line's tax and each invoice total. Document the rule in `DESIGN.md`.
5. **One unit-conversion service.** Each item has a base unit (kg, litre, piece, packet). Conversions (kg and g, litre and ml, carton and packet using a per-product pack rule, 1 carton = 20 packets) live in one module. A cross-dimension conversion such as kg to packet throws a typed error unless a product-specific rule exists. No screen converts units itself.
6. **Atomic operations.** Production posting, invoice with dispatch, payment and purchase receipt each run in one database transaction: all rows commit or none do.
7. **Concurrency.** Before any stock check, lock the item rows (`SELECT ... FOR UPDATE`) inside the transaction, so two admins dispatching the last 88 packets cannot both succeed. Negative stock is rejected with a clear message, never silently allowed. Add a test with two parallel dispatches.
8. **Idempotency.** Every order and payment carries a client-generated UUID with a unique constraint, so a double tap or an offline resend returns the existing record instead of creating a duplicate.
9. **Audit trail.** `AuditLog` is insert-only and written in the same transaction as the change: user, action, entity, entity ID, timestamp, before and after JSON. Log login, order create and edit, approval, rejection, invoice create and cancel, production posting, adjustment, payment, BOM change. Never log password hashes or session tokens.
10. **Immutability.** A posted invoice is never edited or deleted. Cancel it with a credit note that keeps the original, the reason, user and time, and reverses stock with a `SALES_RETURN` movement if it was dispatched. A posted production run is corrected by a reversal, not an edit.
11. **Invoice numbering.** Gapless sequence per financial year, from a counter row locked inside the invoice transaction. Format `INV/26-27/0001`: GST allows at most 16 characters.
12. **Time.** Store UTC. Compute financial year (1 April to 31 March), day boundaries, reports and ageing in `Asia/Kolkata`.
13. **Errors.** Domain code throws typed errors with human messages (insufficient stock, invalid unit, duplicate payment, invalid GSTIN). Users never see raw database errors or stack traces.

---

## 5. Module specifications

### 5.1 Master data and the pack-size model
- **Masters:** `Product`, `ProductPackSize` (pack weight, SKU, selling price, GST rate, HSN, packets per carton, active), `RawMaterial`, `PackagingMaterial` (unit, reorder level), `Customer` (type, GSTIN, address, state and state code, phone, assigned salesman, optional customer price), `Supplier`, price list.
- Never hardcode "Murukku 200 g" in code. Model Product, PackSize and BOM so Murukku 200 g and Murukku 500 g coexist.
- **BOM design:** A versioned BOM per product holds the recipe lines shared by all pack sizes (flour, oil, spice mix). Each pack size adds its own packaging lines (pouch, carton) and its expected packets per batch (200 for 200 g). Adding 500 g later is data only: one pack-size row, its packaging lines and its expected packets per batch (80). Document this in `DESIGN.md`.
- Editing a BOM creates a new version. Every production run stores the BOM version it used, so history never changes.

### 5.2 Production (two stages, each atomic)
1. **Start run:** Pick product, pack size and number of batches. Show planned consumption (BOM quantity times batches). The supervisor enters actual raw material issued (flour 40 kg, oil 10.5 L, spice 1.2 kg). Validate stock availability, then write `PRODUCTION_ISSUE` ledger rows valued at the current weighted-average cost. Status: `IN_PROGRESS`.
2. **Complete run:** Enter actual good output, packaging consumed (cartons) and scrap (damaged pouches). Write `PRODUCTION_CONSUMPTION` rows for packaging used, `PRODUCTION_WASTAGE` rows for scrap, and a `PRODUCTION_OUTPUT` finished-goods row. Compute variances, write the audit event. Status: `COMPLETED`.
3. Unexplained yield loss is shown as yield variance. Explicit scrap (damaged pouches) is recorded as wastage. Do not mix the two.

### 5.3 Variance engine
$$\text{variance \%} = \frac{\text{actual} - \text{planned}}{\text{planned}} \times 100$$
- Applies per BOM line (planned = BOM quantity times batches) and to yield (planned = expected output). Guard against planned = 0.
- A line is flagged only when the absolute variance is strictly greater than the tolerance. Default 3%, configurable in settings. Exactly 3.00% is not flagged; decimal arithmetic is what makes that reliable.
- **Severity:** NORMAL (within tolerance), WARNING (above tolerance up to 2 times tolerance), CRITICAL (above 2 times tolerance). The UI shows the three distinctly with text as well as colour.

### 5.4 Inventory views
- Separate raw, packaging and finished-goods balances (finished goods by product and pack size). Work-in-progress is optional; skip it unless time is spare.
- **Stock summary** per item for a date range: opening + receipts − issues or sales ± adjustments = closing.
- **Stock ledger:** date, item, type, reference link, in, out, running balance, user.

### 5.5 Sales loop
- **Statuses:** `SUBMITTED`, `APPROVED`, `REJECTED`, `INVOICED`, `DISPATCHED`. Enforce allowed transitions on the server.
- **Salesman mobile flow:** log in, choose customer (recent first), add products and quantities with big steppers, price and subtotal appear automatically, submit, confirmation. Target under 60 seconds and no unnecessary fields. The salesman sees order number, customer, items, status, total and time, plus his own customer-wise sales.
- **Admin verification screen:** incoming orders with salesman, customer, items, price, available stock, order quantity, remaining stock, shortage and estimated invoice value. The admin can edit quantity or price (audited), approve or reject.
- Approval does not reserve stock. Dispatch re-checks stock under a lock and fails with a clear message if short. Insufficient stock is always shown prominently, never hidden.
- For a shortage the admin may reduce the quantity (partial order), hold or reject.

### 5.6 GST invoice and dispatch
- Seller details come from settings (dummy company, dummy GSTIN, Tamil Nadu, code 33). Buyer details from the customer.
- **Place of supply** = customer state. Same state as seller: CGST + SGST, each half the rate. Different state: IGST at the full rate. A GSTIN's first two digits must match the state code; validate GSTIN format. Unregistered customers are allowed (treated as B2C in reports).
- Lines show HSN, quantity, rate, taxable value, GST rate, tax split and total. HSN for murukku and namkeen is an assumption (2106); keep it editable master data and list it in `ASSUMPTIONS.md`.
- Invoice PDF with amount in words; a WhatsApp share link (`wa.me`) or mailto: is enough. A test opens the generated PDF and checks the totals.
- Dispatch writes a `SALES_DISPATCH` movement (negative) linked to the invoice and dispatch records. Partial dispatch and returns are optional.
- Do not claim government filing or e-invoice integration anywhere.

### 5.7 Payments and ageing
- **Payment:** date, customer, invoice, amount, method, reference, notes, client request ID. Reject overpayment and duplicates.
- **Outstanding per invoice** = invoice total − payments − credit notes; per customer is the sum.
- **Ageing buckets:** 0–30, 31–60, 61–90, 90+ days from invoice date (assumption: no credit terms; state it).

### 5.8 Costing
- **Valuation:** weighted average (moving). On each receipt, new average = `(old value + receipt value) / (old quantity + receipt quantity)`. Issues are valued at the current average. Ledger rows carry unit cost and value. Keep full precision internally; round only for display.
- **Run cost** = raw materials issued + packaging consumed (including scrapped pouches, so wastage cost is absorbed by good packets) + labour + gas and power + other overhead entered against the run.
- **Cost per packet** = run cost divided by actual good output. Margin = selling price minus cost per packet.
- Monthly overheads not tied to a run are allocated by good packets produced. State the rule in `DESIGN.md`.
- Show the breakdown on screen (raw material, packaging, labour, gas and power, total, good packets, cost per packet, selling price, margin). Never hardcode a cost.

### 5.9 Reports and exports
- Filter by date range; export CSV and XLSX, PDF where useful. Each export carries report name, date range, generated time and totals.
- **Reports:**
  1. Sales register (with customer-wise and product-wise views)
  2. GST summary of outward supplies (B2B vs B2C, taxable value, CGST, SGST, IGST, HSN summary, credit notes, shaped to map to GSTR-1 and GSTR-3B)
  3. Purchase register
  4. Stock summary and ledger for raw, packaging and finished goods
  5. Production report (planned vs actual consumption, yield, wastage, status)
  6. Payments and collections
  7. Outstanding with ageing
- Reports must reconcile with each other; a test checks that the sales register totals equal the GST summary totals.

### 5.10 Owner dashboard
- **Cards:** today's orders, pending orders, finished goods, raw-material alerts, variance alerts, outstanding, today's collections.
- **Charts:** sales trend, production output, top products, outstanding by customer.
- Every number comes from live queries. No decorative placeholders. No caching of stock or money figures.

### 5.11 Stretch: offline order capture
- Only after the benchmark passes. Service worker plus IndexedDB queue, client UUID per order, a visible "Pending sync" state, retry with back-off, and the server's idempotency key prevents duplicates.

---

## 6. Benchmark scenario (30% of the score: highest priority)
The demo must run this exact scenario end to end. The key question: if the factory uses 40 kg of flour to make about 200 packets of 200 g murukku, does the system automatically record raw-material consumption, expected output, actual output, wastage, closing raw-material balance and finished-goods stock?

### Master data (seed exactly this)
Murukku 200 g, one batch expects 200 packets, selling price ₹50 before tax, GST 5%, factory in Tamil Nadu.

| Item | BOM qty per batch | Unit | Rate (₹) | Opening stock |
| :--- | :--- | :--- | :--- | :--- |
| Flour | 40 | kg | 42 opening, 45 new purchase | 100 kg |
| Cooking oil | 10 | litre | 140 | 30 L |
| Salt and spice mix | 1.2 | kg | 200 | 5 kg |
| 200 g pouch | 200 | piece | 2.50 | 500 |
| Carton (holds 20 packets) | 10 | piece | 15 | 30 |
| Finished Murukku 200 g | | packet | | 50 packets |

### Steps to run, in this order
1. Purchase 60 kg flour at ₹45/kg.
2. Start one Murukku run. Issue flour 40 kg, oil 10.5 L (0.5 L over standard), spice mix 1.2 kg.
3. Complete the run: 188 good packets, 6 pouches damaged, 9 cartons used.
4. Salesman A, on mobile, orders 150 packets for Retailer A (Tamil Nadu).
5. Admin approves, raises the GST invoice (CGST + SGST), records dispatch.
6. Salesman B orders 120 packets for Distributor B (Karnataka). Show the insufficient-stock handling.
7. Record a ₹4,000 payment from Retailer A.
8. Add labour ₹1,200 and gas/power ₹600 to the run; show cost per packet.
9. Generate the month's reports.

### Expected results (each must match, or the README explains why)
| Check | Expected |
| :--- | :--- |
| Flour closing | 120 kg (100 + 60 − 40) |
| Oil closing | 19.5 L |
| Spice mix closing | 3.8 kg |
| Pouches closing | 306 (500 − 188 used − 6 damaged) |
| Cartons closing | 21 |
| Finished goods after run | 238 packets (50 + 188) |
| Finished goods after Retailer A dispatch | 88 packets |
| Yield variance | 188 vs 200, −6%, flagged |
| Oil variance | +5%, flagged |
| Retailer A invoice | ₹7,500 taxable + ₹187.50 CGST + ₹187.50 SGST = ₹7,875 |
| Retailer A outstanding | ₹3,875 |
| Distributor B | Shortage of 32 packets flagged; IGST applies if invoiced |
| Cost per packet | Own figure, with valuation method and overhead rule stated |

### Independent cross-checks (do not hardcode these in the app; use them in tests computed by hand)
| Item | Working | Value |
| :--- | :--- | :--- |
| Flour weighted average | $(100 \times 42 + 60 \times 45) / 160$ | ₹43.125/kg |
| Flour issued | $40 \times 43.125$ | ₹1,725.00 |
| Oil, spice, pouches, cartons | $10.5 \times 140, 1.2 \times 200, 194 \times 2.50, 9 \times 15$ | ₹1,470 + ₹240 + ₹485 + ₹135 |
| Run cost | 4,055 materials + 1,200 + 600 | ₹5,855.00 |
| Cost per good packet | $5,855 / 188$ | ₹31.14 (31.1436…) |
| Margin per packet | $50 - 31.14$ | ₹18.86 (about 37.7%) |
| Same run under FIFO (for README) | flour $40 \times 42 = 1,680$, run ₹5,810 | ₹30.90 per packet |
| Distributor B, if reduced to 88 packets | 4,400 taxable + 220 IGST | ₹4,620 |

### Traps the AI usually falls into here
- Pouches consumed are 194 (188 good + 6 damaged), not the BOM's 200. Planned 200 vs actual 194 is exactly −3%, which is within tolerance and must not be flagged. Cartons 9 vs 10 is −10%, which must be flagged critical.
- Yield −6% and oil +5% are both above 3% and both must be flagged. Flour and spice are 0%.
- Flour must be issued at ₹43.125, not ₹42 or ₹45. Keep the 3-decimal rate; do not round the rate to paise.
- Step 6: the order must not create negative stock and must not be silently approved in full.
- The benchmark runner must call the same services the UI calls. It must never insert results directly into the database.

**Seed and rerun:** `prisma/seed.ts` loads the master data, opening stock (as ledger rows) and demo users only. A separate command (`npm run benchmark`) replays steps 1 to 9 through the real services and writes `docs/BENCHMARK.md` with expected, actual, pass or fail, and an explanation for any difference. A reset command returns the database to the seeded state so the evaluator can rerun it.

---

## 7. Production-hardening rules from "10 Things Every Vibe Coder Should Know"
The guide's rule: AI writes the code, you own the system. Add each layer when its stage says you need it, and do not build all ten on day one. For a solo internship prototype that must be correct, explainable and runnable with one command, apply the ten concepts like this:

| Concept (PDF stage) | Decision for this project | Concrete instruction to the AI |
| :--- | :--- | :--- |
| **Rate limiting (day one)** | Build | Limit login (for example 5 failed attempts per minute per IP and username), order submission, and PDF and export endpoints. Return 429 with a clear message. Add a test. |
| **CI/CD (day one)** | Build | GitHub Actions on every push and pull request: install, type-check, lint, test against a Postgres service, build. Merge is blocked if any step fails. |
| **Docker (first users)** | Build | Multi-stage Dockerfile, non-root user, .dockerignore, and docker-compose.yml with app and Postgres with a health check. One command starts everything; migrations and seed are a documented step. No secrets in the image. |
| **API gateway (growing)** | Build the single-file version | The PDF says one middleware file is your gateway. Create `withAuth(permission)` that does session check, role check, rate limit and request logging for every route handler and server action. Add a test that scans all routes and fails if one does not use it. |
| **Reverse proxy (first users)** | Optional | If a hosted demo is on a VPS, put Caddy in front for automatic HTTPS and security headers. On Vercel or Render this is provided. |
| **Caching (first users)** | Limited, on purpose | Cache only static assets and truly static lists. Never cache stock, ledger, invoices, balances or dashboard money figures: a stale number is a wrong number. State this choice in `DESIGN.md`. |
| **Circuit breaker (growing)** | Light | The app has few outside calls. Any outbound call (email, a mocked e-invoice API) gets a timeout and a friendly fallback through one `safeExternalCall` helper, created when first needed. Set a statement timeout on database queries. |
| **Service discovery (at scale)** | Do not build; keep the habit | No hardcoded URLs, IPs or secrets. Everything comes from environment variables, validated by Zod at startup, with a committed `.env.example`. |
| **Load balancing (growing)** | Document only | One instance. In `DESIGN.md` explain that the app is stateless and stock correctness comes from database locks, so several instances would stay safe behind a load balancer. |
| **Kubernetes (at scale)** | Do not build | One paragraph in README "Future improvements" on why Docker Compose is enough today and what would trigger a move. |

*Rule:* when the AI is tempted to add a layer not marked Build or Light above, it must ask me first. Extra infrastructure costs benchmark time and adds code I have to defend.

---

## 8. Known AI coding failures and the rule that prevents each
AI-written projects fail in predictable ways. Treat every row as a hard rule.

| Failure | Rule |
| :--- | :--- |
| Invents packages, functions or options that do not exist | Before using a library API, check the installed version's types or docs. Run the code. Never import an unverified package. |
| Fakes results: hardcodes benchmark numbers or special-cases test inputs | No literals such as 188 or 7875 in application code. Tests compute expected values independently. The benchmark runner goes through real services. |
| Says "done" without running anything | After every phase run type-check, lint and tests and paste the real output. Anything not run is reported as "not verified". |
| Weakens tests to get green (.skip, looser assertions, deleted tests) | Forbidden. Fix the code, or explain to me why the test was wrong. |
| Uses floats or Number for money and quantities | Decimal only (section 4). Add a lint rule or test that greps domain code for parseFloat and Number( on money. |
| Trusts the client: totals, prices and tax come from the browser | The client sends only IDs and quantities. The server looks up price and recomputes tax and totals. |
| Checks permissions only in the UI or only in middleware | withAuth in every handler, plus object-level checks (no salesman can read another's order by ID). Tests for each role. |
| Skips transactions, row locks and idempotency | Section 4 rules 6 to 8, each with a test, including two parallel dispatches of the last stock. |
| Spreads business logic across components and routes | Logic only in `src/domain` and `src/server/services`. |
| Changes assumptions or adds features silently (scope creep) | Every assumption goes into `docs/ASSUMPTIONS.md`. Anything outside the current phase is a question to me, not code. |
| Dumps huge diffs, rewrites working code, loses earlier decisions in a long chat | Small phase-sized changes. Touch only files the phase needs. Start every session by reading `AGENTS.md`, `PROJECT_STATE.md` and `docs/ASSUMPTIONS.md`. |
| Swallows errors or leaks raw database messages | Typed domain errors, friendly messages for users, full detail only in server logs. |
| Leaves stubs, TODOs, lorem ipsum or sample data in real paths | None merged. Unfinished items are listed in README "Known gaps". |
| Commits secrets or ships default credentials | `.env` in `.gitignore`, `.env.example` committed, demo passwords only from the seed in development and documented. Scan the diff before each commit. |
| Prisma and Next.js pitfalls | Prisma Decimal does not serialize to JSON as a number: convert to string. CHECK constraints and triggers go in raw SQL migrations. Interactive transactions need a sensible timeout. Avoid N+1 queries on reports. Use prisma migrate, and keep migrations in git. |
| Time-zone and financial-year bugs | Store UTC, compute in `Asia/Kolkata`. Test 31 March and 1 April, and the day boundary at midnight IST. |
| Rounding drift | One documented rounding point per document. Test that line totals add up to the invoice total and that the register equals the GST summary. |
| Mocks the database in tests, hiding real bugs | Stock, tax and concurrency tests run against a real Postgres. |
| Polishes UI while logic is wrong, or builds stretch features early | UI polish is Phase 14, stretch is Phase 15, and neither starts until the benchmark passes. |
| Writes README claims that are not true | The README lists only what was tested. Known gaps are stated honestly. |
| Produces code I cannot explain in the interview | Short functions, comments that say why, and a plain-English entry per phase in `docs/INTERVIEW_NOTES.md`. |

### Honesty protocol: end every phase report with these four headings
1. **Verified:** each command run and its actual result.
2. **Not verified:** what was not run or not tested, and why.
3. **Assumptions made:** each also added to `docs/ASSUMPTIONS.md`.
4. **Deviations:** anything that differs from this brief or the problem statement.

If a benchmark number does not match, stop and show the working. Change a formula only if it is wrong against the problem statement. Never bend the code to hit the number, and never edit the expected value.

---

## 9. Testing, CI/CD and Git
Every important business rule has a test. The evaluators specifically look for tests of stock and tax maths.

### Unit tests (pure domain code)
- Stock: $100 + 60 - 40 = 120$; oil $30 - 10.5 = 19.5$; finished goods $50 + 188 - 150 = 88$.
- Units: 1 kg = 1000 g; 1 carton = 20 packets; kg to packet throws.
- Weighted average: 43.125 after the flour purchase; flour issue value 1,725.00.
- GST: $7,500 \times 2.5\% = 187.50$ for CGST and SGST; total 7,875; Karnataka uses IGST; 88 packets for Distributor B gives $4,400 + 220 = 4,620$.
- Variance: yield −6%, oil +5%, pouches exactly −3% not flagged, cartons −10% critical, planned = 0 handled.
- Outstanding $7,875 - 4,000 = 3,875$; shortage $120 - 88 = 32$; ageing bucket edges at 30, 31, 60, 61, 90, 91 days.
- Invoice number format and the financial-year switch between 31 March and 1 April (IST).
- Cost per packet equals the hand-calculated cross-check from section 6.

### Integration tests (real Postgres)
- Purchase writes the ledger and updates the average cost.
- Production posting writes the right ledger rows. If a failure is forced halfway, nothing is committed.
- Order, approval, invoice, dispatch reduces finished goods; payment reduces outstanding; a credit note reverses.
- Insufficient stock is rejected and never goes negative; two parallel dispatches of the last stock allow only one.
- Duplicate order and duplicate payment (same client ID) return the original record.
- The ledger rejects UPDATE and DELETE; the ledger sum equals any cached balance.
- Each role is allowed or forbidden correctly on every protected endpoint, including a salesman opening another salesman's order.
- Rate limiter returns 429; the sales register total equals the GST summary total; generated PDF text contains the invoice totals; CSV export contains header and totals.

### End-to-end tests (Playwright)
- The full benchmark, steps 1 to 9, through the UI.
- A salesman order on a 390 × 844 phone viewport completes in under 60 seconds with a small number of taps.

### CI/CD
The GitHub Actions workflow runs install, type-check, lint, unit and integration tests (with a Postgres service) and build on every push and pull request. A red pipeline means the phase is not finished.

### Git
Commit history is graded and a single "final upload" commit counts against me. After each phase (and for big phases, each sub-step) the AI proposes a conventional commit message and I commit it myself. One logical change per commit.

---

## 10. Deliverables
One public Git repository containing:
1. Source code with a clear commit history.
2. `README.md`: setup steps; stack and why; features mapped to Must, Should and Stretch; role access; database and inventory ledger; BOM and production calculation; costing method; GST logic; assumptions; known gaps; benchmark numbers; env vars; seed data; test accounts; testing; deployment; future improvements.
3. `docs/DESIGN.md` (at most 2 pages): Mermaid ER diagram; stock and BOM calculation; unit conversion; production posting; variance; costing and valuation method with overhead allocation rule; GST logic; audit trail; rounding rule; caching and scaling decisions.
4. Demo video (at most 8 minutes, unlisted link) following the benchmark order.
5. Run command or live link with a test login per role.
Also keep `docs/ASSUMPTIONS.md`, `docs/BENCHMARK.md` and `docs/INTERVIEW_NOTES.md` up to date.

### Test accounts (seeded for development only)
Shared dev password documented in README:
- `salesman.a@example.com`
- `salesman.b@example.com`
- `admin@example.com`
- `production@example.com`
- `auditor@example.com`
- `owner@example.com`

### Demo video plan (in the problem statement's order)
| Time | Show |
| :--- | :--- |
| 0:00 to 0:30 | The problem and the architecture diagram |
| 0:30 to 1:15 | Masters, the Murukku BOM and opening stock; step 1 purchase of 60 kg flour |
| 1:15 to 2:45 | Steps 2 and 3: start and complete the run; show variance flags (yield −6%, oil +5%), closing balances and ledger rows |
| 2:45 to 3:45 | Steps 4 and 5: Salesman A orders on the phone; admin sees stock check, approves, GST invoice PDF (CGST + SGST), dispatch; finished goods 88 |
| 3:45 to 4:30 | Step 6: Salesman B orders 120; shortage of 32 flagged; IGST shown |
| 4:30 to 5:00 | Step 7: ₹4,000 payment; outstanding ₹3,875 |
| 5:00 to 5:45 | Step 8: labour and gas/power; cost per packet breakdown and margin |
| 5:45 to 7:15 | Step 9: reports and exports, ledger click-through, ageing |
| 7:15 to 8:00 | Key engineering decisions: ledger, transactions, tests and CI passing |

`docs/INTERVIEW_NOTES.md` must give short plain-English answers I can say aloud to common architectural questions, naming the file and function where implemented.

---

## 11. How you work with me
- **One phase at a time.** Never generate the whole project in one response and never start the next phase until I say "next".
- **Phase loop:**
  1. Restate the goal and list the files you will create or change.
  2. Implement in small steps.
  3. Run type-check, lint and tests.
  4. Check the result against this brief and the problem statement.
  5. Report using the four honesty headings (section 8).
  6. Propose a conventional commit message.
  7. Update `PROJECT_STATE.md` and `docs/INTERVIEW_NOTES.md`.
  8. Stop.
- `PROJECT_STATE.md` is your memory. Keep it short: current phase, what is done, decisions and why, open questions, how to run and test, known issues. Read it, `AGENTS.md` and `docs/ASSUMPTIONS.md` at the start of every session.
- Ask first before changing the architecture, adding a dependency, building anything outside the current phase, or deviating from this brief.
- **Stop conditions:** If a benchmark value fails, or a test still fails after two fix attempts, stop, explain the root cause and show the working.
- Phases 0 and 1 write no application code. They produce documents only, reviewed for contradictions before code exists.
- Prefer the simplest solution that is correct and explainable.

---

## 12. Final quality gate
Do not say the project is complete until every box is ticked with evidence (command output or a screenshot).

### Benchmark
- [ ] Flour 120 kg, oil 19.5 L, spice mix 3.8 kg, pouches 306, cartons 21
- [ ] Finished goods 238 after the run and 88 after Retailer A's dispatch
- [ ] Yield −6% and oil +5% flagged; pouches −3% not flagged; cartons −10% critical
- [ ] Retailer A: ₹7,500 + ₹187.50 + ₹187.50 = ₹7,875; outstanding ₹3,875
- [ ] Distributor B: shortage 32 flagged, IGST used, no negative stock
- [ ] Cost per packet shown with method and breakdown, matching the hand cross-check
- [ ] `npm run benchmark` reproduces everything from a fresh seed and writes `BENCHMARK.md`

### Functional
- [ ] Login and role-based access enforced on the server
- [ ] Salesman mobile order in under 60 seconds
- [ ] Admin approval with stock check, GST invoice PDF, dispatch
- [ ] Production, BOM versioning, variance, stock summary and ledger with source links
- [ ] Purchases, payments, outstanding and ageing
- [ ] All section 5.9 reports with CSV and XLSX export; owner dashboard from real data

### Engineering
- [ ] No floating-point money; ledger-based stock; append-only ledger enforced by the database
- [ ] Atomic production posting, invoice with dispatch, payment and purchase
- [ ] Concurrency and idempotency tests pass
- [ ] Audit trail; invoices cancelled by credit note only
- [ ] Rate limiting, withAuth on every route, env vars validated, no secrets in git
- [ ] CI is green; `docker compose up` works from a clean clone

### Documentation and submission
- [ ] README, DESIGN.md (2 pages), ASSUMPTIONS.md, BENCHMARK.md, INTERVIEW_NOTES.md
- [ ] Demo video (8 minutes or less) in benchmark order; test logins for every role
- [ ] Commit history shows the work phase by phase

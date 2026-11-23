# Order-to-Audit System: System Requirements Specification
**Document Version:** 1.1.0 · **Date:** Nov 23, 2026 · **Phase:** Phase 0 (Analysis)
**Project:** Centre for Digital Infrastructure (CDI), NIT Tiruchirappalli — Winter Internship 2026
**Author:** @Mohamed Mubassir S

---

## 1. Introduction & Mission
The objective is to specify a single modular monolithic Order-to-Audit system for a packaged South Indian snacks manufacturer in Tamil Nadu (GST State Code: 33). The system integrates two core loops:
1. **Sales Loop:** Salesman mobile ordering $\rightarrow$ Admin price/quantity verification $\rightarrow$ Stock coverage check $\rightarrow$ GST Tax Invoice $\rightarrow$ Concurrency-locked dispatch $\rightarrow$ Finished-goods inventory reduction $\rightarrow$ Accounts receivable & payments.
2. **Production Loop:** Raw material purchase receipts $\rightarrow$ Moving weighted-average cost valuation $\rightarrow$ Bill of Materials (BOM) issue $\rightarrow$ Two-stage atomic production run $\rightarrow$ Finished-goods inventory addition $\rightarrow$ Planned vs actual variance analysis $\rightarrow$ Batch unit costing & profit margin calculation.

Both loops converge at finished-goods inventory and feed into auditor-ready monthly tax, stock, and financial reports.

---

## 2. Entities and Relationships

### 2.1 Entity Model & Classification
The domain comprises seven logical clusters:
1. **IAM & Security:** `User`, `Role`, `UserSession`, `RateLimitBucket`, `AuditLog`.
2. **Product Master & Packaging Hierarchy:** `Product`, `ProductPackSize`, `RawMaterial`, `PackagingMaterial`, `Supplier`.
3. **Bill of Materials (BOM):** `Bom`, `BomVersion`, `BomRecipeLine`, `BomPackagingLine`.
4. **Inventory & Movement Ledger:** `StockMovement` (append-only ledger).
5. **Purchasing & Production Execution:** `PurchaseReceipt`, `PurchaseReceiptLine`, `ProductionRun`, `ProductionIssueLine`, `ProductionPackagingLine`, `ProductionWastageLine`.
6. **Sales, Dispatch & Billing:** `Customer`, `Order`, `OrderLine`, `Invoice`, `InvoiceLine`, `DispatchRecord`, `CreditNote`, `FiscalYearCounter`.
7. **Accounts Receivable & Settlements:** `Payment`.

### 2.2 Key Entities & Attributes

#### IAM & Audit
- **`User`**: `id`, `name`, `email` (unique), `passwordHash` (argon2id), `role` (`SALESMAN` | `ADMIN` | `PRODUCTION_SUPERVISOR` | `ACCOUNTANT_AUDITOR` | `OWNER`), `active` (boolean), `createdAt`.
- **`UserSession`**: `id`, `userId`, `tokenHash`, `expiresAt`, `ipAddress`, `userAgent`, `createdAt`.
- **`AuditLog`**: `id` (bigserial), `userId`, `action` (`CREATE` | `UPDATE` | `APPROVE` | `REJECT` | `CANCEL` | `POST` | `LOGIN`), `entity` (string, e.g., `Order`, `Invoice`), `entityId` (string), `timestamp` (UTC), `beforeState` (nullable JSON), `afterState` (JSON).

#### Master Data
- **`Product`**: `id`, `name` (e.g., "Murukku"), `code` (unique, e.g., "PRD-MUR"), `description`, `active` (boolean).
- **`ProductPackSize`**: `id`, `productId` (FK $\rightarrow$ Product), `packWeightGrams` (numeric, e.g., 200, 500), `sku` (unique, e.g., "MUR-200G"), `sellingPrice` (numeric(12,2)), `gstRate` (numeric(5,2), e.g., 5.00), `hsn` (string, default "2106"), `packetsPerCarton` (integer, e.g., 20), `active` (boolean).
- **`RawMaterial`**: `id`, `name` (e.g., "Flour", "Cooking oil"), `code` (unique), `baseUnit` (`KG` | `LITRE` | `PIECE` | `PACKET`), `reorderLevel` (numeric(12,3)), `currentWeightedAvgCost` (numeric(14,6)).
- **`PackagingMaterial`**: `id`, `name` (e.g., "200 g pouch", "Carton"), `code` (unique), `baseUnit` (`PIECE`), `reorderLevel` (numeric(12,3)), `currentWeightedAvgCost` (numeric(14,6)).
- **`Supplier`**: `id`, `name`, `gstin` (nullable string), `phone`, `address`, `state`, `stateCode` (char(2)).
- **`Customer`**: `id`, `name`, `customerType` (`RETAILER` | `DISTRIBUTOR`), `gstin` (nullable string), `address`, `state`, `stateCode` (char(2), e.g., "33", "29"), `phone`, `assignedSalesmanId` (FK $\rightarrow$ User), `active` (boolean).

#### Bill of Materials (BOM)
- **`Bom`**: `id`, `productId` (FK $\rightarrow$ Product), `activeVersionId` (nullable FK $\rightarrow$ BomVersion).
- **`BomVersion`**: `id`, `bomId` (FK $\rightarrow$ Bom), `versionNumber` (integer, e.g., 1, 2), `description`, `isCurrent` (boolean), `createdAt`, `createdBy`.
- **`BomRecipeLine`**: `id`, `bomVersionId` (FK $\rightarrow$ BomVersion), `rawMaterialId` (FK $\rightarrow$ RawMaterial), `standardQuantityPerBatch` (numeric(12,3)), `unit` (string).
- **`BomPackagingLine`**: `id`, `bomVersionId` (FK $\rightarrow$ BomVersion), `packSizeId` (FK $\rightarrow$ ProductPackSize), `packagingMaterialId` (FK $\rightarrow$ PackagingMaterial), `standardQuantityPerBatch` (numeric(12,3)), `expectedPacketsPerBatch` (numeric(12,3)), `unit` (string).

#### Inventory (Append-Only)
- **`StockMovement`**: `id` (bigserial), `itemType` (`RAW` | `PACKAGING` | `FINISHED`), `itemId` (UUID referencing RawMaterial, PackagingMaterial, or ProductPackSize), `signedQuantity` (numeric(12,3), positive for inward, negative for outward), `baseUnit` (string), `movementType` (`OPENING` | `PURCHASE_RECEIPT` | `PRODUCTION_ISSUE` | `PRODUCTION_CONSUMPTION` | `PRODUCTION_WASTAGE` | `PRODUCTION_OUTPUT` | `SALES_DISPATCH` | `SALES_RETURN` | `ADJUSTMENT`), `sourceDocType` (`PURCHASE` | `PRODUCTION_RUN` | `INVOICE` | `CREDIT_NOTE` | `ADJUSTMENT`), `sourceDocId` (string), `unitCost` (numeric(14,6)), `totalValue` (numeric(12,2)), `timestamp` (UTC), `userId` (FK $\rightarrow$ User), `reason` (text).
  - *Trigger Rule:* Enforce append-only semantics by blocking `UPDATE` and `DELETE` at PostgreSQL trigger level.

#### Purchasing & Production
- **`PurchaseReceipt`**: `id`, `receiptNumber` (unique), `supplierId` (FK $\rightarrow$ Supplier), `receiptDate` (date), `totalTaxable` (numeric(12,2)), `totalTax` (numeric(12,2)), `totalAmount` (numeric(12,2)), `createdAt`, `createdBy`.
- **`PurchaseReceiptLine`**: `id`, `purchaseReceiptId` (FK $\rightarrow$ PurchaseReceipt), `itemType` (`RAW` | `PACKAGING`), `itemId` (UUID), `quantity` (numeric(12,3)), `unitRate` (numeric(14,6)), `taxRate` (numeric(5,2)), `taxAmount` (numeric(12,2)), `totalValue` (numeric(12,2)).
- **`ProductionRun`**: `id`, `runNumber` (unique), `productId` (FK $\rightarrow$ Product), `packSizeId` (FK $\rightarrow$ ProductPackSize), `bomVersionId` (FK $\rightarrow$ BomVersion), `plannedBatches` (numeric(12,3)), `expectedOutputPackets` (numeric(12,3)), `actualOutputPackets` (numeric(12,3)), `status` (`IN_PROGRESS` | `COMPLETED` | `REVERSED`), `labourCost` (numeric(12,2)), `powerGasCost` (numeric(12,2)), `otherOverheadCost` (numeric(12,2)), `rawMaterialTotalCost` (numeric(12,2)), `packagingTotalCost` (numeric(12,2)), `totalRunCost` (numeric(12,2)), `costPerPacket` (numeric(14,6)), `startedAt` (timestamp), `completedAt` (nullable timestamp), `createdBy` (FK $\rightarrow$ User).
- **`ProductionIssueLine`**: `id`, `productionRunId` (FK $\rightarrow$ ProductionRun), `rawMaterialId` (FK $\rightarrow$ RawMaterial), `plannedQuantity` (numeric(12,3)), `actualQuantity` (numeric(12,3)), `unitCost` (numeric(14,6)), `totalCost` (numeric(12,2)), `varianceQuantity` (numeric(12,3)), `variancePercent` (numeric(8,4)), `severity` (`NORMAL` | `WARNING` | `CRITICAL`).
- **`ProductionPackagingLine`**: `id`, `productionRunId` (FK $\rightarrow$ ProductionRun), `packagingMaterialId` (FK $\rightarrow$ PackagingMaterial), `plannedQuantity` (numeric(12,3)), `actualQuantity` (numeric(12,3)), `unitCost` (numeric(14,6)), `totalCost` (numeric(12,2)), `varianceQuantity` (numeric(12,3)), `variancePercent` (numeric(8,4)), `severity` (`NORMAL` | `WARNING` | `CRITICAL`).
- **`ProductionWastageLine`**: `id`, `productionRunId` (FK $\rightarrow$ ProductionRun), `packagingMaterialId` (FK $\rightarrow$ PackagingMaterial), `quantityScrapped` (numeric(12,3)), `unitCost` (numeric(14,6)), `totalCost` (numeric(12,2)), `reason` (string).

#### Sales & Billing
- **`Order`**: `id`, `clientUuid` (unique client idempotency token), `orderNumber` (unique), `customerId` (FK $\rightarrow$ Customer), `salesmanId` (FK $\rightarrow$ User), `status` (`SUBMITTED` | `APPROVED` | `REJECTED` | `INVOICED` | `DISPATCHED`), `totalTaxable` (numeric(12,2)), `totalGst` (numeric(12,2)), `grandTotal` (numeric(12,2)), `rejectionReason` (nullable text), `createdAt`, `updatedAt`.
- **`OrderLine`**: `id`, `orderId` (FK $\rightarrow$ Order), `packSizeId` (FK $\rightarrow$ ProductPackSize), `quantity` (numeric(12,3)), `unitPrice` (numeric(12,2)), `lineTotal` (numeric(12,2)).
- **`Invoice`**: `id`, `invoiceNumber` (unique, max 16 chars, e.g., "INV/26-27/0001"), `orderId` (unique FK $\rightarrow$ Order), `customerId` (FK $\rightarrow$ Customer), `invoiceDate` (date), `placeOfSupplyStateCode` (char(2)), `isInterState` (boolean), `totalTaxable` (numeric(12,2)), `cgstAmount` (numeric(12,2)), `sgstAmount` (numeric(12,2)), `igstAmount` (numeric(12,2)), `grandTotal` (numeric(12,2)), `status` (`POSTED` | `CANCELLED`), `pdfPath` (nullable text), `createdAt`, `createdBy` (FK $\rightarrow$ User).
- **`InvoiceLine`**: `id`, `invoiceId` (FK $\rightarrow$ Invoice), `packSizeId` (FK $\rightarrow$ ProductPackSize), `hsn` (string), `quantity` (numeric(12,3)), `unitPrice` (numeric(12,2)), `taxableValue` (numeric(12,2)), `gstRate` (numeric(5,2)), `cgstRate` (numeric(5,2)), `cgstAmount` (numeric(12,2)), `sgstRate` (numeric(5,2)), `sgstAmount` (numeric(12,2)), `igstRate` (numeric(5,2)), `igstAmount` (numeric(12,2)), `lineTotal` (numeric(12,2)).
- **`DispatchRecord`**: `id`, `invoiceId` (FK $\rightarrow$ Invoice), `dispatchDate` (timestamp), `dispatchedBy` (FK $\rightarrow$ User), `notes` (nullable text).
- **`Payment`**: `id`, `clientUuid` (unique client idempotency token), `customerId` (FK $\rightarrow$ Customer), `invoiceId` (FK $\rightarrow$ Invoice), `paymentDate` (date), `amount` (numeric(12,2)), `paymentMethod` (`CASH` | `NEFT_RTGS` | `UPI` | `CHEQUE`), `referenceNumber` (nullable string), `notes` (nullable text), `receivedBy` (FK $\rightarrow$ User), `createdAt`.
- **`CreditNote`**: `id`, `creditNoteNumber` (unique, max 16 chars, e.g., "CRN/26-27/0001"), `invoiceId` (FK $\rightarrow$ Invoice), `reason` (text), `totalTaxable` (numeric(12,2)), `totalGst` (numeric(12,2)), `grandTotal` (numeric(12,2)), `reverseStock` (boolean, default true), `reasonForNoStockReversal` (nullable text, required if reverseStock is false), `createdAt`, `createdBy` (FK $\rightarrow$ User).
- **`FiscalYearCounter`**: `id`, `financialYear` (string, e.g., "26-27"), `documentType` (`INVOICE` | `CREDIT_NOTE`), `currentSequence` (integer).

---

## 3. Workflows as Step Lists

### 3.1 Production Loop Workflow

```
[Purchase Receipt] ──> Updates Moving WAC ──> Writes StockMovement (RAW)
                                                    │
[Start Run (Atomic)] ──> Stock check ───────────────┴──> Writes StockMovement: PRODUCTION_ISSUE (-)
                                                    │
[Complete Run (Atomic)] ──> Records good output ───> Writes StockMovement: PRODUCTION_OUTPUT (+)
                        ──> Records packaging used ──> Writes StockMovement: PRODUCTION_CONSUMPTION (-)
                        ──> Records scrap pouches ───> Writes StockMovement: PRODUCTION_WASTAGE (-)
                        ──> Absorbs overheads ──────> Calculates Cost Per Packet & Variances
```

#### Step 1: Raw Material Purchase & Valuation
1. User enters supplier, receipt date, items, received quantities, and unit rates.
2. In a single database transaction:
   - For each item, query the current total stock and total ledger value from `StockMovement`.
   - Calculate new moving weighted-average rate:
     $$\text{Rate}_{\text{new}} = \frac{(\text{Qty}_{\text{curr}} \times \text{Rate}_{\text{curr}}) + (\text{Qty}_{\text{recv}} \times \text{Rate}_{\text{recv}})}{\text{Qty}_{\text{curr}} + \text{Qty}_{\text{recv}}}$$
   - Insert `PurchaseReceipt` and `PurchaseReceiptLine` records.
   - Insert `StockMovement` row with type `PURCHASE_RECEIPT` (positive signed quantity, valued at `Rate_recv`).
   - Update `currentWeightedAvgCost` on `RawMaterial` or `PackagingMaterial`.
   - Insert `AuditLog` entry.

#### Step 2: Start Production Run (Stage 1 - Atomic)
1. Supervisor selects finished product, pack size, planned batches (e.g. 1 batch), and retrieves active BOM version.
2. System computes planned standard consumption: $\text{Planned Qty} = \text{BOM Recipe Qty} \times \text{Batches}$.
3. Supervisor inputs actual raw material quantities to be issued (e.g., 40 kg flour, 10.5 L oil, 1.2 kg spice).
4. System executes atomic transaction:
   - Row-locks target raw material rows (`SELECT ... FOR UPDATE`).
   - Checks available stock: $\sum \text{StockMovement} \ge \text{Actual Issue Qty}$. Rejects with error if insufficient.
   - Inserts `ProductionRun` with status `IN_PROGRESS`.
   - For each raw material, inserts `ProductionIssueLine` valued at current moving weighted-average cost.
   - Inserts `StockMovement` rows with type `PRODUCTION_ISSUE` (negative signed quantity).
   - Inserts `AuditLog` entry.

#### Step 3: Complete Production Run (Stage 2 - Atomic)
1. Supervisor enters actual good packets produced (e.g., 188 packets), packaging consumed (e.g., 9 cartons), and explicit scrap (e.g., 6 damaged pouches).
2. Supervisor inputs direct run overheads (e.g., labour ₹1,200, gas/power ₹600).
3. System executes atomic transaction:
   - Row-locks packaging material items (`SELECT ... FOR UPDATE`).
   - Verifies packaging inventory availability (9 cartons, 188 good pouches + 6 scrapped pouches = 194 pouches total).
   - Inserts `StockMovement` with type `PRODUCTION_CONSUMPTION` for 9 cartons and 188 good pouches (negative signed quantity).
   - Inserts `StockMovement` with type `PRODUCTION_WASTAGE` for 6 damaged pouches (negative signed quantity).
   - Inserts `StockMovement` with type `PRODUCTION_OUTPUT` for 188 packets of Finished Murukku 200 g (positive signed quantity).
   - Computes planned vs actual variance for yield, raw materials, packaging, and scrap.
   - Calculates total batch cost and unit cost per good packet (overhead and scrap absorbed).
   - Updates `ProductionRun` to status `COMPLETED`.
   - Inserts `AuditLog` entry.

---

### 3.2 Sales Loop Workflow

```
[Salesman Mobile] ──> Selects Customer & Qty ──> Idempotent Submit (STATUS: SUBMITTED)
                                                                 │
[Admin Desk] ──> Verifies Qty & Stock Availability ────────────> Approves Order (STATUS: APPROVED)
                 (Can adjust price/qty; resolves shortage)
                                                                 │
[GST Invoicing] ──> Gapless FY Sequence ──> PDF Generated ────> STATUS: INVOICED
                                                                 │
[Dispatch (Atomic)] ──> Concurrency Lock (FOR UPDATE) ─────────> Writes StockMovement: SALES_DISPATCH (-)
                    ──> Stock Check (Reject if Short) ─────────> STATUS: DISPATCHED
                                                                 │
[Collections] ──> Customer Payment against Invoice ────────────> Outstanding Balance Reduced
```

#### Step 1: Mobile Order Placement (< 60 seconds)
1. Salesman logs into mobile-optimized PWA.
2. Selects assigned customer (recent customers surfaced first).
3. Adjusts product quantities via quick steppers. Base selling price auto-populates from `ProductPackSize` (read-only for salesman; salesman cannot edit prices).
4. Client generates a unique UUID `clientUuid`.
5. Submits order. Server verifies salesman assignment and checks idempotency:
   - If `clientUuid` already exists, returns existing order.
   - Otherwise, inserts `Order` with status `SUBMITTED`.
   - Inserts `AuditLog` entry.

#### Step 2: Admin Order Verification & Shortage Handling
1. Admin opens incoming order review queue.
2. System computes real-time finished-goods stock:
   $$\text{Available Stock} = \sum \text{StockMovement}_{\text{finished\_goods}}$$
3. Display shows: Customer, Salesman, Ordered Quantity, Available Stock, Projected Stock, Shortage (if $\text{Available} < \text{Ordered}$).
4. Admin actions:
   - **Edit:** Adjust quantity or price (audited). In case of shortage (e.g. Distributor B ordering 120 packets with only 88 available), Admin reduces order quantity to available stock (88). No backorder or waitlist is maintained.
   - **Reject:** Sets status `REJECTED` with mandatory reason.
   - **Approve:** Sets status `APPROVED`. *(Stock is NOT reserved at approval).*

#### Step 3: GST Invoice Generation
1. Admin triggers invoice creation from `APPROVED` order.
2. Inside database transaction:
   - Lock `FiscalYearCounter` row for current FY (e.g., "26-27").
   - Generate gapless sequential invoice number: `INV/26-27/0001` (max 16 characters).
   - Determine Place of Supply: Compare customer `stateCode` with seller state code (`33`).
     - If matching (`33`): CGST rate = $\frac{\text{gstRate}}{2}$, SGST rate = $\frac{\text{gstRate}}{2}$.
     - If non-matching (e.g. `29` Karnataka): IGST rate = $\text{gstRate}$.
   - Round tax per line and total half-up to nearest paisa.
   - Insert `Invoice` and `InvoiceLine` rows.
   - Advance `FiscalYearCounter`.
   - Update `Order` status to `INVOICED`.
   - Generate PDF document with invoice data, tax split, amount in words, and WhatsApp/Email link.
   - Insert `AuditLog` entry.

#### Step 4: Dispatch & Inventory Reduction (Atomic with Row Lock)
1. Admin initiates dispatch against `INVOICED` record.
2. Inside database transaction:
   - Lock finished goods item row: `SELECT ... FOR UPDATE`.
   - Calculate live finished-goods balance: $\text{CurrentStock} = \sum \text{StockMovement}$.
   - If $\text{CurrentStock} < \text{OrderQuantity}$, abort transaction immediately with typed `InsufficientStockError`.
   - Insert `StockMovement` row with type `SALES_DISPATCH` (negative signed quantity), linked to `Invoice` ID.
   - Create `DispatchRecord`.
   - Update `Order` status to `DISPATCHED`.
   - Insert `AuditLog` entry.

#### Step 5: Payments & Receivables Settlement
1. Admin records payment receipt from customer.
2. Payload contains `clientUuid`, customer ID, invoice ID, payment date, amount, payment method, reference.
3. System verifies `amount <= OutstandingBalance` (no overpayment permitted).
4. Inserts `Payment` row.
5. Live customer outstanding and invoice balance decrease.
6. Inserts `AuditLog` entry.

#### Step 6: Invoice Cancellation & Credit Note
1. A posted invoice is never modified or deleted.
2. Admin cancels an invoice by raising a `CreditNote`.
3. Inside database transaction:
   - Generate gapless credit note sequence `CRN/YY-YY/XXXX`.
   - By default, reverse physical stock by creating a `SALES_RETURN` inventory ledger movement (`reverseStock: true`, Must).
   - Admin may disable stock reversal (`reverseStock: false`) only by providing a mandatory written reason (e.g. goods damaged/destroyed in transit, Should).
   - Mark `Invoice` as `CANCELLED`.
   - Insert `AuditLog` entry.

---

## 4. Mathematical Calculations & Formulas

### 4.1 Variance Calculation
$$\text{Variance \%} = \frac{\text{Actual} - \text{Planned}}{\text{Planned}} \times 100$$
- **Yield Variance:**
  $$\text{Yield Variance \%} = \frac{\text{Actual Output Packets} - \text{Expected Output Packets}}{\text{Expected Output Packets}} \times 100$$
- **Material Consumption Variance:**
  $$\text{Consumption Variance \%} = \frac{\text{Actual Issued/Consumed Qty} - \text{BOM Standard Qty}}{\text{BOM Standard Qty}} \times 100$$
- **Tolerance & Severity Classification:**
  - Let $T = 3.00\%$ (configurable tolerance).
  - $|\text{Variance \%}| \le T \implies$ `NORMAL` (Not flagged).
  - $T < |\text{Variance \%}| \le 2T \implies$ `WARNING` (Flagged).
  - $|\text{Variance \%}| > 2T \implies$ `CRITICAL` (Flagged critical).
  - *Edge guard:* If $\text{Planned} = 0$ and $\text{Actual} > 0$, Variance = $+100.00\%$ (`CRITICAL`). If both are $0$, Variance = $0.00\%$ (`NORMAL`).

### 4.2 Moving Weighted-Average Cost Valuation
Upon receipt of new purchase batch:
$$\text{Rate}_{\text{new}} = \frac{(\text{Stock}_{\text{prior}} \times \text{Rate}_{\text{prior}}) + (\text{Qty}_{\text{new}} \times \text{Rate}_{\text{new}})}{\text{Stock}_{\text{prior}} + \text{Qty}_{\text{new}}}$$
- Maintained at 6 decimal places (`NUMERIC(14,6)`).
- Does not round intermediate rates to paise.

### 4.3 GST Calculation & Tax Splitting
Given Line Taxable Value $V = \text{Quantity} \times \text{Unit Rate}$:
1. **Intra-state Supply** (Seller State $33$ = Customer State $33$):
   $$\text{CGST Rate} = \frac{\text{GST Rate}}{2}, \quad \text{SGST Rate} = \frac{\text{GST Rate}}{2}, \quad \text{IGST Rate} = 0$$
   $$\text{CGST Amount} = \text{round\_half\_up}\left(V \times \frac{\text{CGST Rate}}{100}, 2\right)$$
   $$\text{SGST Amount} = \text{round\_half\_up}\left(V \times \frac{\text{SGST Rate}}{100}, 2\right)$$
   $$\text{Line Total} = V + \text{CGST Amount} + \text{SGST Amount}$$
2. **Inter-state Supply** (Seller State $33$ $\ne$ Customer State $S_{\text{buyer}}$):
   $$\text{CGST Rate} = 0, \quad \text{SGST Rate} = 0, \quad \text{IGST Rate} = \text{GST Rate}$$
   $$\text{IGST Amount} = \text{round\_half\_up}\left(V \times \frac{\text{IGST Rate}}{100}, 2\right)$$
   $$\text{Line Total} = V + \text{IGST Amount}$$
3. **Invoice Total:**
   $$\text{Total Taxable} = \sum V, \quad \text{Total CGST} = \sum \text{CGST Amount}, \quad \text{Total SGST} = \sum \text{SGST Amount}, \quad \text{Total IGST} = \sum \text{IGST Amount}$$
   $$\text{Grand Total} = \text{Total Taxable} + \text{Total CGST} + \text{Total SGST} + \text{Total IGST}$$

### 4.4 Outstanding Receivables & Ageing Analysis
For invoice $i$ issued on date $D_i$:
$$\text{Outstanding}_i = \text{GrandTotal}_i - \sum \text{Payments}_i - \sum \text{CreditNotes}_i$$
Customer Outstanding:
$$\text{Customer Outstanding} = \sum_{i \in \text{Customer Invoices}} \text{Outstanding}_i$$
Ageing days as of report date $D_{\text{as\_of}}$ (in `Asia/Kolkata`):
$$\text{AgeDays}_i = D_{\text{as\_of}} - D_i$$
Bucketed into mutually exclusive intervals:
- **0–30 Days:** $0 \le \text{AgeDays}_i \le 30$
- **31–60 Days:** $31 \le \text{AgeDays}_i \le 60$
- **61–90 Days:** $61 \le \text{AgeDays}_i \le 90$
- **90+ Days:** $\text{AgeDays}_i > 90$

### 4.5 Production Run Costing & Unit Margins
$$\text{RunCost} = \sum \text{Cost}(\text{RawMaterialsIssued}) + \sum \text{Cost}(\text{PackagingConsumed}) + \sum \text{Cost}(\text{PackagingScrapped}) + \text{Labour} + \text{Power/Gas} + \text{DirectOverhead}$$
$$\text{CostPerPacket} = \frac{\text{RunCost}}{\text{ActualGoodPackets}}$$
$$\text{MarginPerPacket} = \text{SellingPrice} - \text{CostPerPacket}$$
$$\text{Margin \%} = \frac{\text{MarginPerPacket}}{\text{SellingPrice}} \times 100$$

### 4.6 Monthly Common Overhead Allocation
For factory-wide fixed overheads not directly logged to a single run (e.g. monthly factory rent, administration salaries):
$$\text{MonthlyCommonOverheadPerPacket} = \frac{\text{TotalMonthlyCommonOverhead}}{\sum_{\text{all runs}} \text{ActualGoodPacketsInMonth}}$$
$$\text{ComprehensiveUnitCost} = \text{CostPerPacket} + \text{MonthlyCommonOverheadPerPacket}$$

---

## 5. Requirements Traceability Matrix

| Req ID | Requirement Description | Tier | Evaluation Criterion (Weight) |
| :--- | :--- | :--- | :--- |
| **REQ-AUTH-01** | Role-based access control for 5 distinct roles enforced server-side via `requirePermission` | Must | Data model & code quality (15%) |
| **REQ-AUTH-02** | Object-level authorization (salesmen access only own orders/customers) | Must | Data model & code quality (15%) |
| **REQ-AUTH-03** | Rate limiting for login (5 attempts/min), orders, and PDF downloads (HTTP 429) | Should | Data model & code quality (15%) |
| **REQ-MAST-01** | Product and Pack Size hierarchy (independent pack weights, SKUs, carton sizes) | Must | Production & inventory (20%) |
| **REQ-MAST-02** | Master records for Raw Materials, Packaging, Suppliers, Customers with GSTIN | Must | Production & inventory (20%) |
| **REQ-BOM-01** | Versioned Bill of Materials separating bulk recipe lines from pack-specific packaging | Must | Production & inventory (20%) |
| **REQ-BOM-02** | Historical integrity: production runs immutably reference BOM version ID used | Must | Production & inventory (20%) |
| **REQ-INV-01** | Append-only `StockMovement` ledger enforced by PostgreSQL trigger blocking UPDATE/DELETE | Must | Production & inventory (20%) |
| **REQ-INV-02** | Live balances derived as mathematical sum of ledger movements | Must | Production & inventory (20%) |
| **REQ-INV-03** | Row-level locking (`SELECT ... FOR UPDATE`) preventing negative stock and race conditions | Must | Production & inventory (20%) |
| **REQ-INV-04** | Strict unit conversion service (kg $\leftrightarrow$ g, L $\leftrightarrow$ ml, carton $\leftrightarrow$ packet) | Must | Production & inventory (20%) |
| **REQ-PROD-01** | Two-stage atomic production run (Stage 1: Issue raw stock; Stage 2: Consumption, output, scrap) | Must | Production & inventory (20%) |
| **REQ-PROD-02** | Explicit scrap tracking (`PRODUCTION_WASTAGE`) distinct from unexplained yield variance | Must | Production & inventory (20%) |
| **REQ-VAR-01** | Variance engine computing yield, material, and packaging variance with tolerance thresholds | Must | Production & inventory (20%) |
| **REQ-VAR-02** | Severity categorization (NORMAL, WARNING, CRITICAL) displayed with text & color | Should | Usability (10%) |
| **REQ-SALE-01** | Mobile-optimized order placement completing in under 60 seconds | Must | Usability (10%) |
| **REQ-SALE-02** | Client-generated UUID idempotency key preventing duplicate orders | Must | Data model & code quality (15%) |
| **REQ-SALE-03** | Salesman price lockdown: prices strictly sourced from master price list; no salesman edit | Must | Sales-to-invoice flow (15%) |
| **REQ-SALE-04** | Admin verification screen with real-time stock check, shortage display, and line editing | Must | Sales-to-invoice flow (15%) |
| **REQ-SALE-05** | Shortage resolution by Admin reducing quantity to available stock (no backorder or waitlist) | Must | Sales-to-invoice flow (15%) |
| **REQ-BILL-01** | Gapless sequential fiscal-year invoice numbering format `INV/YY-YY/XXXX` ($\le 16$ chars) | Must | Sales-to-invoice flow (15%) |
| **REQ-BILL-02** | GST tax splitting engine (CGST+SGST for intra-state, IGST for inter-state) | Must | Sales-to-invoice flow (15%) |
| **REQ-BILL-03** | GST-compliant PDF invoice generation with amount in words and WhatsApp link | Must | Sales-to-invoice flow (15%) |
| **REQ-BILL-04** | Credit note stock reversal by default (Must); Admin switch-off only with written reason (Should) | Must / Should | Sales-to-invoice flow (15%) |
| **REQ-DISP-01** | Concurrency-safe atomic dispatch writing `SALES_DISPATCH` ledger rows | Must | Sales-to-invoice flow (15%) |
| **REQ-PAY-01** | Payment recording with overpayment validation and duplicate prevention | Should | Sales-to-invoice flow (15%) |
| **REQ-PAY-02** | Accounts receivable ledger with 0-30, 31-60, 61-90, 90+ day ageing buckets | Should | Reports & documentation (10%) |
| **REQ-COST-01** | Moving weighted-average inventory valuation on purchase receipt | Should | Production & inventory (20%) |
| **REQ-COST-02** | Batch run costing absorbing raw materials, packaging, scrap, labour, and energy overheads | Should | Benchmark correctness (30%) |
| **REQ-COST-03** | Monthly common overhead allocation by good packets produced in the month | Should | Production & inventory (20%) |
| **REQ-REP-01** | Sales register (customer-wise and product-wise) exportable to CSV and XLSX | Must | Reports & documentation (10%) |
| **REQ-REP-02** | Stock summary and stock ledger with audit source document hyperlinks | Must | Reports & documentation (10%) |
| **REQ-REP-03** | GST outward supplies summary (GSTR-1 / GSTR-3B alignment) | Should | Reports & documentation (10%) |
| **REQ-REP-04** | Production summary report (consumption, yield, wastage, status) | Must | Reports & documentation (10%) |
| **REQ-DASH-01** | Live Owner Dashboard powered exclusively by real-time queries (no stale caching) | Should | Usability (10%) |
| **REQ-AUD-01** | Insert-only `AuditLog` capturing before/after JSON states within the same transaction | Must | Data model & code quality (15%) |
| **REQ-BENCH-01** | Automated benchmark runner (`npm run benchmark`) verifying steps 1–9 | Must | Benchmark correctness (30%) |
| **REQ-STR-01** | Offline mobile order capture using IndexedDB and Service Worker sync | Stretch | Stretch goals (+10%) |
| **REQ-STR-02** | Batch and expiry tracking with First-Expiry-First-Out (FEFO) dispatch | Stretch | Stretch goals (+10%) |
| **REQ-STR-03** | Bilingual Tamil / English interface toggle for floor workers | Stretch | Stretch goals (+10%) |

---

## 6. Benchmark Traps & Explicit Guardrails

The benchmark execution (AGENTS.md Section 6) represents 30% of total marks and contains subtle failure traps that must be guarded explicitly:

### TRAP-1: Pouch Consumption vs BOM Standard
- **Condition:** BOM specifies standard 200 pouches per batch. Actual production yields 188 good packets and 6 damaged pouches.
- **Requirement:** Total pouches consumed is $188 + 6 = 194$ pieces.
- **Variance Calculation:**
  $$\text{Variance \%} = \frac{194 - 200}{200} \times 100 = \frac{-6}{200} \times 100 = -3.00\%$$
- **Rule:** Because the absolute variance is exactly equal to the $3.00\%$ tolerance ($|-3.00\%| \le 3.00\%$), this line is classified as `NORMAL` and **MUST NOT** be flagged as a warning. Carton usage ($9$ vs $10 = -10.00\%$) exceeds $2 \times 3.00\%$ and **MUST** be flagged `CRITICAL`.

### TRAP-2: Yield and Oil Variances
- **Yield Variance:** 188 actual packets vs 200 planned:
  $$\text{Yield Variance \%} = \frac{188 - 200}{200} \times 100 = -6.00\%$$
  Absolute variance is $> 3.00\%$; **MUST** be flagged (`WARNING`).
- **Oil Variance:** 10.5 L actual vs 10.0 L planned:
  $$\text{Oil Variance \%} = \frac{10.5 - 10.0}{10.0} \times 100 = +5.00\%$$
  Absolute variance is $> 3.00\%$; **MUST** be flagged (`WARNING`).
- Flour (40 kg vs 40 kg) and Spice mix (1.2 kg vs 1.2 kg) are $0.00\%$ and remain unflagged.

### TRAP-3: Weighted-Average Flour Valuation
- **Opening:** 100 kg at ₹42.000000 = ₹4,200.00.
- **Purchase:** 60 kg at ₹45.000000 = ₹2,700.00.
- **New Weighted Average:**
  $$\text{Rate}_{\text{new}} = \frac{4200 + 2700}{100 + 60} = \frac{6900}{160} = ₹43.125/\text{kg}$$
- **Rule:** The unit rate of ₹43.125 must retain all 3 decimal places (`43.125000`). It must **never** be prematurely rounded to ₹43.13 or truncated to ₹43.00. Issue of 40 kg must value exactly at:
  $$40 \times 43.125 = ₹1,725.00$$

### TRAP-4: Concurrency & Negative Stock Rejection
- After Step 5 dispatch of 150 packets to Retailer A, finished goods balance is $50 + 188 - 150 = 88$ packets.
- Salesman B submits order for 120 packets to Distributor B.
- **Rule:** The system must visibly flag a shortage of $120 - 88 = 32$ packets on the admin verification screen.
- **Rule:** An attempt to approve/dispatch 120 packets must be strictly aborted by row lock check (`SELECT ... FOR UPDATE`), preventing negative stock.
- When the Admin reduces quantity to available stock (88 packets), taxable value = $88 \times 50 = ₹4,400.00$, IGST (5%) = ₹220.00, Total = ₹4,620.00.

### TRAP-5: Run Cost & Good Packet Unit Cost Calculation
- Material Costs:
  - Flour: $40 \times 43.125 = ₹1,725.00$
  - Cooking oil: $10.5 \times 140.00 = ₹1,470.00$
  - Spice mix: $1.2 \times 200.00 = ₹240.00$
  - Pouches (188 good + 6 scrap = 194): $194 \times 2.50 = ₹485.00$
  - Cartons: $9 \times 15.00 = ₹135.00$
  - Total Raw & Packaging Materials = ₹4,055.00.
- Overheads: Labour = ₹1,200.00; Power/Gas = ₹600.00.
- Total Run Cost:
  $$\text{RunCost} = 4055 + 1200 + 600 = ₹5,855.00$$
- Cost per Good Packet:
  $$\text{CostPerPacket} = \frac{5855}{188} = ₹31.143617\dots \approx ₹31.14$$
- Profit Margin:
  $$\text{MarginPerPacket} = ₹50.00 - ₹31.14 = ₹18.86 \quad (\approx 37.72\%)$$

### TRAP-6: Real Service Execution in Benchmark
- `npm run benchmark` **MUST** call the identical service methods (`purchaseService.receive()`, `productionService.startRun()`, `productionService.completeRun()`, `orderService.submitOrder()`, `orderService.approveOrder()`, `invoiceService.createInvoice()`, `dispatchService.dispatchInvoice()`, `paymentService.recordPayment()`).
- Direct database row inserts to synthesize benchmark outputs are strictly prohibited.

---

## 7. Risk Analysis & Mitigation Strategies

| Risk ID | Risk Description | Severity | Impact | Mitigation Strategy |
| :--- | :--- | :--- | :--- | :--- |
| **RSK-01** | Floating-point rounding drift in decimal arithmetic | High | Broken audit balance & mismatched tax cents | Enforce `decimal.js` on server and `NUMERIC(12,2)` / `NUMERIC(14,6)` in Postgres. Add CI lint test searching for `parseFloat` / `Number()` on currency attributes. |
| **RSK-02** | Race conditions during concurrent dispatches | Critical | Negative stock balance | Enforce database transactions with `SELECT ... FOR UPDATE` row locks before querying current stock and writing dispatch rows. |
| **RSK-03** | Unauthorized ledger tampering | High | Lost audit integrity | Implement PostgreSQL database trigger raising exception on `UPDATE` or `DELETE` on `StockMovement`. |
| **RSK-04** | Duplicate order submission on unstable mobile network | High | Double order creation & inventory strain | Client generates UUID per order session; server enforces unique constraint on `Order.clientUuid` to achieve idempotency. |
| **RSK-05** | Unauthorized access to other salesman's customer orders | High | Data privacy breach | Enforce object-level permissions in service layer: verify `order.salesmanId === currentUser.id` for role `SALESMAN`. |
| **RSK-06** | Inadvertent modification of past BOMs altering historic batch costs | High | Historic costing inaccuracies | Implement BOM versioning; every `ProductionRun` stores immutable `bomVersionId`. |
| **RSK-07** | Timezone mismatches between UTC server and IST business day boundaries | Medium | Incorrect daily/monthly financial report totals | Store all timestamps in UTC; execute date grouping and financial year calculations explicitly in `Asia/Kolkata`. |
| **RSK-08** | Non-gapless invoice sequence caused by rollbacks | Medium | GST compliance issue | Use dedicated `FiscalYearCounter` updated within the same transaction as invoice creation. |

---

## 8. Resolved Stakeholder Decisions

All preliminary domain questions have been resolved with the stakeholder:
1. **Credit Note Stock Reversal Policy:** Physical stock reversal (`SALES_RETURN` ledger movement) is performed by default (`reverseStock: true`, Must). An Admin may switch off stock reversal only with a mandatory written reason (e.g. goods destroyed/scrapped in transit, Should).
2. **Salesman Price Controls:** Salesman order pricing is strictly read-only and sourced exclusively from the active master price list. Only the Admin has authority to modify quantities or prices during order verification, and every edit is recorded in the `AuditLog`.
3. **Stock Shortage Handling:** When available finished-goods inventory is insufficient to fulfill an order (e.g. Distributor B ordering 120 packets when only 88 are available), the Admin reduces the order line quantity to match available stock (88 packets). There is no backorder or waitlist.
4. **Monthly Common Overhead Allocation:** Factory-wide common overheads not tied to an individual production run (e.g. rent, facility administration) are allocated across products based on the total good packets produced in that calendar month (Tagged `Should`).

# Order-to-Audit System: System Architecture Specification
**Document Version:** 1.2.0 · **Date:** Nov 23, 2026 · **Phase:** Phase 1 (Architecture Finalization)  
**Project:** Centre for Digital Infrastructure (CDI), NIT Tiruchirappalli — Winter Internship 2026  
**Author:** @Mohamed Mubassir S  

---

## 1. Entity-Relationship Model (Mermaid ERD)

The system is modelled as a single relational database schema with real ACID transactions, row-level concurrency locking, append-only audit and inventory ledgers, immutable billing snapshots for on-the-fly PDF streaming, and strict numeric data types (`NUMERIC(12,3)` for quantities, `NUMERIC(12,2)` for currency, `NUMERIC(14,6)` for unit costs/rates).

Every entity is classified by its implementation tier: `[Must]`, `[Should]`, or `[Stretch]`.

```mermaid
erDiagram
    SYSTEM_SETTINGS_MUST ||--o{ USER_MUST : "governs"
    USER_MUST ||--o{ USER_SESSION_MUST : "establishes"
    USER_MUST ||--o{ AUDIT_LOG_MUST : "triggers"
    USER_MUST ||--o{ ORDER_MUST : "submits"
    USER_MUST ||--o{ INVOICE_MUST : "creates"
    USER_MUST ||--o{ DISPATCH_RECORD_MUST : "executes"
    USER_MUST ||--o{ PAYMENT_SHOULD : "collects"
    USER_MUST ||--o{ PRODUCTION_RUN_MUST : "initiates_or_posts"
    USER_MUST ||--o{ STOCK_MOVEMENT_MUST : "creates"
    USER_MUST ||--o{ STOCK_ADJUSTMENT_MUST : "approves"
    USER_MUST ||--o{ CUSTOMER_MUST : "assigned_to"

    CUSTOMER_MUST ||--o{ ORDER_MUST : "places"
    CUSTOMER_MUST ||--o{ INVOICE_MUST : "billed_to"
    CUSTOMER_MUST ||--o{ PAYMENT_SHOULD : "settles"
    CUSTOMER_MUST ||--o{ CUSTOMER_PRICE_SHOULD : "has_custom_pricing"

    PRICE_LIST_SHOULD ||--o{ CUSTOMER_MUST : "applies_to"

    SUPPLIER_SHOULD ||--o{ PURCHASE_RECEIPT_SHOULD : "supplies"

    PRODUCT_MUST ||--o{ PRODUCT_PACK_SIZE_MUST : "offered_as"
    PRODUCT_MUST ||--o{ BOM_MUST : "formulated_by"

    PRODUCT_PACK_SIZE_MUST ||--o{ BOM_PACKAGING_LINE_MUST : "specifies_packaging"
    PRODUCT_PACK_SIZE_MUST ||--o{ ORDER_LINE_MUST : "ordered_in"
    PRODUCT_PACK_SIZE_MUST ||--o{ INVOICE_LINE_MUST : "billed_in"
    PRODUCT_PACK_SIZE_MUST ||--o{ PRODUCTION_RUN_MUST : "produces"
    PRODUCT_PACK_SIZE_MUST ||--o{ CUSTOMER_PRICE_SHOULD : "custom_priced_in"

    RAW_MATERIAL_MUST ||--o{ BOM_RECIPE_LINE_MUST : "consumed_per_batch"
    RAW_MATERIAL_MUST ||--o{ PRODUCTION_ISSUE_LINE_MUST : "issued_to_run"
    RAW_MATERIAL_MUST ||--o{ PURCHASE_RECEIPT_LINE_SHOULD : "purchased_in"

    PACKAGING_MATERIAL_MUST ||--o{ BOM_PACKAGING_LINE_MUST : "packaged_with"
    PACKAGING_MATERIAL_MUST ||--o{ PRODUCTION_PACKAGING_LINE_MUST : "consumed_in_run"
    PACKAGING_MATERIAL_MUST ||--o{ PRODUCTION_WASTAGE_LINE_MUST : "scrapped_in_run"
    PACKAGING_MATERIAL_MUST ||--o{ PURCHASE_RECEIPT_LINE_SHOULD : "purchased_in"

    BOM_MUST ||--o{ BOM_VERSION_MUST : "versioned_as"
    BOM_VERSION_MUST ||--o{ BOM_RECIPE_LINE_MUST : "contains_recipe"
    BOM_VERSION_MUST ||--o{ BOM_PACKAGING_LINE_MUST : "contains_packaging"
    BOM_VERSION_MUST ||--o{ PRODUCTION_RUN_MUST : "executed_against"

    PURCHASE_RECEIPT_SHOULD ||--o{ PURCHASE_RECEIPT_LINE_SHOULD : "contains"
    
    PRODUCTION_RUN_MUST ||--o{ PRODUCTION_ISSUE_LINE_MUST : "tracks_raw_issues"
    PRODUCTION_RUN_MUST ||--o{ PRODUCTION_PACKAGING_LINE_MUST : "tracks_packaging_usage"
    PRODUCTION_RUN_MUST ||--o{ PRODUCTION_WASTAGE_LINE_MUST : "tracks_scrap"
    PRODUCTION_RUN_MUST ||--o{ PRODUCTION_RUN_OVERHEAD_SHOULD : "absorbs_direct_overheads"
    PRODUCTION_RUN_MUST ||--o{ STORED_VARIANCE_RESULT_MUST : "persists_variances"

    STOCK_ADJUSTMENT_MUST ||--o{ STOCK_ADJUSTMENT_LINE_MUST : "contains"

    ORDER_MUST ||--o{ ORDER_LINE_MUST : "contains"
    ORDER_MUST ||--o| INVOICE_MUST : "generates"

    INVOICE_MUST ||--o{ INVOICE_LINE_MUST : "contains_snapshot"
    INVOICE_MUST ||--o| DISPATCH_RECORD_MUST : "dispatched_by"
    INVOICE_MUST ||--o| CREDIT_NOTE_MUST : "cancelled_by"
    INVOICE_MUST ||--o{ PAYMENT_SHOULD : "receives_payments"

    SYSTEM_SETTINGS_MUST {
        uuid id PK
        string tier "[Must]"
        string companyName
        string companyAddress
        string companyGstin "15 chars"
        string companyState
        string companyStateCode "2 chars, e.g. 33"
        string companyPhone
        string companyEmail
        numeric_5_2 defaultVarianceTolerancePercent "Default 3.00"
        string hsnSnacks "Default 2106"
        timestamptz updatedAt
        uuid updatedBy FK
    }

    USER_MUST {
        uuid id PK
        string tier "[Must]"
        string name
        string email UK
        string passwordHash
        string role "CHECK role IN ('SALESMAN','ADMIN','PRODUCTION_SUPERVISOR','ACCOUNTANT_AUDITOR','OWNER')"
        boolean active
        timestamptz createdAt
    }

    USER_SESSION_MUST {
        uuid id PK
        string tier "[Must]"
        uuid userId FK
        string tokenHash UK
        timestamptz expiresAt
        string ipAddress
        string userAgent
        timestamptz createdAt
    }

    RATE_LIMIT_BUCKET_SHOULD {
        string key PK "e.g. login:ip:username"
        string tier "[Should - Day 1 Hardening]"
        integer tokensCurrent
        timestamptz lastRefillAt
        timestamptz expiresAt
    }

    AUDIT_LOG_MUST {
        bigserial id PK
        string tier "[Must]"
        uuid userId FK "Nullable for system/unauthenticated events"
        string action "CREATE | UPDATE | APPROVE | REJECT | CANCEL | POST | LOGIN"
        string entity "Order | Invoice | ProductionRun | StockMovement | Payment | etc"
        string entityId
        timestamptz timestamp
        jsonb beforeState "Nullable"
        jsonb afterState
    }

    PRODUCT_MUST {
        uuid id PK
        string tier "[Must]"
        string name
        string code UK "e.g. PRD-MUR"
        string description
        boolean active
    }

    PRODUCT_PACK_SIZE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid productId FK
        numeric_12_3 packWeightGrams "CHECK packWeightGrams > 0"
        string sku UK "e.g. MUR-200G, MUR-500G"
        numeric_12_2 sellingPrice "CHECK sellingPrice >= 0"
        numeric_5_2 gstRate "CHECK gstRate >= 0"
        string hsn "e.g. 2106"
        integer packetsPerCarton "CHECK packetsPerCarton > 0"
        boolean active
    }

    PRICE_LIST_SHOULD {
        uuid id PK
        string tier "[Should]"
        string name
        string code UK
        boolean isDefault
        boolean active
        timestamptz createdAt
    }

    CUSTOMER_PRICE_SHOULD {
        uuid id PK
        string tier "[Should]"
        uuid customerId FK
        uuid packSizeId FK
        numeric_12_2 customPrice "CHECK customPrice >= 0"
        boolean active
        timestamptz updatedAt
        uuid updatedBy FK
    }

    RAW_MATERIAL_MUST {
        uuid id PK
        string tier "[Must]"
        string name
        string code UK "e.g. RAW-FLR"
        string baseUnit "CHECK baseUnit IN ('KG','LITRE','PIECE','PACKET')"
        numeric_12_3 reorderLevel
        numeric_14_6 currentWeightedAvgCost "CHECK currentWeightedAvgCost >= 0"
    }

    PACKAGING_MATERIAL_MUST {
        uuid id PK
        string tier "[Must]"
        string name
        string code UK "e.g. PKG-POUCH-200, PKG-CARTON-20"
        string baseUnit "CHECK baseUnit = 'PIECE'"
        numeric_12_3 reorderLevel
        numeric_14_6 currentWeightedAvgCost "CHECK currentWeightedAvgCost >= 0"
    }

    SUPPLIER_SHOULD {
        uuid id PK
        string tier "[Should - Benchmark Step 1 Dependency]"
        string name
        string gstin "Nullable, 15 chars"
        string phone
        string address
        string state
        string stateCode "2 chars, e.g. 33"
    }

    CUSTOMER_MUST {
        uuid id PK
        string tier "[Must]"
        string name
        string customerType "CHECK customerType IN ('RETAILER','DISTRIBUTOR')"
        string gstin "Nullable, 15 chars"
        string phone
        string address
        string state
        string stateCode "2 chars, e.g. 33, 29"
        uuid assignedSalesmanId FK
        uuid priceListId "Nullable FK to PriceList"
        boolean active
    }

    BOM_MUST {
        uuid id PK
        string tier "[Must]"
        uuid productId FK
        uuid activeVersionId "Nullable FK to BomVersion"
    }

    BOM_VERSION_MUST {
        uuid id PK
        string tier "[Must]"
        uuid bomId FK
        integer versionNumber "CHECK versionNumber > 0"
        string description
        boolean isCurrent
        timestamptz createdAt
        uuid createdBy FK
    }

    BOM_RECIPE_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid bomVersionId FK
        uuid rawMaterialId FK
        numeric_12_3 standardQuantityPerBatch "CHECK standardQuantityPerBatch > 0"
        string unit "KG or LITRE"
    }

    BOM_PACKAGING_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid bomVersionId FK
        uuid packSizeId FK
        uuid packagingMaterialId FK
        numeric_12_3 standardQuantityPerBatch "CHECK standardQuantityPerBatch > 0"
        numeric_12_3 expectedPacketsPerBatch "CHECK expectedPacketsPerBatch > 0"
        string unit "PIECE"
    }

    STOCK_MOVEMENT_MUST {
        bigserial id PK
        string tier "[Must]"
        string itemType "CHECK itemType IN ('RAW','PACKAGING','FINISHED')"
        uuid itemId "Index on (itemId, itemType)"
        numeric_12_3 signedQuantity "CHECK signedQuantity != 0"
        string baseUnit
        string movementType "CHECK movementType IN ('OPENING','PURCHASE_RECEIPT','PRODUCTION_ISSUE','PRODUCTION_CONSUMPTION','PRODUCTION_WASTAGE','PRODUCTION_OUTPUT','SALES_DISPATCH','SALES_RETURN','ADJUSTMENT')"
        string sourceDocType "CHECK sourceDocType IN ('PURCHASE','PRODUCTION_RUN','INVOICE','CREDIT_NOTE','STOCK_ADJUSTMENT')"
        string sourceDocId
        numeric_14_6 unitCost "CHECK unitCost >= 0"
        numeric_12_2 totalValue "CHECK totalValue >= 0"
        timestamptz timestamp "Index on (itemId, timestamp ASC)"
        uuid userId FK
        text reason
    }

    STOCK_ADJUSTMENT_MUST {
        uuid id PK
        string tier "[Must]"
        string adjustmentNumber UK "e.g. ADJ/26-27/0001"
        date adjustmentDate
        text reason
        string status "CHECK status IN ('DRAFT','POSTED')"
        uuid approvedBy FK
        timestamptz postedAt
    }

    STOCK_ADJUSTMENT_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid stockAdjustmentId FK
        string itemType "RAW | PACKAGING | FINISHED"
        uuid itemId
        numeric_12_3 quantityChange "CHECK quantityChange != 0"
        numeric_14_6 unitCost "CHECK unitCost >= 0"
        text reason
    }

    PURCHASE_RECEIPT_SHOULD {
        uuid id PK
        string tier "[Should - Benchmark Step 1 Dependency]"
        string receiptNumber UK
        uuid supplierId FK
        date receiptDate
        numeric_12_2 totalTaxable
        numeric_12_2 totalTax
        numeric_12_2 totalAmount
        timestamptz createdAt
        uuid createdBy FK
    }

    PURCHASE_RECEIPT_LINE_SHOULD {
        uuid id PK
        string tier "[Should - Benchmark Step 1 Dependency]"
        uuid purchaseReceiptId FK
        string itemType "RAW or PACKAGING"
        uuid itemId
        numeric_12_3 quantity "CHECK quantity > 0"
        numeric_14_6 unitRate "CHECK unitRate >= 0"
        numeric_5_2 taxRate
        numeric_12_2 taxAmount
        numeric_12_2 totalValue
    }

    PRODUCTION_RUN_MUST {
        uuid id PK
        string tier "[Must]"
        string runNumber UK
        uuid productId FK
        uuid packSizeId FK
        uuid bomVersionId FK
        numeric_12_3 plannedBatches "CHECK plannedBatches > 0"
        numeric_12_3 expectedOutputPackets "CHECK expectedOutputPackets >= 0"
        numeric_12_3 actualOutputPackets "Default 0"
        string status "CHECK status IN ('IN_PROGRESS','COMPLETED','REVERSED')"
        numeric_12_2 rawMaterialTotalCost "Default 0"
        numeric_12_2 packagingTotalCost "Default 0"
        numeric_12_2 directOverheadTotalCost "Default 0"
        numeric_12_2 totalRunCost "Default 0"
        numeric_14_6 costPerPacket "Default 0"
        timestamptz startedAt
        timestamptz completedAt "Nullable"
        uuid createdBy FK
    }

    PRODUCTION_ISSUE_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid productionRunId FK
        uuid rawMaterialId FK
        numeric_12_3 plannedQuantity
        numeric_12_3 actualQuantity "CHECK actualQuantity >= 0"
        numeric_14_6 unitCost
        numeric_12_2 totalCost
        numeric_12_3 varianceQuantity
        numeric_8_4 variancePercent
        string severity "CHECK severity IN ('NORMAL','WARNING','CRITICAL')"
    }

    PRODUCTION_PACKAGING_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid productionRunId FK
        uuid packagingMaterialId FK
        numeric_12_3 plannedQuantity
        numeric_12_3 actualQuantity "CHECK actualQuantity >= 0"
        numeric_14_6 unitCost
        numeric_12_2 totalCost
        numeric_12_3 varianceQuantity
        numeric_8_4 variancePercent
        string severity "CHECK severity IN ('NORMAL','WARNING','CRITICAL')"
    }

    PRODUCTION_WASTAGE_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid productionRunId FK
        uuid packagingMaterialId FK
        numeric_12_3 quantityScrapped "CHECK quantityScrapped >= 0"
        numeric_14_6 unitCost
        numeric_12_2 totalCost
        string reason
    }

    PRODUCTION_RUN_OVERHEAD_SHOULD {
        uuid id PK
        string tier "[Should - Benchmark Step 8 Dependency]"
        uuid productionRunId FK
        string overheadType "CHECK overheadType IN ('LABOUR','POWER_GAS','MAINTENANCE','OTHER')"
        numeric_12_2 amount "CHECK amount >= 0"
        text notes "Nullable"
        timestamptz recordedAt
        uuid recordedBy FK
    }

    MONTHLY_OVERHEAD_ALLOCATION_SHOULD {
        uuid id PK
        string tier "[Should]"
        string financialMonth "7 chars, e.g. 2026-11"
        string overheadType
        numeric_12_2 totalAmount "CHECK totalAmount >= 0"
        numeric_12_3 totalGoodPackets "CHECK totalGoodPackets > 0"
        numeric_14_6 allocatedPerPacket "CHECK allocatedPerPacket >= 0"
        timestamptz recordedAt
        uuid recordedBy FK
    }

    STORED_VARIANCE_RESULT_MUST {
        uuid id PK
        string tier "[Must - Benchmark Step 3 Dependency]"
        uuid productionRunId FK
        string metricType "CHECK metricType IN ('YIELD','RAW_MATERIAL','PACKAGING')"
        uuid itemId "Nullable"
        numeric_5_2 toleranceUsed "Snapshotted from SystemSettings, e.g. 3.00"
        numeric_12_3 plannedQuantity
        numeric_12_3 actualQuantity
        numeric_12_3 varianceQuantity
        numeric_8_4 variancePercent
        string severity "CHECK severity IN ('NORMAL','WARNING','CRITICAL')"
        boolean isFlagged
        timestamptz createdAt
    }

    ORDER_MUST {
        uuid id PK
        string tier "[Must]"
        uuid clientUuid UK "Idempotency key"
        string orderNumber UK
        uuid customerId FK
        uuid salesmanId FK
        string status "CHECK status IN ('SUBMITTED','APPROVED','REJECTED','INVOICED','DISPATCHED')"
        numeric_12_2 totalTaxable
        numeric_12_2 totalGst
        numeric_12_2 grandTotal
        text rejectionReason "Nullable"
        timestamptz createdAt
        timestamptz updatedAt
    }

    ORDER_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid orderId FK
        uuid packSizeId FK
        numeric_12_3 quantity "CHECK quantity > 0"
        numeric_12_2 unitPrice "CHECK unitPrice >= 0"
        numeric_12_2 lineTotal
    }

    INVOICE_MUST {
        uuid id PK
        string tier "[Must]"
        string invoiceNumber UK "Max 16 chars, e.g. INV/26-27/0001"
        uuid orderId UK FK
        uuid customerId FK
        date invoiceDate
        string placeOfSupplyStateCode "2 chars"
        boolean isInterState
        string sellerName "Immutable snapshot"
        string sellerGstin "Immutable snapshot, 15 chars"
        text sellerAddress "Immutable snapshot"
        string sellerState "Immutable snapshot"
        string sellerStateCode "Immutable snapshot, 2 chars"
        string sellerPhone "Immutable snapshot"
        string buyerName "Immutable snapshot"
        string buyerGstin "Immutable snapshot, nullable"
        text buyerAddress "Immutable snapshot"
        string buyerState "Immutable snapshot"
        string buyerStateCode "Immutable snapshot, 2 chars"
        string buyerPhone "Immutable snapshot"
        numeric_12_2 totalTaxable
        numeric_12_2 cgstAmount
        numeric_12_2 sgstAmount
        numeric_12_2 igstAmount
        numeric_12_2 grandTotal
        string status "CHECK status IN ('POSTED','CANCELLED')"
        timestamptz createdAt
        uuid createdBy FK
    }

    INVOICE_LINE_MUST {
        uuid id PK
        string tier "[Must]"
        uuid invoiceId FK
        uuid packSizeId FK
        string productName "Immutable snapshot"
        string sku "Immutable snapshot"
        numeric_12_3 packWeightGrams "Immutable snapshot"
        string hsn "Immutable snapshot"
        numeric_12_3 quantity "CHECK quantity > 0"
        numeric_12_2 unitPrice
        numeric_12_2 taxableValue
        numeric_5_2 gstRate
        numeric_5_2 cgstRate
        numeric_12_2 cgstAmount
        numeric_5_2 sgstRate
        numeric_12_2 sgstAmount
        numeric_5_2 igstRate
        numeric_12_2 igstAmount
        numeric_12_2 lineTotal
    }

    DISPATCH_RECORD_MUST {
        uuid id PK
        string tier "[Must]"
        uuid invoiceId UK FK
        timestamptz dispatchDate
        uuid dispatchedBy FK
        text notes "Nullable"
    }

    CREDIT_NOTE_MUST {
        uuid id PK
        string tier "[Must]"
        string creditNoteNumber UK "Max 16 chars, e.g. CRN/26-27/0001"
        uuid invoiceId UK FK
        text reason
        numeric_12_2 totalTaxable
        numeric_12_2 totalGst
        numeric_12_2 grandTotal
        boolean reverseStock "Default true"
        text reasonForNoStockReversal "Nullable, required if reverseStock=false"
        timestamptz createdAt
        uuid createdBy FK
    }

    FISCAL_YEAR_COUNTER_MUST {
        uuid id PK
        string tier "[Must]"
        string financialYear "e.g. 26-27"
        string documentType "INVOICE or CREDIT_NOTE"
        integer currentSequence "CHECK currentSequence >= 0"
    }

    PAYMENT_SHOULD {
        uuid id PK
        string tier "[Should - Benchmark Step 7 Dependency]"
        uuid clientUuid UK "Idempotency key"
        uuid customerId FK
        uuid invoiceId FK
        date paymentDate
        numeric_12_2 amount "CHECK amount > 0"
        string paymentMethod "CHECK paymentMethod IN ('CASH','NEFT_RTGS','UPI','CHEQUE')"
        string referenceNumber "Nullable"
        text notes "Nullable"
        uuid receivedBy FK
        timestamptz createdAt
    }
```

---

### 1.1 Entity Tiering & Implementation Phasing Plan

| Entity Name | Implementation Tier | Created in Phase 2? | Rationale & Functional Dependency |
| :--- | :---: | :---: | :--- |
| `SYSTEM_SETTINGS` | **Must** | **Yes** | Holds factory legal details, GSTIN, default tolerance (3%), and default snacks HSN. |
| `USER` | **Must** | **Yes** | Core authentication and role enforcement across 5 roles. |
| `USER_SESSION` | **Must** | **Yes** | Server session management via secure httpOnly cookies. |
| `AUDIT_LOG` | **Must** | **Yes** | Insert-only before/after audit log for transactions. |
| `PRODUCT` | **Must** | **Yes** | Finished product master (e.g. Murukku). |
| `PRODUCT_PACK_SIZE` | **Must** | **Yes** | SKU, pack weight, base selling price, GST rate, cartons. |
| `RAW_MATERIAL` | **Must** | **Yes** | Raw ingredients master, units, moving WAC. |
| `PACKAGING_MATERIAL` | **Must** | **Yes** | Packaging master (pouches, cartons), units, moving WAC. |
| `CUSTOMER` | **Must** | **Yes** | Buyer master, state codes, GSTINs, salesman assignment. |
| `BOM` | **Must** | **Yes** | Recipe header. |
| `BOM_VERSION` | **Must** | **Yes** | Versioning container preserving historical recipe integrity. |
| `BOM_RECIPE_LINE` | **Must** | **Yes** | Standard ingredient quantities per bulk batch. |
| `BOM_PACKAGING_LINE` | **Must** | **Yes** | Packaging consumption and expected yield per pack size. |
| `STOCK_MOVEMENT` | **Must** | **Yes** | Immutable append-only inventory ledger with Postgres trigger. |
| `STOCK_ADJUSTMENT` | **Must** | **Yes** | Header for audited physical inventory reconciliations. |
| `STOCK_ADJUSTMENT_LINE` | **Must** | **Yes** | Item-level adjustments feeding into `StockMovement`. |
| `PRODUCTION_RUN` | **Must** | **Yes** | Execution header for two-stage production flow. |
| `PRODUCTION_ISSUE_LINE` | **Must** | **Yes** | Raw material issues at moving WAC. |
| `PRODUCTION_PACKAGING_LINE`| **Must** | **Yes** | Actual packaging consumed during the run. |
| `PRODUCTION_WASTAGE_LINE` | **Must** | **Yes** | Explicit packaging scrap (e.g. 6 damaged pouches). |
| `STORED_VARIANCE_RESULT` | **Must** | **Yes** | Persisted variance results snapshotted at run completion. |
| `ORDER` | **Must** | **Yes** | Sales orders, mobile flow, admin approval. |
| `ORDER_LINE` | **Must** | **Yes** | Ordered SKUs, quantities, prices. |
| `INVOICE` | **Must** | **Yes** | GST tax invoices with immutable seller/buyer snapshot. |
| `INVOICE_LINE` | **Must** | **Yes** | Snapshot line items for on-the-fly streaming PDF generation. |
| `DISPATCH_RECORD` | **Must** | **Yes** | Concurrency-locked stock dispatch execution. |
| `CREDIT_NOTE` | **Must** | **Yes** | Invoice cancellation and stock reversal. |
| `FISCAL_YEAR_COUNTER` | **Must** | **Yes** | Gapless sequence generator (`INV/YY-YY/XXXX`). |
| `SUPPLIER` | **Should** | **Yes** | **Direct benchmark dependency:** Step 1 requires purchasing flour from a supplier. |
| `PURCHASE_RECEIPT` | **Should** | **Yes** | **Direct benchmark dependency:** Step 1 flour purchase receipt. |
| `PURCHASE_RECEIPT_LINE` | **Should** | **Yes** | **Direct benchmark dependency:** Step 1 purchase line (60 kg @ ₹45). |
| `PAYMENT` | **Should** | **Yes** | **Direct benchmark dependency:** Step 7 records customer payment (₹4,000). |
| `PRODUCTION_RUN_OVERHEAD` | **Should** | **Yes** | **Direct benchmark dependency:** Step 8 records labour (₹1,200) and power/gas (₹600). |
| `RATE_LIMIT_BUCKET` | **Should** | **Yes** | **Day 1 Hardening dependency:** Enforces login and order rate limiting. |
| `PRICE_LIST` | **Should** | **Later (Phase 6)** | Secondary price list schemes beyond master prices. |
| `CUSTOMER_PRICE` | **Should** | **Later (Phase 6)** | Customer-specific negotiated price overrides. |
| `MONTHLY_OVERHEAD_ALLOCATION`| **Should** | **Later (Phase 8)** | Monthly factory-wide common overheads allocated across good packets. |

---

## 2. Stock Ledger Design

### 2.1 The Append-Only Ledger (`StockMovement`)
Stock balances are never stored as mutable columns in master tables. Instead, all changes in inventory are recorded as immutable, append-only rows in `StockMovement`.

#### Schema & Column Semantics
| Column Name | SQL Type | Nullable | Semantics & Constraints |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | No | Sequential synthetic primary key. |
| `itemType` | `VARCHAR(20)` | No | `CHECK (itemType IN ('RAW', 'PACKAGING', 'FINISHED'))`. Discriminator for polymorphic `itemId`. |
| `itemId` | `UUID` | No | References `RawMaterial.id`, `PackagingMaterial.id`, or `ProductPackSize.id`. Indexed with `itemType`. |
| `signedQuantity` | `NUMERIC(12,3)` | No | `CHECK (signedQuantity != 0)`. Base units only. Positive for inward flow, negative for outward flow. |
| `baseUnit` | `VARCHAR(20)` | No | Canonical unit: `KG`, `LITRE`, `PIECE`, or `PACKET`. |
| `movementType` | `VARCHAR(30)` | No | Enum: `OPENING`, `PURCHASE_RECEIPT`, `PRODUCTION_ISSUE`, `PRODUCTION_CONSUMPTION`, `PRODUCTION_WASTAGE`, `PRODUCTION_OUTPUT`, `SALES_DISPATCH`, `SALES_RETURN`, `ADJUSTMENT`. |
| `sourceDocType` | `VARCHAR(30)` | No | Source document class: `PURCHASE`, `PRODUCTION_RUN`, `INVOICE`, `CREDIT_NOTE`, `STOCK_ADJUSTMENT`. |
| `sourceDocId` | `VARCHAR(64)` | No | Foreign entity identifier (e.g. `Invoice.id`, `ProductionRun.id`, `StockAdjustment.id`). Enables 100% audit click-through. |
| `unitCost` | `NUMERIC(14,6)` | No | `CHECK (unitCost >= 0)`. Moving weighted-average cost at moment of transaction (or purchase rate). |
| `totalValue` | `NUMERIC(12,2)` | No | `CHECK (totalValue >= 0)`. $\text{totalValue} = |\text{signedQuantity}| \times \text{unitCost}$, rounded to paise. |
| `timestamp` | `TIMESTAMPTZ` | No | UTC timestamp of the ledger event. |
| `userId` | `UUID` | No | Foreign key referencing `User.id` for user accountability. |
| `reason` | `TEXT` | No | Mandatory explanatory context for auditors and ledger viewers. |

#### Movement Types and Directional Polarities
| Movement Type | Sign | Permitted Item Types | Triggering Business Event |
| :--- | :--- | :--- | :--- |
| `OPENING` | `+` | All | Initial system setup or financial year opening migration. |
| `PURCHASE_RECEIPT` | `+` | `RAW`, `PACKAGING` | Supplier goods delivery accepted into warehouse. |
| `PRODUCTION_ISSUE` | `-` | `RAW` | Raw ingredients transferred from warehouse to production floor. |
| `PRODUCTION_CONSUMPTION` | `-` | `PACKAGING` | Cartons and good pouches utilized for packaging finished snacks. |
| `PRODUCTION_WASTAGE` | `-` | `PACKAGING` | Defective or damaged packaging scrapped during packaging. |
| `PRODUCTION_OUTPUT` | `+` | `FINISHED` | Finished, saleable snack packets received into finished-goods stock. Valued at direct material + packaging cost. |
| `SALES_DISPATCH` | `-` | `FINISHED` | Finished goods released from warehouse against a posted tax invoice. |
| `SALES_RETURN` | `+` | `FINISHED` | Physical stock returned and restocked due to Credit Note cancellation. |
| `ADJUSTMENT` | `+` or `-` | All | Physical inventory count variance reconciliation originating from a posted `StockAdjustment` document. |

### 2.2 Live and Running Balance Derivation

#### Live Stock Balance
Current inventory balance for any SKU is calculated via a direct SQL aggregation over the ledger:
```sql
SELECT COALESCE(SUM(signed_quantity), 0) AS current_stock
FROM stock_movements
WHERE item_id = :itemId AND item_type = :itemType;
```

#### Historical Running Balance (Stock Ledger View)
Auditors demand a chronological transaction statement showing the progressive balance after each entry:
```sql
SELECT 
    id,
    timestamp,
    movement_type,
    source_doc_type,
    source_doc_id,
    signed_quantity,
    base_unit,
    unit_cost,
    total_value,
    reason,
    user_id,
    SUM(signed_quantity) OVER (
        PARTITION BY item_id 
        ORDER BY timestamp ASC, id ASC
    ) AS running_balance
FROM stock_movements
WHERE item_id = :itemId AND item_type = :itemType
ORDER BY timestamp ASC, id ASC;
```

#### Opening Finished-Goods Stock Valuation (50 Packets)
Opening finished goods stock (50 packets of Murukku 200 g) is seeded as an initial `OPENING` ledger movement valued at the standard BOM material cost at opening purchase rates:
$$\text{Flour } (40 \times 42) + \text{Oil } (10 \times 140) + \text{Spice } (1.2 \times 200) + \text{Pouches } (200 \times 2.50) + \text{Cartons } (10 \times 15) = ₹3,970.00$$
$$\text{Standard Unit Cost} = \frac{₹3,970.00}{200 \text{ packets}} = \mathbf{₹19.85}/\text{packet} \quad (\text{Total Opening Value: } ₹992.50)$$
*(Note: As recorded in `docs/ASSUMPTIONS.md`, this assumption provides an exact valuation for the opening ledger balance sheet and does not alter any benchmark check).*

---

### 2.3 Database-Level Append-Only Enforcement
To guarantee data integrity and satisfy audit standards, `UPDATE` and `DELETE` commands are permanently blocked at the PostgreSQL engine level via a trigger:

```sql
CREATE OR REPLACE FUNCTION trg_enforce_append_only_stock_movements()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'StockMovement is strictly append-only. UPDATE and DELETE statements are forbidden. (Target ID: %)', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_stock_movements_append_only
BEFORE UPDATE OR DELETE ON stock_movements
FOR EACH ROW
EXECUTE FUNCTION trg_enforce_append_only_stock_movements();
```
*Correction Policy:* If a human makes a physical counting error or discovery, the Admin raises a formal `StockAdjustment` document. When approved, it appends a signed `ADJUSTMENT` movement with the user ID, timestamp, and audited explanation.
*(Note: PostgreSQL `TRUNCATE` bypasses row-level triggers and is strictly restricted to test suite database resets via `resetTestDb()`).*

### 2.4 Concurrency Control & Row Locks
To prevent race conditions where concurrent dispatches or issues exceed available physical stock:
1. Every inventory modification begins by acquiring a row lock on the parent master record:
   - For finished goods: `SELECT id FROM product_pack_sizes WHERE id = :packSizeId FOR UPDATE;`
   - For raw materials: `SELECT id FROM raw_materials WHERE id = :rawMaterialId FOR UPDATE;`
   - For packaging: `SELECT id FROM packaging_materials WHERE id = :packagingMaterialId FOR UPDATE;`
2. Under that row lock, the service sums all existing ledger entries for that item:
   $$\text{CurrentStock} = \sum \text{StockMovement}.\text{signedQuantity}$$
3. If $\text{CurrentStock} + \Delta < 0$ (where $\Delta$ is negative for outward movements), the service throws `InsufficientStockError` and the PostgreSQL transaction rolls back immediately.
4. If valid, the outward row is appended and the transaction commits, releasing the lock.
5. Any concurrent transaction waiting on the lock wakes up, reads the committed reduced balance, and safely fails if stock is depleted. Negative inventory is mathematically prevented.

---

## 3. BOM & Pack-Size Architecture

### 3.1 Two-Tier Recipe & Packaging Hierarchy
Food manufacturing separates cooking bulk batches from packaging the food into retail bags. The schema decouples bulk formulation from retail pack sizes:

```
[Product: Murukku]
       │
       ▼
 [BomVersion: v1] ─── (Active)
       │
       ├──> [BomRecipeLines] (Shared bulk dough recipe per standard batch)
       │         ├── Flour: 40 kg
       │         ├── Cooking oil: 10 L
       │         └── Spice mix: 1.2 kg
       │
       └──> [BomPackagingLines] (Per pack-size retail specifications)
                 ├── PackSize: 200 g  ──> 200 pouches, 10 cartons (20 pkts/ctn) ──> Expects: 200 packets
                 └── PackSize: 500 g  ──> 80 pouches,  8 cartons (10 pkts/ctn)  ──> Expects: 80 packets (Example)
```

- **`BomRecipeLine`**: Represents the bulk dough batch. Shared across all pack sizes. It requires 40 kg flour, 10 L cooking oil, and 1.2 kg salt/spice mix to make one bulk batch of fried murukku.
- **`BomPackagingLine`**: Governs packaging consumption and expected packet yield for a specific `ProductPackSize`. It links `(bomVersionId, packSizeId, packagingMaterialId)` and defines:
  - `standardQuantityPerBatch`: Units of packaging needed per bulk batch.
  - `expectedPacketsPerBatch`: Standard output yield of saleable packets per bulk batch.

### 3.2 Immutability Through BOM Versioning
- A `Bom` record points to an `activeVersionId` (`BomVersion`).
- Whenever recipe or standard packaging changes occur, a new `BomVersion` is inserted (`versionNumber: 2`). The previous version is marked `isCurrent: false`.
- Every `ProductionRun` stores the exact `bomVersionId` under which it was executed.
- *Auditor Guarantee:* Even if Murukku BOM v2 adjusts the spice formula next year, re-calculating or inspecting historical runs from v1 yields identical planned quantities and variances.

### 3.3 Adding a 500 g Pack Size (Data-Only Demonstration)
During the interview, adding a 500 g pack size sharing the same bulk Murukku recipe requires **zero code changes** and **zero schema migrations**. It is achieved purely via data insertion:

*(Note: The 500 g carton count of 8 cartons holding 10 packets each for an 80-packet bulk batch is an **invented example for interview demonstration of data-only extensibility**, recorded in `docs/ASSUMPTIONS.md`, and is not a benchmark scenario fact).*

```sql
-- Step 1: Create the new ProductPackSize master record
INSERT INTO product_pack_sizes (
    id, product_id, pack_weight_grams, sku, selling_price, gst_rate, hsn, packets_per_carton, active
) VALUES (
    gen_random_uuid(), :murukkuProductId, 500.000, 'MUR-500G', 120.00, 5.00, '2106', 10, true
) RETURNING id AS pack_500_id;

-- Step 2: Create the 500 g retail pouch packaging master
INSERT INTO packaging_materials (
    id, name, code, base_unit, reorder_level, current_weighted_avg_cost
) VALUES (
    gen_random_uuid(), '500 g pouch', 'PKG-POUCH-500G', 'PIECE', 200.000, 4.500000
) RETURNING id AS pouch_500_id;

-- Step 3: Attach packaging lines to existing active BomVersion (Bulk batch yields 40 kg dough / 0.5 kg = 80 packets)
-- Line A: 80 retail pouches per bulk batch
INSERT INTO bom_packaging_lines (
    id, bom_version_id, pack_size_id, packaging_material_id, standard_quantity_per_batch, expected_packets_per_batch, unit
) VALUES (
    gen_random_uuid(), :activeBomVersionId, :pack_500_id, :pouch_500_id, 80.000, 80.000, 'PIECE'
);

-- Line B: 8 cartons per bulk batch (holds 10 packets each -> 80 packets)
INSERT INTO bom_packaging_lines (
    id, bom_version_id, pack_size_id, packaging_material_id, standard_quantity_per_batch, expected_packets_per_batch, unit
) VALUES (
    gen_random_uuid(), :activeBomVersionId, :pack_500_id, :cartonId, 8.000, 80.000, 'PIECE'
);
```
*Result:* The floor supervisor can immediately select "Murukku - 500 g" on the production screen. The system automatically pulls the standard bulk recipe (40 kg flour, 10 L oil, 1.2 kg spices) and pairs it with 80 pouches (500 g) and 8 cartons, calculating variances against 80 expected packets.

---

## 4. Two-Stage Production Flow, Overheads & Benchmark Ledger Rows

### 4.1 Finished-Goods Valuation & Late Overheads Architectural Decision
In the benchmark flow:
- **Step 3 (Complete Run):** Actual output of 188 good packets is recorded. The run completes, and finished goods stock must immediately increase by +188 packets so it can be ordered and dispatched.
- **Step 8 (Late Overheads):** Labour (₹1,200) and power/gas (₹600) are added to the run **after** the run was completed and even after finished goods were partially dispatched in Step 5.

**The Architectural Challenge:** Because `StockMovement` is strictly append-only, the `PRODUCTION_OUTPUT` row written at Step 3 completion cannot be updated retroactively without violating the append-only audit constraint.

**The Solution:**
1. **Material-Only Output Valuation:** At Step 3 run completion, the `PRODUCTION_OUTPUT` ledger row is valued at **direct physical materials plus packaging costs only** ($₹4,055.00$ for 188 packets $\implies \mathbf{₹21.569149}/\text{packet}$). This correctly reflects the physical inventory capital asset on the balance sheet.
2. **Dedicated Overheads Ledger:** When direct run overheads (labour, power/gas) are logged in Step 8, they are recorded as immutable records in `ProductionRunOverhead` linked to `ProductionRun`.
3. **Dynamic Costing Engine:** The costing service (`costingService.ts`) calculates the comprehensive cost per packet dynamically on demand by aggregating material costs from the run plus all recorded direct run overheads:
   $$\text{RunCost} = \text{MaterialCost } (₹4,055.00) + \sum \text{DirectOverheads } (₹1,800.00) = \mathbf{₹5,855.00}$$
   $$\text{Cost per Good Packet} = \frac{₹5,855.00}{188 \text{ packets}} = \mathbf{₹31.143617} \quad (\approx ₹31.14)$$
   $$\text{Unit Profit Margin} = \text{Selling Price } (₹50.00) - \text{Unit Cost } (₹31.14) = \mathbf{₹18.86} \quad (37.71\%)$$
4. **Historical & Audit Integrity:** Past inventory balance ledger rows are never touched, satisfying audit immutability, while product costing and profitability reports reflect the true economic cost.

---

### 4.2 Stage 1: Start Run (`startRun`)
1. **Inputs:** Product ID (Murukku), Pack Size ID (200 g), Planned Batches: `1.000`. Actual raw material issued:
   - Flour: `40.000` kg
   - Cooking oil: `10.500` L (0.5 L over standard)
   - Spice mix: `1.200` kg
2. **Execution:**
   - Acquires exclusive row locks on Raw Materials: `SELECT id FROM raw_materials WHERE id IN (...) FOR UPDATE;`
   - Validates available stock: Flour $\ge 40$, Oil $\ge 10.5$, Spice $\ge 1.2$.
   - Inserts `ProductionRun` record with `status: 'IN_PROGRESS'`.
   - Inserts `ProductionIssueLine` records with moving weighted-average unit costs.
   - Appends 3 `StockMovement` rows.

#### Benchmark Stage 1 Ledger Rows Emitted
| Row # | Item Type | Item Name | Signed Qty | Unit | Movement Type | Unit Cost | Total Value | Source Ref |
| :---: | :--- | :--- | :---: | :--- | :--- | :---: | :---: | :--- |
| **1** | `RAW` | Flour | `-40.000` | `KG` | `PRODUCTION_ISSUE` | `43.125000` | `₹1,725.00` | `ProductionRun.id` |
| **2** | `RAW` | Cooking oil | `-10.500` | `LITRE` | `PRODUCTION_ISSUE` | `140.000000` | `₹1,470.00` | `ProductionRun.id` |
| **3** | `RAW` | Salt & spice mix | `-1.200` | `KG` | `PRODUCTION_ISSUE` | `200.000000` | `₹240.00` | `ProductionRun.id` |

*Subtotal Raw Material Cost:* $1,725.00 + 1,470.00 + 240.00 = \mathbf{₹3,435.00}$.

---

### 4.3 Stage 2: Complete Run (`completeRun`)
1. **Inputs:** Actual good output packets = `188.000`, Damaged pouches scrapped = `6.000`, Cartons consumed = `9.000`.
2. **Total Pouch Consumption Analysis (Benchmark Trap-1):**
   - Good packets produced = 188. Each good packet consumed 1 pouch = 188 pouches.
   - Defective pouches damaged during packaging = 6 pouches.
   - Total pouches removed from stock = $188 + 6 = \mathbf{194}$ pieces.
3. **Execution (Single Atomic Transaction):**
   - Acquires exclusive row locks on Packaging Materials: `SELECT id FROM packaging_materials WHERE id IN (...) FOR UPDATE;`
   - Verifies stock: Pouches $\ge 194$, Cartons $\ge 9$.
   - Inserts `ProductionPackagingLine` and `ProductionWastageLine` records.
   - Appends 4 `StockMovement` rows.
   - **Atomic Variance Snapshot:** Writes `STORED_VARIANCE_RESULT` rows inside the **same database transaction**, recording the exact `toleranceUsed` (3.00%), planned vs actual quantities, variance percentages, and severity.
   - Updates `ProductionRun` status to `COMPLETED`.

#### Benchmark Stage 2 Ledger Rows Emitted
| Row # | Item Type | Item Name | Signed Qty | Unit | Movement Type | Unit Cost | Total Value | Source Ref |
| :---: | :--- | :--- | :---: | :--- | :--- | :---: | :---: | :--- |
| **4** | `PACKAGING` | 200 g pouch | `-188.000` | `PIECE` | `PRODUCTION_CONSUMPTION` | `2.500000` | `₹470.00` | `ProductionRun.id` |
| **5** | `PACKAGING` | 200 g pouch | `-6.000` | `PIECE` | `PRODUCTION_WASTAGE` | `2.500000` | `₹15.00` | `ProductionRun.id` |
| **6** | `PACKAGING` | Carton | `-9.000` | `PIECE` | `PRODUCTION_CONSUMPTION` | `15.000000` | `₹135.00` | `ProductionRun.id` |
| **7** | `FINISHED` | Murukku 200 g | `+188.000` | `PACKET` | `PRODUCTION_OUTPUT` | `21.569149` | `₹4,055.00` | `ProductionRun.id` |

*Subtotal Packaging Material Cost:* $470.00 + 15.00 + 135.00 = \mathbf{₹620.00}$.  
*Physical Inventory Asset Addition:* $₹3,435.00 (\text{raw}) + ₹620.00 (\text{packaging}) = \mathbf{₹4,055.00}$.

---

### 4.4 Step 8: Recording Direct Overheads & Cost per Packet
In benchmark Step 8, the supervisor records the run's operating expenses:
1. `recordRunOverhead(runId, 'LABOUR', 1200.00, 'Direct production line wages')` $\rightarrow$ Inserts `ProductionRunOverhead`.
2. `recordRunOverhead(runId, 'POWER_GAS', 600.00, 'LPG and electricity for frying')` $\rightarrow$ Inserts `ProductionRunOverhead`.
3. Costing calculation:
   $$\text{Raw Material Cost} = ₹3,435.00$$
   $$\text{Packaging Material Cost} = ₹620.00$$
   $$\text{Direct Overheads} = ₹1,200.00 + ₹600.00 = ₹1,800.00$$
   $$\text{Total Batch Run Cost} = 3435 + 620 + 1800 = \mathbf{₹5,855.00}$$
   $$\text{Cost per Good Packet} = \frac{₹5,855.00}{188 \text{ packets}} = \mathbf{₹31.143617} \quad (\approx ₹31.14)$$
   $$\text{Selling Price} = ₹50.00 \implies \text{Margin} = \mathbf{₹18.86} \quad (37.71\%)$$

---

### 4.5 Planned vs Actual Variances & Severity Flagging
Tolerance threshold: $T = 3.00\%$ (sourced from `SystemSettings` and persisted in `STORED_VARIANCE_RESULT`).

| Metric | Planned Std | Actual | Formula | Variance % | Severity | Flagged? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Flour** | 40.0 kg | 40.0 kg | $(40-40)/40$ | $0.00\%$ | `NORMAL` | No |
| **Cooking Oil** | 10.0 L | 10.5 L | $(10.5-10)/10$ | $+5.00\%$ | `WARNING` | **Yes (Yellow)** |
| **Spice Mix** | 1.2 kg | 1.2 kg | $(1.2-1.2)/1.2$ | $0.00\%$ | `NORMAL` | No |
| **Pouches** | 200.0 pcs | 194.0 pcs | $(194-200)/200$ | $-3.00\%$ | `NORMAL` | **No ($|-3.00\%| \le 3\%$)** |
| **Cartons** | 10.0 pcs | 9.0 pcs | $(9-10)/10$ | $-10.00\%$ | `CRITICAL` | **Yes (Red)** |
| **Finished Yield** | 200 pkts | 188 pkts | $(188-200)/200$ | $-6.00\%$ | `WARNING` | **Yes (Yellow)** |

---

## 5. Sales Lifecycle, Invoicing & Billing Machine

### 5.1 Order Finite State Machine

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED : Salesman submits order (idempotent UUID)
    SUBMITTED --> APPROVED : Admin verifies price, qty & stock
    SUBMITTED --> REJECTED : Admin rejects with reason
    APPROVED --> INVOICED : Admin raises GST Tax Invoice
    APPROVED --> REJECTED : Admin cancels prior to invoice
    INVOICED --> DISPATCHED : Admin records physical dispatch (locks stock)
    DISPATCHED --> [*]
    REJECTED --> [*]
```

#### Salesman Pricing Controls & Customer Price Overrides
1. In the mobile order form, when a salesman selects a customer and SKU, the unit price automatically populates:
   - If an active `CustomerPrice` exists for `(customerId, packSizeId)`, that custom price is selected.
   - Otherwise, the standard `ProductPackSize.sellingPrice` is selected.
2. The unit price field is **strictly read-only** for the salesman.
3. Only the Admin can modify prices or quantities during order verification, and every edit is recorded in `AuditLog`.

#### Allowed State Transitions
| Current Status | Target Status | Authorized Role | Pre-conditions & Actions |
| :--- | :--- | :--- | :--- |
| `[None]` | `SUBMITTED` | `SALESMAN` | Mobile submission. Client UUID validated. Price auto-pulled from customer or master price list. |
| `SUBMITTED` | `APPROVED` | `ADMIN` | Admin reviews line quantities, prices, and available stock. Admin resolves any shortage by reducing line quantity. |
| `SUBMITTED` | `REJECTED` | `ADMIN` | Rejection reason recorded in `Order.rejectionReason`. Audited. |
| `APPROVED` | `INVOICED` | `ADMIN` | Atomically locks `FiscalYearCounter`, generates sequential `INV/YY-YY/XXXX`, snapshots buyer/seller data, creates `Invoice` record. |
| `APPROVED` | `REJECTED` | `ADMIN` | Pre-invoice cancellation. Order aborted. |
| `INVOICED` | `DISPATCHED` | `ADMIN` | Atomically locks finished goods SKU (`FOR UPDATE`), checks balance $\ge$ ordered qty, appends `SALES_DISPATCH` ledger row. |

---

### 5.2 Immutable Invoice Snapshotting & On-the-Fly PDF Streaming
To eliminate persistent PDF disk storage and satisfy GST compliance:
1. When an `Invoice` is created, the system takes an **immutable snapshot** of:
   - **Seller Data:** Name, GSTIN, full address, phone, state, state code (from `SystemSettings`).
   - **Buyer Data:** Name, GSTIN, full address, phone, state, state code (from `Customer`).
   - **Line Items:** Product name, SKU, pack weight, HSN, quantity, unit price, taxable value, GST rate, CGST/SGST/IGST splits, and totals.
2. **On-the-Fly PDF Generation:**
   - The route `/api/invoices/[id]/pdf` loads this immutable snapshot and streams the PDF dynamically using `@react-pdf/renderer`.
   - **Reprint Guarantee:** Even if the customer changes their trade name, GSTIN, or billing address years later, any reprint from the invoice snapshot produces an invoice with **identical content and totals**.
   - *(Note: PDFs contain dynamic generation timestamps. Automated reprint tests compare extracted text and financial totals rather than raw binary hashes).*

---

### 5.3 Gapless Sequential Invoice Numbering
Indian GST regulations mandate consecutive, unique invoice numbers up to 16 characters per financial year:
1. **Financial Year Computation:** Indian FY runs from 1 April to 31 March in `Asia/Kolkata`:
   - If current date is between 1 April 2026 and 31 March 2027 $\implies \text{FY} = \text{"26-27"}$.
2. **Gapless Counter Locking:**
   Inside the invoice generation transaction:
   ```sql
   SELECT current_sequence 
   FROM fiscal_year_counters 
   WHERE financial_year = :fy AND document_type = 'INVOICE' 
   FOR UPDATE;
   ```
3. **Format:** $\text{"INV/"} + \text{FY} + \text{"/"} + \text{LPAD}(\text{next\_seq}, 4, \text{'0'})$ (e.g. `INV/26-27/0001`, exactly 14 characters).
4. **Advance Counter:**
   ```sql
   UPDATE fiscal_year_counters 
   SET current_sequence = current_sequence + 1 
   WHERE financial_year = :fy AND document_type = 'INVOICE';
   ```

---

### 5.4 GST Place of Supply & Tax Splitting Engine
- **Seller State:** Tamil Nadu (`stateCode = '33'`).
- **Buyer State:** Sourced from `Customer.stateCode`.
- **Intra-State Supply (`customer.stateCode === '33'`):**
  - CGST Rate = $\frac{\text{gstRate}}{2}$, SGST Rate = $\frac{\text{gstRate}}{2}$, IGST Rate = $0.00\%$.
  - Line CGST Amount = $\text{round\_half\_up}(\text{taxableValue} \times \frac{\text{cgstRate}}{100}, 2)$.
  - Line SGST Amount = $\text{round\_half\_up}(\text{taxableValue} \times \frac{\text{sgstRate}}{100}, 2)$.
- **Inter-State Supply (`customer.stateCode !== '33'`):**
  - CGST Rate = $0.00\%$, SGST Rate = $0.00\%$, IGST Rate = $\text{gstRate}$.
  - Line IGST Amount = $\text{round\_half\_up}(\text{taxableValue} \times \frac{\text{igstRate}}{100}, 2)$.

---

### 5.5 Concurrency-Safe Dispatch
Approval does not hold or reserve physical stock. Dispatch is the sole point where stock is depleted:
1. Admin clicks "Dispatch".
2. Transaction locks `ProductPackSize` row (`FOR UPDATE`).
3. Computes live balance from `StockMovement`.
4. If `balance < invoiceQuantity`:
   - Transaction aborts with `InsufficientStockError`.
   - UI prompts Admin: *"Insufficient stock to dispatch. Available: 88, Required: 120."*
5. If `balance >= invoiceQuantity`:
   - Appends `StockMovement` row: `signedQuantity = -invoiceQuantity`, `movementType = 'SALES_DISPATCH'`.
   - Creates `DispatchRecord`.
   - Updates `Order.status = 'DISPATCHED'`.

---

### 5.6 Invoice Cancellation & Credit Notes
- **Immutability:** Once created, an `Invoice` is immutable. It cannot be updated or deleted.
- **Credit Note Process:**
  1. Admin opens invoice cancellation dialog.
  2. The "Reverse Stock to Inventory" checkbox is **checked by default** (`reverseStock: true`, Must).
  3. If Admin unchecks it, the system requires a mandatory written reason (e.g. *"Snack packages spoiled/destroyed in rain during transport"*, Should).
  4. Transaction generates a gapless credit note sequence: `CRN/26-27/0001`.
  5. Sets `Invoice.status = 'CANCELLED'`.
  6. If `reverseStock = true`:
     - Emits positive `StockMovement`: `signedQuantity = +invoiceQuantity`, `movementType = 'SALES_RETURN'`.
  7. If `reverseStock = false`:
     - No stock movement is emitted.

---

## 6. Security, Roles & Authorization (`withAuth`)

### 6.1 Role-Permission Matrix
The system enforces 5 distinct roles:

| Domain Permission | SALESMAN | ADMIN | PRODUCTION_SUPERVISOR | ACCOUNTANT_AUDITOR | OWNER |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `order:create` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `order:read_own` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `order:read_all` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `order:verify_approve_reject` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `invoice:create` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `invoice:read` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `invoice:cancel` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `dispatch:record` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `payment:record` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `payment:read` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `production:start` | ❌ | ❌ | ✅ | ❌ | ❌ |
| `production:complete` | ❌ | ❌ | ✅ | ❌ | ❌ |
| `production:overhead` | ❌ | ✅ | ✅ | ❌ | ❌ |
| `production:read` | ❌ | ✅ | ✅ | ✅ | ✅ |
| `purchase:record` | ❌ | ✅ | ✅ | ❌ | ❌ |
| `purchase:read` | ❌ | ✅ | ✅ | ✅ | ✅ |
| `stock:read_balance` | ❌ | ✅ | ✅ | ✅ | ✅ |
| `stock:read_ledger` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `stock:adjust` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `master:read` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `master:write` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `reports:read_export` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `dashboard:read` | ❌ | ✅ | ❌ | ❌ | ✅ |

---

### 6.2 Architectural Flow of `withAuth` & Object-Level Checks
Authentication and authorization are never handled in UI components or client code. Every route handler and server action wraps its business logic inside `withAuth(permission, [objectResolver])`:

```mermaid
flowchart TD
    Req[Incoming Client Request] --> SessionCheck{Extract & Validate Session Token}
    SessionCheck -- Invalid / Expired --> Err401[Return HTTP 401 Unauthorized]
    SessionCheck -- Valid User --> RateLimitCheck{Check Rate Limit Bucket}
    RateLimitCheck -- Exceeded --> Err429[Return HTTP 429 Too Many Requests]
    RateLimitCheck -- Allowed --> RoleCheck{Check User Role has Permission}
    RoleCheck -- Denied --> Err403[Return HTTP 403 Forbidden]
    RoleCheck -- Allowed --> ObjCheck{Has Object-Level Resolver?}
    ObjCheck -- No --> Execute[Execute Domain Service Logic]
    ObjCheck -- Yes --> EvalObj{Evaluate Object Resolver}
    EvalObj -- False (e.g. Salesman B reads Salesman A's Order) --> Err403
    EvalObj -- True --> Execute
    Execute --> Audit[Write AuditLog Entry in Same Transaction]
    Audit --> Success[Return Response]
```

#### Object-Level Authorization Specification
- **Salesman Order Check:**
  ```typescript
  async function resolveOrderAccess(user: AuthenticatedUser, orderId: string): Promise<boolean> {
    if (user.role === 'ADMIN' || user.role === 'OWNER' || user.role === 'ACCOUNTANT_AUDITOR') {
      return true;
    }
    if (user.role === 'SALESMAN') {
      const order = await prisma.order.findUnique({ where: { id: orderId }, select: { salesmanId: true } });
      return order !== null && order.salesmanId === user.id;
    }
    return false;
  }
  ```
- **Salesman Customer Isolation:** When retrieving customer lists or sales stats, queries automatically append `WHERE assignedSalesmanId = user.id`. Guessing a UUID in the URL parameter yields HTTP 403 Forbidden.

---

## 7. Route & Server Action Architecture

All mutations are invoked via Next.js Server Actions or dedicated API Route Handlers protected by `withAuth`.

| Module | Route / Action Name | Type | HTTP / Method | Required Permission | Object-Level Check |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Auth** | `/api/auth/login` | Route | POST | Public (Rate limited) | N/A |
| **Auth** | `/api/auth/logout` | Route | POST | Authenticated | Current session |
| **Auth** | `/api/auth/me` | Route | GET | Authenticated | Current user |
| **Orders** | `submitOrderAction` | Action | POST | `order:create` | Verifies assigned customer |
| **Orders** | `getOrderAction` | Action | POST | `order:read_own` / `order:read_all` | Salesman ID matching |
| **Orders** | `listOrdersAction` | Action | POST | `order:read_own` / `order:read_all` | Scoped to salesman if role=SALESMAN |
| **Orders** | `verifyOrderAction` | Action | POST | `order:verify_approve_reject` | Admin only |
| **Billing** | `createInvoiceAction` | Action | POST | `invoice:create` | Admin only |
| **Billing** | `listInvoicesAction` | Action | POST | `invoice:read` | Admin / Auditor / Owner |
| **Billing** | `/api/invoices/[id]/pdf` | Route | GET | `invoice:read` | Streams on-the-fly from snapshot |
| **Billing** | `cancelInvoiceAction` | Action | POST | `invoice:cancel` | Admin only |
| **Dispatch**| `dispatchInvoiceAction` | Action | POST | `dispatch:record` | Admin only |
| **Payments**| `recordPaymentAction` | Action | POST | `payment:record` | Admin only |
| **Payments**| `listPaymentsAction` | Action | POST | `payment:read` | Admin / Auditor / Owner |
| **Production**| `startRunAction` | Action | POST | `production:start` | Supervisor only |
| **Production**| `completeRunAction` | Action | POST | `production:complete` | Supervisor only |
| **Production**| `recordRunOverheadAction` | Action | POST | `production:overhead` | Supervisor / Admin |
| **Production**| `listRunsAction` | Action | POST | `production:read` | Supervisor / Admin / Auditor / Owner |
| **Purchasing**| `recordPurchaseAction`| Action | POST | `purchase:record` | Supervisor / Admin |
| **Purchasing**| `listPurchasesAction` | Action | POST | `purchase:read` | Supervisor / Admin / Auditor / Owner |
| **Inventory**| `getStockSummaryAction`| Action | POST | `stock:read_balance` | Authorized staff |
| **Inventory**| `getStockLedgerAction` | Action | POST | `stock:read_ledger` | Admin / Auditor / Owner |
| **Inventory**| `createStockAdjustmentAction`| Action | POST | `stock:adjust` | Admin only |
| **Inventory**| `postStockAdjustmentAction`  | Action | POST | `stock:adjust` | Admin only |
| **Masters** | `listMastersAction` | Action | POST | `master:read` | All authenticated roles |
| **Masters** | `updateMasterAction` | Action | POST | `master:write` | Admin only |
| **Reports** | `getSalesReportAction` | Action | POST | `reports:read_export` | Admin / Auditor / Owner |
| **Reports** | `/api/reports/sales/csv` | Route | GET | `reports:read_export` | Admin / Auditor / Owner |
| **Reports** | `/api/reports/sales/xlsx`| Route | GET | `reports:read_export` | Admin / Auditor / Owner |
| **Reports** | `getGstSummaryAction` | Action | POST | `reports:read_export` | Admin / Auditor / Owner |
| **Reports** | `/api/reports/gst/csv` | Route | GET | `reports:read_export` | Admin / Auditor / Owner |
| **Reports** | `getProductionReportAction` | Action | POST | `reports:read_export` | Admin / Auditor / Owner |
| **Reports** | `getOutstandingReportAction` | Action | POST | `reports:read_export` | Admin / Auditor / Owner |
| **Reports** | `/api/reports/outstanding/csv` | Route | GET | `reports:read_export` | Admin / Auditor / Owner |
| **Dashboard**| `getOwnerDashboardAction` | Action | POST | `dashboard:read` | Owner / Admin |

---

## 8. Directory Structure & Module Responsibilities

The codebase follows a strict modular monolith architecture. Business logic is isolated from UI presentation and database frameworks:

```
src/
├── app/                                 # Next.js App Router (Thin controllers)
│   ├── (auth)/                          # Login screens
│   ├── (dashboard)/                     # Desktop role views
│   │   ├── admin/                       # Orders, verification, dispatch, master data, settings
│   │   ├── production/                  # Purchases, start run, complete run, overheads, BOM
│   │   ├── reports/                     # Auditor registers, GST summary, stock ledger
│   │   └── owner/                       # Live KPI dashboard
│   ├── mobile/                          # Salesman mobile PWA interface
│   │   ├── orders/new/                  # < 60s mobile order entry with customer price lookup
│   │   └── my-orders/                   # Salesman's own orders & customer sales
│   └── api/                             # Route handlers for on-the-fly PDF streaming, CSV/XLSX exports
│
├── domain/                              # PURE BUSINESS FUNCTIONS (Zero DB dependencies, 100% unit tested)
│   ├── money.ts                         # Decimal arithmetic, half-up rounding to paise
│   ├── units.ts                         # Strict unit conversion service (kg<->g, L<->ml, carton<->packet)
│   ├── gst.ts                           # Place of supply, state code verification, CGST/SGST/IGST splitting
│   ├── variance.ts                      # Consumption/yield variance %, tolerance check (3%), severity tagging
│   ├── costing.ts                       # Moving weighted average rate, batch run cost, unit cost per good packet, common overheads
│   └── ageing.ts                        # Invoice ageing bucket classification (0-30, 31-60, 61-90, 90+)
│
├── server/                              # SERVER-SIDE ORCHESTRATION & PERSISTENCE
│   ├── auth/                            # Authentication & Access Control
│   │   ├── session.ts                   # Cookie session management
│   │   ├── permissions.ts               # Role-permission definitions
│   │   ├── withAuth.ts                  # Gateway wrapper with rate limit & object authorization
│   │   └── rateLimit.ts                 # Sliding window / token bucket rate limiter
│   ├── audit/                           # Audit Logging
│   │   └── auditService.ts              # Insert-only before/after JSON logging in same transaction
│   └── services/                        # Transaction Orchestrators (Calls domain/ + prisma/)
│       ├── orderService.ts              # Order placement, price lookup, customer pricing overrides, approval
│       ├── invoiceService.ts            # FY gapless sequence, tax calculation, immutable snapshot, credit notes
│       ├── pdfService.ts                # On-the-fly streaming PDF generator using @react-pdf/renderer
│       ├── dispatchService.ts           # Row-locked stock check, SALES_DISPATCH ledger rows
│       ├── productionService.ts         # Two-stage start/complete run, scrap absorption, overhead logging, variances
│       ├── purchaseService.ts           # Goods receipt, moving WAC recalculation, PURCHASE_RECEIPT rows
│       ├── paymentService.ts            # Payment recording, overpayment validation, duplicate prevention
│       ├── inventoryService.ts          # Ledger queries, live balance, date-range stock summary, stock adjustment docs
│       ├── reportService.ts             # Sales, GST, production, stock, ageing report aggregation
│       └── dashboardService.ts          # Live SQL aggregations for owner dashboard (no caching)
│
├── components/                          # UI COMPONENTS ONLY (No business rules)
│   ├── ui/                              # shadcn/ui primitives (button, dialog, table, badge, etc.)
│   ├── salesman/                        # Mobile order form with big touch steppers
│   ├── admin/                           # Order verification table, shortage alert badge, stock check, credit note dialog
│   ├── production/                      # Run posting dialog, overhead logging form, variance warning badges
│   └── reports/                         # Report filters, data tables, export buttons
│
├── schemas/                             # Zod validation schemas shared by client & server
│   ├── order.schema.ts
│   ├── production.schema.ts
│   ├── purchase.schema.ts
│   ├── payment.schema.ts
│   ├── adjustment.schema.ts
│   └── master.schema.ts
│
prisma/
├── schema.prisma                        # Prisma ORM schema definition
├── migrations/                          # SQL migrations (including raw SQL triggers and CHECK constraints)
└── seed.ts                              # Benchmark master data, system settings, and opening stock ledger seed
```

---

## 9. Hardening Concepts Mapping (AGENTS.md Section 7)

| Hardening Concept | Architectural Decision | Implementation Specification |
| :--- | :---: | :--- |
| **1. Rate Limiting** | **Build** | Enforced via `src/server/auth/rateLimit.ts` backed by `RATE_LIMIT_BUCKET` in PostgreSQL. Enforces 5 failed logins/min per IP/username, 30 order submissions/min, and 10 PDF/export downloads/min. Returns HTTP 429 with `Retry-After`. Verified by unit and integration tests. |
| **2. CI/CD** | **Build** | GitHub Actions workflow `.github/workflows/ci.yml` triggering on every push and PR. Executes: `npm ci` $\rightarrow$ `npm run type-check` $\rightarrow$ `npm run lint` $\rightarrow$ `npm test` against a real PostgreSQL container service $\rightarrow$ `npm run build`. PR merge blocked if red. |
| **3. Docker** | **Build** | Multi-stage production `Dockerfile` (Node 20 Alpine, non-root user `nextjs`, standalone output). `docker-compose.yml` orchestrates the Next.js app and PostgreSQL with health checks. Starts complete system with single `docker compose up` command. |
| **4. API Gateway** | **Build (Single-file)** | Centralized `withAuth(permission, [resolver])` function acting as the in-process gateway for all route handlers and server actions. Performs session verification, rate limiting, role permission checks, object-level authorization, and request audit logging. A static scanner test scans all routes to guarantee 100% route coverage. |
| **5. Reverse Proxy** | **Optional** | Production setup can place Caddy or Nginx in front of Docker for automatic HTTPS and security headers (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`). Fully optional for local single-command evaluation. |
| **6. Caching** | **Limited (On Purpose)** | Cache only static assets (`/_next/static`, icons, fonts) and immutable product codes. **Never** cache inventory balances, stock movements, invoices, customer receivables, or dashboard numbers. A stale financial or stock number is an incorrect number. |
| **7. Circuit Breaker** | **Light** | Wrapped outbound helper `safeExternalCall(fn, timeoutMs, fallback)` for external services (e.g. email dispatch or mock government e-way bill APIs). Database queries configured with strict statement timeouts (5000 ms) to prevent runaway transactions. |
| **8. Service Discovery** | **Do Not Build** | Not applicable for single modular monolith. Keep strict configuration discipline: zero hardcoded IP addresses, ports, or credentials. All environment variables validated at server boot via `src/schemas/env.schema.ts` (Zod), with committed `.env.example`. |
| **9. Load Balancing** | **Document Only** | Single instance sufficient for benchmark. The application is completely stateless (sessions in DB, PDFs rendered on-the-fly). Concurrency correctness is guaranteed at the database engine level via `FOR UPDATE` row locks; multiple instances could safely run behind a load balancer without data races. |
| **10. Kubernetes** | **Do Not Build** | Not built. Docker Compose completely satisfies local single-command deployment and small factory scale ($< 20$ users). README documents future migration trigger (e.g. horizontal pod autoscaling at 1,000+ factories). |

---

## 10. Comprehensive Contradiction Review

An itemized cross-document verification was executed across [`docs/PROBLEM_STATEMENT.md`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/docs/PROBLEM_STATEMENT.md), [`AGENTS.md`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/AGENTS.md), and [`docs/REQUIREMENTS.md`](file:///c:/Users/MOHAMED%20MUBASSIR%20S/OneDrive/Desktop/NITproject/docs/REQUIREMENTS.md). Each design area was tested for conflicts:

1. **Role Model & Permissions:**
   - *Checked:* `PROBLEM_STATEMENT.md` Section 3 (Salesman, Admin, Production, Auditor, Owner); `AGENTS.md` Section 2; `REQUIREMENTS.md` Section 2.2.
   - *Result:* All 5 roles, their device contexts, and capabilities match identically. Zero conflict.
2. **Stock Ledger Immutability & Append-Only Rule:**
   - *Checked:* `PROBLEM_STATEMENT.md` Section 4.4 (movements link to source docs); `AGENTS.md` Section 4.1 (trigger blocks UPDATE/DELETE); `REQUIREMENTS.md` REQ-INV-01.
   - *Result:* Append-only schema with Postgres trigger matches identically. Zero conflict.
3. **Valuation of Finished Goods & Late Overheads:**
   - *Checked:* `PROBLEM_STATEMENT.md` Step 3 & Step 8; `AGENTS.md` Step 3 & Step 8; `ASSUMPTIONS.md` Section 2.6 & 2.8.
   - *Result:* At Step 3, `PRODUCTION_OUTPUT` carries material+packaging only (₹4,055). Step 8 adds labour (₹1,200) and power/gas (₹600) into `ProductionRunOverhead`. Costing service computes ₹31.14 on demand. Opening finished goods stock (50 packets) valued at ₹19.85 per packet ($3,970 / 200 = ₹19.85$, total ₹992.50) without affecting benchmark checks. Perfectly aligns with append-only ledger constraint. Zero conflict.
4. **BOM Recipe vs Packaging Separation:**
   - *Checked:* `PROBLEM_STATEMENT.md` Section 4.3; `AGENTS.md` Section 5.1; `REQUIREMENTS.md` REQ-BOM-01.
   - *Result:* Decoupled bulk dough formulation from retail pack-size packaging. 500 g pack size demonstrated as data-only insertion. Zero conflict.
5. **500 g Carton Packaging Assumption:**
   - *Checked:* `ASSUMPTIONS.md` Section 2.10; `AGENTS.md` Section 5.1.
   - *Result:* Explicitly recorded in `ASSUMPTIONS.md` as an invented example for interview defense, not a benchmark scenario fact. Zero conflict.
6. **Benchmark Step Numbers & Traps:**
   - *Checked:* `AGENTS.md` Section 6 vs `PROBLEM_STATEMENT.md` Section 5:
     - Flour purchase 60 kg @ ₹45 $\rightarrow$ WAC ₹43.125 $\rightarrow$ Closing 120 kg.
     - Oil issue 10.5 L $\rightarrow$ Closing 19.5 L $\rightarrow$ Variance $+5.00\%$ (`WARNING`).
     - Spices issue 1.2 kg $\rightarrow$ Closing 3.8 kg $\rightarrow$ Variance $0.00\%$ (`NORMAL`).
     - Pouch consumption: 188 good + 6 scrap = 194 pieces $\rightarrow$ Closing 306 pcs $\rightarrow$ Variance $-3.00\%$ ($|-3.00\%| \le 3.00\% \implies$ `NORMAL`, unflagged).
     - Cartons used: 9 pcs $\rightarrow$ Closing 21 pcs $\rightarrow$ Variance $-10.00\%$ (`CRITICAL`).
     - Finished goods after run: 238 pkts (50 + 188) $\rightarrow$ after Retailer A dispatch: 88 pkts.
     - Retailer A invoice: ₹7,500 taxable + ₹187.50 CGST + ₹187.50 SGST = ₹7,875 $\rightarrow$ outstanding ₹3,875 after ₹4,000 payment.
     - Distributor B shortage: 32 packets flagged, IGST applies, no negative stock.
     - Run cost: materials ₹4,055 + labour ₹1,200 + power/gas ₹600 = ₹5,855 $\rightarrow$ Cost per packet ₹31.14.
   - *Result:* All 9 benchmark steps and TRAP-1 through TRAP-6 match identically. Zero conflict.
7. **Sales Lifecycle & State Transitions:**
   - *Checked:* `PROBLEM_STATEMENT.md` Section 4.1–4.2; `AGENTS.md` Section 5.5; `REQUIREMENTS.md` Section 3.2.
   - *Result:* States `SUBMITTED`, `APPROVED`, `REJECTED`, `INVOICED`, `DISPATCHED` match identically.
8. **Salesman Pricing & Customer Overrides:**
   - *Checked:* `PROBLEM_STATEMENT.md` Section 4.1 ("Price comes from a price list; customer-specific prices or schemes are optional"); `ASSUMPTIONS.md` Section 3.4.
   - *Result:* Customer price overrides master price automatically when configured, read-only to salesman. Zero conflict.
9. **Invoice Numbering & On-the-Fly PDF Streaming:**
   - *Checked:* `PROBLEM_STATEMENT.md` Section 4.2; `AGENTS.md` Section 4.11; `ASSUMPTIONS.md` Section 1.5.
   - *Result:* `INV/YY-YY/XXXX` locked counter ($\le 16$ chars). Full snapshot of seller/buyer/lines ensures identical content and totals on reprint (automated tests compare extracted text and totals). Zero conflict.
10. **Credit Note Stock Reversal Policy:**
    - *Checked:* `AGENTS.md` Section 4.10; `ASSUMPTIONS.md` Section 3.6; `REQUIREMENTS.md` REQ-BILL-04.
    - *Result:* UI checkbox checked by default (`reverseStock: true`, Must); unchecking requires mandatory written reason (Should). Zero conflict.
11. **Unit Conversion Service:**
    - *Checked:* `PROBLEM_STATEMENT.md` Section 4.3; `AGENTS.md` Section 4.5; `REQUIREMENTS.md` REQ-INV-04.
    - *Result:* Centralized `units.ts` handling kg, g, L, ml, pcs, cartons. Zero conflict.
12. **10 Hardening Concepts:**
    - *Checked:* `AGENTS.md` Section 7.
    - *Result:* All 10 concepts categorized with identical decisions (Build, Light, Limited, Optional, Document Only, Do Not Build). Zero conflict.

**Conclusion:** **None found.** All 12 domain and operational areas have been verified. The architecture specification is 100% congruent with all project documents.

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SALESMAN', 'ADMIN', 'PRODUCTION_SUPERVISOR', 'ACCOUNTANT_AUDITOR', 'OWNER');

-- CreateEnum
CREATE TYPE "BaseUnit" AS ENUM ('KG', 'LITRE', 'PIECE', 'PACKET');

-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('RETAILER', 'DISTRIBUTOR');

-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('RAW', 'PACKAGING', 'FINISHED');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('OPENING', 'PURCHASE_RECEIPT', 'PRODUCTION_ISSUE', 'PRODUCTION_CONSUMPTION', 'PRODUCTION_WASTAGE', 'PRODUCTION_OUTPUT', 'SALES_DISPATCH', 'SALES_RETURN', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "SourceDocType" AS ENUM ('PURCHASE', 'PRODUCTION_RUN', 'INVOICE', 'CREDIT_NOTE', 'STOCK_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "AdjustmentStatus" AS ENUM ('DRAFT', 'POSTED');

-- CreateEnum
CREATE TYPE "ProductionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'REVERSED');

-- CreateEnum
CREATE TYPE "VarianceSeverity" AS ENUM ('NORMAL', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "MetricType" AS ENUM ('YIELD', 'RAW_MATERIAL', 'PACKAGING');

-- CreateEnum
CREATE TYPE "OverheadType" AS ENUM ('LABOUR', 'POWER_GAS', 'MAINTENANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'INVOICED', 'DISPATCHED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DocCounterType" AS ENUM ('INVOICE', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'NEFT_RTGS', 'UPI', 'CHEQUE');

-- CreateTable
CREATE TABLE "system_settings" (
    "id" UUID NOT NULL,
    "companyName" VARCHAR(255) NOT NULL,
    "companyAddress" TEXT NOT NULL,
    "companyGstin" VARCHAR(15) NOT NULL,
    "companyState" VARCHAR(100) NOT NULL,
    "companyStateCode" CHAR(2) NOT NULL,
    "companyPhone" VARCHAR(20) NOT NULL,
    "companyEmail" VARCHAR(255) NOT NULL,
    "defaultVarianceTolerancePercent" DECIMAL(5,2) NOT NULL DEFAULT 3.00,
    "hsnSnacks" VARCHAR(20) NOT NULL DEFAULT '2106',
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "updatedBy" UUID,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "role" "Role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "ipAddress" VARCHAR(45),
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_buckets" (
    "key" VARCHAR(255) NOT NULL,
    "tokensCurrent" INTEGER NOT NULL,
    "lastRefillAt" TIMESTAMPTZ NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "userId" UUID,
    "action" VARCHAR(50) NOT NULL,
    "entity" VARCHAR(100) NOT NULL,
    "entityId" VARCHAR(100) NOT NULL,
    "timestamp" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "beforeState" JSONB,
    "afterState" JSONB NOT NULL,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_pack_sizes" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "packWeightGrams" DECIMAL(12,3) NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "sellingPrice" DECIMAL(12,2) NOT NULL,
    "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 5.00,
    "hsn" VARCHAR(20) NOT NULL DEFAULT '2106',
    "packetsPerCarton" INTEGER NOT NULL DEFAULT 20,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_pack_sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_materials" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "baseUnit" "BaseUnit" NOT NULL,
    "reorderLevel" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "currentWeightedAvgCost" DECIMAL(14,6) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "packaging_materials" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "baseUnit" "BaseUnit" NOT NULL DEFAULT 'PIECE',
    "reorderLevel" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "currentWeightedAvgCost" DECIMAL(14,6) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "packaging_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "gstin" VARCHAR(15),
    "phone" VARCHAR(20) NOT NULL,
    "address" TEXT NOT NULL,
    "state" VARCHAR(100) NOT NULL,
    "stateCode" CHAR(2) NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "customerType" "CustomerType" NOT NULL,
    "gstin" VARCHAR(15),
    "phone" VARCHAR(20) NOT NULL,
    "address" TEXT NOT NULL,
    "state" VARCHAR(100) NOT NULL,
    "stateCode" CHAR(2) NOT NULL,
    "assignedSalesmanId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boms" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "activeVersionId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "boms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_versions" (
    "id" UUID NOT NULL,
    "bomId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "description" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,

    CONSTRAINT "bom_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_recipe_lines" (
    "id" UUID NOT NULL,
    "bomVersionId" UUID NOT NULL,
    "rawMaterialId" UUID NOT NULL,
    "standardQuantityPerBatch" DECIMAL(12,3) NOT NULL,
    "unit" "BaseUnit" NOT NULL,

    CONSTRAINT "bom_recipe_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_packaging_lines" (
    "id" UUID NOT NULL,
    "bomVersionId" UUID NOT NULL,
    "packSizeId" UUID NOT NULL,
    "packagingMaterialId" UUID NOT NULL,
    "standardQuantityPerBatch" DECIMAL(12,3) NOT NULL,
    "expectedPacketsPerBatch" DECIMAL(12,3) NOT NULL,
    "unit" "BaseUnit" NOT NULL DEFAULT 'PIECE',

    CONSTRAINT "bom_packaging_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" BIGSERIAL NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "itemId" UUID NOT NULL,
    "signedQuantity" DECIMAL(12,3) NOT NULL,
    "baseUnit" "BaseUnit" NOT NULL,
    "movementType" "MovementType" NOT NULL,
    "sourceDocType" "SourceDocType" NOT NULL,
    "sourceDocId" VARCHAR(64) NOT NULL,
    "unitCost" DECIMAL(14,6) NOT NULL,
    "totalValue" DECIMAL(12,2) NOT NULL,
    "timestamp" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" UUID NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" UUID NOT NULL,
    "adjustmentNumber" VARCHAR(50) NOT NULL,
    "adjustmentDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AdjustmentStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedBy" UUID,
    "postedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustment_lines" (
    "id" UUID NOT NULL,
    "stockAdjustmentId" UUID NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "itemId" UUID NOT NULL,
    "quantityChange" DECIMAL(12,3) NOT NULL,
    "unitCost" DECIMAL(14,6) NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "stock_adjustment_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "id" UUID NOT NULL,
    "receiptNumber" VARCHAR(50) NOT NULL,
    "supplierId" UUID NOT NULL,
    "receiptDate" DATE NOT NULL,
    "totalTaxable" DECIMAL(12,2) NOT NULL,
    "totalTax" DECIMAL(12,2) NOT NULL,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt_lines" (
    "id" UUID NOT NULL,
    "purchaseReceiptId" UUID NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "itemId" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitRate" DECIMAL(14,6) NOT NULL,
    "taxRate" DECIMAL(5,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL,
    "totalValue" DECIMAL(12,2) NOT NULL,
    "rawMaterialId" UUID,
    "packagingMaterialId" UUID,

    CONSTRAINT "purchase_receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_runs" (
    "id" UUID NOT NULL,
    "runNumber" VARCHAR(50) NOT NULL,
    "productId" UUID NOT NULL,
    "packSizeId" UUID NOT NULL,
    "bomVersionId" UUID NOT NULL,
    "plannedBatches" DECIMAL(12,3) NOT NULL,
    "expectedOutputPackets" DECIMAL(12,3) NOT NULL,
    "actualOutputPackets" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "status" "ProductionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "rawMaterialTotalCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "packagingTotalCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "directOverheadTotalCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalRunCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "costPerPacket" DECIMAL(14,6) NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ,
    "createdBy" UUID,

    CONSTRAINT "production_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_issue_lines" (
    "id" UUID NOT NULL,
    "productionRunId" UUID NOT NULL,
    "rawMaterialId" UUID NOT NULL,
    "plannedQuantity" DECIMAL(12,3) NOT NULL,
    "actualQuantity" DECIMAL(12,3) NOT NULL,
    "unitCost" DECIMAL(14,6) NOT NULL,
    "totalCost" DECIMAL(12,2) NOT NULL,
    "varianceQuantity" DECIMAL(12,3) NOT NULL,
    "variancePercent" DECIMAL(8,4) NOT NULL,
    "severity" "VarianceSeverity" NOT NULL,

    CONSTRAINT "production_issue_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_packaging_lines" (
    "id" UUID NOT NULL,
    "productionRunId" UUID NOT NULL,
    "packagingMaterialId" UUID NOT NULL,
    "plannedQuantity" DECIMAL(12,3) NOT NULL,
    "actualQuantity" DECIMAL(12,3) NOT NULL,
    "unitCost" DECIMAL(14,6) NOT NULL,
    "totalCost" DECIMAL(12,2) NOT NULL,
    "varianceQuantity" DECIMAL(12,3) NOT NULL,
    "variancePercent" DECIMAL(8,4) NOT NULL,
    "severity" "VarianceSeverity" NOT NULL,

    CONSTRAINT "production_packaging_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_wastage_lines" (
    "id" UUID NOT NULL,
    "productionRunId" UUID NOT NULL,
    "packagingMaterialId" UUID NOT NULL,
    "quantityScrapped" DECIMAL(12,3) NOT NULL,
    "unitCost" DECIMAL(14,6) NOT NULL,
    "totalCost" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "production_wastage_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_run_overheads" (
    "id" UUID NOT NULL,
    "productionRunId" UUID NOT NULL,
    "overheadType" "OverheadType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "recordedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedBy" UUID,

    CONSTRAINT "production_run_overheads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stored_variance_results" (
    "id" UUID NOT NULL,
    "productionRunId" UUID NOT NULL,
    "metricType" "MetricType" NOT NULL,
    "itemId" UUID,
    "toleranceUsed" DECIMAL(5,2) NOT NULL,
    "plannedQuantity" DECIMAL(12,3) NOT NULL,
    "actualQuantity" DECIMAL(12,3) NOT NULL,
    "varianceQuantity" DECIMAL(12,3) NOT NULL,
    "variancePercent" DECIMAL(8,4) NOT NULL,
    "severity" "VarianceSeverity" NOT NULL,
    "isFlagged" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_variance_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "clientUuid" UUID NOT NULL,
    "orderNumber" VARCHAR(50) NOT NULL,
    "customerId" UUID NOT NULL,
    "salesmanId" UUID NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'SUBMITTED',
    "totalTaxable" DECIMAL(12,2) NOT NULL,
    "totalGst" DECIMAL(12,2) NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_lines" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "packSizeId" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "lineTotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "invoiceNumber" VARCHAR(16) NOT NULL,
    "orderId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "placeOfSupplyStateCode" CHAR(2) NOT NULL,
    "isInterState" BOOLEAN NOT NULL DEFAULT false,
    "sellerName" VARCHAR(255) NOT NULL,
    "sellerGstin" VARCHAR(15) NOT NULL,
    "sellerAddress" TEXT NOT NULL,
    "sellerState" VARCHAR(100) NOT NULL,
    "sellerStateCode" CHAR(2) NOT NULL,
    "sellerPhone" VARCHAR(20) NOT NULL,
    "buyerName" VARCHAR(255) NOT NULL,
    "buyerGstin" VARCHAR(15),
    "buyerAddress" TEXT NOT NULL,
    "buyerState" VARCHAR(100) NOT NULL,
    "buyerStateCode" CHAR(2) NOT NULL,
    "buyerPhone" VARCHAR(20) NOT NULL,
    "totalTaxable" DECIMAL(12,2) NOT NULL,
    "cgstAmount" DECIMAL(12,2) NOT NULL,
    "sgstAmount" DECIMAL(12,2) NOT NULL,
    "igstAmount" DECIMAL(12,2) NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'POSTED',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_lines" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "packSizeId" UUID NOT NULL,
    "productName" VARCHAR(255) NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "packWeightGrams" DECIMAL(12,3) NOT NULL,
    "hsn" VARCHAR(20) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "taxableValue" DECIMAL(12,2) NOT NULL,
    "gstRate" DECIMAL(5,2) NOT NULL,
    "cgstRate" DECIMAL(5,2) NOT NULL,
    "cgstAmount" DECIMAL(12,2) NOT NULL,
    "sgstRate" DECIMAL(5,2) NOT NULL,
    "sgstAmount" DECIMAL(12,2) NOT NULL,
    "igstRate" DECIMAL(5,2) NOT NULL,
    "igstAmount" DECIMAL(12,2) NOT NULL,
    "lineTotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispatch_records" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "dispatchDate" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatchedBy" UUID,
    "notes" TEXT,

    CONSTRAINT "dispatch_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_notes" (
    "id" UUID NOT NULL,
    "creditNoteNumber" VARCHAR(16) NOT NULL,
    "invoiceId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "totalTaxable" DECIMAL(12,2) NOT NULL,
    "totalGst" DECIMAL(12,2) NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "reverseStock" BOOLEAN NOT NULL DEFAULT true,
    "reasonForNoStockReversal" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,

    CONSTRAINT "credit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fiscal_year_counters" (
    "id" UUID NOT NULL,
    "financialYear" VARCHAR(10) NOT NULL,
    "documentType" "DocCounterType" NOT NULL,
    "currentSequence" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "fiscal_year_counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "clientUuid" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "paymentDate" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "referenceNumber" VARCHAR(100),
    "notes" TEXT,
    "receivedBy" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_tokenHash_key" ON "user_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "user_sessions_userId_idx" ON "user_sessions"("userId");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entityId_idx" ON "audit_logs"("entity", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_userId_timestamp_idx" ON "audit_logs"("userId", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "products_code_key" ON "products"("code");

-- CreateIndex
CREATE UNIQUE INDEX "product_pack_sizes_sku_key" ON "product_pack_sizes"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "raw_materials_code_key" ON "raw_materials"("code");

-- CreateIndex
CREATE UNIQUE INDEX "packaging_materials_code_key" ON "packaging_materials"("code");

-- CreateIndex
CREATE UNIQUE INDEX "bom_versions_bomId_versionNumber_key" ON "bom_versions"("bomId", "versionNumber");

-- CreateIndex
CREATE INDEX "stock_movements_itemId_itemType_idx" ON "stock_movements"("itemId", "itemType");

-- CreateIndex
CREATE INDEX "stock_movements_itemType_itemId_timestamp_idx" ON "stock_movements"("itemType", "itemId", "timestamp");

-- CreateIndex
CREATE INDEX "stock_movements_itemId_timestamp_idx" ON "stock_movements"("itemId", "timestamp");

-- CreateIndex
CREATE INDEX "stock_movements_movementType_timestamp_idx" ON "stock_movements"("movementType", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_adjustmentNumber_key" ON "stock_adjustments"("adjustmentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_receiptNumber_key" ON "purchase_receipts"("receiptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "production_runs_runNumber_key" ON "production_runs"("runNumber");

-- CreateIndex
CREATE UNIQUE INDEX "orders_clientUuid_key" ON "orders"("clientUuid");

-- CreateIndex
CREATE UNIQUE INDEX "orders_orderNumber_key" ON "orders"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoiceNumber_key" ON "invoices"("invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_orderId_key" ON "invoices"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_records_invoiceId_key" ON "dispatch_records"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "credit_notes_creditNoteNumber_key" ON "credit_notes"("creditNoteNumber");

-- CreateIndex
CREATE UNIQUE INDEX "credit_notes_invoiceId_key" ON "credit_notes"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_year_counters_financialYear_documentType_key" ON "fiscal_year_counters"("financialYear", "documentType");

-- CreateIndex
CREATE UNIQUE INDEX "payments_clientUuid_key" ON "payments"("clientUuid");

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_pack_sizes" ADD CONSTRAINT "product_pack_sizes_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_assignedSalesmanId_fkey" FOREIGN KEY ("assignedSalesmanId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boms" ADD CONSTRAINT "boms_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_versions" ADD CONSTRAINT "bom_versions_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "boms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_versions" ADD CONSTRAINT "bom_versions_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_recipe_lines" ADD CONSTRAINT "bom_recipe_lines_bomVersionId_fkey" FOREIGN KEY ("bomVersionId") REFERENCES "bom_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_recipe_lines" ADD CONSTRAINT "bom_recipe_lines_rawMaterialId_fkey" FOREIGN KEY ("rawMaterialId") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_packaging_lines" ADD CONSTRAINT "bom_packaging_lines_bomVersionId_fkey" FOREIGN KEY ("bomVersionId") REFERENCES "bom_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_packaging_lines" ADD CONSTRAINT "bom_packaging_lines_packSizeId_fkey" FOREIGN KEY ("packSizeId") REFERENCES "product_pack_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_packaging_lines" ADD CONSTRAINT "bom_packaging_lines_packagingMaterialId_fkey" FOREIGN KEY ("packagingMaterialId") REFERENCES "packaging_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_approvedBy_fkey" FOREIGN KEY ("approvedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_stockAdjustmentId_fkey" FOREIGN KEY ("stockAdjustmentId") REFERENCES "stock_adjustments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_lines" ADD CONSTRAINT "purchase_receipt_lines_purchaseReceiptId_fkey" FOREIGN KEY ("purchaseReceiptId") REFERENCES "purchase_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_lines" ADD CONSTRAINT "purchase_receipt_lines_rawMaterialId_fkey" FOREIGN KEY ("rawMaterialId") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_lines" ADD CONSTRAINT "purchase_receipt_lines_packagingMaterialId_fkey" FOREIGN KEY ("packagingMaterialId") REFERENCES "packaging_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_runs" ADD CONSTRAINT "production_runs_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_runs" ADD CONSTRAINT "production_runs_packSizeId_fkey" FOREIGN KEY ("packSizeId") REFERENCES "product_pack_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_runs" ADD CONSTRAINT "production_runs_bomVersionId_fkey" FOREIGN KEY ("bomVersionId") REFERENCES "bom_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_runs" ADD CONSTRAINT "production_runs_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_issue_lines" ADD CONSTRAINT "production_issue_lines_productionRunId_fkey" FOREIGN KEY ("productionRunId") REFERENCES "production_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_issue_lines" ADD CONSTRAINT "production_issue_lines_rawMaterialId_fkey" FOREIGN KEY ("rawMaterialId") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_packaging_lines" ADD CONSTRAINT "production_packaging_lines_productionRunId_fkey" FOREIGN KEY ("productionRunId") REFERENCES "production_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_packaging_lines" ADD CONSTRAINT "production_packaging_lines_packagingMaterialId_fkey" FOREIGN KEY ("packagingMaterialId") REFERENCES "packaging_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_wastage_lines" ADD CONSTRAINT "production_wastage_lines_productionRunId_fkey" FOREIGN KEY ("productionRunId") REFERENCES "production_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_wastage_lines" ADD CONSTRAINT "production_wastage_lines_packagingMaterialId_fkey" FOREIGN KEY ("packagingMaterialId") REFERENCES "packaging_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_run_overheads" ADD CONSTRAINT "production_run_overheads_productionRunId_fkey" FOREIGN KEY ("productionRunId") REFERENCES "production_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_run_overheads" ADD CONSTRAINT "production_run_overheads_recordedBy_fkey" FOREIGN KEY ("recordedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_variance_results" ADD CONSTRAINT "stored_variance_results_productionRunId_fkey" FOREIGN KEY ("productionRunId") REFERENCES "production_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_packSizeId_fkey" FOREIGN KEY ("packSizeId") REFERENCES "product_pack_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_packSizeId_fkey" FOREIGN KEY ("packSizeId") REFERENCES "product_pack_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispatch_records" ADD CONSTRAINT "dispatch_records_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispatch_records" ADD CONSTRAINT "dispatch_records_dispatchedBy_fkey" FOREIGN KEY ("dispatchedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_receivedBy_fkey" FOREIGN KEY ("receivedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Append-only trigger for stock_movements
CREATE OR REPLACE FUNCTION trg_enforce_append_only_stock_movements()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'StockMovement is strictly append-only. UPDATE and DELETE statements are forbidden. (Target ID: %)', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_stock_movements_append_only
BEFORE UPDATE OR DELETE ON "stock_movements"
FOR EACH ROW
EXECUTE FUNCTION trg_enforce_append_only_stock_movements();

-- Non-negative rates and domain check constraints

-- stock_movements
ALTER TABLE "stock_movements"
  ADD CONSTRAINT "chk_stock_movements_signed_quantity_nonzero" CHECK ("signedQuantity" != 0),
  ADD CONSTRAINT "chk_stock_movements_unit_cost_nonneg" CHECK ("unitCost" >= 0),
  ADD CONSTRAINT "chk_stock_movements_total_value_sign" CHECK (
    ("signedQuantity" > 0 AND "totalValue" > 0) OR
    ("signedQuantity" < 0 AND "totalValue" < 0) OR
    ("totalValue" = 0)
  );

-- stock_adjustment_lines
ALTER TABLE "stock_adjustment_lines"
  ADD CONSTRAINT "chk_stock_adj_lines_quantity_nonzero" CHECK ("quantityChange" != 0),
  ADD CONSTRAINT "chk_stock_adj_lines_unit_cost_nonneg" CHECK ("unitCost" >= 0);

-- product_pack_sizes
ALTER TABLE "product_pack_sizes"
  ADD CONSTRAINT "chk_pack_sizes_pack_weight_pos" CHECK ("packWeightGrams" > 0),
  ADD CONSTRAINT "chk_pack_sizes_selling_price_nonneg" CHECK ("sellingPrice" >= 0),
  ADD CONSTRAINT "chk_pack_sizes_gst_rate_nonneg" CHECK ("gstRate" >= 0),
  ADD CONSTRAINT "chk_pack_sizes_packets_per_carton_pos" CHECK ("packetsPerCarton" > 0);

-- raw_materials & packaging_materials
ALTER TABLE "raw_materials"
  ADD CONSTRAINT "chk_raw_materials_wac_nonneg" CHECK ("currentWeightedAvgCost" >= 0),
  ADD CONSTRAINT "chk_raw_materials_reorder_level_nonneg" CHECK ("reorderLevel" >= 0);

ALTER TABLE "packaging_materials"
  ADD CONSTRAINT "chk_pkg_materials_wac_nonneg" CHECK ("currentWeightedAvgCost" >= 0),
  ADD CONSTRAINT "chk_pkg_materials_reorder_level_nonneg" CHECK ("reorderLevel" >= 0);

-- bom lines
ALTER TABLE "bom_recipe_lines"
  ADD CONSTRAINT "chk_bom_recipe_lines_qty_pos" CHECK ("standardQuantityPerBatch" > 0);

ALTER TABLE "bom_packaging_lines"
  ADD CONSTRAINT "chk_bom_pkg_lines_std_qty_pos" CHECK ("standardQuantityPerBatch" > 0),
  ADD CONSTRAINT "chk_bom_pkg_lines_expected_pkts_pos" CHECK ("expectedPacketsPerBatch" > 0);

-- purchase_receipt_lines
ALTER TABLE "purchase_receipt_lines"
  ADD CONSTRAINT "chk_purchase_receipt_lines_qty_pos" CHECK ("quantity" > 0),
  ADD CONSTRAINT "chk_purchase_receipt_lines_unit_rate_nonneg" CHECK ("unitRate" >= 0);

-- production runs and lines
ALTER TABLE "production_runs"
  ADD CONSTRAINT "chk_production_runs_planned_batches_pos" CHECK ("plannedBatches" > 0),
  ADD CONSTRAINT "chk_production_runs_expected_output_nonneg" CHECK ("expectedOutputPackets" >= 0);

ALTER TABLE "production_issue_lines"
  ADD CONSTRAINT "chk_prod_issue_lines_actual_qty_nonneg" CHECK ("actualQuantity" >= 0),
  ADD CONSTRAINT "chk_prod_issue_lines_unit_cost_nonneg" CHECK ("unitCost" >= 0);

ALTER TABLE "production_packaging_lines"
  ADD CONSTRAINT "chk_prod_pkg_lines_actual_qty_nonneg" CHECK ("actualQuantity" >= 0),
  ADD CONSTRAINT "chk_prod_pkg_lines_unit_cost_nonneg" CHECK ("unitCost" >= 0);

ALTER TABLE "production_wastage_lines"
  ADD CONSTRAINT "chk_prod_wastage_lines_scrapped_nonneg" CHECK ("quantityScrapped" >= 0),
  ADD CONSTRAINT "chk_prod_wastage_lines_unit_cost_nonneg" CHECK ("unitCost" >= 0);

ALTER TABLE "production_run_overheads"
  ADD CONSTRAINT "chk_prod_run_overheads_amount_nonneg" CHECK ("amount" >= 0);

-- order_lines & invoice_lines
ALTER TABLE "order_lines"
  ADD CONSTRAINT "chk_order_lines_quantity_pos" CHECK ("quantity" > 0),
  ADD CONSTRAINT "chk_order_lines_unit_price_nonneg" CHECK ("unitPrice" >= 0);

ALTER TABLE "invoice_lines"
  ADD CONSTRAINT "chk_invoice_lines_quantity_pos" CHECK ("quantity" > 0),
  ADD CONSTRAINT "chk_invoice_lines_unit_price_nonneg" CHECK ("unitPrice" >= 0);

-- payments
ALTER TABLE "payments"
  ADD CONSTRAINT "chk_payments_amount_pos" CHECK ("amount" > 0);

-- fiscal_year_counters
ALTER TABLE "fiscal_year_counters"
  ADD CONSTRAINT "chk_fiscal_counters_seq_nonneg" CHECK ("currentSequence" >= 0);

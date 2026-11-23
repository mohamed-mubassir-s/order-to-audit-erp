import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config();

const testDbUrl = process.env.TEST_DATABASE_URL;
const devDbUrl = process.env.DATABASE_URL;

if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL must be defined in environment.');
}

if (testDbUrl === devDbUrl) {
  throw new Error('HARD GUARD: Refusal to run test operations against DATABASE_URL.');
}

export const testPrisma = new PrismaClient({
  datasources: {
    db: {
      url: testDbUrl,
    },
  },
});

/**
 * Truncates all tables in the test database.
 * TRUNCATE bypasses row-level triggers (such as the append-only trigger on stock_movements)
 * and is strictly reserved for test database reset.
 */
export async function resetTestDb(): Promise<void> {
  const tables = [
    'audit_logs',
    'credit_notes',
    'dispatch_records',
    'payments',
    'invoice_lines',
    'invoices',
    'order_lines',
    'orders',
    'stored_variance_results',
    'production_run_overheads',
    'production_wastage_lines',
    'production_packaging_lines',
    'production_issue_lines',
    'production_runs',
    'purchase_receipt_lines',
    'purchase_receipts',
    'stock_adjustment_lines',
    'stock_adjustments',
    'stock_movements',
    'bom_packaging_lines',
    'bom_recipe_lines',
    'bom_versions',
    'boms',
    'customers',
    'suppliers',
    'packaging_materials',
    'raw_materials',
    'product_pack_sizes',
    'products',
    'rate_limit_buckets',
    'user_sessions',
    'users',
    'system_settings',
    'fiscal_year_counters',
  ];

  const tableList = tables.map((t) => `"${t}"`).join(', ');
  await testPrisma.$executeRawUnsafe(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE;`);
}

import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { runSeed } from '../prisma/seed';

dotenv.config();

const prisma = new PrismaClient();

export async function resetDatabase(client: PrismaClient = prisma) {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const allowReset = process.env.ALLOW_DEMO_RESET === 'true';

  if (nodeEnv === 'production' && !allowReset) {
    console.error('❌ SECURITY REFUSAL: Refusing to reset database in PRODUCTION environment without ALLOW_DEMO_RESET=true.');
    process.exit(1);
  }

  console.log('========================================================================');
  console.log('⚠️  WARNING: WIPING DEVELOPMENT DATABASE & RESTORING OPENING SEED DATA  ⚠️');
  console.log('========================================================================');
  console.log(`Environment: ${nodeEnv}`);
  console.log('Target database: ' + (process.env.DATABASE_URL ? process.env.DATABASE_URL.replace(/:[^:@]*@/, ':****@') : 'N/A'));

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
    'user_sessions',
    'users',
    'fiscal_year_counters',
    'system_settings',
  ];

  const tableList = tables.map((t) => `"${t}"`).join(', ');
  console.log('Truncating tables with cascade to clear all transactional data and bypass triggers...');
  await client.$executeRawUnsafe(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE;`);
  console.log('All tables successfully wiped.');

  console.log('Running master data and opening stock ledger seed...');
  await runSeed(client);
  console.log('✅ Demo reset complete! Database is restored to exact opening benchmark state.');
}

if (process.argv[1]?.includes('demoReset') || process.argv[1]?.includes('demo:reset')) {
  resetDatabase()
    .catch((err) => {
      console.error('Fatal error during demo reset:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

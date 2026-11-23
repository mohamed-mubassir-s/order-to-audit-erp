import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config();

const testDbUrl = process.env.TEST_DATABASE_URL;
const devDbUrl = process.env.DATABASE_URL;

if (!testDbUrl) {
  console.error('TEST_DATABASE_URL not found in .env');
  process.exit(1);
}

if (testDbUrl === devDbUrl) {
  console.error('HARD GUARD: Refusing to run verify script against DATABASE_URL!');
  process.exit(1);
}

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: testDbUrl,
    },
  },
});

async function main() {
  console.log('Testing trigger and CHECK constraints on TEST_DATABASE_URL...');

  // 1. Setup prerequisite records: a test user and a test raw material
  const user = await prisma.user.create({
    data: {
      name: 'Trigger Test User',
      email: `trigger-test-${Date.now()}@example.com`,
      passwordHash: 'dummyhash',
      role: 'ADMIN',
    },
  });

  const rawMaterial = await prisma.rawMaterial.create({
    data: {
      name: 'Test Flour',
      code: `TEST-FLR-${Date.now()}`,
      baseUnit: 'KG',
      reorderLevel: 10,
      currentWeightedAvgCost: 40,
    },
  });

  // 2. Insert valid StockMovement row
  const movement = await prisma.stockMovement.create({
    data: {
      itemType: 'RAW',
      itemId: rawMaterial.id,
      signedQuantity: 50.0,
      baseUnit: 'KG',
      movementType: 'OPENING',
      sourceDocType: 'PURCHASE',
      sourceDocId: 'TEST-INIT-001',
      unitCost: 40.0,
      totalValue: 2000.0,
      userId: user.id,
      reason: 'Opening stock for trigger verification',
    },
  });
  console.log(`Successfully inserted StockMovement ID: ${movement.id}`);

  // 3. Test UPDATE on StockMovement (Must be rejected by trigger)
  try {
    await prisma.$executeRawUnsafe(
      `UPDATE "stock_movements" SET "reason" = 'Modified reason' WHERE "id" = ${movement.id}`
    );
    console.error('FAIL: UPDATE on StockMovement succeeded unexpectedly!');
  } catch (err: any) {
    console.log('SUCCESS: UPDATE rejected by trigger:');
    console.log(err.message.split('\n').filter((l: string) => l.includes('StockMovement is strictly append-only') || l.includes('Raw query failed')).join('\n') || err.message);
  }

  // 4. Test DELETE on StockMovement (Must be rejected by trigger)
  try {
    await prisma.$executeRawUnsafe(
      `DELETE FROM "stock_movements" WHERE "id" = ${movement.id}`
    );
    console.error('FAIL: DELETE on StockMovement succeeded unexpectedly!');
  } catch (err: any) {
    console.log('SUCCESS: DELETE rejected by trigger:');
    console.log(err.message.split('\n').filter((l: string) => l.includes('StockMovement is strictly append-only') || l.includes('Raw query failed')).join('\n') || err.message);
  }

  // 5. Test CHECK constraint: negative unitCost on StockMovement
  try {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "stock_movements" ("itemType", "itemId", "signedQuantity", "baseUnit", "movementType", "sourceDocType", "sourceDocId", "unitCost", "totalValue", "userId", "reason")
       VALUES ('RAW', '${rawMaterial.id}', 10, 'KG', 'PURCHASE_RECEIPT', 'PURCHASE', 'TEST-BAD', -5.0, -50.0, '${user.id}', 'Negative cost test')`
    );
    console.error('FAIL: Negative unitCost insert succeeded unexpectedly!');
  } catch (err: any) {
    console.log('SUCCESS: CHECK constraint rejected negative unitCost:');
    console.log(err.message.split('\n').filter((l: string) => l.includes('violates check constraint') || l.includes('Raw query failed')).join('\n') || err.message);
  }

  // 6. Test CHECK constraint: zero quantityChange on StockAdjustmentLine
  try {
    const adj = await prisma.stockAdjustment.create({
      data: {
        adjustmentNumber: `ADJ-TEST-${Date.now()}`,
        adjustmentDate: new Date(),
        reason: 'Test adjustment',
      },
    });

    await prisma.$executeRawUnsafe(
      `INSERT INTO "stock_adjustment_lines" ("id", "stockAdjustmentId", "itemType", "itemId", "quantityChange", "unitCost", "reason")
       VALUES (gen_random_uuid(), '${adj.id}', 'RAW', '${rawMaterial.id}', 0, 40, 'Zero qty test')`
    );
    console.error('FAIL: Zero quantityChange insert succeeded unexpectedly!');
  } catch (err: any) {
    console.log('SUCCESS: CHECK constraint rejected zero quantityChange:');
    console.log(err.message.split('\n').filter((l: string) => l.includes('violates check constraint') || l.includes('Raw query failed')).join('\n') || err.message);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

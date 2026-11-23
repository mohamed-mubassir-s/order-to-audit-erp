import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();

export async function runSeed(client: PrismaClient = prisma) {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const allowDemoSeed = process.env.ALLOW_DEMO_SEED === 'true';

  if (nodeEnv === 'production' && !allowDemoSeed) {
    throw new Error(
      'SECURITY GUARD: Refusing to seed dummy demo data in production environment unless ALLOW_DEMO_SEED=true.'
    );
  }

  console.log('Seeding master data, demo users, and opening stock ledger rows...');

  // 1. System Settings
  const settings = await client.systemSettings.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      companyName: 'Demo Snacks Pvt Ltd (dummy)',
      companyAddress: '123 Factory Road, Thuvakudi Industrial Estate, Tiruchirappalli, Tamil Nadu 620015',
      companyGstin: '33AAAAA0000A1Z5', // Dummy GSTIN for demonstration
      companyState: 'Tamil Nadu',
      companyStateCode: '33',
      companyPhone: '0431-2500000',
      companyEmail: 'billing@demosnacks.dummy',
      defaultVarianceTolerancePercent: 3.00,
      hsnSnacks: '2106',
    },
  });

  // 2. Demo Users (Password for all demo accounts: Password123!)
  const passwordHash = await bcrypt.hash('Password123!', 10);

  const usersData = [
    { email: 'admin@demosnacks.dummy', name: 'Admin Desk', role: 'ADMIN' as const },
    { email: 'salesman.a@demosnacks.dummy', name: 'Salesman A (Tamil Nadu)', role: 'SALESMAN' as const },
    { email: 'salesman.b@demosnacks.dummy', name: 'Salesman B (Karnataka)', role: 'SALESMAN' as const },
    { email: 'production@demosnacks.dummy', name: 'Production Supervisor', role: 'PRODUCTION_SUPERVISOR' as const },
    { email: 'auditor@demosnacks.dummy', name: 'Accountant & Auditor', role: 'ACCOUNTANT_AUDITOR' as const },
    { email: 'owner@demosnacks.dummy', name: 'Factory Owner', role: 'OWNER' as const },
  ];

  const userMap = new Map<string, string>();
  for (const u of usersData) {
    const user = await client.user.upsert({
      where: { email: u.email },
      update: { role: u.role, name: u.name, active: true },
      create: {
        email: u.email,
        name: u.name,
        role: u.role,
        passwordHash,
        active: true,
      },
    });
    userMap.set(u.email, user.id);
  }

  const adminId = userMap.get('admin@demosnacks.dummy')!;
  const salesmanAId = userMap.get('salesman.a@demosnacks.dummy')!;
  const salesmanBId = userMap.get('salesman.b@demosnacks.dummy')!;

  // 3. Raw Materials
  const rawFlour = await client.rawMaterial.upsert({
    where: { code: 'RAW-FLR' },
    update: {},
    create: {
      code: 'RAW-FLR',
      name: 'Flour',
      baseUnit: 'KG',
      reorderLevel: 20.0,
      currentWeightedAvgCost: 42.0,
    },
  });

  const rawOil = await client.rawMaterial.upsert({
    where: { code: 'RAW-OIL' },
    update: {},
    create: {
      code: 'RAW-OIL',
      name: 'Cooking oil',
      baseUnit: 'LITRE',
      reorderLevel: 10.0,
      currentWeightedAvgCost: 140.0,
    },
  });

  const rawSpice = await client.rawMaterial.upsert({
    where: { code: 'RAW-SPICE' },
    update: {},
    create: {
      code: 'RAW-SPICE',
      name: 'Salt and spice mix',
      baseUnit: 'KG',
      reorderLevel: 2.0,
      currentWeightedAvgCost: 200.0,
    },
  });

  // 4. Packaging Materials
  const pkgPouch = await client.packagingMaterial.upsert({
    where: { code: 'PKG-POUCH-200' },
    update: {},
    create: {
      code: 'PKG-POUCH-200',
      name: '200 g pouch',
      baseUnit: 'PIECE',
      reorderLevel: 100.0,
      currentWeightedAvgCost: 2.50,
    },
  });

  const pkgCarton = await client.packagingMaterial.upsert({
    where: { code: 'PKG-CARTON-20' },
    update: {},
    create: {
      code: 'PKG-CARTON-20',
      name: 'Carton (holds 20 packets)',
      baseUnit: 'PIECE',
      reorderLevel: 10.0,
      currentWeightedAvgCost: 15.0,
    },
  });

  // 5. Product & ProductPackSize
  const productMurukku = await client.product.upsert({
    where: { code: 'PRD-MUR' },
    update: {},
    create: {
      code: 'PRD-MUR',
      name: 'Murukku',
      description: 'Traditional South Indian crunchy snack',
      active: true,
    },
  });

  const packMurukku200g = await client.productPackSize.upsert({
    where: { sku: 'MUR-200G' },
    update: {},
    create: {
      productId: productMurukku.id,
      sku: 'MUR-200G',
      packWeightGrams: 200.0,
      sellingPrice: 50.0,
      gstRate: 5.0,
      hsn: '2106',
      packetsPerCarton: 20,
      active: true,
    },
  });

  // 6. Bill of Materials (BOM) & Active Version
  let bom = await client.bom.findFirst({
    where: { productId: productMurukku.id },
  });

  if (!bom) {
    bom = await client.bom.create({
      data: {
        productId: productMurukku.id,
      },
    });
  }

  let bomVersion = await client.bomVersion.findFirst({
    where: { bomId: bom.id, versionNumber: 1 },
  });

  if (!bomVersion) {
    bomVersion = await client.bomVersion.create({
      data: {
        bomId: bom.id,
        versionNumber: 1,
        description: 'Standard Murukku bulk recipe v1',
        isCurrent: true,
        createdBy: adminId,
        recipeLines: {
          create: [
            { rawMaterialId: rawFlour.id, standardQuantityPerBatch: 40.0, unit: 'KG' },
            { rawMaterialId: rawOil.id, standardQuantityPerBatch: 10.0, unit: 'LITRE' },
            { rawMaterialId: rawSpice.id, standardQuantityPerBatch: 1.2, unit: 'KG' },
          ],
        },
        packagingLines: {
          create: [
            {
              packSizeId: packMurukku200g.id,
              packagingMaterialId: pkgPouch.id,
              standardQuantityPerBatch: 200.0,
              expectedPacketsPerBatch: 200.0,
              unit: 'PIECE',
            },
            {
              packSizeId: packMurukku200g.id,
              packagingMaterialId: pkgCarton.id,
              standardQuantityPerBatch: 10.0,
              expectedPacketsPerBatch: 200.0,
              unit: 'PIECE',
            },
          ],
        },
      },
    });

    await client.bom.update({
      where: { id: bom.id },
      data: { activeVersionId: bomVersion.id },
    });
  }

  // 7. Suppliers & Customers
  await client.supplier.upsert({
    where: { id: '00000000-0000-0000-0000-000000000010' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000010',
      name: 'Supplier A (Agro Supplies)',
      gstin: '33SUPPA1234A1Z1',
      phone: '9876543210',
      address: 'Grain Market, Madurai',
      state: 'Tamil Nadu',
      stateCode: '33',
    },
  });

  await client.customer.upsert({
    where: { id: '00000000-0000-0000-0000-000000000021' },
    update: { assignedSalesmanId: salesmanAId },
    create: {
      id: '00000000-0000-0000-0000-000000000021',
      name: 'Retailer A',
      customerType: 'RETAILER',
      gstin: '33RETA1234A1Z2',
      phone: '9842100001',
      address: '10 Main Road, Trichy',
      state: 'Tamil Nadu',
      stateCode: '33',
      assignedSalesmanId: salesmanAId,
    },
  });

  await client.customer.upsert({
    where: { id: '00000000-0000-0000-0000-000000000022' },
    update: { assignedSalesmanId: salesmanBId },
    create: {
      id: '00000000-0000-0000-0000-000000000022',
      name: 'Distributor B',
      customerType: 'DISTRIBUTOR',
      gstin: '29DIST5678B1Z3',
      phone: '9880100002',
      address: 'BNC Complex, Bengaluru',
      state: 'Karnataka',
      stateCode: '29',
      assignedSalesmanId: salesmanBId,
    },
  });

  // 8. Fiscal Year Counters (Financial Year 26-27)
  await client.fiscalYearCounter.upsert({
    where: { financialYear_documentType: { financialYear: '26-27', documentType: 'INVOICE' } },
    update: {},
    create: { financialYear: '26-27', documentType: 'INVOICE', currentSequence: 0 },
  });

  await client.fiscalYearCounter.upsert({
    where: { financialYear_documentType: { financialYear: '26-27', documentType: 'CREDIT_NOTE' } },
    update: {},
    create: { financialYear: '26-27', documentType: 'CREDIT_NOTE', currentSequence: 0 },
  });

  // 9. Opening Stock in Append-Only Stock Ledger
  // Check if opening stock already exists
  const existingOpening = await client.stockMovement.findFirst({
    where: { movementType: 'OPENING', sourceDocId: 'OPENING-STOCK-26-27' },
  });

  if (!existingOpening) {
    const openingStockRows = [
      {
        itemType: 'RAW' as const,
        itemId: rawFlour.id,
        signedQuantity: 100.0,
        baseUnit: 'KG' as const,
        unitCost: 42.0,
        totalValue: 4200.0,
        reason: 'Opening stock: Flour (100 kg @ 42)',
      },
      {
        itemType: 'RAW' as const,
        itemId: rawOil.id,
        signedQuantity: 30.0,
        baseUnit: 'LITRE' as const,
        unitCost: 140.0,
        totalValue: 4200.0,
        reason: 'Opening stock: Cooking oil (30 L @ 140)',
      },
      {
        itemType: 'RAW' as const,
        itemId: rawSpice.id,
        signedQuantity: 5.0,
        baseUnit: 'KG' as const,
        unitCost: 200.0,
        totalValue: 1000.0,
        reason: 'Opening stock: Salt and spice mix (5 kg @ 200)',
      },
      {
        itemType: 'PACKAGING' as const,
        itemId: pkgPouch.id,
        signedQuantity: 500.0,
        baseUnit: 'PIECE' as const,
        unitCost: 2.50,
        totalValue: 1250.0,
        reason: 'Opening stock: 200 g pouch (500 pcs @ 2.50)',
      },
      {
        itemType: 'PACKAGING' as const,
        itemId: pkgCarton.id,
        signedQuantity: 30.0,
        baseUnit: 'PIECE' as const,
        unitCost: 15.0,
        totalValue: 450.0,
        reason: 'Opening stock: Carton 20 pkts (30 pcs @ 15)',
      },
      {
        itemType: 'FINISHED' as const,
        itemId: packMurukku200g.id,
        signedQuantity: 50.0,
        baseUnit: 'PACKET' as const,
        unitCost: 19.85,
        totalValue: 992.50,
        reason: 'Opening stock: Finished Murukku 200 g (50 pkts @ 19.85 BOM standard)',
      },
    ];

    await client.stockMovement.createMany({
      data: openingStockRows.map((row) => ({
        itemType: row.itemType,
        itemId: row.itemId,
        signedQuantity: row.signedQuantity,
        baseUnit: row.baseUnit,
        movementType: 'OPENING',
        sourceDocType: 'PURCHASE',
        sourceDocId: 'OPENING-STOCK-26-27',
        unitCost: row.unitCost,
        totalValue: row.totalValue,
        userId: adminId,
        reason: row.reason,
      })),
    });
  }

  console.log('Seed completed successfully.');
}

if (process.argv[1]?.includes('seed')) {
  runSeed()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

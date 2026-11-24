import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { testPrisma, resetTestDb } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { getOwnerDashboardData } from '@/server/services/dashboardService';
import { AuthenticatedUser } from '@/server/auth/session';

describe('Owner Dashboard Live Queries (Stage D Part 4)', () => {
  let ownerUser: AuthenticatedUser;
  let adminUser: AuthenticatedUser;
  let salesmanUser: AuthenticatedUser;
  let supervisorUser: AuthenticatedUser;

  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);

    const users = await testPrisma.user.findMany();
    const owner = users.find((u) => u.role === 'OWNER')!;
    const admin = users.find((u) => u.role === 'ADMIN')!;
    const salesman = users.find((u) => u.role === 'SALESMAN')!;
    const supervisor = users.find((u) => u.role === 'PRODUCTION_SUPERVISOR')!;

    ownerUser = { id: owner.id, name: owner.name, email: owner.email, role: 'OWNER', active: owner.active, createdAt: owner.createdAt };
    adminUser = { id: admin.id, name: admin.name, email: admin.email, role: 'ADMIN', active: admin.active, createdAt: admin.createdAt };
    salesmanUser = { id: salesman.id, name: salesman.name, email: salesman.email, role: 'SALESMAN', active: salesman.active, createdAt: salesman.createdAt };
    supervisorUser = { id: supervisor.id, name: supervisor.name, email: supervisor.email, role: 'PRODUCTION_SUPERVISOR', active: supervisor.active, createdAt: supervisor.createdAt };
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('permits OWNER and ADMIN to access owner dashboard', async () => {
    await expect(getOwnerDashboardData(ownerUser, testPrisma)).resolves.toBeDefined();
    await expect(getOwnerDashboardData(adminUser, testPrisma)).resolves.toBeDefined();
  });

  it('denies SALESMAN and PRODUCTION_SUPERVISOR', async () => {
    await expect(getOwnerDashboardData(salesmanUser, testPrisma)).rejects.toThrow();
    await expect(getOwnerDashboardData(supervisorUser, testPrisma)).rejects.toThrow();
  });

  it('computes live figures for all 7 required dashboard cards', async () => {
    const data = await getOwnerDashboardData(ownerUser, testPrisma);

    // 1. Today's orders
    expect(data.todayOrders).toBeDefined();
    expect(typeof data.todayOrders.count).toBe('number');
    expect(data.todayOrders.totalValue).toBeDefined();

    // 2. Pending orders
    expect(data.pendingOrders).toBeDefined();
    expect(typeof data.pendingOrders.count).toBe('number');
    expect(data.pendingOrders.totalValue).toBeDefined();

    // 3. Finished goods
    expect(data.finishedGoodsStock).toBeDefined();
    expect(data.finishedGoodsStock.totalPackets).toBeDefined();
    expect(Array.isArray(data.finishedGoodsStock.items)).toBe(true);
    // Opening finished goods is 50 packets for Murukku 200g
    expect(Number(data.finishedGoodsStock.totalPackets)).toBe(50);

    // 4. Raw-material alerts
    expect(data.rawMaterialAlerts).toBeDefined();
    expect(typeof data.rawMaterialAlerts.count).toBe('number');
    expect(Array.isArray(data.rawMaterialAlerts.alerts)).toBe(true);

    // 5. Variance alerts
    expect(data.varianceAlerts).toBeDefined();
    expect(typeof data.varianceAlerts.count).toBe('number');
    expect(Array.isArray(data.varianceAlerts.alerts)).toBe(true);

    // 6. Outstanding
    expect(data.outstandingDues).toBeDefined();
    expect(data.outstandingDues.totalOutstanding).toBeDefined();
    expect(typeof data.outstandingDues.invoiceCount).toBe('number');

    // 7. Today's collections
    expect(data.todayCollections).toBeDefined();
    expect(typeof data.todayCollections.count).toBe('number');
    expect(data.todayCollections.totalAmount).toBeDefined();
  });
});

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import {
  createOrder,
  getOrder,
  listOrders,
  editOrder,
  getOrderStockStatus,
  approveOrder,
  rejectOrder,
} from '@/server/services/orderService';
import { ForbiddenError } from '@/server/auth/withAuth';
import { InvalidStateTransitionError, StockShortageError } from '@/domain/errors';
import { Decimal } from 'decimal.js';

describe('Part 1: Order Service, Permissions & Concurrency Stock Checks', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('createOrder is idempotent by clientUuid and server computes prices from master', async () => {
    const salesmanA = await testPrisma.user.findFirstOrThrow({
      where: { email: 'salesman.a@demosnacks.dummy' },
    });
    const retailerA = await testPrisma.customer.findFirstOrThrow({
      where: { name: 'Retailer A' },
    });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({
      where: { sku: 'MUR-200G' },
    });

    const clientUuid = '11111111-1111-1111-1111-111111111111';

    // First submit
    const order1 = await createOrder(
      {
        clientUuid,
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 150 }],
      },
      salesmanA,
      testPrisma
    );

    expect(order1.status).toBe('SUBMITTED');
    expect(order1.salesmanId).toBe(salesmanA.id);
    expect(order1.customerId).toBe(retailerA.id);
    // 150 * 50 = 7,500 taxable. 5% GST = 375 total GST (187.50 CGST + 187.50 SGST). Grand Total = 7,875.
    expect(new Decimal(order1.totalTaxable.toString()).toFixed(2)).toBe('7500.00');
    expect(new Decimal(order1.totalGst.toString()).toFixed(2)).toBe('375.00');
    expect(new Decimal(order1.grandTotal.toString()).toFixed(2)).toBe('7875.00');

    // Duplicate submit with same clientUuid returns the same order without creating a new record
    const order2 = await createOrder(
      {
        clientUuid,
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 150 }],
      },
      salesmanA,
      testPrisma
    );

    expect(order2.id).toBe(order1.id);
    expect(order2.orderNumber).toBe(order1.orderNumber);
  });

  it("enforces salesman assignment: salesman cannot create or open another salesman's order", async () => {
    const salesmanA = await testPrisma.user.findFirstOrThrow({
      where: { email: 'salesman.a@demosnacks.dummy' },
    });
    const salesmanB = await testPrisma.user.findFirstOrThrow({
      where: { email: 'salesman.b@demosnacks.dummy' },
    });
    const distributorB = await testPrisma.customer.findFirstOrThrow({
      where: { name: 'Distributor B' },
    });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({
      where: { sku: 'MUR-200G' },
    });

    // Salesman A tries to order for Distributor B (assigned to Salesman B) -> Rejected
    await expect(
      createOrder(
        {
          clientUuid: '22222222-2222-2222-2222-222222222222',
          customerId: distributorB.id,
          lines: [{ packSizeId: packSize.id, quantity: 50 }],
        },
        salesmanA,
        testPrisma
      )
    ).rejects.toThrow(ForbiddenError);

    // Salesman B creates order for Distributor B -> Succeeds
    const orderB = await createOrder(
      {
        clientUuid: '33333333-3333-3333-3333-333333333333',
        customerId: distributorB.id,
        lines: [{ packSizeId: packSize.id, quantity: 120 }],
      },
      salesmanB,
      testPrisma
    );

    // Salesman A cannot open Salesman B's order
    await expect(getOrder(orderB.id, salesmanA, testPrisma)).rejects.toThrow(ForbiddenError);

    // Salesman B can open own order
    const fetchedByB = await getOrder(orderB.id, salesmanB, testPrisma);
    expect(fetchedByB.id).toBe(orderB.id);

    // listOrders filters to own orders for salesman
    const ordersA = await listOrders(salesmanA, testPrisma);
    expect(ordersA.every((o) => o.salesmanId === salesmanA.id)).toBe(true);
  });

  it('admin edit of quantity or price is audited', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({
      where: { email: 'admin@demosnacks.dummy' },
    });
    const salesmanA = await testPrisma.user.findFirstOrThrow({
      where: { email: 'salesman.a@demosnacks.dummy' },
    });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({
      where: { sku: 'MUR-200G' },
    });
    const retailerA = await testPrisma.customer.findFirstOrThrow({
      where: { name: 'Retailer A' },
    });

    const order = await createOrder(
      {
        clientUuid: '44444444-4444-4444-4444-444444444444',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 100 }],
      },
      salesmanA,
      testPrisma
    );

    // Admin edits quantity to 80 and overrides price to 48
    const edited = await editOrder(
      {
        orderId: order.id,
        lines: [{ packSizeId: packSize.id, quantity: 80, unitPrice: 48 }],
      },
      admin,
      testPrisma
    );

    // 80 * 48 = 3,840. 5% GST = 192. Grand Total = 4,032.
    expect(new Decimal(edited.totalTaxable.toString()).toFixed(2)).toBe('3840.00');
    expect(new Decimal(edited.totalGst.toString()).toFixed(2)).toBe('192.00');
    expect(new Decimal(edited.grandTotal.toString()).toFixed(2)).toBe('4032.00');

    // Verify audit log entry
    const audit = await testPrisma.auditLog.findFirst({
      where: {
        entityId: order.id,
        action: 'ORDER_EDIT',
      },
    });
    expect(audit).not.toBeNull();
    expect(audit?.userId).toBe(admin.id);
  });

  it('approve shows available stock, order quantity and remaining; shortage is flagged and never creates negative stock', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({
      where: { email: 'admin@demosnacks.dummy' },
    });
    const salesmanB = await testPrisma.user.findFirstOrThrow({
      where: { email: 'salesman.b@demosnacks.dummy' },
    });
    const distributorB = await testPrisma.customer.findFirstOrThrow({
      where: { name: 'Distributor B' },
    });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({
      where: { sku: 'MUR-200G' },
    });

    // Opening stock of MUR-200G is 50 packets.
    // Order of 120 packets will have shortage of 70 packets.
    const order = await createOrder(
      {
        clientUuid: '55555555-5555-5555-5555-555555555555',
        customerId: distributorB.id,
        lines: [{ packSizeId: packSize.id, quantity: 120 }],
      },
      salesmanB,
      testPrisma
    );

    // Check stock status
    const stockStatus = await getOrderStockStatus(order.id, testPrisma);
    expect(stockStatus.hasShortage).toBe(true);
    expect(stockStatus.lines[0].availableStock.toNumber()).toBe(50);
    expect(stockStatus.lines[0].orderQuantity.toNumber()).toBe(120);
    expect(stockStatus.lines[0].remainingStock.toNumber()).toBe(-70);
    expect(stockStatus.lines[0].shortage.toNumber()).toBe(70);

    // Attempting to approve an order with shortage throws StockShortageError and prevents approval
    await expect(approveOrder(order.id, admin, testPrisma)).rejects.toThrow(StockShortageError);

    // Verify order status remains SUBMITTED
    const refreshed = await testPrisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(refreshed.status).toBe('SUBMITTED');

    // Admin reduces quantity to available stock (50 packets)
    await editOrder(
      {
        orderId: order.id,
        lines: [{ packSizeId: packSize.id, quantity: 50 }],
      },
      admin,
      testPrisma
    );

    // Now approval succeeds
    const approved = await approveOrder(order.id, admin, testPrisma);
    expect(approved.order.status).toBe('APPROVED');
    expect(approved.stockStatus.hasShortage).toBe(false);
  });

  it('reject transitions order to REJECTED with mandatory reason and audit entry', async () => {
    const admin = await testPrisma.user.findFirstOrThrow({
      where: { email: 'admin@demosnacks.dummy' },
    });
    const salesmanA = await testPrisma.user.findFirstOrThrow({
      where: { email: 'salesman.a@demosnacks.dummy' },
    });
    const retailerA = await testPrisma.customer.findFirstOrThrow({
      where: { name: 'Retailer A' },
    });
    const packSize = await testPrisma.productPackSize.findUniqueOrThrow({
      where: { sku: 'MUR-200G' },
    });

    const order = await createOrder(
      {
        clientUuid: '66666666-6666-6666-6666-666666666666',
        customerId: retailerA.id,
        lines: [{ packSizeId: packSize.id, quantity: 20 }],
      },
      salesmanA,
      testPrisma
    );

    const rejected = await rejectOrder(
      {
        orderId: order.id,
        rejectionReason: 'Customer requested cancellation',
      },
      admin,
      testPrisma
    );

    expect(rejected.status).toBe('REJECTED');
    expect(rejected.rejectionReason).toBe('Customer requested cancellation');

    // Cannot approve a rejected order
    await expect(approveOrder(order.id, admin, testPrisma)).rejects.toThrow(
      InvalidStateTransitionError
    );
  });
});

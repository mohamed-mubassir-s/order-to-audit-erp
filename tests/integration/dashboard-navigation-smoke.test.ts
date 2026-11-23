import React from 'react';
import { describe, it, expect, vi } from 'vitest';

(globalThis as any).React = React;
import fs from 'fs';
import path from 'path';
import { Role } from '@prisma/client';
import { getVisibleNavItems, navItems } from '@/app/dashboard/page';
import * as currentUserModule from '@/server/auth/currentUser';
import { AuthenticatedUser } from '@/server/auth/session';
import { prisma } from '@/server/db';
import { testPrisma } from '../helpers/db';

describe('Dashboard Navigation Smoke Tests: No 404s or 500s across any role', () => {
  const allRoles: Role[] = [
    'SALESMAN',
    'ADMIN',
    'PRODUCTION_SUPERVISOR',
    'ACCOUNTANT_AUDITOR',
    'OWNER',
  ];

  // Helper to map route URL to filesystem page.tsx
  function resolvePagePath(route: string): string {
    const cleanRoute = route.split('?')[0].replace(/^\//, '');
    const candidatePath = path.resolve(process.cwd(), 'src', 'app', cleanRoute, 'page.tsx');
    return candidatePath;
  }

  it('ensures no unbuilt card is visible on the dashboard for any role', () => {
    for (const role of allRoles) {
      const visible = getVisibleNavItems(role);
      for (const item of visible) {
        expect(item.isBuilt).toBe(true);
      }
    }
  });

  it('confirms the production supervisor has access to all required production workflows', () => {
    const supervisorItems = getVisibleNavItems('PRODUCTION_SUPERVISOR');
    const hrefs = supervisorItems.map((i) => i.href);

    expect(hrefs).toContain('/production/start-run');
    expect(hrefs).toContain('/production/complete-run');
    expect(hrefs).toContain('/production/purchases');
    expect(hrefs).toContain('/production/stock-summary');
    expect(hrefs).toContain('/production/stock-ledger');
    expect(hrefs).toContain('/production');
  });

  it('verifies every visible dashboard link maps to an existing page file on disk', () => {
    for (const role of allRoles) {
      const items = getVisibleNavItems(role);
      for (const item of items) {
        const filePath = resolvePagePath(item.href);
        const exists = fs.existsSync(filePath);
        expect(exists, `Route ${item.href} for role ${role} must have page at ${filePath}`).toBe(true);
      }
    }
  });

  it('verifies redirect helper pages exist for legacy and shortcut paths', () => {
    const shortcutRoutes = ['/production/new', '/purchases', '/stock/balance', '/stock/ledger'];
    for (const route of shortcutRoutes) {
      const filePath = resolvePagePath(route);
      expect(fs.existsSync(filePath), `Shortcut ${route} must have page file`).toBe(true);
    }
  });

  describe('Page Component Invocation Smoke Tests (No 404 or 500)', () => {
    for (const role of allRoles) {
      it(`renders every visible dashboard page successfully for ${role}`, async () => {
        const realUser = await testPrisma.user.findFirst({ where: { role } });
        const mockUser: AuthenticatedUser = realUser
          ? {
              id: realUser.id,
              name: realUser.name,
              email: realUser.email,
              role: realUser.role,
              active: realUser.active,
              createdAt: realUser.createdAt,
            }
          : {
              id: '00000000-0000-0000-0000-000000000001',
              name: `Test ${role}`,
              email: `${role.toLowerCase()}@demosnacks.dummy`,
              role,
              active: true,
              createdAt: new Date(),
            };

        vi.spyOn(currentUserModule, 'getCurrentUser').mockResolvedValue(mockUser);

        const items = getVisibleNavItems(role);

        for (const item of items) {
          switch (item.href) {
            case '/production': {
              const { default: ProductionHubPage } = await import('@/app/production/page');
              const res = await ProductionHubPage();
              expect(res).toBeDefined();
              break;
            }
            case '/production/start-run': {
              const { default: StartRunPage } = await import('@/app/production/start-run/page');
              const res = await StartRunPage();
              expect(res).toBeDefined();
              break;
            }
            case '/production/complete-run': {
              const { default: CompleteRunPage } = await import('@/app/production/complete-run/page');
              const res = await CompleteRunPage({ searchParams: Promise.resolve({}) });
              expect(res).toBeDefined();
              break;
            }
            case '/production/purchases': {
              const { default: PurchasesPage } = await import('@/app/production/purchases/page');
              const res = await PurchasesPage();
              expect(res).toBeDefined();
              break;
            }
            case '/production/stock-summary': {
              const { default: StockSummaryPage } = await import('@/app/production/stock-summary/page');
              const res = await StockSummaryPage();
              expect(res).toBeDefined();
              break;
            }
            case '/production/stock-ledger': {
              const { default: StockLedgerPage } = await import('@/app/production/stock-ledger/page');
              const res = await StockLedgerPage({ searchParams: Promise.resolve({}) });
              expect(res).toBeDefined();
              break;
            }
            case '/orders/new': {
              const { default: OrderEntryPage } = await import('@/app/orders/new/page');
              const res = await OrderEntryPage();
              expect(res).toBeDefined();
              break;
            }
            case '/orders': {
              const { default: OrdersPage } = await import('@/app/orders/page');
              const res = await OrdersPage();
              expect(res).toBeDefined();
              break;
            }
            case '/invoices': {
              const { default: InvoicesPage } = await import('@/app/invoices/page');
              const res = await InvoicesPage();
              expect(res).toBeDefined();
              break;
            }
            case '/dispatch': {
              const { default: DispatchPage } = await import('@/app/dispatch/page');
              const res = await DispatchPage();
              expect(res).toBeDefined();
              break;
            }
            case '/payments': {
              const { default: PaymentsPage } = await import('@/app/payments/page');
              const res = await PaymentsPage();
              expect(res).toBeDefined();
              break;
            }
            default:
              break;
          }
        }
      });
    }

    it('renders the variance and costing view for a real production run without 404 or 500', async () => {
      const realSupervisor = await testPrisma.user.findFirst({
        where: { role: 'PRODUCTION_SUPERVISOR' },
      });
      const supervisor: AuthenticatedUser = realSupervisor
        ? {
            id: realSupervisor.id,
            name: realSupervisor.name,
            email: realSupervisor.email,
            role: realSupervisor.role,
            active: realSupervisor.active,
            createdAt: realSupervisor.createdAt,
          }
        : {
            id: '00000000-0000-0000-0000-000000000002',
            name: 'Test Supervisor',
            email: 'supervisor@demosnacks.dummy',
            role: 'PRODUCTION_SUPERVISOR',
            active: true,
            createdAt: new Date(),
          };

      vi.spyOn(currentUserModule, 'getCurrentUser').mockResolvedValue(supervisor);

      const latestRun = await prisma.productionRun.findFirst({
        orderBy: { startedAt: 'desc' },
      });

      if (latestRun) {
        const { default: RunVariancesPage } = await import(
          '@/app/production/runs/[id]/variances/page'
        );
        const res = await RunVariancesPage({
          params: Promise.resolve({ id: latestRun.id }),
        });
        expect(res).toBeDefined();
      }
    });
  });
});

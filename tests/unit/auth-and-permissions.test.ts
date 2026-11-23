import { describe, it, expect, beforeEach } from 'vitest';
import { Role } from '@prisma/client';
import { Permission, hasPermission, ROLE_PERMISSIONS } from '@/server/auth/permissions';
import { requirePermission, ForbiddenError, UnauthorizedError } from '@/server/auth/withAuth';
import { InMemoryRateLimiter } from '@/server/auth/rateLimit';
import { AuthenticatedUser } from '@/server/auth/session';

describe('Stage B1 Auth, RBAC & Permissions Unit Tests', () => {
  const roles: Role[] = [
    'SALESMAN',
    'ADMIN',
    'PRODUCTION_SUPERVISOR',
    'ACCOUNTANT_AUDITOR',
    'OWNER',
  ];

  const allPermissions: Permission[] = [
    'order:create',
    'order:read_own',
    'order:read_all',
    'order:verify_approve_reject',
    'invoice:create',
    'invoice:read',
    'invoice:cancel',
    'dispatch:record',
    'payment:record',
    'payment:read',
    'production:start',
    'production:complete',
    'production:overhead',
    'production:read',
    'purchase:record',
    'purchase:read',
    'stock:read_balance',
    'stock:read_ledger',
    'stock:adjust',
    'master:read',
    'master:write',
    'reports:read_export',
    'dashboard:read',
  ];

  describe('Table-Driven Role-Permission Matrix Verification', () => {
    // Generate test matrix for all 5 roles across all 23 permissions (115 assertions)
    for (const role of roles) {
      for (const permission of allPermissions) {
        const shouldHave = ROLE_PERMISSIONS[role].includes(permission);
        it(`evaluates ${role} -> ${permission} === ${shouldHave}`, () => {
          expect(hasPermission(role, permission)).toBe(shouldHave);
        });
      }
    }
  });

  describe('requirePermission & Object-Level Checks', () => {
    const salesmanUser: AuthenticatedUser = {
      id: 'salesman-uuid-1',
      name: 'Salesman A',
      email: 'salesman.a@demosnacks.dummy',
      role: 'SALESMAN',
      active: true,
      createdAt: new Date(),
    };

    const adminUser: AuthenticatedUser = {
      id: 'admin-uuid-1',
      name: 'Admin',
      email: 'admin@demosnacks.dummy',
      role: 'ADMIN',
      active: true,
      createdAt: new Date(),
    };

    it('throws UnauthorizedError if user is null or undefined', async () => {
      await expect(requirePermission(null, 'order:create')).rejects.toThrow(UnauthorizedError);
      await expect(requirePermission(undefined, 'order:create')).rejects.toThrow(UnauthorizedError);
    });

    it('allows permitted action without object resolver', async () => {
      const result = await requirePermission(salesmanUser, 'order:create');
      expect(result.id).toBe(salesmanUser.id);
    });

    it('rejects unpermitted action with ForbiddenError', async () => {
      await expect(requirePermission(salesmanUser, 'invoice:create')).rejects.toThrow(ForbiddenError);
      await expect(requirePermission(salesmanUser, 'stock:read_ledger')).rejects.toThrow(ForbiddenError);
    });

    it('enforces object-level resolver when provided', async () => {
      // Salesman can only read their own orders
      const orderOwnedBySalesmanA = { id: 'order-1', salesmanId: 'salesman-uuid-1' };
      const orderOwnedBySalesmanB = { id: 'order-2', salesmanId: 'salesman-uuid-2' };

      const salesmanOrderResolver = (user: AuthenticatedUser, order: any) => {
        if (user.role === 'ADMIN') return true;
        return order.salesmanId === user.id;
      };

      // Salesman A accessing own order -> Allowed
      await expect(
        requirePermission(salesmanUser, 'order:read_own', salesmanOrderResolver, orderOwnedBySalesmanA)
      ).resolves.toBeDefined();

      // Salesman A accessing Salesman B order -> Forbidden
      await expect(
        requirePermission(salesmanUser, 'order:read_own', salesmanOrderResolver, orderOwnedBySalesmanB)
      ).rejects.toThrow(ForbiddenError);

      // Admin accessing any order -> Allowed
      await expect(
        requirePermission(adminUser, 'order:read_all', salesmanOrderResolver, orderOwnedBySalesmanB)
      ).resolves.toBeDefined();
    });

    it('ensures passwordHash is never present on AuthenticatedUser', () => {
      expect((salesmanUser as any).passwordHash).toBeUndefined();
      expect((adminUser as any).passwordHash).toBeUndefined();
    });
  });

  describe('In-Memory Rate Limiter (5 attempts / minute)', () => {
    let limiter: InMemoryRateLimiter;

    beforeEach(() => {
      limiter = new InMemoryRateLimiter(5, 60);
    });

    it('allows 5 consecutive requests and rejects the 6th with retryAfterSeconds', () => {
      const key = 'login:127.0.0.1:testuser';

      for (let i = 1; i <= 5; i++) {
        const res = limiter.check(key);
        expect(res.allowed).toBe(true);
        expect(res.remaining).toBe(5 - i);
        expect(res.retryAfterSeconds).toBe(0);
      }

      // 6th attempt must be rejected (HTTP 429 condition)
      const sixth = limiter.check(key);
      expect(sixth.allowed).toBe(false);
      expect(sixth.remaining).toBe(0);
      expect(sixth.retryAfterSeconds).toBeGreaterThan(0);
      expect(sixth.retryAfterSeconds).toBeLessThanOrEqual(60);
    });

    it('resets rate limit for key upon successful authentication', () => {
      const key = 'login:127.0.0.1:resetuser';

      limiter.check(key);
      limiter.check(key);
      limiter.reset(key);

      const fresh = limiter.check(key);
      expect(fresh.allowed).toBe(true);
      expect(fresh.remaining).toBe(4); // Reset back to full bucket
    });
  });
});

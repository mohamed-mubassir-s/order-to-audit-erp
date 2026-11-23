import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetTestDb, testPrisma } from '../helpers/db';
import { runSeed } from '../../prisma/seed';
import { loginUser, AuthenticationError, RateLimitError } from '@/server/auth/loginService';
import { loginRateLimiter } from '@/server/auth/rateLimit';

describe('Auth Integration: Login Service & Audit Logging', () => {
  beforeAll(async () => {
    await resetTestDb();
    await runSeed(testPrisma);
  }, 60000);

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('authenticates seeded admin user with correct password and never exposes passwordHash', async () => {
    const result = await loginUser(
      {
        email: 'admin@demosnacks.dummy',
        password: 'Password123!',
        ipAddress: '192.168.1.50',
        userAgent: 'IntegrationTestBrowser/1.0',
      },
      testPrisma
    );

    expect(result.token).toBeDefined();
    expect(result.user.email).toBe('admin@demosnacks.dummy');
    expect(result.user.role).toBe('ADMIN');
    expect((result.user as any).passwordHash).toBeUndefined();

    // Verify AuditLog entry was written
    const audit = await testPrisma.auditLog.findFirst({
      where: {
        action: 'LOGIN',
        entityId: result.user.id,
      },
      orderBy: { id: 'desc' },
    });

    expect(audit).not.toBeNull();
    expect(audit?.action).toBe('LOGIN');
    expect((audit?.afterState as any)?.email).toBe('admin@demosnacks.dummy');
  });

  it('rejects wrong password with AuthenticationError', async () => {
    await expect(
      loginUser(
        {
          email: 'admin@demosnacks.dummy',
          password: 'IncorrectPassword!',
          ipAddress: '192.168.1.51',
        },
        testPrisma
      )
    ).rejects.toThrow(AuthenticationError);
  });

  it('rejects non-existent email with AuthenticationError', async () => {
    await expect(
      loginUser(
        {
          email: 'nonexistent@demosnacks.dummy',
          password: 'Password123!',
          ipAddress: '192.168.1.52',
        },
        testPrisma
      )
    ).rejects.toThrow(AuthenticationError);
  });

  it('enforces 5 attempts per minute rate limit and throws RateLimitError on 6th attempt', async () => {
    const ip = '10.0.0.99';
    const email = 'salesman.a@demosnacks.dummy';

    loginRateLimiter.reset(`login:${ip}:${email}`);

    // First 5 attempts fail on wrong password
    for (let i = 0; i < 5; i++) {
      await expect(
        loginUser({ email, password: 'WrongPassword', ipAddress: ip }, testPrisma)
      ).rejects.toThrow(AuthenticationError);
    }

    // 6th attempt must be rejected by RateLimiter before hitting the DB
    await expect(
      loginUser({ email, password: 'WrongPassword', ipAddress: ip }, testPrisma)
    ).rejects.toThrow(RateLimitError);
  });
});

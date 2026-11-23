import bcrypt from 'bcryptjs';
import { prisma } from '../db';
import { createSession, AuthenticatedUser } from './session';
import { loginRateLimiter } from './rateLimit';
import { writeAuditLog } from '../audit/auditLog';
import { PrismaClient } from '@prisma/client';

export class AuthenticationError extends Error {
  constructor(message: string = 'Invalid email or password') {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class RateLimitError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super(`Too many failed login attempts. Please try again in ${retryAfterSeconds} seconds.`);
    this.name = 'RateLimitError';
  }
}

export interface LoginParams {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface LoginResult {
  token: string;
  expiresAt: Date;
  user: AuthenticatedUser;
}

/**
 * Validates credentials, checks in-memory rate limiting, writes audit event,
 * and creates a secure session token.
 */
export async function loginUser(
  params: LoginParams,
  client: PrismaClient = prisma
): Promise<LoginResult> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const rateLimitKey = `login:${params.ipAddress ?? 'local'}:${normalizedEmail}`;

  // 1. Check Rate Limiting (5 attempts / minute)
  const rateLimit = loginRateLimiter.check(rateLimitKey);
  if (!rateLimit.allowed) {
    throw new RateLimitError(rateLimit.retryAfterSeconds);
  }

  // 2. Fetch User
  const user = await client.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user || !user.active) {
    throw new AuthenticationError('Invalid email or password');
  }

  // 3. Password Verification
  const isMatch = await bcrypt.compare(params.password, user.passwordHash);
  if (!isMatch) {
    throw new AuthenticationError('Invalid email or password');
  }

  // Clear rate limit on successful authentication
  loginRateLimiter.reset(rateLimitKey);

  // 4. Create Session
  const session = await createSession(
    user.id,
    { ipAddress: params.ipAddress, userAgent: params.userAgent },
    client
  );

  // 5. Audit Log Login
  await writeAuditLog(client, {
    userId: user.id,
    action: 'LOGIN',
    entity: 'User',
    entityId: user.id,
    afterState: {
      email: user.email,
      role: user.role,
      ipAddress: params.ipAddress,
    },
  });

  // Safe user without passwordHash
  const safeUser: AuthenticatedUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
  };

  return {
    token: session.token,
    expiresAt: session.expiresAt,
    user: safeUser,
  };
}

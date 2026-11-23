import crypto from 'crypto';
import { prisma } from '../db';
import { PrismaClient, Role } from '@prisma/client';

export const SESSION_COOKIE_NAME = 'session_token';
export const SESSION_DURATION_HOURS = 24 * 7; // 7 days

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: Date;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Generates an unguessable 256-bit crypto token, hashes it with SHA-256 for DB storage,
 * and records the session.
 */
export async function createSession(
  userId: string,
  metadata?: { ipAddress?: string; userAgent?: string },
  client: PrismaClient = prisma
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000);

  await client.userSession.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ipAddress: metadata?.ipAddress,
      userAgent: metadata?.userAgent,
    },
  });

  return { token, expiresAt };
}

/**
 * Validates a plaintext session token against database SHA-256 hash.
 * Returns the AuthenticatedUser with passwordHash strictly excluded.
 */
export async function validateSession(
  token: string,
  client: PrismaClient = prisma
): Promise<AuthenticatedUser | null> {
  if (!token) return null;

  const tokenHash = hashToken(token);
  const session = await client.userSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          active: true,
          createdAt: true,
        },
      },
    },
  });

  if (!session) return null;

  if (session.expiresAt.getTime() < Date.now()) {
    // Expired - clean it up
    await client.userSession.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  if (!session.user.active) {
    return null;
  }

  return session.user;
}

/**
 * Destroys a session on user logout.
 */
export async function destroySession(
  token: string,
  client: PrismaClient = prisma
): Promise<void> {
  if (!token) return;
  const tokenHash = hashToken(token);
  await client.userSession.deleteMany({
    where: { tokenHash },
  });
}

import { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../db';

export interface AuditLogInput {
  userId?: string | null;
  action: string;
  entity: string;
  entityId: string;
  beforeState?: unknown;
  afterState: unknown;
}

type PrismaTransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

/**
 * Appends an immutable AuditLog row inside the caller's database transaction.
 * Passwords, session tokens, and secrets must never be passed in before/after states.
 */
export async function writeAuditLog(
  db: PrismaTransactionClient | PrismaClient = prisma,
  entry: AuditLogInput
): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      entity: entry.entity,
      entityId: String(entry.entityId),
      beforeState: entry.beforeState ? (entry.beforeState as Prisma.InputJsonValue) : Prisma.DbNull,
      afterState: (entry.afterState ?? {}) as Prisma.InputJsonValue,
    },
  });
}

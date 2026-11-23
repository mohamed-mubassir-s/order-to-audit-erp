import { DispatchRecord, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { writeAuditLog } from '../audit/auditLog';
import {
  postMovement,
  getBalance,
  PrismaTransactionClient,
  InsufficientStockError,
} from './ledgerService';
import { InvalidStateTransitionError } from '../../domain/errors';

export interface RecordDispatchInput {
  invoiceId: string;
  notes?: string;
}

export async function recordDispatch(
  input: RecordDispatchInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<DispatchRecord> {
  await requirePermission(user, 'dispatch:record');

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      // 1. Fetch invoice with lines, order and dispatch record
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: input.invoiceId },
        include: {
          lines: true,
          order: true,
          dispatchRecord: true,
        },
      });

      if (invoice.status !== 'POSTED') {
        throw new Error(`Cannot dispatch invoice with status '${invoice.status}'`);
      }

      if (invoice.dispatchRecord) {
        throw new Error(`Invoice ${invoice.invoiceNumber} has already been dispatched`);
      }

      if (invoice.order.status !== 'INVOICED') {
        throw new InvalidStateTransitionError(invoice.order.status, 'DISPATCHED');
      }

      // 2. Concurrency Control: Row-lock each SKU and verify available stock
      for (const line of invoice.lines) {
        // Row-level lock on the master pack size record
        await tx.$queryRaw`
          SELECT id FROM product_pack_sizes WHERE id = ${line.packSizeId}::uuid FOR UPDATE;
        `;

        // Check live ledger balance under the row lock
        const availableStock = await getBalance(tx, line.packSizeId, 'FINISHED');
        if (availableStock.lt(line.quantity)) {
          throw new InsufficientStockError(
            line.packSizeId,
            'FINISHED',
            availableStock,
            line.quantity
          );
        }

        // 3. Append SALES_DISPATCH ledger row (negative outward movement)
        await postMovement(tx, {
          itemType: 'FINISHED',
          itemId: line.packSizeId,
          signedQuantity: line.quantity.negated(),
          baseUnit: 'PACKET',
          movementType: 'SALES_DISPATCH',
          sourceDocType: 'INVOICE',
          sourceDocId: invoice.id,
          unitCost: line.unitPrice,
          userId: user.id,
          reason: `Dispatch release for invoice ${invoice.invoiceNumber}`,
        });
      }

      // 4. Create DispatchRecord
      const dispatch = await tx.dispatchRecord.create({
        data: {
          invoiceId: invoice.id,
          dispatchedBy: user.id,
          notes: input.notes,
        },
      });

      // 5. Update order status to DISPATCHED
      await tx.order.update({
        where: { id: invoice.orderId },
        data: { status: 'DISPATCHED' },
      });

      // 6. Write audit log in the same transaction
      await writeAuditLog(tx, {
        userId: user.id,
        action: 'DISPATCH_RECORD',
        entity: 'DispatchRecord',
        entityId: dispatch.id,
        afterState: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          dispatchedBy: user.id,
          linesDispatched: invoice.lines.map((l) => ({
            packSizeId: l.packSizeId,
            quantity: l.quantity.toString(),
          })),
        },
      });

      return dispatch;
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

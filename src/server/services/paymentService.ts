import { Decimal } from 'decimal.js';
import { CreditNote, Payment, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedUser } from '../auth/session';
import { requirePermission } from '../auth/withAuth';
import { writeAuditLog } from '../audit/auditLog';
import { postMovement, PrismaTransactionClient } from './ledgerService';
import { toDecimal, roundPaise } from '../../domain/money';
import { getFinancialYear } from '../../domain/fiscalYear';
import {
  CreateCreditNoteInput,
  createCreditNoteSchema,
  RecordPaymentInput,
  recordPaymentSchema,
} from '../../schemas/payment.schema';

export class OverpaymentError extends Error {
  constructor(public readonly outstanding: Decimal, public readonly attempted: Decimal) {
    super(
      `Overpayment rejected: Attempted payment of Rs. ${attempted.toFixed(2)} exceeds outstanding balance of Rs. ${outstanding.toFixed(2)}`
    );
    this.name = 'OverpaymentError';
  }
}

export interface InvoiceOutstandingResult {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: Date;
  status: string;
  grandTotal: Decimal;
  totalPaid: Decimal;
  outstanding: Decimal;
  isFullySettled: boolean;
}

export async function getInvoiceOutstanding(
  invoiceId: string,
  db: PrismaClient | PrismaTransactionClient = prisma
): Promise<InvoiceOutstandingResult> {
  const invoice = await db.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: {
      payments: true,
      creditNote: true,
    },
  });

  const grandTotal = toDecimal(invoice.grandTotal);

  if (invoice.status === 'CANCELLED' || invoice.creditNote) {
    return {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate,
      status: invoice.status,
      grandTotal,
      totalPaid: new Decimal(0),
      outstanding: new Decimal(0),
      isFullySettled: true,
    };
  }

  let totalPaid = new Decimal(0);
  for (const p of invoice.payments) {
    totalPaid = totalPaid.plus(toDecimal(p.amount));
  }
  totalPaid = roundPaise(totalPaid);

  const outstanding = roundPaise(Decimal.max(0, grandTotal.minus(totalPaid)));
  const isFullySettled = outstanding.isZero();

  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    status: invoice.status,
    grandTotal,
    totalPaid,
    outstanding,
    isFullySettled,
  };
}

export async function getCustomerOutstanding(
  customerId: string,
  db: PrismaClient | PrismaTransactionClient = prisma
): Promise<{ customerId: string; totalOutstanding: Decimal; invoices: InvoiceOutstandingResult[] }> {
  const invoices = await db.invoice.findMany({
    where: { customerId, status: 'POSTED' },
    include: { payments: true, creditNote: true },
  });

  let totalOutstanding = new Decimal(0);
  const results: InvoiceOutstandingResult[] = [];

  for (const inv of invoices) {
    const out = await getInvoiceOutstanding(inv.id, db);
    totalOutstanding = totalOutstanding.plus(out.outstanding);
    results.push(out);
  }

  return {
    customerId,
    totalOutstanding: roundPaise(totalOutstanding),
    invoices: results,
  };
}

export async function recordPayment(
  input: RecordPaymentInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<Payment & { remainingOutstanding: Decimal }> {
  await requirePermission(user, 'payment:record');
  const validated = recordPaymentSchema.parse(input);

  // Idempotency: if clientUuid exists, return existing record
  const existing = await db.payment.findUnique({
    where: { clientUuid: validated.clientUuid },
  });
  if (existing) {
    const out = await getInvoiceOutstanding(existing.invoiceId, db);
    return Object.assign(existing, { remainingOutstanding: out.outstanding });
  }

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      // Row lock on invoice to prevent concurrent overpayments
      const [invoiceRow]: any = await tx.$queryRaw`
        SELECT id, "customerId", "grandTotal", "status"
        FROM invoices
        WHERE id = ${validated.invoiceId}::uuid
        FOR UPDATE;
      `;

      if (!invoiceRow) {
        throw new Error(`Invoice ${validated.invoiceId} not found`);
      }

      if (invoiceRow.status !== 'POSTED') {
        throw new Error(`Cannot record payment against ${invoiceRow.status} invoice`);
      }

      const out = await getInvoiceOutstanding(validated.invoiceId, tx);
      const payAmount = roundPaise(toDecimal(validated.amount));

      if (payAmount.gt(out.outstanding)) {
        throw new OverpaymentError(out.outstanding, payAmount);
      }

      const payment = await tx.payment.create({
        data: {
          clientUuid: validated.clientUuid,
          customerId: invoiceRow.customerId,
          invoiceId: validated.invoiceId,
          amount: payAmount,
          paymentMethod: validated.paymentMethod,
          paymentDate: validated.paymentDate ? new Date(validated.paymentDate) : new Date(),
          referenceNumber: validated.referenceNumber,
          notes: validated.notes,
          receivedBy: user.id,
        },
      });

      const remainingOutstanding = roundPaise(out.outstanding.minus(payAmount));

      await writeAuditLog(tx, {
        userId: user.id,
        action: 'PAYMENT_RECORD',
        entity: 'Payment',
        entityId: payment.id,
        afterState: {
          clientUuid: payment.clientUuid,
          invoiceId: payment.invoiceId,
          amount: payment.amount.toString(),
          paymentMethod: payment.paymentMethod,
          remainingOutstanding: remainingOutstanding.toString(),
        },
      });

      return Object.assign(payment, { remainingOutstanding });
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

export async function createCreditNote(
  input: CreateCreditNoteInput,
  user: AuthenticatedUser,
  db: PrismaClient = prisma
): Promise<CreditNote> {
  await requirePermission(user, 'invoice:cancel');
  const validated = createCreditNoteSchema.parse(input);

  if (!validated.reverseStock && !validated.reasonForNoStockReversal?.trim()) {
    throw new Error('A written reason is required when stock reversal is switched off');
  }

  return db.$transaction(
    async (tx: PrismaTransactionClient) => {
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: validated.invoiceId },
        include: {
          lines: true,
          dispatchRecord: true,
          creditNote: true,
        },
      });

      if (invoice.status === 'CANCELLED' || invoice.creditNote) {
        throw new Error(`Invoice ${invoice.invoiceNumber} is already cancelled`);
      }

      // Financial year gapless sequence under row lock for Credit Note
      const fy = getFinancialYear();
      const [counterRow]: any = await tx.$queryRaw`
        SELECT id, "financialYear", "documentType", "currentSequence"
        FROM fiscal_year_counters
        WHERE "financialYear" = ${fy} AND "documentType" = 'CREDIT_NOTE'
        FOR UPDATE;
      `;

      let nextSeq: number;
      if (counterRow) {
        nextSeq = Number(counterRow.currentSequence) + 1;
        await tx.fiscalYearCounter.update({
          where: { id: counterRow.id },
          data: { currentSequence: nextSeq },
        });
      } else {
        nextSeq = 1;
        await tx.fiscalYearCounter.create({
          data: {
            financialYear: fy,
            documentType: 'CREDIT_NOTE',
            currentSequence: nextSeq,
          },
        });
      }

      const creditNoteNumber = `CRN/${fy}/${nextSeq.toString().padStart(4, '0')}`;
      const totalGst = invoice.cgstAmount.plus(invoice.sgstAmount).plus(invoice.igstAmount);

      const creditNote = await tx.creditNote.create({
        data: {
          creditNoteNumber,
          invoiceId: invoice.id,
          reason: validated.reason,
          totalTaxable: invoice.totalTaxable,
          totalGst,
          grandTotal: invoice.grandTotal,
          reverseStock: validated.reverseStock,
          reasonForNoStockReversal: validated.reasonForNoStockReversal,
          createdBy: user.id,
        },
      });

      // Update invoice status to CANCELLED (original is kept immutable)
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: 'CANCELLED' },
      });

      // If dispatched and stock reversal enabled, write SALES_RETURN movements
      if (validated.reverseStock && invoice.dispatchRecord) {
        for (const line of invoice.lines) {
          await postMovement(tx, {
            itemType: 'FINISHED',
            itemId: line.packSizeId,
            signedQuantity: line.quantity, // Positive stock return
            baseUnit: 'PACKET',
            movementType: 'SALES_RETURN',
            sourceDocType: 'CREDIT_NOTE',
            sourceDocId: creditNote.id,
            unitCost: line.unitPrice,
            userId: user.id,
            reason: `Stock reversal for Credit Note ${creditNote.creditNoteNumber} against ${invoice.invoiceNumber}`,
          });
        }
      }

      await writeAuditLog(tx, {
        userId: user.id,
        action: 'CREDIT_NOTE_CREATE',
        entity: 'CreditNote',
        entityId: creditNote.id,
        afterState: {
          creditNoteNumber: creditNote.creditNoteNumber,
          invoiceNumber: invoice.invoiceNumber,
          grandTotal: creditNote.grandTotal.toString(),
          reverseStock: creditNote.reverseStock,
        },
      });

      return creditNote;
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

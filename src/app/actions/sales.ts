'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/server/auth/currentUser';
import { UnauthorizedError } from '@/server/auth/withAuth';
import {
  createOrder,
  approveOrder,
  rejectOrder,
  editOrder,
} from '@/server/services/orderService';
import { createInvoiceFromOrder } from '@/server/services/invoiceService';
import { recordDispatch } from '@/server/services/dispatchService';
import { recordPayment, createCreditNote } from '@/server/services/paymentService';
import { CreateOrderInput, EditOrderInput, RejectOrderInput } from '@/schemas/order.schema';
import { RecordPaymentInput, CreateCreditNoteInput } from '@/schemas/payment.schema';

export async function createOrderAction(input: CreateOrderInput) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const order = await createOrder(input, user);
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  return { success: true, orderId: order.id, orderNumber: order.orderNumber };
}

export async function approveOrderAction(orderId: string) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const result = await approveOrder(orderId, user);
  revalidatePath('/orders');
  revalidatePath('/invoices');
  revalidatePath('/dashboard');
  return { success: true, order: result.order };
}

export async function rejectOrderAction(input: RejectOrderInput) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const rejected = await rejectOrder(input, user);
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  return { success: true, order: rejected };
}

export async function editOrderAction(input: EditOrderInput) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const edited = await editOrder(input, user);
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  return { success: true, order: edited };
}

export async function createInvoiceAction(orderId: string) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const invoice = await createInvoiceFromOrder(orderId, user);
  revalidatePath('/orders');
  revalidatePath('/invoices');
  revalidatePath('/dispatch');
  revalidatePath('/dashboard');
  return { success: true, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber };
}

export async function recordDispatchAction(invoiceId: string, notes?: string) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const dispatch = await recordDispatch({ invoiceId, notes }, user);
  revalidatePath('/dispatch');
  revalidatePath('/orders');
  revalidatePath('/invoices');
  revalidatePath('/production/stock-summary');
  revalidatePath('/production/stock-ledger');
  revalidatePath('/dashboard');
  return { success: true, dispatchId: dispatch.id };
}

export async function recordPaymentAction(input: RecordPaymentInput) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const payment = await recordPayment(input, user);
  revalidatePath('/payments');
  revalidatePath('/invoices');
  revalidatePath('/dashboard');
  return { success: true, paymentId: payment.id, remainingOutstanding: payment.remainingOutstanding.toString() };
}

export async function createCreditNoteAction(input: CreateCreditNoteInput) {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();

  const creditNote = await createCreditNote(input, user);
  revalidatePath('/invoices');
  revalidatePath('/payments');
  revalidatePath('/production/stock-summary');
  revalidatePath('/dashboard');
  return { success: true, creditNoteNumber: creditNote.creditNoteNumber };
}

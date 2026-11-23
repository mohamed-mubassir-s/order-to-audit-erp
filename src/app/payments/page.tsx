import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/currentUser';
import { prisma } from '@/server/db';
import { getInvoiceOutstanding } from '@/server/services/paymentService';
import PaymentClient from './PaymentClient';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams?: Promise<{ invoiceId?: string }>;
} = {}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const resolvedParams = searchParams ? await searchParams : {};
  const preselectedInvoiceId = resolvedParams.invoiceId || '';

  // Fetch posted invoices with outstanding balance
  const postedInvoices = await prisma.invoice.findMany({
    where: { status: 'POSTED' },
    include: {
      customer: true,
      payments: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  const invoiceOptions = await Promise.all(
    postedInvoices.map(async (inv) => {
      const out = await getInvoiceOutstanding(inv.id);
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        buyerName: inv.buyerName,
        grandTotal: Number(inv.grandTotal),
        totalPaid: out.totalPaid.toNumber(),
        outstanding: out.outstanding.toNumber(),
      };
    })
  );

  // Fetch recent payments
  const recentPayments = await prisma.payment.findMany({
    take: 10,
    orderBy: { createdAt: 'desc' },
    include: {
      invoice: true,
      customer: true,
      user: { select: { name: true } },
    },
  });

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center space-x-3">
          <Link href="/dashboard" className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Customer Payments Desk</h1>
            <p className="text-sm text-slate-500">
              Record receipts, enforce overpayment prevention and settle customer invoices
            </p>
          </div>
        </div>

        <PaymentClient
          invoices={invoiceOptions}
          preselectedInvoiceId={preselectedInvoiceId}
          recentPayments={recentPayments.map((p) => ({
            id: p.id,
            invoiceNumber: p.invoice.invoiceNumber,
            customerName: p.customer.name,
            amount: Number(p.amount),
            paymentMethod: p.paymentMethod,
            paymentDate: p.paymentDate.toISOString(),
            referenceNumber: p.referenceNumber,
            receivedBy: p.user?.name || 'Admin',
          }))}
        />
      </div>
    </div>
  );
}

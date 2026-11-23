import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/currentUser';
import { listInvoices } from '@/server/services/invoiceService';
import { getInvoiceOutstanding } from '@/server/services/paymentService';
import { getWhatsAppShareLink } from '@/server/services/pdfService';
import InvoicesListClient from './InvoicesListClient';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default async function InvoicesPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const invoices = await listInvoices(user);

  // Compute outstanding and wa.me links
  const enrichedInvoices = await Promise.all(
    invoices.map(async (inv) => {
      const out = await getInvoiceOutstanding(inv.id);
      const waLink = getWhatsAppShareLink(inv);
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate.toISOString(),
        buyerName: inv.buyerName,
        buyerGstin: inv.buyerGstin,
        buyerState: inv.buyerState,
        buyerStateCode: inv.buyerStateCode,
        isInterState: inv.isInterState,
        totalTaxable: Number(inv.totalTaxable),
        cgstAmount: Number(inv.cgstAmount),
        sgstAmount: Number(inv.sgstAmount),
        igstAmount: Number(inv.igstAmount),
        grandTotal: Number(inv.grandTotal),
        status: inv.status,
        isDispatched: !!inv.dispatchRecord,
        dispatchedAt: inv.dispatchRecord?.dispatchDate.toISOString() || null,
        creditNoteNumber: inv.creditNote?.creditNoteNumber || null,
        totalPaid: out.totalPaid.toNumber(),
        outstanding: out.outstanding.toNumber(),
        isFullySettled: out.isFullySettled,
        waLink,
        lines: inv.lines.map((l) => ({
          id: l.id,
          sku: l.sku,
          productName: l.productName,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          lineTotal: Number(l.lineTotal),
        })),
      };
    })
  );

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center space-x-3">
          <Link href="/dashboard" className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">GST Tax Invoices Register</h1>
            <p className="text-sm text-slate-500">
              Auditor-ready legal invoices with on-the-fly streaming PDF and WhatsApp sharing
            </p>
          </div>
        </div>

        <InvoicesListClient
          invoices={enrichedInvoices}
          userRole={user.role}
        />
      </div>
    </div>
  );
}

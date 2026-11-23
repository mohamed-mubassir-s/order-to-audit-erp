'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createCreditNoteAction } from '@/app/actions/sales';
import Link from 'next/link';
import { FileText, MessageSquare, AlertCircle, CheckCircle2, XCircle, Truck, DollarSign, Ban } from 'lucide-react';

interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  buyerName: string;
  buyerGstin: string | null;
  buyerState: string;
  buyerStateCode: string;
  isInterState: boolean;
  totalTaxable: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  status: string;
  isDispatched: boolean;
  dispatchedAt: string | null;
  creditNoteNumber: string | null;
  totalPaid: number;
  outstanding: number;
  isFullySettled: boolean;
  waLink: string;
  lines: { id: string; sku: string; productName: string; quantity: number; unitPrice: number; lineTotal: number }[];
}

export default function InvoicesListClient({
  invoices,
  userRole,
}: {
  invoices: InvoiceItem[];
  userRole: string;
}) {
  const router = useRouter();
  const [cancellingInvoiceId, setCancellingInvoiceId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [reverseStock, setReverseStock] = useState(true);
  const [noStockReason, setNoStockReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = userRole === 'ADMIN';

  const handleCancelInvoice = async (invoiceId: string) => {
    if (!cancelReason.trim()) {
      setError('Please provide a reason for cancellation.');
      return;
    }
    if (!reverseStock && !noStockReason.trim()) {
      setError('A reason is required when switching stock reversal off.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await createCreditNoteAction({
        invoiceId,
        reason: cancelReason,
        reverseStock,
        reasonForNoStockReversal: reverseStock ? undefined : noStockReason,
      });
      setCancellingInvoiceId(null);
      setCancelReason('');
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Failed to cancel invoice');
    } finally {
      setLoading(false);
    }
  };

  if (invoices.length === 0) {
    return (
      <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 text-slate-500">
        No tax invoices raised yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {invoices.map((inv) => (
        <div
          key={inv.id}
          className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 transition hover:border-slate-300"
        >
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-slate-900 text-base">{inv.invoiceNumber}</span>
                {inv.status === 'POSTED' ? (
                  <span className="px-2 py-0.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full flex items-center space-x-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Posted</span>
                  </span>
                ) : (
                  <span className="px-2 py-0.5 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-full flex items-center space-x-1">
                    <XCircle className="w-3 h-3" />
                    <span>Cancelled ({inv.creditNoteNumber})</span>
                  </span>
                )}
                {inv.isInterState && (
                  <span className="px-2 py-0.5 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-full">
                    IGST Inter-State
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Date: {new Date(inv.invoiceDate).toLocaleDateString('en-IN')} · Buyer: {inv.buyerName} ({inv.buyerState})
              </div>
            </div>

            <div className="text-right">
              <div className="text-base font-extrabold text-slate-900">₹{inv.grandTotal.toFixed(2)}</div>
              <div className="text-xs font-medium text-slate-500">
                Taxable: ₹{inv.totalTaxable.toFixed(2)} | Tax: ₹{(inv.grandTotal - inv.totalTaxable).toFixed(2)}
              </div>
            </div>
          </div>

          {/* Outstanding status */}
          <div className="flex flex-wrap items-center justify-between text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
            <div>
              <span className="text-slate-500">Paid: </span>
              <span className="font-bold text-slate-800">₹{inv.totalPaid.toFixed(2)}</span>
              <span className="text-slate-500 ml-3">Outstanding: </span>
              <span className={`font-extrabold ${inv.outstanding > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                ₹{inv.outstanding.toFixed(2)}
              </span>
            </div>

            <div className="flex items-center space-x-2 mt-2 sm:mt-0">
              {inv.isDispatched ? (
                <span className="text-emerald-700 font-semibold flex items-center space-x-1">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Dispatched</span>
                </span>
              ) : (
                <span className="text-amber-600 font-semibold flex items-center space-x-1">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Pending Dispatch</span>
                </span>
              )}
            </div>
          </div>

          {/* Action Links */}
          <div className="pt-2 flex flex-wrap items-center gap-2">
            {/* View/Download Streaming PDF */}
            <a
              href={`/api/invoices/${inv.id}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition flex items-center space-x-1.5 shadow-sm"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Stream PDF</span>
            </a>

            {/* WhatsApp Share Link */}
            <a
              href={inv.waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 transition flex items-center space-x-1.5 shadow-sm"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Share WhatsApp</span>
            </a>

            {/* Record Payment shortcut if outstanding */}
            {isAdmin && inv.status === 'POSTED' && inv.outstanding > 0 && (
              <Link
                href={`/payments?invoiceId=${inv.id}`}
                className="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold rounded-lg hover:bg-blue-100 transition flex items-center space-x-1"
              >
                <DollarSign className="w-3.5 h-3.5" />
                <span>Record Payment</span>
              </Link>
            )}

            {/* Dispatch shortcut if pending */}
            {isAdmin && inv.status === 'POSTED' && !inv.isDispatched && (
              <Link
                href="/dispatch"
                className="px-3 py-1.5 bg-purple-50 text-purple-700 border border-purple-200 text-xs font-semibold rounded-lg hover:bg-purple-100 transition flex items-center space-x-1"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Go to Dispatch Desk</span>
              </Link>
            )}

            {/* Cancel with Credit Note */}
            {isAdmin && inv.status === 'POSTED' && (
              <button
                onClick={() => setCancellingInvoiceId(inv.id)}
                className="px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold rounded-lg hover:bg-rose-100 transition flex items-center space-x-1 ml-auto"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel Invoice</span>
              </button>
            )}
          </div>

          {/* Cancellation Modal / Form */}
          {cancellingInvoiceId === inv.id && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-3 mt-3">
              <div className="text-xs font-bold text-rose-900">
                Cancel Invoice with Credit Note (Reverses Stock by default)
              </div>
              <input
                type="text"
                placeholder="Reason for cancellation (e.g. Returned / Billing correction)"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full p-2 text-xs bg-white border border-rose-300 rounded"
              />

              <div className="flex items-center space-x-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  id={`reverse-${inv.id}`}
                  checked={reverseStock}
                  onChange={(e) => setReverseStock(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <label htmlFor={`reverse-${inv.id}`} className="font-medium">
                  Reverse dispatched finished goods back to warehouse stock (SALES_RETURN)
                </label>
              </div>

              {!reverseStock && (
                <input
                  type="text"
                  placeholder="Written justification for NOT reversing stock..."
                  value={noStockReason}
                  onChange={(e) => setNoStockReason(e.target.value)}
                  className="w-full p-2 text-xs bg-white border border-amber-300 rounded"
                />
              )}

              <div className="flex space-x-2">
                <button
                  onClick={() => handleCancelInvoice(inv.id)}
                  disabled={loading}
                  className="px-4 py-1.5 bg-rose-600 text-white text-xs font-bold rounded hover:bg-rose-700 transition"
                >
                  {loading ? 'Processing...' : 'Confirm Cancellation'}
                </button>
                <button
                  onClick={() => setCancellingInvoiceId(null)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

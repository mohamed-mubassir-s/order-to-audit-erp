'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { recordPaymentAction } from '@/app/actions/sales';
import { DollarSign, CheckCircle, AlertTriangle, Receipt } from 'lucide-react';

interface InvoiceOption {
  id: string;
  invoiceNumber: string;
  buyerName: string;
  grandTotal: number;
  totalPaid: number;
  outstanding: number;
}

interface RecentPayment {
  id: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  referenceNumber: string | null;
  receivedBy: string;
}

export default function PaymentClient({
  invoices,
  preselectedInvoiceId,
  recentPayments,
}: {
  invoices: InvoiceOption[];
  preselectedInvoiceId: string;
  recentPayments: RecentPayment[];
}) {
  const router = useRouter();
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    preselectedInvoiceId || invoices.find((i) => i.outstanding > 0)?.id || invoices[0]?.id || ''
  );
  const [amount, setAmount] = useState<string>('');
  const [method, setMethod] = useState<'CASH' | 'NEFT_RTGS' | 'UPI' | 'CHEQUE'>('NEFT_RTGS');
  const [refNumber, setRefNumber] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedInvoice = invoices.find((i) => i.id === selectedInvoiceId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setError('Please enter a valid positive payment amount.');
      return;
    }

    if (selectedInvoice && numAmount > selectedInvoice.outstanding) {
      setError(`Overpayment rejected: Amount ₹${numAmount.toFixed(2)} exceeds outstanding ₹${selectedInvoice.outstanding.toFixed(2)}.`);
      return;
    }

    setSubmitting(true);
    try {
      const clientUuid = crypto.randomUUID();
      const res = await recordPaymentAction({
        clientUuid,
        invoiceId: selectedInvoiceId,
        amount: numAmount,
        paymentMethod: method,
        referenceNumber: refNumber || undefined,
        notes: notes || undefined,
      });

      if (res.success) {
        setSuccessMsg(`Payment of ₹${numAmount.toFixed(2)} recorded! Remaining outstanding: ₹${Number(res.remainingOutstanding).toFixed(2)}`);
        setAmount('');
        setRefNumber('');
        setNotes('');
        router.refresh();
      }
    } catch (err: any) {
      setError(err.message || 'Payment recording failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Payment Entry Form */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center space-x-2">
          <DollarSign className="w-5 h-5 text-emerald-600" />
          <span>Record Customer Payment</span>
        </h2>

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800 flex items-center space-x-2">
            <CheckCircle className="w-4 h-4 flex-shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
              Select Invoice to Settle
            </label>
            <select
              value={selectedInvoiceId}
              onChange={(e) => setSelectedInvoiceId(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} - {inv.buyerName} (Outstanding: ₹{inv.outstanding.toFixed(2)})
                </option>
              ))}
            </select>
          </div>

          {selectedInvoice && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
              <div className="flex justify-between text-slate-600">
                <span>Invoice Total:</span>
                <span className="font-semibold text-slate-900">₹{selectedInvoice.grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Previously Paid:</span>
                <span className="font-semibold text-emerald-700">₹{selectedInvoice.totalPaid.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1 text-slate-900 font-bold">
                <span>Remaining Outstanding:</span>
                <span className={selectedInvoice.outstanding > 0 ? 'text-amber-600' : 'text-emerald-600'}>
                  ₹{selectedInvoice.outstanding.toFixed(2)}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                Amount (₹)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-900 pr-24"
                />
                {selectedInvoice && selectedInvoice.outstanding > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount(selectedInvoice.outstanding.toString())}
                    className="absolute right-2 top-2 px-2 py-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded"
                  >
                    Pay Full
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                Payment Method
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as any)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
              >
                <option value="NEFT_RTGS">NEFT / RTGS</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                Reference / UTR / Cheque No
              </label>
              <input
                type="text"
                placeholder="e.g. UTR12345678"
                value={refNumber}
                onChange={(e) => setRefNumber(e.target.value)}
                className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                Notes
              </label>
              <input
                type="text"
                placeholder="Optional notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedInvoice || selectedInvoice.outstanding <= 0}
            className="w-full py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 disabled:opacity-40 disabled:pointer-events-none transition flex items-center justify-center space-x-2"
          >
            <Receipt className="w-4 h-4" />
            <span>{submitting ? 'Recording...' : 'Record Payment Receipt'}</span>
          </button>
        </form>
      </div>

      {/* Recent Payments History */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center space-x-2">
          <Receipt className="w-5 h-5 text-slate-700" />
          <span>Recent Receipts</span>
        </h2>

        {recentPayments.length === 0 ? (
          <div className="text-sm text-slate-500 py-6 text-center">
            No payments recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="py-2.5 px-3">Invoice</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Method</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Reference</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-semibold text-slate-900">{p.invoiceNumber}</td>
                    <td className="py-2 px-3 text-slate-700">{p.customerName}</td>
                    <td className="py-2 px-3">
                      <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-700 font-medium">
                        {p.paymentMethod}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-bold text-emerald-700">₹{p.amount.toFixed(2)}</td>
                    <td className="py-2 px-3 text-slate-500">{p.referenceNumber || '—'}</td>
                    <td className="py-2 px-3 text-slate-500">{new Date(p.paymentDate).toLocaleDateString('en-IN')}</td>
                    <td className="py-2 px-3 text-slate-600">{p.receivedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

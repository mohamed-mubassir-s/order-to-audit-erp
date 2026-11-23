'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { recordDispatchAction } from '@/app/actions/sales';
import { Truck, CheckCircle, AlertTriangle } from 'lucide-react';

interface PendingInvoice {
  id: string;
  invoiceNumber: string;
  buyerName: string;
  buyerState: string;
  grandTotal: number;
  invoiceDate: string;
  canDispatch: boolean;
  lines: {
    packSizeId: string;
    sku: string;
    quantity: number;
    currentStock: number;
    hasShortage: boolean;
  }[];
}

interface RecentDispatch {
  id: string;
  invoiceNumber: string;
  buyerName: string;
  dispatchDate: string;
  dispatchedBy: string;
  notes: string | null;
  totalPackets: number;
}

export default function DispatchClient({
  pendingInvoices,
  recentDispatches,
}: {
  pendingInvoices: PendingInvoice[];
  recentDispatches: RecentDispatch[];
}) {
  const router = useRouter();
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDispatch = async (invoiceId: string) => {
    setLoadingId(invoiceId);
    setError(null);
    try {
      await recordDispatchAction(invoiceId);
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Dispatch failed');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pending Invoices for Dispatch */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center space-x-2">
          <Truck className="w-5 h-5 text-purple-600" />
          <span>Invoices Awaiting Physical Dispatch ({pendingInvoices.length})</span>
        </h2>

        {pendingInvoices.length === 0 ? (
          <div className="text-sm text-slate-500 py-6 text-center">
            All posted invoices have been dispatched! No pending shipments.
          </div>
        ) : (
          <div className="space-y-4">
            {pendingInvoices.map((inv) => (
              <div
                key={inv.id}
                className="p-4 border border-slate-200 rounded-xl bg-slate-50 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 pb-2">
                  <div>
                    <span className="font-bold text-slate-900 text-sm">{inv.invoiceNumber}</span>
                    <span className="text-xs text-slate-500 ml-2">Buyer: {inv.buyerName} ({inv.buyerState})</span>
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    ₹{inv.grandTotal.toFixed(2)}
                  </div>
                </div>

                {/* Lines and stock */}
                <div className="space-y-1.5 text-xs">
                  {inv.lines.map((l) => (
                    <div key={l.sku} className="flex justify-between items-center text-slate-700">
                      <span>{l.sku}: Order Quantity {l.quantity} pkts</span>
                      <span className={l.hasShortage ? 'text-rose-600 font-bold' : 'text-emerald-700 font-semibold'}>
                        Current Warehouse Stock: {l.currentStock} pkts {l.hasShortage ? '(SHORTAGE)' : '(Available)'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-1 flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Row-lock will be acquired on product stock before releasing finished goods.
                  </span>
                  <button
                    onClick={() => handleDispatch(inv.id)}
                    disabled={loadingId === inv.id || !inv.canDispatch}
                    className="px-4 py-2 bg-purple-600 text-white text-xs font-bold rounded-lg hover:bg-purple-700 disabled:opacity-40 disabled:pointer-events-none transition flex items-center space-x-1"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>{loadingId === inv.id ? 'Releasing...' : 'Confirm Physical Dispatch'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dispatched History */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center space-x-2">
          <CheckCircle className="w-5 h-5 text-emerald-600" />
          <span>Recent Dispatch History</span>
        </h2>

        {recentDispatches.length === 0 ? (
          <div className="text-sm text-slate-500 py-6 text-center">
            No dispatches recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="py-2.5 px-3">Invoice No</th>
                  <th className="py-2.5 px-3">Buyer</th>
                  <th className="py-2.5 px-3">Packets</th>
                  <th className="py-2.5 px-3">Dispatch Date</th>
                  <th className="py-2.5 px-3">Handled By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentDispatches.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-semibold text-slate-900">{d.invoiceNumber}</td>
                    <td className="py-2 px-3 text-slate-700">{d.buyerName}</td>
                    <td className="py-2 px-3 font-bold text-slate-800">{d.totalPackets} pkts</td>
                    <td className="py-2 px-3 text-slate-500">{new Date(d.dispatchDate).toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-slate-600">{d.dispatchedBy}</td>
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

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  approveOrderAction,
  rejectOrderAction,
  editOrderAction,
  createInvoiceAction,
} from '@/app/actions/sales';
import Link from 'next/link';
import { Check, X, Edit2, FileText, AlertTriangle, Clock, Truck } from 'lucide-react';

interface OrderLineData {
  id: string;
  packSizeId: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

interface OrderData {
  id: string;
  orderNumber: string;
  customerName: string;
  customerState: string;
  salesmanName: string;
  status: string;
  totalTaxable: number;
  totalGst: number;
  grandTotal: number;
  rejectionReason: string | null;
  createdAt: string;
  invoice: { id: string; invoiceNumber: string } | null;
  lines: OrderLineData[];
}

export default function OrdersListClient({
  orders,
  stockStatusMap,
  userRole,
}: {
  orders: OrderData[];
  stockStatusMap: Record<string, any>;
  userRole: string;
}) {
  const router = useRouter();
  const [loadingOrderId, setLoadingOrderId] = useState<string | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState<number>(0);
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [actionError, setActionError] = useState<string | null>(null);

  const isAdmin = userRole === 'ADMIN';

  const handleApprove = async (orderId: string) => {
    setLoadingOrderId(orderId);
    setActionError(null);
    try {
      await approveOrderAction(orderId);
      router.refresh();
    } catch (err: any) {
      setActionError(err.message || 'Approval failed');
    } finally {
      setLoadingOrderId(null);
    }
  };

  const handleReject = async (orderId: string) => {
    if (!rejectReason.trim()) {
      setActionError('Please specify a rejection reason.');
      return;
    }
    setLoadingOrderId(orderId);
    setActionError(null);
    try {
      await rejectOrderAction({ orderId, rejectionReason: rejectReason });
      setRejectingOrderId(null);
      setRejectReason('');
      router.refresh();
    } catch (err: any) {
      setActionError(err.message || 'Rejection failed');
    } finally {
      setLoadingOrderId(null);
    }
  };

  const handleEditSubmit = async (order: OrderData) => {
    if (editQty <= 0) {
      setActionError('Quantity must be strictly positive.');
      return;
    }
    setLoadingOrderId(order.id);
    setActionError(null);
    try {
      await editOrderAction({
        orderId: order.id,
        lines: [{ packSizeId: order.lines[0].packSizeId, quantity: editQty }],
      });
      setEditingOrderId(null);
      router.refresh();
    } catch (err: any) {
      setActionError(err.message || 'Edit failed');
    } finally {
      setLoadingOrderId(null);
    }
  };

  const handleRaiseInvoice = async (orderId: string) => {
    setLoadingOrderId(orderId);
    setActionError(null);
    try {
      const res = await createInvoiceAction(orderId);
      if (res.success) {
        router.push('/invoices');
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to raise invoice');
    } finally {
      setLoadingOrderId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'SUBMITTED':
        return <span className="px-2.5 py-1 text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded-full flex items-center space-x-1"><Clock className="w-3 h-3" /><span>Submitted</span></span>;
      case 'APPROVED':
        return <span className="px-2.5 py-1 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-full flex items-center space-x-1"><Check className="w-3 h-3" /><span>Approved</span></span>;
      case 'INVOICED':
        return <span className="px-2.5 py-1 text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200 rounded-full flex items-center space-x-1"><FileText className="w-3 h-3" /><span>Invoiced</span></span>;
      case 'DISPATCHED':
        return <span className="px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full flex items-center space-x-1"><Truck className="w-3 h-3" /><span>Dispatched</span></span>;
      case 'REJECTED':
        return <span className="px-2.5 py-1 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-full flex items-center space-x-1"><X className="w-3 h-3" /><span>Rejected</span></span>;
      default:
        return <span>{status}</span>;
    }
  };

  if (orders.length === 0) {
    return (
      <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 text-slate-500">
        No orders found.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {actionError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {orders.map((order) => {
        const stockStatus = stockStatusMap[order.id];
        const line = order.lines[0];

        return (
          <div
            key={order.id}
            className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 transition hover:border-slate-300"
          >
            {/* Top Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-bold text-slate-900 text-base">{order.orderNumber}</span>
                  {getStatusBadge(order.status)}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Placed on {new Date(order.createdAt).toLocaleString('en-IN')} by {order.salesmanName}
                </div>
              </div>

              <div className="text-right">
                <div className="text-sm font-semibold text-slate-800">{order.customerName} ({order.customerState})</div>
                <div className="text-base font-extrabold text-slate-900">₹{order.grandTotal.toFixed(2)}</div>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              {order.lines.map((l) => (
                <div key={l.id} className="flex justify-between items-center text-sm py-1 bg-slate-50 px-3 rounded-lg">
                  <span className="font-medium text-slate-700">
                    {l.sku} ({l.quantity} packets @ ₹{l.unitPrice.toFixed(2)})
                  </span>
                  <span className="font-semibold text-slate-900">₹{l.lineTotal.toFixed(2)}</span>
                </div>
              ))}
            </div>

            {/* Stock Availability for Admin */}
            {isAdmin && stockStatus && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                <div className="font-semibold text-slate-700 flex items-center justify-between">
                  <span>Stock Availability Check:</span>
                  {stockStatus.hasShortage ? (
                    <span className="px-2 py-0.5 bg-rose-100 text-rose-700 font-bold rounded">
                      Shortage of {stockStatus.totalShortage} packets
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 font-bold rounded">
                      Stock Available
                    </span>
                  )}
                </div>
                {stockStatus.lines.map((sl: any) => (
                  <div key={sl.sku} className="text-slate-600 flex justify-between">
                    <span>{sl.sku}: Available: {sl.availableStock} | Ordered: {sl.orderQuantity}</span>
                    <span className={sl.remainingStock < 0 ? 'text-rose-600 font-bold' : 'text-emerald-700'}>
                      Remaining after dispatch: {sl.remainingStock}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Rejection reason if rejected */}
            {order.status === 'REJECTED' && order.rejectionReason && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
                <span className="font-bold">Rejection Reason:</span> {order.rejectionReason}
              </div>
            )}

            {/* Admin Action Buttons */}
            {isAdmin && order.status === 'SUBMITTED' && (
              <div className="pt-2 flex flex-wrap items-center gap-2">
                {/* Approve Button */}
                <button
                  onClick={() => handleApprove(order.id)}
                  disabled={loadingOrderId === order.id || stockStatus?.hasShortage}
                  className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  {loadingOrderId === order.id ? 'Processing...' : 'Approve Order'}
                </button>

                {/* Edit Quantity Button */}
                <button
                  onClick={() => {
                    setEditingOrderId(order.id);
                    setEditQty(line?.quantity || 0);
                  }}
                  className="px-3 py-2 bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-200 transition flex items-center space-x-1"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>Reduce Quantity</span>
                </button>

                {/* Reject Button */}
                <button
                  onClick={() => setRejectingOrderId(order.id)}
                  className="px-3 py-2 bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold rounded-lg hover:bg-rose-100 transition"
                >
                  Reject
                </button>
              </div>
            )}

            {/* Admin Raise Invoice Button */}
            {isAdmin && order.status === 'APPROVED' && (
              <div className="pt-2">
                <button
                  onClick={() => handleRaiseInvoice(order.id)}
                  disabled={loadingOrderId === order.id}
                  className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-40 transition flex items-center space-x-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{loadingOrderId === order.id ? 'Generating...' : 'Raise GST Tax Invoice'}</span>
                </button>
              </div>
            )}

            {/* Link to Invoice if Invoiced or Dispatched */}
            {order.invoice && (
              <div className="pt-2 flex items-center justify-between text-xs text-slate-600 bg-purple-50 p-2.5 rounded-lg border border-purple-100">
                <span className="font-semibold text-purple-900">
                  GST Invoice: {order.invoice.invoiceNumber}
                </span>
                <Link
                  href="/invoices"
                  className="text-purple-700 hover:text-purple-900 font-bold underline"
                >
                  View Invoices Desk →
                </Link>
              </div>
            )}

            {/* Edit Quantity Inline Form */}
            {editingOrderId === order.id && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2 mt-2">
                <div className="text-xs font-bold text-amber-900">Reduce Order Quantity</div>
                <div className="flex items-center space-x-2">
                  <input
                    type="number"
                    value={editQty}
                    onChange={(e) => setEditQty(Number(e.target.value))}
                    className="p-1.5 text-xs bg-white border border-amber-300 rounded w-24 text-center font-bold"
                  />
                  <button
                    onClick={() => handleEditSubmit(order)}
                    disabled={loadingOrderId === order.id}
                    className="px-3 py-1.5 bg-amber-600 text-white text-xs font-bold rounded hover:bg-amber-700"
                  >
                    Save
                  </button>
                  <button
                    onClick={() => setEditingOrderId(null)}
                    className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Reject Order Modal/Prompt */}
            {rejectingOrderId === order.id && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2 mt-2">
                <div className="text-xs font-bold text-rose-900">Reason for Rejection</div>
                <input
                  type="text"
                  placeholder="e.g. Stock shortage / Buyer cancelled"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full p-2 text-xs bg-white border border-rose-300 rounded"
                />
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleReject(order.id)}
                    disabled={loadingOrderId === order.id}
                    className="px-3 py-1.5 bg-rose-600 text-white text-xs font-bold rounded hover:bg-rose-700"
                  >
                    Confirm Rejection
                  </button>
                  <button
                    onClick={() => setRejectingOrderId(null)}
                    className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

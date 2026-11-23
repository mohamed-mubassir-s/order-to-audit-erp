'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createOrderAction } from '@/app/actions/sales';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Plus, Minus, ShoppingCart, UserCheck } from 'lucide-react';

interface CustomerOption {
  id: string;
  name: string;
  state: string;
  stateCode: string;
  gstin: string | null;
}

interface PackSizeOption {
  id: string;
  productName: string;
  sku: string;
  packWeightGrams: number;
  sellingPrice: number;
  gstRate: number;
}

export default function OrderEntryClient({
  customers,
  packSizes,
}: {
  customers: CustomerOption[];
  packSizes: PackSizeOption[];
}) {
  const router = useRouter();
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(customers[0]?.id || '');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<string | null>(null);

  const updateQty = (packSizeId: string, delta: number) => {
    setQuantities((prev) => {
      const current = prev[packSizeId] || 0;
      const next = Math.max(0, current + delta);
      return { ...prev, [packSizeId]: next };
    });
  };

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  // Compute live cart totals
  let totalTaxable = 0;
  let totalGst = 0;
  const itemsInCart: { packSize: PackSizeOption; qty: number; lineTaxable: number }[] = [];

  packSizes.forEach((p) => {
    const qty = quantities[p.id] || 0;
    if (qty > 0) {
      const lineTaxable = qty * p.sellingPrice;
      const lineGst = (lineTaxable * p.gstRate) / 100;
      totalTaxable += lineTaxable;
      totalGst += lineGst;
      itemsInCart.push({ packSize: p, qty, lineTaxable });
    }
  });

  const grandTotal = totalTaxable + totalGst;

  const handleSubmit = async () => {
    if (!selectedCustomerId) {
      setError('Please select a customer.');
      return;
    }
    if (itemsInCart.length === 0) {
      setError('Please add at least one item to the order.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      // Client-generated UUID for idempotency
      const clientUuid = crypto.randomUUID();
      const lines = itemsInCart.map((i) => ({
        packSizeId: i.packSize.id,
        quantity: i.qty,
      }));

      const res = await createOrderAction({
        clientUuid,
        customerId: selectedCustomerId,
        lines,
      });

      if (res.success) {
        setConfirmedOrder(res.orderNumber);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit order');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    return (
      <div className="p-6 flex flex-col items-center justify-center text-center space-y-4 my-auto">
        <CheckCircle2 className="w-16 h-16 text-emerald-600 animate-bounce" />
        <h2 className="text-2xl font-bold text-slate-900">Order Submitted!</h2>
        <p className="text-slate-600 text-sm">
          Order <span className="font-semibold text-slate-900">{confirmedOrder}</span> has been sent to the admin desk for stock verification.
        </p>
        <div className="pt-4 w-full space-y-2">
          <button
            onClick={() => {
              setConfirmedOrder(null);
              setQuantities({});
            }}
            className="w-full py-3 bg-emerald-600 text-white font-medium rounded-xl hover:bg-emerald-700 transition"
          >
            Take Another Order
          </button>
          <Link
            href="/orders"
            className="block w-full py-3 bg-slate-100 text-slate-800 font-medium rounded-xl hover:bg-slate-200 transition text-center"
          >
            View My Orders
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
        <div className="flex items-center space-x-2">
          <Link href="/dashboard" className="p-1 rounded-lg hover:bg-slate-800">
            <ArrowLeft className="w-5 h-5 text-slate-300" />
          </Link>
          <h1 className="text-base font-bold">New Order Entry</h1>
        </div>
        <span className="text-xs px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full font-medium">
          Fast Mode
        </span>
      </div>

      <div className="p-4 flex-1 overflow-y-auto space-y-4">
        {/* Customer Select */}
        <div>
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center space-x-1">
            <UserCheck className="w-3.5 h-3.5" />
            <span>Select Retailer / Customer</span>
          </label>
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {customers.map((c, idx) => (
              <option key={c.id} value={c.id}>
                {idx === 0 ? '★ Recent: ' : ''}{c.name} ({c.state})
              </option>
            ))}
          </select>
          {selectedCustomer && (
            <div className="mt-1 text-xs text-slate-500 px-1">
              GSTIN: {selectedCustomer.gstin || 'Unregistered'} · State Code: {selectedCustomer.stateCode}
            </div>
          )}
        </div>

        {/* Product Catalog with Steppers */}
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Add Products
          </label>
          {packSizes.map((p) => {
            const qty = quantities[p.id] || 0;
            return (
              <div
                key={p.id}
                className="p-3.5 border border-slate-200 rounded-xl bg-white flex items-center justify-between"
              >
                <div>
                  <div className="font-semibold text-slate-900 text-sm">
                    {p.productName} - {p.packWeightGrams}g
                  </div>
                  <div className="text-xs text-slate-500">
                    SKU: {p.sku} · ₹{p.sellingPrice.toFixed(2)} + {p.gstRate}% GST
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => updateQty(p.id, -10)}
                    disabled={qty === 0}
                    className="w-9 h-9 flex items-center justify-center rounded-lg bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 disabled:opacity-30 disabled:pointer-events-none active:scale-95"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center font-bold text-slate-900 text-sm">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQty(p.id, 10)}
                    className="w-9 h-9 flex items-center justify-center rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-600">
            {error}
          </div>
        )}
      </div>

      {/* Footer / Cart Summary (Sticky Bottom) */}
      <div className="p-4 border-t border-slate-100 bg-slate-50 space-y-2">
        <div className="flex justify-between items-center text-xs text-slate-600">
          <span>Taxable: ₹{totalTaxable.toFixed(2)}</span>
          <span>GST (5%): ₹{totalGst.toFixed(2)}</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-xs text-slate-500 font-medium">Estimated Total</span>
          <span className="text-xl font-extrabold text-slate-900">₹{grandTotal.toFixed(2)}</span>
        </div>

        <button
          onClick={handleSubmit}
          disabled={submitting || itemsInCart.length === 0}
          className="w-full py-3.5 bg-emerald-600 text-white font-bold rounded-xl shadow-sm hover:bg-emerald-700 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] transition flex items-center justify-center space-x-2"
        >
          <ShoppingCart className="w-5 h-5" />
          <span>{submitting ? 'Submitting...' : `Submit Order (${itemsInCart.reduce((a, b) => a + b.qty, 0)} pkts)`}</span>
        </button>
      </div>
    </div>
  );
}

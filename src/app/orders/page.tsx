import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/currentUser';
import { listOrders, getOrderStockStatus } from '@/server/services/orderService';
import OrdersListClient from './OrdersListClient';
import Link from 'next/link';
import { Plus, ArrowLeft } from 'lucide-react';

export default async function OrdersPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const orders = await listOrders(user);

  // If ADMIN, fetch live stock status for submitted orders
  let stockStatusMap: Record<string, any> = {};
  if (user.role === 'ADMIN') {
    for (const order of orders) {
      if (order.status === 'SUBMITTED') {
        const status = await getOrderStockStatus(order.id);
        stockStatusMap[order.id] = {
          hasShortage: status.hasShortage,
          totalShortage: status.totalShortage.toNumber(),
          lines: status.lines.map((l) => ({
            sku: l.sku,
            orderQuantity: l.orderQuantity.toNumber(),
            availableStock: l.availableStock.toNumber(),
            remainingStock: l.remainingStock.toNumber(),
            shortage: l.shortage.toNumber(),
            isShortage: l.isShortage,
          })),
        };
      }
    }
  }

  // If SALESMAN, compute customer-wise sales summary
  let customerSalesSummary: { customerName: string; orderCount: number; grandTotal: number }[] = [];
  if (user.role === 'SALESMAN') {
    const summaryMap = new Map<string, { customerName: string; orderCount: number; grandTotal: number }>();
    for (const order of orders) {
      const existing = summaryMap.get(order.customerId) || {
        customerName: order.customer.name,
        orderCount: 0,
        grandTotal: 0,
      };
      existing.orderCount += 1;
      existing.grandTotal += Number(order.grandTotal);
      summaryMap.set(order.customerId, existing);
    }
    customerSalesSummary = Array.from(summaryMap.values());
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center space-x-3">
            <Link href="/dashboard" className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                {user.role === 'SALESMAN' ? 'My Sales Orders' : 'Incoming Orders Verification Desk'}
              </h1>
              <p className="text-sm text-slate-500">
                {user.role === 'SALESMAN'
                  ? 'Track your orders and customer sales'
                  : 'Review order quantities, check stock, edit and approve/reject'}
              </p>
            </div>
          </div>

          {user.role === 'SALESMAN' && (
            <Link
              href="/orders/new"
              className="inline-flex items-center space-x-2 px-4 py-2.5 bg-emerald-600 text-white font-medium rounded-xl hover:bg-emerald-700 transition"
            >
              <Plus className="w-4 h-4" />
              <span>New Order</span>
            </Link>
          )}
        </div>

        {/* Customer-wise sales summary for salesman */}
        {user.role === 'SALESMAN' && customerSalesSummary.length > 0 && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Customer-Wise Sales Summary
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {customerSalesSummary.map((c) => (
                <div key={c.customerName} className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="font-semibold text-slate-900 text-sm">{c.customerName}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    Orders: <span className="font-medium text-slate-700">{c.orderCount}</span> · Sales: <span className="font-bold text-emerald-600">₹{c.grandTotal.toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Interactive Orders List Client */}
        <OrdersListClient
          orders={orders.map((o) => ({
            id: o.id,
            orderNumber: o.orderNumber,
            customerName: o.customer.name,
            customerState: o.customer.state,
            salesmanName: (o as any).salesman?.name || 'Assigned Salesman',
            status: o.status,
            totalTaxable: Number(o.totalTaxable),
            totalGst: Number(o.totalGst),
            grandTotal: Number(o.grandTotal),
            rejectionReason: o.rejectionReason,
            createdAt: o.createdAt.toISOString(),
            invoice: o.invoice
              ? { id: o.invoice.id, invoiceNumber: o.invoice.invoiceNumber }
              : null,
            lines: o.lines.map((l) => ({
              id: l.id,
              packSizeId: l.packSizeId,
              sku: l.packSize.sku,
              quantity: Number(l.quantity),
              unitPrice: Number(l.unitPrice),
              lineTotal: Number(l.lineTotal),
            })),
          }))}
          stockStatusMap={stockStatusMap}
          userRole={user.role}
        />
      </div>
    </div>
  );
}

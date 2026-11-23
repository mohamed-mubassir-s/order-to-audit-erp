import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/currentUser';
import { prisma } from '@/server/db';
import { getBalance } from '@/server/services/ledgerService';
import DispatchClient from './DispatchClient';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default async function DispatchPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  // Fetch invoices ready for dispatch (status POSTED and no dispatchRecord)
  const pendingInvoices = await prisma.invoice.findMany({
    where: { status: 'POSTED', dispatchRecord: null },
    include: {
      customer: true,
      lines: { include: { packSize: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Check current stock for pending items
  const pendingWithStock = await Promise.all(
    pendingInvoices.map(async (inv) => {
      let canDispatch = true;
      const linesWithStock = await Promise.all(
        inv.lines.map(async (l) => {
          const currentStock = await getBalance(prisma, l.packSizeId, 'FINISHED');
          const hasShortage = currentStock.lt(l.quantity);
          if (hasShortage) canDispatch = false;
          return {
            packSizeId: l.packSizeId,
            sku: l.sku,
            quantity: Number(l.quantity),
            currentStock: currentStock.toNumber(),
            hasShortage,
          };
        })
      );

      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        buyerName: inv.buyerName,
        buyerState: inv.buyerState,
        grandTotal: Number(inv.grandTotal),
        invoiceDate: inv.invoiceDate.toISOString(),
        canDispatch,
        lines: linesWithStock,
      };
    })
  );

  // Recent Dispatches
  const recentDispatches = await prisma.dispatchRecord.findMany({
    take: 10,
    orderBy: { dispatchDate: 'desc' },
    include: {
      invoice: {
        include: { lines: true, customer: true },
      },
      user: { select: { name: true } },
    },
  });

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center space-x-3">
          <Link href="/dashboard" className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Finished Goods Dispatch Desk</h1>
            <p className="text-sm text-slate-500">
              Concurrency-locked physical dispatch releasing finished goods stock against posted GST invoices
            </p>
          </div>
        </div>

        <DispatchClient
          pendingInvoices={pendingWithStock}
          recentDispatches={recentDispatches.map((d) => ({
            id: d.id,
            invoiceNumber: d.invoice.invoiceNumber,
            buyerName: d.invoice.buyerName,
            dispatchDate: d.dispatchDate.toISOString(),
            dispatchedBy: d.user?.name || 'Admin',
            notes: d.notes,
            totalPackets: d.invoice.lines.reduce((acc, curr) => acc + Number(curr.quantity), 0),
          }))}
        />
      </div>
    </div>
  );
}

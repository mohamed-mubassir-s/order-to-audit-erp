import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/currentUser';
import { prisma } from '@/server/db';
import OrderEntryClient from './OrderEntryClient';

export default async function NewOrderPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  // Fetch assigned customers for salesman, or all customers for admin
  let customers;
  if (user.role === 'SALESMAN') {
    customers = await prisma.customer.findMany({
      where: { assignedSalesmanId: user.id, active: true },
      orderBy: { name: 'asc' },
      include: {
        orders: {
          where: { salesmanId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true },
        },
      },
    });

    // Sort recent customers first
    customers.sort((a, b) => {
      const aTime = a.orders[0]?.createdAt ? new Date(a.orders[0].createdAt).getTime() : 0;
      const bTime = b.orders[0]?.createdAt ? new Date(b.orders[0].createdAt).getTime() : 0;
      return bTime - aTime;
    });
  } else {
    customers = await prisma.customer.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
    });
  }

  const packSizes = await prisma.productPackSize.findMany({
    where: { active: true },
    include: { product: true },
    orderBy: { sku: 'asc' },
  });

  return (
    <div className="min-h-screen bg-slate-50 py-4 px-3 flex justify-center">
      <div className="w-full max-w-[420px] bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
        <OrderEntryClient
          customers={customers.map((c) => ({
            id: c.id,
            name: c.name,
            state: c.state,
            stateCode: c.stateCode,
            gstin: c.gstin,
          }))}
          packSizes={packSizes.map((p) => ({
            id: p.id,
            productName: p.product.name,
            sku: p.sku,
            packWeightGrams: Number(p.packWeightGrams),
            sellingPrice: Number(p.sellingPrice),
            gstRate: Number(p.gstRate),
          }))}
        />
      </div>
    </div>
  );
}

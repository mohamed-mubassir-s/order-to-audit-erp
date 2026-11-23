import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/currentUser';
import { logoutAction } from '@/app/actions/auth';
import { hasPermission, Permission } from '@/server/auth/permissions';
import { Role } from '@prisma/client';
import Link from 'next/link';

export interface DashboardNavItem {
  title: string;
  desc: string;
  href: string;
  permission: Permission;
  tag: string;
  isBuilt: boolean;
}

export const navItems: readonly DashboardNavItem[] = [
  {
    title: 'Order Entry',
    desc: 'Mobile order entry for assigned retail customers',
    href: '/orders/new',
    permission: 'order:create',
    tag: 'Sales',
    isBuilt: false, // Stage C
  },
  {
    title: 'My Orders',
    desc: 'View status and delivery tracking of your orders',
    href: '/orders',
    permission: 'order:read_own',
    tag: 'Sales',
    isBuilt: false, // Stage C
  },
  {
    title: 'Incoming Orders Desk',
    desc: 'Review order quantities, stock availability, approve/reject',
    href: '/orders',
    permission: 'order:verify_approve_reject',
    tag: 'Admin',
    isBuilt: false, // Stage C
  },
  {
    title: 'GST Tax Invoicing',
    desc: 'Raise gapless legal GST invoices and stream PDFs',
    href: '/invoices',
    permission: 'invoice:create',
    tag: 'Billing',
    isBuilt: false, // Stage C
  },
  {
    title: 'Invoices Register',
    desc: 'View issued invoices and customer billing records',
    href: '/invoices',
    permission: 'invoice:read',
    tag: 'Billing',
    isBuilt: false, // Stage C
  },
  {
    title: 'Dispatch Desk',
    desc: 'Concurrency-safe finished goods physical dispatch',
    href: '/dispatch',
    permission: 'dispatch:record',
    tag: 'Inventory',
    isBuilt: false, // Stage C
  },
  {
    title: 'Record Payment',
    desc: 'Customer receipts and outstanding settlement',
    href: '/payments',
    permission: 'payment:record',
    tag: 'Finance',
    isBuilt: false, // Stage C
  },
  {
    title: 'Start Production Run',
    desc: 'Stage 1: Issue raw materials against Murukku BOM v1',
    href: '/production/start-run',
    permission: 'production:start',
    tag: 'Factory Floor',
    isBuilt: true,
  },
  {
    title: 'Complete Production Run',
    desc: 'Stage 2: Post good packets, packaging consumed and scrap',
    href: '/production/complete-run',
    permission: 'production:complete',
    tag: 'Factory Floor',
    isBuilt: true,
  },
  {
    title: 'Production Floor Console',
    desc: 'Production runs overview, batch tracking and variance reports',
    href: '/production',
    permission: 'production:read',
    tag: 'Factory Floor',
    isBuilt: true,
  },
  {
    title: 'Raw Material Purchases',
    desc: 'Record supplier receipts with moving weighted average update',
    href: '/production/purchases',
    permission: 'purchase:record',
    tag: 'Procurement',
    isBuilt: true,
  },
  {
    title: 'Stock Balance View',
    desc: 'Real-time inventory balances derived from ledger SUM',
    href: '/production/stock-summary',
    permission: 'stock:read_balance',
    tag: 'Inventory',
    isBuilt: true,
  },
  {
    title: 'Stock Ledger (Audit Statement)',
    desc: 'Chronological append-only inventory movement history',
    href: '/production/stock-ledger',
    permission: 'stock:read_ledger',
    tag: 'Auditing',
    isBuilt: true,
  },
  {
    title: 'Auditor Reports & CSV Exports',
    desc: 'Sales register, GST summary, stock report and costing statements',
    href: '/reports',
    permission: 'reports:read_export',
    tag: 'Auditing',
    isBuilt: false, // Stage D
  },
];

export function getVisibleNavItems(role: Role): DashboardNavItem[] {
  // Only display cards whose pages are built and authorized for this role
  return navItems.filter((item) => item.isBuilt && hasPermission(role, item.permission));
}

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  // Filter items visible to the authenticated role
  const visibleNav = getVisibleNavItems(user.role);

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex justify-between items-center">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Demo Snacks Pvt Ltd</h1>
            <p className="text-xs text-slate-500">Order-to-Audit Management System</p>
          </div>
          <div className="flex items-center space-x-4">
            <div className="text-right">
              <span className="block text-sm font-semibold text-slate-800">{user.name}</span>
              <span className="inline-block px-2 py-0.5 text-xs font-medium rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                {user.role}
              </span>
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 cursor-pointer"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Main Role-Specific Workspace */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900">Role Workspace: {user.role}</h2>
          <p className="text-sm text-slate-600">
            Available workflows authorized for your security role.
          </p>
        </div>

        {visibleNav.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto">
            <div className="text-3xl mb-3">⏳</div>
            <h3 className="text-lg font-bold text-slate-800">Workflows in Development</h3>
            <p className="text-sm text-slate-600 mt-2">
              Workflows for the <span className="font-semibold">{user.role}</span> role (e.g. Salesman Order Entry & Tracking) are scheduled for Stage C.
            </p>
            <p className="text-xs text-slate-400 mt-3">Check back once the sales loop milestone is deployed.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleNav.map((item, idx) => (
              <div
                key={idx}
                className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
              >
                <div>
                  <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-600 mb-2">
                    {item.tag}
                  </span>
                  <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{item.desc}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100">
                  <Link
                    href={item.href}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center"
                  >
                    Open workflow &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

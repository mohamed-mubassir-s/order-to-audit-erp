import { Role } from '@prisma/client';
import { hasPermission, Permission } from '@/server/auth/permissions';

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
    isBuilt: true,
  },
  {
    title: 'My Orders',
    desc: 'View status and delivery tracking of your orders',
    href: '/orders',
    permission: 'order:read_own',
    tag: 'Sales',
    isBuilt: true,
  },
  {
    title: 'Incoming Orders Desk',
    desc: 'Review order quantities, stock availability, approve/reject',
    href: '/orders',
    permission: 'order:verify_approve_reject',
    tag: 'Admin',
    isBuilt: true,
  },
  {
    title: 'GST Tax Invoicing',
    desc: 'Raise gapless legal GST invoices and stream PDFs',
    href: '/invoices',
    permission: 'invoice:create',
    tag: 'Billing',
    isBuilt: true,
  },
  {
    title: 'Invoices Register',
    desc: 'View issued invoices and customer billing records',
    href: '/invoices',
    permission: 'invoice:read',
    tag: 'Billing',
    isBuilt: true,
  },
  {
    title: 'Dispatch Desk',
    desc: 'Concurrency-safe finished goods physical dispatch',
    href: '/dispatch',
    permission: 'dispatch:record',
    tag: 'Inventory',
    isBuilt: true,
  },
  {
    title: 'Record Payment',
    desc: 'Customer receipts and outstanding settlement',
    href: '/payments',
    permission: 'payment:record',
    tag: 'Finance',
    isBuilt: true,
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
    isBuilt: true,
  },
];

export function getVisibleNavItems(role: Role): DashboardNavItem[] {
  // Only display cards whose pages are built and authorized for this role
  return navItems.filter((item) => item.isBuilt && hasPermission(role, item.permission));
}

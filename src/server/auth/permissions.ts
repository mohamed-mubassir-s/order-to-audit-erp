import { Role } from '@prisma/client';

export type Permission =
  | 'order:create'
  | 'order:read_own'
  | 'order:read_all'
  | 'order:verify_approve_reject'
  | 'invoice:create'
  | 'invoice:read'
  | 'invoice:cancel'
  | 'dispatch:record'
  | 'payment:record'
  | 'payment:read'
  | 'production:start'
  | 'production:complete'
  | 'production:overhead'
  | 'production:read'
  | 'purchase:record'
  | 'purchase:read'
  | 'stock:read_balance'
  | 'stock:read_ledger'
  | 'stock:adjust'
  | 'master:read'
  | 'master:write'
  | 'reports:read_export'
  | 'dashboard:read';

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  SALESMAN: [
    'order:create',
    'order:read_own',
    'master:read',
  ],
  ADMIN: [
    'order:read_all',
    'order:verify_approve_reject',
    'invoice:create',
    'invoice:read',
    'invoice:cancel',
    'dispatch:record',
    'payment:record',
    'payment:read',
    'production:overhead',
    'production:read',
    'purchase:record',
    'purchase:read',
    'stock:read_balance',
    'stock:read_ledger',
    'stock:adjust',
    'master:read',
    'master:write',
    'reports:read_export',
    'dashboard:read',
  ],
  PRODUCTION_SUPERVISOR: [
    'production:start',
    'production:complete',
    'production:overhead',
    'production:read',
    'purchase:record',
    'purchase:read',
    'stock:read_balance',
    'stock:read_ledger',
    'master:read',
  ],
  ACCOUNTANT_AUDITOR: [
    'order:read_all',
    'invoice:read',
    'payment:read',
    'production:read',
    'purchase:read',
    'stock:read_balance',
    'stock:read_ledger',
    'master:read',
    'reports:read_export',
  ],
  OWNER: [
    'order:read_all',
    'invoice:read',
    'payment:read',
    'production:read',
    'purchase:read',
    'stock:read_balance',
    'stock:read_ledger',
    'master:read',
    'reports:read_export',
    'dashboard:read',
  ],
} as const;

export function hasPermission(role: Role, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  if (!permissions) return false;
  return permissions.includes(permission);
}

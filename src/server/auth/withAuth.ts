import { AuthenticatedUser } from './session';
import { Permission, hasPermission } from './permissions';

export class UnauthorizedError extends Error {
  constructor(message: string = 'Authentication required') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends Error {
  constructor(message: string = 'Insufficient permissions for this operation') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export type ObjectLevelResolver<TContext = unknown> = (
  user: AuthenticatedUser,
  context?: TContext
) => boolean | Promise<boolean>;

/**
 * Enforces role-based permissions and optional object-level authorization checks.
 * Throws ForbiddenError if permission or object resolver fails.
 */
export async function requirePermission<TContext = unknown>(
  user: AuthenticatedUser | null | undefined,
  permission: Permission,
  objectResolver?: ObjectLevelResolver<TContext>,
  context?: TContext
): Promise<AuthenticatedUser> {
  if (!user) {
    throw new UnauthorizedError();
  }

  if (!hasPermission(user.role, permission)) {
    throw new ForbiddenError(
      `Role '${user.role}' lacks required permission '${permission}'`
    );
  }

  if (objectResolver) {
    const isAllowed = await objectResolver(user, context);
    if (!isAllowed) {
      throw new ForbiddenError(
        `User ${user.id} (${user.role}) failed object-level permission check for '${permission}'`
      );
    }
  }

  return user;
}

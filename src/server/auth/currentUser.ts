import { cookies } from 'next/headers';
import { validateSession, SESSION_COOKIE_NAME, AuthenticatedUser } from './session';

/**
 * Next.js server helper: extracts the session cookie and resolves the AuthenticatedUser.
 * Strictly returns safe user without passwordHash.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return await validateSession(token);
  } catch {
    return null;
  }
}

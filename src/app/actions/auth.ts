'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loginUser } from '@/server/auth/loginService';
import { destroySession, SESSION_COOKIE_NAME } from '@/server/auth/session';

export async function loginAction(
  _prevState: { error?: string } | undefined,
  formData: FormData
): Promise<{ error?: string }> {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  if (!email || !password) {
    return { error: 'Email and password are required' };
  }

  try {
    const headerList = await headers();
    const forwardedFor = headerList.get('x-forwarded-for');
    const ipAddress = forwardedFor ? forwardedFor.split(',')[0].trim() : '127.0.0.1';
    const userAgent = headerList.get('user-agent') ?? 'unknown';

    const result = await loginUser({
      email,
      password,
      ipAddress,
      userAgent,
    });

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires: result.expiresAt,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Login failed';
    return { error: message };
  }

  redirect('/dashboard');
}

export async function logoutAction(): Promise<void> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (token) {
      await destroySession(token);
    }
    cookieStore.delete(SESSION_COOKIE_NAME);
  } catch {
    // Ignore error on logout
  }

  redirect('/login');
}

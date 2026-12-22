import { cookies } from 'next/headers';
import { getSessionCookieOptions, isAdminEnabled, verifySessionToken } from './admin-auth';

export class AdminAuthError extends Error {
  constructor() {
    super('Not authorized');
    this.name = 'AdminAuthError';
  }
}

/** True when the current request carries a valid admin session cookie. */
export async function hasAdminSession(): Promise<boolean> {
  if (!isAdminEnabled()) return false;
  const cookieStore = await cookies();
  const { name } = getSessionCookieOptions();
  return verifySessionToken(cookieStore.get(name)?.value ?? null);
}

/**
 * Guard for admin server actions. Server actions can be called directly with a
 * POST from anywhere, so every admin action must check the session itself
 * rather than relying on the page that renders it being protected.
 */
export async function assertAdminSession(): Promise<void> {
  if (!(await hasAdminSession())) {
    throw new AdminAuthError();
  }
}

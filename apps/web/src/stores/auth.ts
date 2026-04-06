import { atom, computed } from 'nanostores';
import type { User } from '@intellinvest/contracts';
import { api } from '../lib/api-client';
import { isSessionDead } from '../lib/auth-recovery';

export const $currentUser = atom<User | null>(null);
export const $isAuthenticated = computed($currentUser, (u) => u !== null);

/**
 * Set user after login/register. Token is now in httpOnly cookie — no localStorage.
 */
export function setAuth(user: User): void {
  $currentUser.set(user);
}

/**
 * Clear user state and tell server to delete auth cookies.
 */
export async function clearAuth(): Promise<void> {
  $currentUser.set(null);
  try {
    await api.auth.logout();
  } catch {
    // Best-effort — even if server call fails, local state is cleared
  }
}

/**
 * Restore session on page load by calling GET /me with the cookie.
 * If the cookie is expired/missing, the user simply stays logged out.
 */
export async function restoreAuth(): Promise<void> {
  if (typeof window === 'undefined') return;
  // Circuit breaker: don't call /me if session is known dead
  if (isSessionDead()) { $currentUser.set(null); return; }
  try {
    const { user } = await api.auth.me();
    $currentUser.set(user);
  } catch {
    $currentUser.set(null);
  }
}

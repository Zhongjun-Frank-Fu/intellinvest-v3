/**
 * Client-side auth guard. Call from protected pages to redirect unauthenticated users.
 * Usage in Astro page: <script>import { guardAuth } from '../lib/auth-guard'; guardAuth();</script>
 *
 * Integrates with auth-recovery circuit breaker — if session is already
 * known to be dead, skips the /identity/me call entirely.
 */

import { resolveAuthState } from './auth-state';
import { isSessionDead } from './auth-recovery';

const PUBLIC_PAGES = ['/login', '/register', '/onboarding', '/'];

export async function guardAuth(): Promise<void> {
  if (typeof window === 'undefined') return;

  // Circuit breaker: recovery is already in progress
  if (isSessionDead()) return;

  const path = window.location.pathname;

  // Skip guard on public pages
  if (PUBLIC_PAGES.some((p) => path === p || path === p + '/')) return;

  // Use the centralized, deduplicated auth resolver
  const user = await resolveAuthState();
  if (user) {
    // Authenticated — if somehow on login/register, redirect to dashboard
    if (path === '/login' || path === '/register') {
      window.location.replace('/dashboard');
    }
    return;
  }

  // Not authenticated — redirect to login (unless recovery already started)
  if (!isSessionDead()) {
    window.location.replace('/login');
  }
}

/**
 * Redirect authenticated users away from login/register pages.
 */
export async function guardGuest(): Promise<void> {
  if (typeof window === 'undefined') return;

  // Circuit breaker: don't call /me if session is known dead
  if (isSessionDead()) return;

  const user = await resolveAuthState();
  if (user) {
    window.location.replace('/dashboard');
  }
}

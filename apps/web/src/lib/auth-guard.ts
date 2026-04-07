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

  // Circuit breaker: recovery is already in progress — let it handle the redirect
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

  // resolveAuthState returned null — could be network error OR truly unauthenticated.
  // Only redirect if the circuit breaker explicitly tripped (= confirmed 401 after refresh).
  // If it's just a network timeout, don't redirect — let the session monitor retry later.
  if (isSessionDead()) {
    // Circuit breaker tripped during resolveAuthState → confirmed expired
    return; // Recovery handler will redirect
  }

  // No user returned but breaker is still closed → likely a network error on mobile.
  // Give it one more chance after a short delay before kicking to login.
  await new Promise((r) => setTimeout(r, 2000));
  const retryUser = await resolveAuthState();
  if (retryUser) return;

  // Still no user and breaker still closed → redirect to login
  if (!isSessionDead()) {
    window.location.replace('/login');
  }
}

/**
 * Redirect authenticated users away from login/register pages.
 * Does NOT check circuit breaker — login page must always be usable.
 */
export async function guardGuest(): Promise<void> {
  if (typeof window === 'undefined') return;

  // Skip if circuit breaker is open — user is on login page to re-authenticate.
  // Don't block them by trying to redirect to dashboard.
  if (isSessionDead()) return;

  const user = await resolveAuthState();
  if (user) {
    window.location.replace('/dashboard');
  }
}

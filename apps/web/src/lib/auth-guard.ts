/**
 * Client-side auth guard. Call from protected pages to redirect unauthenticated users.
 * Usage in Astro page: <script>import { guardAuth } from '../lib/auth-guard'; guardAuth();</script>
 *
 * Integrates with auth-recovery circuit breaker — if session is already
 * known to be dead, skips the /identity/me call entirely.
 */

import { resolveAuthState } from './auth-state';
import { isSessionDead } from './auth-recovery';
import { getApiBaseUrl } from './api-client';

const PUBLIC_PAGES = ['/login', '/register', '/onboarding', '/'];

export async function guardAuth(): Promise<void> {
  if (typeof window === 'undefined') return;

  // Circuit breaker: recovery is already in progress — let it handle the redirect
  if (isSessionDead()) return;

  const path = window.location.pathname.replace(/\/+$/, '') || '/';

  // Skip guard on public pages
  if (PUBLIC_PAGES.includes(path)) return;

  // Use the centralized, deduplicated auth resolver
  const user = await resolveAuthState();
  if (user) return;

  // resolveAuthState returned null — could be network error OR truly unauthenticated.
  // Only redirect if the circuit breaker explicitly tripped (= confirmed 401 after refresh).
  if (isSessionDead()) {
    // Recovery handler will redirect from non-login pages
    return;
  }

  // No user returned but breaker is still closed → likely a network error.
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
 * Uses a lightweight /me check that does NOT trigger the circuit breaker
 * on failure — the user is on the login page and must be able to log in.
 */
export async function guardGuest(): Promise<void> {
  if (typeof window === 'undefined') return;

  // If circuit breaker is open, user was redirected here to re-login. Don't interfere.
  if (isSessionDead()) return;

  // Lightweight check: just see if /me returns 200. Do NOT trigger
  // reportAuthFailure on 401 — that would start the redirect loop.
  try {
    const res = await fetch(`${getApiBaseUrl()}/v3/identity/me`, {
      credentials: 'include',
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.data?.user) {
        window.location.replace('/dashboard');
      }
    }
    // 401 or other error → user is not authenticated → stay on login page (correct)
  } catch {
    // Network error → stay on login page (safe default)
  }
}

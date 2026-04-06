/**
 * auth-state.ts — Runtime auth state detection.
 *
 * Replaces the hardcoded `IS_NEW_USER = true` in mock-data.ts.
 * Uses `GET /v3/identity/me` to determine if user is new (onboarding pending)
 * or returning (onboarding in_progress/completed).
 *
 * For Astro pages (SSR/SSG): use the exported `IS_NEW_USER` which starts as
 * `true` and gets resolved client-side by `resolveAuthState()`.
 *
 * For React islands: call `api.identity.me()` directly or use the `useAuthState()` hook.
 */

import { getApiBaseUrl } from './api-client';
import { isSessionDead, reportAuthFailure, reportRateLimit } from './auth-recovery';

export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  status: string;
  onboarding_status: 'pending' | 'in_progress' | 'completed';
}

/**
 * Default value — assumes new user until proven otherwise.
 * Astro pages can import this for initial SSG render.
 * It will be overridden client-side by resolveAuthState().
 */
export let IS_NEW_USER = true;

/** Cached auth user to avoid repeated API calls within a session */
let _cachedUser: AuthUser | null = null;
let _resolving: Promise<AuthUser | null> | null = null;

/**
 * Fetch the current user from the API and update IS_NEW_USER.
 * Returns null if not authenticated (401) or API unavailable.
 * Result is cached for the page lifecycle.
 */
export async function resolveAuthState(): Promise<AuthUser | null> {
  // Circuit breaker: don't attempt if session is unrecoverable
  if (isSessionDead()) return null;

  if (_cachedUser) return _cachedUser;
  if (_resolving) return _resolving;

  _resolving = (async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/v3/identity/me`, {
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });

      // Rate limited — trip circuit breaker
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') ?? '60', 10) * 1000;
        reportRateLimit(retryAfter);
        return null;
      }

      // Auth failure — try refresh, then report if unrecoverable
      if (res.status === 401) {
        try {
          const refreshRes = await fetch(`${getApiBaseUrl()}/v3/identity/refresh`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
          });
          if (refreshRes.ok) {
            // Retry /me after successful refresh
            const retryRes = await fetch(`${getApiBaseUrl()}/v3/identity/me`, {
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
            });
            if (retryRes.ok) {
              const retryJson = await retryRes.json();
              const user = retryJson.data?.user as AuthUser | undefined;
              if (user) {
                _cachedUser = user;
                IS_NEW_USER = user.onboarding_status === 'pending';
                return user;
              }
            }
          }
        } catch {
          // Refresh network error — fall through
        }
        // Refresh failed or retry failed — session is dead
        reportAuthFailure();
        return null;
      }

      if (!res.ok) return null;

      const json = await res.json();
      const user = json.data?.user as AuthUser | undefined;
      if (user) {
        _cachedUser = user;
        // A user is "new" if onboarding is still pending
        IS_NEW_USER = user.onboarding_status === 'pending';
        return user;
      }
      return null;
    } catch {
      return null;
    } finally {
      _resolving = null;
    }
  })();

  return _resolving;
}

/**
 * Check if user is authenticated (has valid session cookie).
 * Lighter than resolveAuthState() — just checks if /me returns 200.
 */
export async function isAuthenticated(): Promise<boolean> {
  const user = await resolveAuthState();
  return user !== null;
}

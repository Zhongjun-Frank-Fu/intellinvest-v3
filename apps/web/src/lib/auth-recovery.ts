/**
 * auth-recovery.ts — Centralized auth circuit breaker.
 *
 * Prevents stale JWT cookies from causing request floods that overwhelm
 * the browser connection pool and API rate limiter.
 *
 * Three states:
 *   CLOSED      — Normal operation, all systems proceed
 *   OPEN        — Session is dead, recovery in progress (logout + redirect)
 *   RATE_LIMITED — Got 429, all systems back off
 *
 * Integration points:
 *   - api-client.ts  → checks before every request, reports 401/429
 *   - auth-state.ts  → checks before /identity/me
 *   - auth-guard.ts  → checks before guard fetch
 *   - session-monitor.ts → checks before heartbeat
 *   - stores/auth.ts → checks before restoreAuth
 */

import { getApiBaseUrl } from './api-client';

// ─── Types ─────────────────────────────────────────────────────

export type RecoveryState = 'closed' | 'open' | 'rate-limited';

// ─── Module State ──────────────────────────────────────────────

let _state: RecoveryState = 'closed';
let _recovering: Promise<void> | null = null;
let _rateLimitTimer: ReturnType<typeof setTimeout> | null = null;

// ─── Public API ────────────────────────────────────────────────

/** Current circuit breaker state. */
export function getRecoveryState(): RecoveryState {
  return _state;
}

/**
 * True if the session is unrecoverable or rate-limited.
 * All auth-related fetches should check this before making requests.
 */
export function isSessionDead(): boolean {
  return _state !== 'closed';
}

/**
 * Report an unrecoverable auth failure (401 after refresh fails).
 * Triggers the recovery sequence: logout → clear cookies → redirect.
 * Safe to call multiple times — the recovery runs exactly once.
 */
export function reportAuthFailure(): void {
  if (_state === 'open') return; // Already recovering
  _state = 'open';

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auth:recovery-started'));
  }

  // Start recovery (deduplicated)
  if (!_recovering) {
    _recovering = executeRecovery();
  }
}

/**
 * Report a 429 rate limit response.
 * All systems stop making requests until the backoff expires.
 *
 * @param retryAfterMs — Backoff duration in ms (default: 60s)
 */
export function reportRateLimit(retryAfterMs = 60_000): void {
  if (_state === 'open') return; // Auth recovery takes priority
  _state = 'rate-limited';

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('auth:rate-limited', {
        detail: { retryAfterMs },
      }),
    );
  }

  // Clear any existing timer
  if (_rateLimitTimer) clearTimeout(_rateLimitTimer);

  // Transition back to closed after backoff
  _rateLimitTimer = setTimeout(() => {
    if (_state === 'rate-limited') {
      _state = 'closed';
      _rateLimitTimer = null;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('auth:rate-limit-cleared'));
      }
    }
  }, retryAfterMs);
}

// ─── Recovery Sequence ─────────────────────────────────────────

/**
 * The nuclear option: call POST /identity/logout to clear HttpOnly
 * cookies, then redirect to login. Runs exactly once.
 */
async function executeRecovery(): Promise<void> {
  if (typeof window === 'undefined') return;

  const path = window.location.pathname.replace(/\/+$/, '') || '/';

  // Already on login/register — don't redirect (prevents infinite loop).
  // Just set state to open so UI knows session is dead.
  if (path === '/login' || path === '/register') {
    return;
  }

  const base = getApiBaseUrl();

  // Best-effort logout to clear HttpOnly cookies server-side
  try {
    await fetch(`${base}/v3/identity/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Logout failed (API down, network error) — still redirect.
    // The stale cookie won't work anyway.
  }

  // Build redirect param — use only the pathname, never include /login itself
  // to prevent nested redirect encoding loops.
  const safePath = path.startsWith('/login') ? '/dashboard' : path;
  const redirect = encodeURIComponent(safePath);
  window.location.replace(`/login?expired=true&redirect=${redirect}`);
}

// ─── Reset ────────────────────────────────────────────────────

/**
 * Reset the circuit breaker to CLOSED state.
 * Called after a successful login to ensure the breaker doesn't
 * block subsequent auth checks (fixes mobile re-login loop).
 * Also used by tests and HMR.
 */
export function resetRecovery(): void {
  _state = 'closed';
  _recovering = null;
  if (_rateLimitTimer) {
    clearTimeout(_rateLimitTimer);
    _rateLimitTimer = null;
  }
}

/** @internal — Alias for backward compat in tests. */
export const _resetRecovery = resetRecovery;

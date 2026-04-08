/**
 * session-monitor.ts — Proactive session health monitor.
 *
 * Periodically checks session validity via heartbeat API calls.
 * Provides three levels of session state awareness:
 *
 * 1. HEALTHY  — Access token valid, or successfully refreshed
 * 2. WARNING  — Access token expired, refresh succeeded but nearing refresh limit
 * 3. EXPIRED  — Both tokens expired / revoked → redirect to login
 *
 * Features:
 * - Heartbeat every N minutes (configurable, default 4 min — well within 15 min access TTL)
 * - Tab visibility aware — pauses when tab is hidden, checks immediately on refocus
 * - Warns user before session expires (when refresh starts failing)
 * - Auto-redirects to /login after session fully expires
 * - Debounces rapid checks (e.g., multiple tabs refocusing)
 * - Dispatches CustomEvents for UI integration
 *
 * Usage:
 *   import { SessionMonitor } from './session-monitor';
 *   const monitor = new SessionMonitor();
 *   monitor.start();
 *   // ... later:
 *   monitor.stop();
 */

import { getApiBaseUrl } from './api-client';
import { isSessionDead, reportAuthFailure, reportRateLimit } from './auth-recovery';

// ─── Types ────────────────────────────────────────────────────

export type SessionState = 'healthy' | 'warning' | 'expired';

export interface SessionMonitorOptions {
  /** Heartbeat interval in ms (default: 4 minutes) */
  heartbeatMs?: number;
  /** How long before auto-redirect after expiry toast (default: 3 seconds) */
  redirectDelayMs?: number;
  /** Max consecutive failures before declaring expired (default: 2) */
  maxFailures?: number;
  /** Minimum ms between checks to prevent rapid-fire (default: 10 seconds) */
  debounceMs?: number;
}

// ─── Custom Events ────────────────────────────────────────────

declare global {
  interface WindowEventMap {
    'session:state-change': CustomEvent<{ state: SessionState; previous: SessionState }>;
    'session:warning': CustomEvent<{ message: string }>;
    'session:expired': CustomEvent<{ redirectIn: number }>;
  }
}

// ─── Constants ────────────────────────────────────────────────

const DEFAULT_HEARTBEAT_MS = 15 * 60 * 1000;   // 15 minutes (well within 1h access token TTL)
const DEFAULT_REDIRECT_DELAY_MS = 3000;          // 3 seconds
const DEFAULT_MAX_FAILURES = 2;
const DEFAULT_DEBOUNCE_MS = 10 * 1000;           // 10 seconds

// ─── SessionMonitor class ─────────────────────────────────────

export class SessionMonitor {
  private state: SessionState = 'healthy';
  private consecutiveFailures = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private redirectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCheckAt = 0;
  private running = false;

  private readonly heartbeatMs: number;
  private readonly redirectDelayMs: number;
  private readonly maxFailures: number;
  private readonly debounceMs: number;

  constructor(options: SessionMonitorOptions = {}) {
    this.heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
    this.redirectDelayMs = options.redirectDelayMs ?? DEFAULT_REDIRECT_DELAY_MS;
    this.maxFailures = options.maxFailures ?? DEFAULT_MAX_FAILURES;
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  }

  // ─── Lifecycle ───────────────────────────────────────────

  start(): void {
    if (this.running || typeof window === 'undefined') return;
    this.running = true;

    // Bind event handlers
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    this._onOnline = this._onOnline.bind(this);
    this._onFetchError = this._onFetchError.bind(this);

    // Listen for tab visibility changes
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    // Listen for network reconnection
    window.addEventListener('online', this._onOnline);
    // Listen for 401s from api-client
    window.addEventListener('session:fetch-unauthorized', this._onFetchError as EventListener);

    // Start periodic heartbeat
    this.heartbeatTimer = setInterval(() => this.check(), this.heartbeatMs);

    // Initial check after a short delay (let page load complete)
    setTimeout(() => this.check(), 2000);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.redirectTimer) {
      clearTimeout(this.redirectTimer);
      this.redirectTimer = null;
    }

    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    window.removeEventListener('online', this._onOnline);
    window.removeEventListener('session:fetch-unauthorized', this._onFetchError as EventListener);
  }

  // ─── Core check ──────────────────────────────────────────

  async check(): Promise<SessionState> {
    // Circuit breaker: don't make requests if session is already dead
    if (isSessionDead()) {
      return this.state;
    }

    // Debounce rapid checks
    const now = Date.now();
    if (now - this.lastCheckAt < this.debounceMs) {
      return this.state;
    }
    this.lastCheckAt = now;

    // Skip check on public pages
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    const publicPaths = ['/', '/login', '/register', '/forgot-password', '/reset-password'];
    if (publicPaths.includes(path) || path.startsWith('/demov1.1-')) {
      return this.state;
    }

    try {
      const base = getApiBaseUrl();
      // Use longer timeout on mobile to avoid false negatives on slow networks
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const timeout = isMobile ? 15_000 : 5_000;
      const res = await fetch(`${base}/v3/identity/me`, {
        credentials: 'include',
        signal: AbortSignal.timeout(timeout),
      });

      if (res.ok) {
        // Session is healthy
        this.consecutiveFailures = 0;
        this.setState('healthy');
        return this.state;
      }

      // Rate limited — trip circuit breaker, stop all requests
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') ?? '60', 10) * 1000;
        reportRateLimit(retryAfter);
        return this.state;
      }

      if (res.status === 401) {
        // Access token expired — try refresh
        const refreshed = await this.tryRefresh();
        if (refreshed) {
          // Refresh succeeded — reset, but note we had an expiry
          this.consecutiveFailures = 0;
          this.setState('healthy');
          return this.state;
        }

        // Refresh failed — delegate to auth-recovery circuit breaker
        reportAuthFailure();
        return this.state;
      }
    } catch {
      // Network error — don't count as auth failure, just skip
      // Could be a transient network issue
    }

    return this.state;
  }

  // ─── Token refresh ───────────────────────────────────────

  private async tryRefresh(): Promise<boolean> {
    try {
      const base = getApiBaseUrl();
      const res = await fetch(`${base}/v3/identity/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // ─── State transitions ──────────────────────────────────

  private setState(newState: SessionState): void {
    if (this.state === newState) return;
    const previous = this.state;
    this.state = newState;

    // Dispatch state change event
    window.dispatchEvent(
      new CustomEvent('session:state-change', {
        detail: { state: newState, previous },
      }),
    );

    // Handle state-specific actions
    switch (newState) {
      case 'warning':
        this.onWarning();
        break;
      case 'expired':
        this.onExpired();
        break;
      case 'healthy':
        // Cancel any pending redirect if session recovered
        if (this.redirectTimer) {
          clearTimeout(this.redirectTimer);
          this.redirectTimer = null;
        }
        break;
    }
  }

  private onWarning(): void {
    const t = (window as any).__t__;
    const message = t?.('session.expiring_soon') || '会话即将过期，请保存工作';

    window.dispatchEvent(
      new CustomEvent('session:warning', { detail: { message } }),
    );

    // Show toast if available
    window.showToast?.(message, 'warning');
  }

  private onExpired(): void {
    const t = (window as any).__t__;
    const message = t?.('session.expired') || '会话已过期，正在返回登录页...';

    window.dispatchEvent(
      new CustomEvent('session:expired', {
        detail: { redirectIn: this.redirectDelayMs },
      }),
    );

    // Show toast
    window.showToast?.(message, 'error');

    // Stop heartbeat — no more checks needed
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    // Redirect after delay
    this.redirectTimer = setTimeout(() => {
      const redirect = encodeURIComponent(
        window.location.pathname + window.location.search,
      );
      window.location.replace(`/login?expired=true&redirect=${redirect}`);
    }, this.redirectDelayMs);
  }

  // ─── Event handlers ─────────────────────────────────────

  private _onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      // Tab became visible — check session immediately
      // (user might have been away for a long time)
      this.lastCheckAt = 0; // Reset debounce to allow immediate check
      this.check();
    }
  }

  private _onOnline(): void {
    // Network came back — verify session
    this.lastCheckAt = 0;
    this.check();
  }

  private _onFetchError(): void {
    // api-client reported a 401 that couldn't be refreshed.
    // Auth-recovery circuit breaker handles the terminal case;
    // we just update our local state for UI feedback.
    if (isSessionDead()) return;
    this.consecutiveFailures++;
    if (this.consecutiveFailures >= this.maxFailures) {
      this.setState('expired');
    } else {
      this.setState('warning');
    }
  }

  // ─── Public getters ─────────────────────────────────────

  getState(): SessionState {
    return this.state;
  }

  isHealthy(): boolean {
    return this.state === 'healthy';
  }
}

// ─── Singleton instance ───────────────────────────────────────

let _instance: SessionMonitor | null = null;

/**
 * Get or create the global SessionMonitor instance.
 * Call `getSessionMonitor().start()` from ProdLayout.
 */
export function getSessionMonitor(options?: SessionMonitorOptions): SessionMonitor {
  if (!_instance) {
    _instance = new SessionMonitor(options);
  }
  return _instance;
}

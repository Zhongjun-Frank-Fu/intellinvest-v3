/**
 * Circuit Breaker for L3 external API adapters.
 *
 * States:
 *   CLOSED  → Normal operation. Failures increment counter.
 *   OPEN    → Fail-fast. No requests allowed until reset timeout expires.
 *   HALF_OPEN → Probe mode. Limited requests allowed; success closes, failure re-opens.
 *
 * Each adapter name gets its own CircuitBreaker instance, managed by
 * the CircuitBreakerRegistry in MarketAdapterManager.
 */

import {
  CIRCUIT_BREAKER_FAILURE_THRESHOLD,
  CIRCUIT_BREAKER_RESET_TIMEOUT_MS,
  CIRCUIT_BREAKER_HALF_OPEN_SUCCESS,
} from '@intellinvest/config';

export type CircuitState = 'closed' | 'open' | 'half_open';

export interface CircuitBreakerMetrics {
  state: CircuitState;
  failureCount: number;
  successCount: number;
  lastFailureTime: number;
  lastSuccessTime: number;
}

export interface CircuitBreakerOptions {
  /** Consecutive failures before circuit opens (default: 5). */
  failureThreshold?: number;
  /** Ms the circuit stays open before half-open probe (default: 60 000). */
  resetTimeoutMs?: number;
  /** Successful probes in half-open to close circuit (default: 2). */
  halfOpenSuccessThreshold?: number;
  /** Injectable clock for testing (default: Date.now). */
  now?: () => number;
}

export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime = 0;
  private lastSuccessTime = 0;

  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly halfOpenSuccessThreshold: number;
  private readonly now: () => number;

  constructor(opts: CircuitBreakerOptions = {}) {
    this.failureThreshold = opts.failureThreshold ?? CIRCUIT_BREAKER_FAILURE_THRESHOLD;
    this.resetTimeoutMs = opts.resetTimeoutMs ?? CIRCUIT_BREAKER_RESET_TIMEOUT_MS;
    this.halfOpenSuccessThreshold = opts.halfOpenSuccessThreshold ?? CIRCUIT_BREAKER_HALF_OPEN_SUCCESS;
    this.now = opts.now ?? Date.now;
  }

  /** Can a request attempt go through? Transitions OPEN → HALF_OPEN if timeout expired. */
  canAttempt(): boolean {
    if (this.state === 'closed') return true;

    if (this.state === 'open') {
      if (this.now() - this.lastFailureTime >= this.resetTimeoutMs) {
        this.state = 'half_open';
        this.successCount = 0;
        return true;
      }
      return false; // fail-fast
    }

    // half_open — allow probe requests
    return true;
  }

  /** Record a successful request. May transition HALF_OPEN → CLOSED. */
  onSuccess(): void {
    this.lastSuccessTime = this.now();

    if (this.state === 'half_open') {
      this.successCount++;
      if (this.successCount >= this.halfOpenSuccessThreshold) {
        this.state = 'closed';
        this.failureCount = 0;
        this.successCount = 0;
      }
    } else {
      // CLOSED — reset failure streak
      this.failureCount = 0;
    }
  }

  /** Record a failed request. May transition CLOSED → OPEN or HALF_OPEN → OPEN. */
  onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = this.now();

    if (this.state === 'half_open') {
      // Any failure in half-open immediately re-opens
      this.state = 'open';
      this.successCount = 0;
    } else if (this.state === 'closed' && this.failureCount >= this.failureThreshold) {
      this.state = 'open';
    }
  }

  /** Force-reset to closed state (e.g., after a successful health check). */
  reset(): void {
    this.state = 'closed';
    this.failureCount = 0;
    this.successCount = 0;
  }

  getState(): CircuitState {
    // Check if OPEN should transition to HALF_OPEN (lazy evaluation)
    if (this.state === 'open' && this.now() - this.lastFailureTime >= this.resetTimeoutMs) {
      this.state = 'half_open';
      this.successCount = 0;
    }
    return this.state;
  }

  getMetrics(): CircuitBreakerMetrics {
    return {
      state: this.getState(),
      failureCount: this.failureCount,
      successCount: this.successCount,
      lastFailureTime: this.lastFailureTime,
      lastSuccessTime: this.lastSuccessTime,
    };
  }
}

/**
 * Registry that manages one CircuitBreaker per adapter name.
 * Used by MarketAdapterManager to share breaker state across operations.
 */
export class CircuitBreakerRegistry {
  private breakers = new Map<string, CircuitBreaker>();
  private readonly opts: CircuitBreakerOptions;

  constructor(opts: CircuitBreakerOptions = {}) {
    this.opts = opts;
  }

  /** Get or create breaker for an adapter. */
  get(adapterName: string): CircuitBreaker {
    let breaker = this.breakers.get(adapterName);
    if (!breaker) {
      breaker = new CircuitBreaker(this.opts);
      this.breakers.set(adapterName, breaker);
    }
    return breaker;
  }

  /** Reset a specific adapter's breaker (e.g., after health check passes). */
  reset(adapterName: string): void {
    this.breakers.get(adapterName)?.reset();
  }

  /** Get metrics for all registered breakers. */
  getAllMetrics(): Map<string, CircuitBreakerMetrics> {
    const result = new Map<string, CircuitBreakerMetrics>();
    for (const [name, breaker] of this.breakers) {
      result.set(name, breaker.getMetrics());
    }
    return result;
  }
}

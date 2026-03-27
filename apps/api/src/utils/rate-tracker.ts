/** Per-provider API call rate tracker — prevents accidental rate limit violations. */

interface ProviderWindow {
  count: number;
  windowStart: number;
}

/** Default rate limits per provider (free tier). */
export const PROVIDER_LIMITS: Record<string, { maxPerWindow: number; windowMs: number }> = {
  finnhub:       { maxPerWindow: 55, windowMs: 60_000 },     // 60/min, leave 5 buffer
  twelve_data:   { maxPerWindow: 750, windowMs: 86_400_000 }, // 800/day, leave 50 buffer
  alpha_vantage: { maxPerWindow: 22, windowMs: 86_400_000 },  // 25/day, leave 3 buffer
  marketaux:     { maxPerWindow: 90, windowMs: 86_400_000 },  // 100/day, leave 10 buffer
  newsdata:      { maxPerWindow: 180, windowMs: 86_400_000 }, // 200/day, leave 20 buffer
  massive:       { maxPerWindow: 4, windowMs: 60_000 },       // 5/min, leave 1 buffer
  fmp:           { maxPerWindow: 280, windowMs: 86_400_000 }, // 300/day on free tier
  stocktwits:    { maxPerWindow: 180, windowMs: 3_600_000 },  // ~200/hour estimated
};

export class RateTracker {
  private windows = new Map<string, ProviderWindow>();

  /** Check if we can make a call to this provider without exceeding limits. */
  canCall(provider: string): boolean {
    const limit = PROVIDER_LIMITS[provider];
    if (!limit) return true; // unknown provider = no limit

    const window = this.getWindow(provider, limit.windowMs);
    return window.count < limit.maxPerWindow;
  }

  /** Record a call to this provider. */
  recordCall(provider: string): void {
    const limit = PROVIDER_LIMITS[provider];
    if (!limit) return;

    const window = this.getWindow(provider, limit.windowMs);
    window.count++;
    this.windows.set(provider, window);
  }

  /** Get current usage for a provider. */
  getUsage(provider: string): { count: number; remaining: number; windowMs: number } {
    const limit = PROVIDER_LIMITS[provider];
    if (!limit) return { count: 0, remaining: Infinity, windowMs: 0 };

    const window = this.getWindow(provider, limit.windowMs);
    return {
      count: window.count,
      remaining: Math.max(0, limit.maxPerWindow - window.count),
      windowMs: limit.windowMs,
    };
  }

  /** Get all provider usage stats. */
  getAllUsage(): Record<string, { count: number; remaining: number }> {
    const result: Record<string, { count: number; remaining: number }> = {};
    for (const [provider, limit] of Object.entries(PROVIDER_LIMITS)) {
      const usage = this.getUsage(provider);
      result[provider] = { count: usage.count, remaining: usage.remaining };
    }
    return result;
  }

  private getWindow(provider: string, windowMs: number): ProviderWindow {
    const now = Date.now();
    const existing = this.windows.get(provider);

    // Reset if window expired
    if (!existing || now - existing.windowStart > windowMs) {
      const fresh = { count: 0, windowStart: now };
      this.windows.set(provider, fresh);
      return fresh;
    }

    return existing;
  }
}

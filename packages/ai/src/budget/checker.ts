import type { TokenTracker } from './tracker.js';

export interface BudgetLimits {
  daily_tokens: number;
  monthly_tokens: number;
  /** Per-use_case daily limits. Keys are use_case strings (e.g. 'chat.respond'). */
  use_case_daily?: Record<string, number>;
}

const DEFAULT_LIMITS: BudgetLimits = {
  daily_tokens: 100_000,
  monthly_tokens: 2_000_000,
  use_case_daily: {
    'chat.respond': 5_000_000,   // Raised for eval + v0.13 testing — primary user-facing use case
    'chat.detect_emotion': 100_000, // Renamed from chat.emotion
    'chat.emotion': 100_000,     // Legacy alias
    'strategy.generate': 50_000, // Raised from 20K
    'strategy.setup': 50_000,
    'tactic.generate': 30_000,
    'task.generate': 30_000,
    'report.generate': 50_000,
    'goal.setup': 30_000,
    'goal.advise': 30_000,
    'market.interpret': 30_000,
    'risk.evaluate': 30_000,
    'memory.extract': 20_000,
    'chat.intent_confirm': 30_000,   // ~155 tok/call × ~200 calls/day
  },
};

export class BudgetChecker {
  private limits: BudgetLimits;

  constructor(
    private tracker: TokenTracker,
    limits?: Partial<BudgetLimits>,
  ) {
    this.limits = {
      ...DEFAULT_LIMITS,
      ...limits,
      use_case_daily: { ...DEFAULT_LIMITS.use_case_daily, ...limits?.use_case_daily },
    };
  }

  async check(estimatedTokens: number, useCase?: string): Promise<BudgetCheckResult> {
    const today = new Date().toISOString().slice(0, 10);
    const yearMonth = today.slice(0, 7);

    const [dailyUsage, monthlyUsage] = await Promise.all([
      this.tracker.getDailyUsage(today),
      this.tracker.getMonthlyUsage(yearMonth),
    ]);

    if (dailyUsage + estimatedTokens > this.limits.daily_tokens) {
      return {
        allowed: false,
        reason: 'daily_limit_exceeded',
        current_daily: dailyUsage,
        limit_daily: this.limits.daily_tokens,
        current_monthly: monthlyUsage,
        limit_monthly: this.limits.monthly_tokens,
      };
    }

    if (monthlyUsage + estimatedTokens > this.limits.monthly_tokens) {
      return {
        allowed: false,
        reason: 'monthly_limit_exceeded',
        current_daily: dailyUsage,
        limit_daily: this.limits.daily_tokens,
        current_monthly: monthlyUsage,
        limit_monthly: this.limits.monthly_tokens,
      };
    }

    // Per-use_case daily check (AI-9)
    if (useCase && this.limits.use_case_daily?.[useCase]) {
      const ucLimit = this.limits.use_case_daily[useCase]!;
      const ucUsage = await this.tracker.getDailyUsageByUseCase(today, useCase);
      if (ucUsage + estimatedTokens > ucLimit) {
        return {
          allowed: false,
          reason: 'use_case_daily_limit_exceeded',
          current_daily: dailyUsage,
          limit_daily: this.limits.daily_tokens,
          current_monthly: monthlyUsage,
          limit_monthly: this.limits.monthly_tokens,
          use_case: useCase,
          use_case_daily_usage: ucUsage,
          use_case_daily_limit: ucLimit,
        };
      }
    }

    return {
      allowed: true,
      reason: null,
      current_daily: dailyUsage,
      limit_daily: this.limits.daily_tokens,
      current_monthly: monthlyUsage,
      limit_monthly: this.limits.monthly_tokens,
    };
  }
}

export interface BudgetCheckResult {
  allowed: boolean;
  reason: 'daily_limit_exceeded' | 'monthly_limit_exceeded' | 'use_case_daily_limit_exceeded' | null;
  current_daily: number;
  limit_daily: number;
  current_monthly: number;
  limit_monthly: number;
  use_case?: string;
  use_case_daily_usage?: number;
  use_case_daily_limit?: number;
}

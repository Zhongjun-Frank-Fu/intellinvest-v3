/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 策略生成 AI 输入 — use_case: strategy.generate
 */
export interface StrategyGenerateRequest {
  /**
   * 用户投资目标
   */
  goal: {
    title: string;
    description?: string | null;
    target_amount?: string | null;
    target_date?: string | null;
    priority: number;
  };
  /**
   * 用户投资偏好
   */
  profile: {
    risk_tolerance: "low" | "moderate" | "high" | "aggressive";
    investment_horizon: "short" | "medium" | "long";
    monthly_budget: string;
    experience_level: "beginner" | "intermediate" | "advanced";
    preferred_assets?: string[];
  };
  /**
   * 当前市场快照
   */
  market: {
    trend_bias: "bullish" | "neutral" | "bearish";
    volatility_regime: "low" | "normal" | "high" | "extreme";
    indices?: {
      [k: string]: unknown | undefined;
    };
    key_drivers?: string[];
  };
  /**
   * 当前持仓
   */
  holdings?: {
    symbol: string;
    asset_type: string;
    quantity: string;
    cost_basis: string;
    market_value?: string | null;
  }[];
}

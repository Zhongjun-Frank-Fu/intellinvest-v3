/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 战术生成 AI 输入 — use_case: tactic.generate
 */
export interface TacticGenerateRequest {
  /**
   * 当前策略版本
   */
  strategy_version: {
    methodology: string;
    asset_allocation: {
      [k: string]: unknown | undefined;
    };
    risk_parameters: {
      [k: string]: unknown | undefined;
    };
    constraints?: {
      [k: string]: unknown | undefined;
    } | null;
  };
  /**
   * 最新市场快照
   */
  market: {
    trend_bias: "bullish" | "neutral" | "bearish";
    volatility_regime: "low" | "normal" | "high" | "extreme";
    indices?: {
      [k: string]: unknown | undefined;
    };
    key_drivers?: string[];
  };
}

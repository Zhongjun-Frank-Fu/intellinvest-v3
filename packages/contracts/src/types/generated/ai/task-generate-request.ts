/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 任务生成 AI 输入 — use_case: task.generate
 */
export interface TaskGenerateRequest {
  /**
   * 父战术
   */
  tactic: {
    title: string;
    description: string;
    action_type: string;
    target_asset?: string | null;
    frequency: string;
    parameters?: {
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
  };
  /**
   * 当前持仓
   */
  holdings?: {
    symbol: string;
    asset_type?: string;
    quantity: string;
    cost_basis?: string;
  }[];
}

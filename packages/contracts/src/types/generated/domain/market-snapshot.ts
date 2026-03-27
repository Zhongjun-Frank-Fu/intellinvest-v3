/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 市场快照 — Market Intelligence Module canonical owner
 */
export interface MarketSnapshot {
  id: string;
  snapshot_date: string;
  snapshot_time: string;
  /**
   * 主要指数数据
   */
  indices: {
    [k: string]: unknown | undefined;
  };
  trend_bias: "bullish" | "neutral" | "bearish";
  volatility_regime: "low" | "normal" | "high" | "extreme";
  key_drivers?: string[];
  /**
   * 数据源标识
   */
  source: string;
  created_at: string;
}

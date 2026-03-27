/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 市场解读 AI 输出 — use_case: market.interpret
 */
export interface MarketInterpretResponse {
  trend_bias: "bullish" | "neutral" | "bearish";
  volatility_regime: "low" | "normal" | "high" | "extreme";
  /**
   * 关键驱动因素
   */
  key_drivers: string[];
  sentiment_regime: "fear" | "neutral" | "greed";
  fear_greed_index: number;
  confidence: number;
  /**
   * 市场概况文字描述
   */
  market_summary: string;
  /**
   * 值得关注的事件
   */
  notable_events?: string[];
  /**
   * 风险预警
   */
  risk_alerts?: string[];
}

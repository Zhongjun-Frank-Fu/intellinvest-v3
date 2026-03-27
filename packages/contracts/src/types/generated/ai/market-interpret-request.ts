/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 市场解读 AI 输入 — use_case: market.interpret
 */
export interface MarketInterpretRequest {
  /**
   * 原始市场数据
   */
  raw_market_data: {
    indices: {
      [k: string]: unknown | undefined;
    };
    sector_performance?: {
      [k: string]: unknown | undefined;
    } | null;
    vix?: number | null;
    treasury_yields?: {
      [k: string]: unknown | undefined;
    } | null;
    [k: string]: unknown | undefined;
  };
  /**
   * 近期新闻列表
   */
  news_items?: {
    title: string;
    summary?: string | null;
    source_name: string;
    published_at: string;
    symbols?: string[];
  }[];
  /**
   * 前一次市场快照（对比用）
   */
  previous_snapshot?: {
    [k: string]: unknown | undefined;
  } | null;
}

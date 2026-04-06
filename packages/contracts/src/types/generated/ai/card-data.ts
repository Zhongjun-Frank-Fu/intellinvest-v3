/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * Chat AI 响应中的结构化卡片数据。card_type 决定 data 的具体结构，前端 CardRenderer 根据 card_type 分发渲染
 */
export interface CardData {
  /**
   * 卡片类型，决定 data 字段的结构和前端渲染组件
   */
  card_type:
    | "strategy_report"
    | "portfolio_review"
    | "rebalance_analysis"
    | "risk_analysis"
    | "market_analysis"
    | "performance_report"
    | "compliance_check"
    | "task_plan"
    | "strategy_refine"
    | "stock_analysis"
    | "news_impact"
    | "earnings_analysis"
    | "sector_analysis"
    | "momentum_scan"
    | "chart_candlestick"
    | "chart_ohlc"
    | "chart_renko"
    | "chart_heikin_ashi"
    | "chart_footprint"
    | "chart_kagi"
    | "goal_setup_form"
    | "goal_edit_form"
    | "goal_created"
    | "goal_list"
    | "goal_progress"
    | "goal_updated"
    | "goal_advice"
    | "goal_refine_preview"
    | "strategy_setup_form"
    | "strategy_setup_result"
    | "strategy_edit_form"
    | "strategy_fitness"
    | "task_today"
    | "task_generated"
    | "task_completed"
    | "task_summary"
    | "task_create_form"
    | "task_edit_form"
    | "report_list"
    | "report_generated"
    | "report_comparison"
    | "dividend_analysis"
    | "backtest_result"
    | "macro_dashboard"
    | "comparison_table"
    | "market_news"
    | "news_analysis"
    | "prompt_guide"
    | "tactic_list"
    | "tactic_detail"
    | "tactic_generated"
    | "etf_analysis"
    | "watchlist_view"
    | "allocation_review"
    | "portfolio_created"
    | "portfolio_position_added"
    | "portfolio_position_removed"
    | "portfolio_optimize"
    | "portfolio_strategy_linked";
  /**
   * 卡片标题
   */
  title: string;
  /**
   * 卡片副标题（可选）
   */
  subtitle?: string;
  /**
   * 卡片数据，结构由 card_type 决定
   */
  data: {
    [k: string]: unknown | undefined;
  };
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "HoldingRow".
 */
export interface HoldingRow {
  ticker: string;
  name: string;
  shares?: number;
  price: number;
  value?: number;
  pnl_pct?: number;
  weight?: number;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "AllocationItem".
 */
export interface AllocationItem {
  category: string;
  weight: number;
  change?: number;
  tickers?: string[];
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "SectorItem".
 */
export interface SectorItem {
  name: string;
  ticker?: string;
  change_pct: number;
  volume?: "Low" | "Med" | "High";
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "EarningsEvent".
 */
export interface EarningsEvent {
  ticker: string;
  name: string;
  date: string;
  time?: string;
  est_eps?: string;
  est_revenue?: string;
  whisper?: string;
  surprise_pct?: string;
  sentiment?: string;
  options_implied_move?: string;
  relevance?: string;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "StressScenario".
 */
export interface StressScenario {
  scenario: string;
  impact_pct: number;
  probability?: string;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "MomentumSignal".
 */
export interface MomentumSignal {
  ticker: string;
  name?: string;
  price?: number;
  change_pct?: number;
  rsi?: number;
  signal: "strong_buy" | "buy" | "neutral" | "sell" | "strong_sell";
  volume_trend?: string;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "TaskItem".
 */
export interface TaskItem {
  id?: string;
  title: string;
  type: string;
  priority?: "high" | "medium" | "low";
  ticker?: string;
  action?: string;
  quantity?: number;
  rationale?: string;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "AttributionItem".
 */
export interface AttributionItem {
  source: string;
  contribution_pct: number;
  direction?: "positive" | "negative";
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "NewsItem".
 */
export interface NewsItem {
  headline: string;
  source?: string;
  sentiment: "bullish" | "bearish" | "neutral";
  impact?: string;
  tickers?: string[];
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "TechnicalIndicator".
 */
export interface TechnicalIndicator {
  name: string;
  value: number;
  signal: string;
  description?: string;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "Candle".
 */
export interface Candle {
  date?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "RenkoBrick".
 */
export interface RenkoBrick {
  price: number;
  direction: "up" | "down";
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "FootprintLevel".
 */
export interface FootprintLevel {
  price: number;
  bid_volume: number;
  ask_volume: number;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "KagiLine".
 */
export interface KagiLine {
  price: number;
  direction: "yang" | "yin";
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "ComplianceItem".
 */
export interface ComplianceItem {
  rule: string;
  status: "pass" | "fail" | "warning";
  detail?: string;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "MarketNewsArticle".
 */
export interface MarketNewsArticle {
  title: string;
  summary?: string;
  source_name?: string;
  source_url?: string;
  published_at?: string;
  sentiment: "positive" | "neutral" | "negative";
  symbols?: string[];
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "NewsAnalysisInsight".
 */
export interface NewsAnalysisInsight {
  theme: string;
  summary: string;
  sentiment: "bullish" | "bearish" | "neutral";
  confidence?: number;
  affected_tickers?: string[];
  action_suggestion?: string;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "BacktestEquityPoint".
 */
export interface BacktestEquityPoint {
  date: string;
  value: number;
  benchmark_value?: number;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "BacktestMonthlyReturn".
 */
export interface BacktestMonthlyReturn {
  month: string;
  return_pct: number;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "BacktestDrawdown".
 */
export interface BacktestDrawdown {
  start: string;
  end?: string;
  depth_pct: number;
  recovery_days?: number;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "BacktestTrade".
 */
export interface BacktestTrade {
  date: string;
  ticker: string;
  action: "buy" | "sell";
  price: number;
  quantity?: number;
  pnl?: number;
  pnl_pct?: number;
}
/**
 * This interface was referenced by `CardData`'s JSON-Schema
 * via the `definition` "ComparisonStock".
 */
export interface ComparisonStock {
  ticker: string;
  name?: string;
  price?: number;
  change_pct?: number;
  pe_ratio?: number;
  ps_ratio?: number;
  market_cap?: string;
  revenue_growth?: number;
  dividend_yield?: number;
  rsi?: number;
  signal?: string;
}

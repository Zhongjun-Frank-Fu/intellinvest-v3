/**
 * ═══════════════════════════════════════════════════════════════════════════
 * RICH TEXT CARD SPECIFICATION — IntelliInvest AI Chat
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * This module defines the contract between the AI backend and the chat
 * frontend for rendering structured "rich text cards" inside AI responses.
 *
 * ── TWO RENDERING PATHS ──────────────────────────────────────────────────
 *
 *   1. API-driven (renderCardData):
 *      Backend returns { card_type, title, subtitle?, data } in the
 *      response payload. The frontend renders data-driven cards using
 *      the `renderCardData()` switch/case renderer.
 *
 *   2. Template fallback (_chatTemplates):
 *      When the API is unavailable (demo mode), the frontend detects
 *      the user intent via `detectIntent()` and maps it to a static
 *      HTML template with placeholder substitution (__TS__, AAPL).
 *
 * ── DESIGN PRINCIPLES ────────────────────────────────────────────────────
 *
 *   1. Cards are DATA, not decoration.
 *      Every card exists to present structured information that plain
 *      text cannot convey effectively (tables, charts, metrics, progress).
 *
 *   2. One card per response.
 *      A response has: intro text → optional card → action buttons →
 *      follow-up suggestions. Never stack multiple cards.
 *
 *   3. Cards are read-only.
 *      Interactive elements (save, export, execute) live in the action
 *      bar BELOW the card, not inside it. Cards render pure data.
 *
 *   4. Design tokens only.
 *      All colors use CSS variables: --color-surface, --color-border,
 *      --color-heading, --color-text, --color-text-muted, --color-text-faint,
 *      --color-primary, --color-accent, --color-danger, --color-warning.
 *      No hardcoded hex values.
 *
 *   5. Responsive by default.
 *      Cards use max-w-2xl, grid with responsive cols (grid-cols-2 sm:grid-cols-4),
 *      and text truncation. Tables scroll horizontally on mobile.
 *
 *   6. Accessible.
 *      Cards sit inside role="article" aria-label="AI response" containers.
 *      Tabular data uses <table> with <thead>. Colors are never the sole
 *      indicator — always paired with text labels.
 *
 * ── RESPONSE ANATOMY ─────────────────────────────────────────────────────
 *
 *   ┌─ AI Avatar ──────────────────────────────────────────────────┐
 *   │  ┌─ Text Bubble ──────────────────────────────────────────┐  │
 *   │  │  Intro text (getIntro → streamed word-by-word)         │  │
 *   │  │  Timestamp · AI Agent v4.2 · Provider                  │  │
 *   │  └────────────────────────────────────────────────────────┘  │
 *   │  ┌─ Card Container (.fade-up) ───────────────────────────┐  │
 *   │  │  ┌─ Card Header ───────────────────────────────────┐  │  │
 *   │  │  │  Icon + TITLE + Badge                           │  │  │
 *   │  │  └─────────────────────────────────────────────────┘  │  │
 *   │  │  ┌─ Card Body ─────────────────────────────────────┐  │  │
 *   │  │  │  Metrics / Table / Chart / List                 │  │  │
 *   │  │  └─────────────────────────────────────────────────┘  │  │
 *   │  │  ┌─ Card Footer (optional) ────────────────────────┐  │  │
 *   │  │  │  Summary text / Alert / Recommendation          │  │  │
 *   │  │  └─────────────────────────────────────────────────┘  │  │
 *   │  │  ⓘ Simulated data for demonstration (if demo)      │  │
 *   │  └───────────────────────────────────────────────────────┘  │
 *   │  ┌─ Action Bar (.fade-up) ────────────────────────────────┐ │
 *   │  │  [Primary Action]  [Secondary Action]                  │ │
 *   │  └────────────────────────────────────────────────────────┘ │
 *   │  ┌─ Follow-up Bar (.fade-up) ─────────────────────────────┐│
 *   │  │  Follow up: [chip] [chip] [chip]                       ││
 *   │  └────────────────────────────────────────────────────────┘│
 *   └──────────────────────────────────────────────────────────────┘
 *
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ─── Card Type Registry ────────────────────────────────────────────────────
// Maps card_type values to their data shape and rendering category.

export type CardCategory = 'metrics' | 'table' | 'chart' | 'list' | 'composite';

export interface CardTypeDefinition {
  /** card_type value returned by API or mapped from intent */
  type: string;
  /** Human-readable name */
  name: string;
  /** Which rendering strategy to use */
  category: CardCategory;
  /** Material Symbols icon name for the header */
  icon: string;
  /** Intent(s) that trigger this card in demo mode */
  intents: string[];
  /** Description of what the card displays */
  description: string;
}

export const CARD_REGISTRY: CardTypeDefinition[] = [
  // ── Metrics Cards (grid of KPI boxes) ──
  {
    type: 'portfolio_review',
    name: 'Portfolio Review',
    category: 'table',
    icon: 'assessment',
    intents: ['portfolio-review'],
    description: 'Portfolio table with holdings, P&L, weights. Header shows total value and daily change.',
  },
  // ── FEAT-14: Paper Trading Portfolio Cards ──
  {
    type: 'portfolio_created',
    name: 'Portfolio Created',
    category: 'metrics',
    icon: 'add_circle',
    intents: [],
    description: 'Confirmation card after creating a new paper trading portfolio via chat.',
  },
  {
    type: 'portfolio_position_added',
    name: 'Position Added',
    category: 'metrics',
    icon: 'trending_up',
    intents: [],
    description: 'Confirmation card after adding or increasing a position via chat.',
  },
  {
    type: 'portfolio_position_removed',
    name: 'Position Removed',
    category: 'metrics',
    icon: 'trending_down',
    intents: [],
    description: 'Confirmation card after selling/removing a position via chat.',
  },
  {
    type: 'portfolio_optimize',
    name: 'Portfolio Optimization',
    category: 'composite',
    icon: 'auto_fix_high',
    intents: [],
    description: 'AI-generated optimization recommendations with target allocation and specific trades.',
  },
  {
    type: 'portfolio_strategy_linked',
    name: 'Strategy Linked',
    category: 'metrics',
    icon: 'link',
    intents: [],
    description: 'Confirmation card after linking a portfolio to a strategy via chat.',
  },
  {
    type: 'market_analysis',
    name: 'Market Intelligence',
    category: 'composite',
    icon: 'monitoring',
    intents: ['market-analysis'],
    description: 'Trend/volatility/sentiment grid + Fear & Greed gauge + key drivers list.',
  },
  {
    type: 'risk_analysis',
    name: 'Risk Analysis',
    category: 'metrics',
    icon: 'shield',
    intents: ['risk-analysis'],
    description: 'VaR, CVaR, beta, volatility metrics + risk score bar + stress scenarios.',
  },
  {
    type: 'stock_analysis',
    name: 'Stock Deep Dive',
    category: 'composite',
    icon: 'candlestick_chart',
    intents: ['analyze-stock'],
    description: 'Ticker + price + change + support/resistance levels + technical indicator table.',
  },
  {
    type: 'performance_report',
    name: 'Performance Report',
    category: 'metrics',
    icon: 'assessment',
    intents: ['generate-report'],
    description: 'Total return, alpha, benchmark, P&L metrics + attribution horizontal bars.',
  },
  {
    type: 'strategy_report',
    name: 'Strategy Report',
    category: 'composite',
    icon: 'verified',
    intents: ['generate-strategy'],
    description: 'Dark premium card with risk/drawdown/Sharpe metrics + allocation breakdown.',
  },
  {
    type: 'sector_analysis',
    name: 'Sector Heatmap',
    category: 'metrics',
    icon: 'grid_view',
    intents: ['sector-analysis'],
    description: 'Grid of sector tiles, color-coded by performance change percentage.',
  },
  {
    type: 'momentum_scan',
    name: 'Momentum Scanner',
    category: 'table',
    icon: 'speed',
    intents: ['momentum-scan'],
    description: 'Market breadth bar + table with ticker, price, change, RSI, signal badge.',
  },
  {
    type: 'earnings_analysis',
    name: 'Earnings Calendar',
    category: 'list',
    icon: 'event',
    intents: ['earnings-analysis'],
    description: 'Stacked earnings event cards with EPS estimates, whisper, options implied move.',
  },
  {
    type: 'news_impact',
    name: 'News Impact Analysis',
    category: 'list',
    icon: 'newspaper',
    intents: ['analyze-news'],
    description: 'Overall sentiment gauge + individual headline cards with source and ticker tags.',
  },
  {
    type: 'task_plan',
    name: 'Task Plan',
    category: 'list',
    icon: 'checklist',
    intents: ['generate-tasks'],
    description: 'Priority-tagged task cards with type, ticker, action, quantity, and rationale.',
  },
  {
    type: 'compliance_check',
    name: 'Compliance Check',
    category: 'list',
    icon: 'verified_user',
    intents: ['compliance-check'],
    description: 'Pass/fail counters + rule-by-rule checklist with status icons.',
  },
  {
    type: 'rebalance_analysis',
    name: 'Rebalance Plan',
    category: 'table',
    icon: 'swap_horiz',
    intents: ['rebalance'],
    description: 'Trade table (buy/sell with shares and values) + cost/tax summary.',
  },
  {
    type: 'strategy_refine',
    name: 'Strategy Refinement',
    category: 'list',
    icon: 'tune',
    intents: ['strategy-refine'],
    description: 'Overall score + current→recommended comparison cards per adjustment area.',
  },

  // ── FEAT-12: Goal Advice Card ──
  {
    type: 'goal_advice',
    name: 'Goal AI Advice',
    category: 'composite',
    icon: 'psychology',
    intents: [],
    description: 'AI-generated advice card with assessment, recommendations list, risk factors, and confidence score. Backend-only via goal-advise sub-intent.',
  },

  // ── FEAT-7: Chat→Strategy Bridge Cards ──
  {
    type: 'strategy_setup_form',
    name: 'Strategy Setup Form',
    category: 'composite',
    icon: 'tune',
    intents: [],
    description: 'Parameter collection form showing filled/missing pills. No demo intent — only triggered by backend command detection.',
  },
  {
    type: 'strategy_setup_result',
    name: 'Strategy Generation Result',
    category: 'composite',
    icon: 'auto_awesome',
    intents: [],
    description: 'Generated strategy card with asset allocation bar, risk pills, rationale, and action buttons (activate/generate tasks/view).',
  },

  // ── FEAT-16: Goal Refine Preview Card ──
  {
    type: 'goal_refine_preview',
    name: 'Goal Refine Preview',
    category: 'composite',
    icon: 'auto_fix_high',
    intents: [],
    description: 'AI-generated goal refinement preview with current vs proposed values, recommendations, and confirm/reject actions.',
  },
  // ── FEAT-16: Strategy Fitness Card ──
  {
    type: 'strategy_fitness',
    name: 'Strategy Fitness Score',
    category: 'metrics',
    icon: 'fitness_center',
    intents: [],
    description: 'Strategy-Goal fitness evaluation card with overall score, grade, criteria breakdown, strengths, gaps, and recommendation.',
  },

  // ── Sprint 1: Previously Orphan Card Types (handler-returned, now registered) ──

  // Goal lifecycle cards
  { type: 'goal_setup_form', name: 'Goal Setup Form', category: 'composite', icon: 'flag', intents: ['goal-setting'], description: 'Goal creation form with filled/missing parameter pills.' },
  { type: 'goal_created', name: 'Goal Created', category: 'metrics', icon: 'check_circle', intents: [], description: 'Confirmation card after goal creation.' },
  { type: 'goal_updated', name: 'Goal Updated', category: 'metrics', icon: 'update', intents: [], description: 'Confirmation card after goal modification.' },
  { type: 'goal_edit_form', name: 'Goal Edit Form', category: 'composite', icon: 'edit', intents: ['goal-edit'], description: 'Goal edit form with pre-filled values.' },
  { type: 'goal_list', name: 'Goal List', category: 'list', icon: 'format_list_bulleted', intents: [], description: 'List of user goals with progress indicators.' },
  { type: 'goal_progress', name: 'Goal Progress', category: 'metrics', icon: 'trending_up', intents: ['goal-progress'], description: 'Goal progress tracker with milestone bars and projected completion.' },

  // Strategy lifecycle cards
  { type: 'strategy_edit_form', name: 'Strategy Edit Form', category: 'composite', icon: 'edit', intents: [], description: 'Strategy parameter edit form with pre-filled values.' },

  // Task lifecycle cards
  { type: 'task_create_form', name: 'Task Create Form', category: 'composite', icon: 'add_task', intents: [], description: 'Task creation form for manual task entry.' },
  { type: 'task_edit_form', name: 'Task Edit Form', category: 'composite', icon: 'edit_note', intents: [], description: 'Task edit form with pre-filled values.' },
  { type: 'task_completed', name: 'Task Completed', category: 'metrics', icon: 'task_alt', intents: [], description: 'Task completion confirmation with summary.' },
  { type: 'task_generated', name: 'Tasks Generated', category: 'list', icon: 'auto_awesome', intents: [], description: 'AI-generated task list after strategy creation.' },
  { type: 'task_summary', name: 'Task Summary', category: 'metrics', icon: 'summarize', intents: [], description: 'Daily/weekly task summary with completion rates.' },
  { type: 'task_today', name: "Today's Tasks", category: 'list', icon: 'today', intents: ['today-tasks'], description: 'Today\u2019s prioritized task list with due times and actions.' },

  // Report lifecycle cards
  { type: 'report_generated', name: 'Report Generated', category: 'metrics', icon: 'description', intents: [], description: 'Report generation confirmation with preview link.' },
  { type: 'report_list', name: 'Report List', category: 'list', icon: 'folder_open', intents: ['report-list'], description: 'List of generated reports with dates and download links.' },
  { type: 'report_comparison', name: 'Report Comparison', category: 'table', icon: 'compare', intents: [], description: 'Side-by-side performance comparison across time periods.' },

  // ── Sprint 1: New Card Types ──

  // Comparison card (new intent)
  { type: 'comparison_table', name: 'Stock Comparison', category: 'table', icon: 'compare_arrows', intents: ['comparison'], description: 'Side-by-side stock comparison table with PE, PS, growth, technical signals.' },

  // Market News card (real API data — distinct from news_impact which is AI-synthesized)
  { type: 'market_news', name: 'Market News', category: 'list', icon: 'feed', intents: ['market-news'], description: 'Latest market news articles from real APIs (Newsdata.io, Finnhub, FMP) with sentiment tags.' },

  // News Analysis card (LLM analysis of real news)
  { type: 'news_analysis', name: 'News Analysis', category: 'composite', icon: 'query_stats', intents: ['news-analysis'], description: 'LLM-generated thematic analysis of market news with insights, risks, and opportunities.' },

  // ── Sprint 4: Advanced Analysis Cards ──
  { type: 'backtest_result', name: 'Backtest Result', category: 'metrics', icon: 'query_stats', intents: ['backtest'], description: 'Backtest performance metrics: total return, Sharpe, max drawdown, win rate.' },
  // P4-1: watchlist_card removed — no React component exists; feature not yet implemented
  { type: 'dividend_analysis', name: 'Dividend Analysis', category: 'metrics', icon: 'payments', intents: ['dividend-analysis'], description: 'Dividend yield, payout ratio, 5Y growth, and payment history.' },
  { type: 'macro_dashboard', name: 'Macro Dashboard', category: 'composite', icon: 'public', intents: ['macro-overview'], description: 'Macroeconomic indicators: GDP, CPI, rates, employment with trends.' },

  // ── Chart Cards (SVG-rendered) ──
  {
    type: 'chart_candlestick',
    name: 'Candlestick Chart',
    category: 'chart',
    icon: 'candlestick_chart',
    intents: ['chart-candlestick'],
    description: 'SVG candlestick chart with OHLC candles, volume bars, and pattern annotations.',
  },
  {
    type: 'chart_ohlc',
    name: 'OHLC Bar Chart',
    category: 'chart',
    icon: 'waterfall_chart',
    intents: ['chart-ohlc'],
    description: 'SVG OHLC bars with open/close ticks, shared renderer with candlestick.',
  },
  {
    type: 'chart_renko',
    name: 'Renko Chart',
    category: 'chart',
    icon: 'stacked_bar_chart',
    intents: ['chart-renko'],
    description: 'SVG Renko bricks showing trend direction, ignoring time.',
  },
  {
    type: 'chart_heikin_ashi',
    name: 'Heikin-Ashi Chart',
    category: 'chart',
    icon: 'candlestick_chart',
    intents: ['chart-heikin-ashi'],
    description: 'SVG smoothed candlestick chart using averaged OHLC values.',
  },
  {
    type: 'chart_footprint',
    name: 'Footprint Chart',
    category: 'chart',
    icon: 'bar_chart',
    intents: ['chart-footprint'],
    description: 'DOM-rendered bid/ask volume at price levels with delta, POC highlighted.',
  },
  {
    type: 'chart_kagi',
    name: 'Kagi Chart',
    category: 'chart',
    icon: 'show_chart',
    intents: ['chart-kagi'],
    description: 'SVG Kagi lines with yang (thick) and yin (thin) strokes + reversal markers.',
  },
];

// ─── Card Data Contracts ───────────────────────────────────────────────────
// TypeScript interfaces for each card_type's `data` field.

export interface PortfolioReviewData {
  total_value: number;
  daily_change?: number;
  daily_change_pct?: number;
  rows: Array<{
    ticker: string;
    name: string;
    shares?: number;
    price: number;
    value?: number;
    pnl_pct?: number;
    weight?: number;
  }>;
}

export interface MarketAnalysisData {
  trend_bias: 'bullish' | 'bearish' | 'neutral';
  volatility_regime: string;
  sentiment_regime: string;
  fear_greed_index?: number;
  key_drivers?: string[];
  summary?: string;
}

export interface RiskAnalysisData {
  var_95?: number;
  cvar_95?: number;
  beta?: number;
  volatility?: number;
  risk_score?: number;
  stress_scenarios?: Array<{
    scenario: string;
    probability?: string;
    impact_pct: number;
  }>;
}

export interface StockAnalysisData {
  ticker?: string;
  price?: number;
  change_pct?: number;
  support?: number;
  resistance?: number;
  indicators?: Array<{
    name: string;
    value: number | string;
    signal: 'buy' | 'sell' | 'bullish' | 'bearish' | 'neutral';
    description?: string;
  }>;
  summary?: string;
}

export interface PerformanceReportData {
  total_return?: number;
  period_pnl?: number;
  period?: string;
  benchmark_return?: number;
  alpha?: number;
  attribution?: Array<{
    source: string;
    contribution_pct: number;
  }>;
}

export interface StrategyReportData {
  risk_level?: string;
  max_drawdown?: number;
  sharpe_ratio?: number;
  expected_return?: number;
  allocations?: Array<{
    category: string;
    tickers?: string[];
    change?: number;
  }>;
}

export interface SectorAnalysisData {
  sectors: Array<{
    name: string;
    ticker?: string;
    change_pct: number;
    volume?: string;
  }>;
}

export interface MomentumScanData {
  market_breadth?: number;
  signals: Array<{
    ticker: string;
    name?: string;
    price?: number;
    change_pct?: number;
    rsi?: number;
    signal: 'strong_buy' | 'buy' | 'neutral' | 'sell' | 'strong_sell';
  }>;
}

export interface EarningsAnalysisData {
  events: Array<{
    ticker: string;
    name: string;
    date: string;
    time?: string;
    est_eps?: string;
    whisper?: string;
    options_implied_move?: string;
    sentiment?: string;
    relevance?: string;
  }>;
}

export interface NewsImpactData {
  sentiment_score?: number;
  overall_sentiment?: string;
  news: Array<{
    headline: string;
    source?: string;
    sentiment: 'bullish' | 'bearish' | 'neutral';
    tickers?: string[];
  }>;
}

export interface TaskPlanData {
  date?: string;
  tasks: Array<{
    title: string;
    priority: 'high' | 'medium' | 'low';
    type: string;
    ticker?: string;
    action?: string;
    quantity?: number;
    rationale?: string;
  }>;
}

export interface ComplianceCheckData {
  items: Array<{
    rule: string;
    status: 'pass' | 'fail' | 'warning';
    detail?: string;
  }>;
}

export interface RebalanceAnalysisData {
  summary?: string;
  total_cost?: number;
  tax_impact?: string;
  trades: Array<{
    action: 'buy' | 'sell';
    ticker: string;
    shares: number;
    estimated_value?: number;
  }>;
}

export interface StrategyRefineData {
  overall_score?: number;
  summary?: string;
  suggestions: Array<{
    area: string;
    current: string;
    recommended: string;
    impact?: string;
  }>;
}

export interface BacktestResultData {
  strategy_name?: string;
  period?: string;
  start_date?: string;
  end_date?: string;
  initial_capital?: number;
  final_capital?: number;
  // Core metrics
  total_return?: number;
  annual_return?: number;
  max_drawdown?: number;
  sharpe_ratio?: number;
  sortino_ratio?: number;
  calmar_ratio?: number;
  win_rate?: number;
  profit_factor?: number;
  total_trades?: number;
  avg_trade_return?: number;
  avg_win?: number;
  avg_loss?: number;
  max_consecutive_wins?: number;
  max_consecutive_losses?: number;
  // Benchmark comparison
  benchmark?: string;
  benchmark_return?: number;
  alpha?: number;
  beta?: number;
  // Equity curve
  equity_curve?: Array<{ date: string; value: number; benchmark_value?: number }>;
  // Monthly returns heatmap
  monthly_returns?: Array<{ month: string; return_pct: number }>;
  // Drawdown periods
  drawdowns?: Array<{ start: string; end?: string; depth_pct: number; recovery_days?: number }>;
  // Recent trades
  trades?: Array<{ date: string; ticker: string; action: 'buy' | 'sell'; price: number; quantity?: number; pnl?: number; pnl_pct?: number }>;
  summary?: string;
}

export interface MarketNewsData {
  symbol?: string | null;
  articles: Array<{
    title: string;
    summary?: string;
    source_name?: string;
    source_url?: string;
    published_at?: string;
    sentiment: 'positive' | 'neutral' | 'negative';
    symbols?: string[];
  }>;
}

export interface NewsAnalysisData {
  source_count?: number;
  analysis_date?: string;
  overall_sentiment?: 'bullish' | 'bearish' | 'neutral';
  sentiment_score?: number;
  insights: Array<{
    theme: string;
    summary: string;
    sentiment: 'bullish' | 'bearish' | 'neutral';
    confidence?: number;
    affected_tickers?: string[];
    action_suggestion?: string;
  }>;
  key_risks?: string[];
  opportunities?: string[];
}

export interface ComparisonTableData {
  stocks: Array<{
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
  }>;
  summary?: string;
}

// ── Chart Data ──

export interface CandleData {
  date?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface ChartCandlestickData {
  ticker?: string;
  candles: CandleData[];
  patterns?: string[];
}

export interface ChartRenkoData {
  ticker?: string;
  brick_size?: number;
  bricks: Array<{
    price: number;
    direction: 'up' | 'down';
  }>;
}

export interface ChartHeikinAshiData {
  ticker?: string;
  candles: Array<CandleData & {
    ha_open?: number;
    ha_close?: number;
    ha_high?: number;
    ha_low?: number;
  }>;
}

export interface ChartFootprintData {
  ticker?: string;
  poc_price?: number;
  levels: Array<{
    price: number;
    bid_volume: number;
    ask_volume: number;
  }>;
}

export interface ChartKagiData {
  ticker?: string;
  lines: Array<{
    price: number;
    direction: 'yang' | 'yin';
  }>;
  reversals?: Array<{
    index: number;
    type: 'shoulder' | 'waist';
  }>;
}

// ─── Card Envelope ─────────────────────────────────────────────────────────
// The top-level shape returned by the API in response.data.card_data

export interface CardEnvelope<T = Record<string, unknown>> {
  card_type: string;
  title: string;
  subtitle?: string;
  data: T;
}

// ─── Intent → Card Type Mapping ────────────────────────────────────────────
// Maps detectIntent() return values to API card_type values.
// Used when the backend doesn't return card_data and we fall back to templates.

export const INTENT_TO_CARD_TYPE: Record<string, string> = {
  'portfolio-review':   'portfolio_review',
  'market-analysis':    'market_analysis',
  'risk-analysis':      'risk_analysis',
  'analyze-stock':      'stock_analysis',
  'generate-report':    'performance_report',
  'generate-strategy':  'strategy_report',
  'sector-analysis':    'sector_analysis',
  'momentum-scan':      'momentum_scan',
  'earnings-analysis':  'earnings_analysis',
  'analyze-news':       'news_impact',
  'generate-tasks':     'task_plan',
  'compliance-check':   'compliance_check',
  'rebalance':          'rebalance_analysis',
  'strategy-refine':    'strategy_refine',
  'chart-candlestick':  'chart_candlestick',
  'chart-ohlc':         'chart_ohlc',
  'chart-renko':        'chart_renko',
  'chart-heikin-ashi':  'chart_heikin_ashi',
  'chart-footprint':    'chart_footprint',
  'chart-kagi':         'chart_kagi',
  // FEAT-8: Goal cards are now rendered by backend goal-handler
  'goal-setting':       'goal_setup_form',
  // Sprint 1: New intent→card mappings
  'comparison':         'comparison_table',
  'today-tasks':        'task_today',
  'goal-progress':      'goal_progress',
  'goal-edit':          'goal_edit_form',
  'report-list':        'report_list',
  // Market news & analysis
  'market-news':        'market_news',
  'news-analysis':      'news_analysis',
  // Sprint 4: Advanced card mappings
  'backtest':           'backtest_result',
  // P4-1: 'watchlist' mapping removed — no React renderer available
  'macro-overview':     'macro_dashboard',
  'dividend-analysis':  'dividend_analysis',
};

// Intents that produce text-only responses (no card):
export const TEXT_ONLY_INTENTS = [
  'greeting',
  'general-help',
  'thanks',
  'education',
  'fear-concern',
] as const;

// ─── CSS Class Conventions ─────────────────────────────────────────────────
// Standardized Tailwind classes used across all cards for consistency.

export const CARD_STYLES = {
  /** Outer card container */
  container: 'bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm',
  /** Card with padding (most cards) */
  containerPadded: 'bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5',
  /** Card without padding (table cards use overflow-hidden instead) */
  containerFlush: 'bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden',
  /** Card header with icon + title */
  header: 'text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-3 flex items-center gap-2',
  /** Header icon */
  headerIcon: 'material-symbols-outlined text-sm',
  /** Debug badge (card type ID) */
  headerBadge: 'bg-[var(--color-surface-inset)] text-[var(--color-text-muted)] text-[8px] font-medium px-1.5 py-0.5 rounded ml-auto',
  /** Inset metric box */
  metricBox: 'bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]',
  /** Metric label */
  metricLabel: 'text-[10px] text-[var(--color-text-muted)] uppercase',
  /** Metric value */
  metricValue: 'text-lg font-bold mt-1',
  /** Table header row */
  tableHead: 'text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]',
  /** Table cell */
  tableCell: 'px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums',
  /** Alert box (warning) */
  alertWarning: 'bg-[var(--color-warning)]/5 border border-[var(--color-warning)]/20 rounded-lg p-3',
  /** Alert box (success/recommendation) */
  alertSuccess: 'bg-[var(--color-accent)]/5 border border-[var(--color-accent)]/20 rounded-lg p-3',
  /** Alert box (danger) */
  alertDanger: 'bg-[var(--color-danger)]/5 border border-[var(--color-danger)]/20 rounded-lg p-3',
  /** Progress bar background */
  progressBg: 'h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden',
  /** Timestamp footer */
  timestamp: 'text-[10px] text-[var(--color-text-muted)] mt-3 block',
  /** Section label inside card */
  sectionLabel: 'text-[10px] uppercase font-bold text-[var(--color-text-muted)] tracking-wider mb-3',
} as const;

// ─── Color Semantics ───────────────────────────────────────────────────────

export const SEMANTIC_COLORS = {
  /** Positive values: gains, buy signals, pass, bullish */
  positive: 'var(--color-accent)',     // green
  /** Negative values: losses, sell signals, fail, bearish */
  negative: 'var(--color-danger)',     // red
  /** Warning: moderate risk, approaching limits */
  warning: 'var(--color-warning)',     // amber
  /** Brand/primary: headers, primary actions, links */
  primary: 'var(--color-primary)',     // blue
  /** Neutral: labels, secondary text */
  neutral: 'var(--color-text-muted)',
  /** Faintest: timestamps, sublabels */
  faint: 'var(--color-text-faint)',
} as const;

// Utility functions live in card-renderers/types.ts to avoid circular imports.
// Re-exported here for backwards compatibility with existing consumers.
export { valueColor, formatPct, formatUsd, escapeHtml } from './card-renderers/types.js';

// ─── Card Renderer ──────────────────────────────────────────────────────────
// Renderers have been split into per-module files under card-renderers/.
// Re-export the unified renderCardData function for backwards compatibility.

export { renderCardData } from './card-renderers/index.js';
export type { CardData } from './card-renderers/types.js';

// Legacy renderCardData removed — all card rendering now in card-renderers/*.ts
// To add a new card type: add a renderer function in the appropriate card-renderers/ file.

/** Centralized business rule constants — avoid scattering magic numbers across routes. */

/** Maximum strategies a user can create per investment goal */
export const MAX_STRATEGIES_PER_GOAL = 10;

/** Pagination defaults */
export const PAGINATION_DEFAULT_PAGE_SIZE = 20;
export const PAGINATION_MAX_PAGE_SIZE = 100;

/** Chat message constraints */
export const CHAT_MESSAGE_MAX_LENGTH = 10_000;

/** Password requirements */
export const PASSWORD_MIN_LENGTH = 12;

/** Auth cookie names */
export const ACCESS_TOKEN_COOKIE = 'intellinvest_access';
export const REFRESH_TOKEN_COOKIE = 'intellinvest_refresh';

/** Task generation defaults */
export const TASK_GENERATION_PERIOD = 'next 7 days';
export const TASK_GENERATION_MARKET_DEFAULT = 'current market conditions';

/** SQLite pragma defaults */
export const SQLITE_BUSY_TIMEOUT_MS = 5000;

/** Goal defaults (FEAT-8) */
export const GOAL_DEFAULT_PRIORITY = 3;
export const GOAL_MAX_LOAD_LIMIT = 50;

/** Time conversion constants */
export const MS_PER_DAY = 1000 * 60 * 60 * 24;
export const DAYS_PER_MONTH_APPROX = 30;

/** AI context defaults */
export const EMOTION_DETECT_TIMEOUT_MS = 5_000;
export const MEMORY_RECENT_LIMIT = 10;
export const MEMORY_MIN_CONFIDENCE = 0.7;

/** Currency */
export const DEFAULT_CURRENCY_SYMBOL = '¥';

/** Task management (FEAT-9) */
export const TASK_SETUP_TIMEOUT_MS = 8_000;
export const TASK_GENERATE_MAX_PER_TACTIC = 10;
export const TASK_GENERATE_MAX_TOTAL = 50;
export const TASK_SUMMARY_DEFAULT_RANGE = 'this_week';
export const TASK_MATCH_SCORE_THRESHOLD = 0.5;
export const TASK_MATCH_CONFIDENT_SCORE = 0.8;
export const TASK_MATCH_SCORE_EXACT_TITLE = 1.0;
export const TASK_MATCH_SCORE_TITLE_CONTAINS = 0.8;
export const TASK_MATCH_SCORE_TITLE_REVERSE = 0.7;
export const TASK_MATCH_SCORE_ASSET = 0.75;
export const TASK_MATCH_SCORE_ACTION_TYPE = 0.5;
export const TASK_MATCH_SCORE_CATEGORY = 0.4;
export const TASK_TITLE_MAX_LENGTH = 200;
export const TASK_DESCRIPTION_MAX_LENGTH = 1000;

/** Report management (FEAT-10) */
export const REPORT_SETUP_TIMEOUT_MS = 8_000;
export const REPORT_GENERATE_TIMEOUT_MS = 30_000;
export const REPORT_RECENT_LIMIT = 5;
export const REPORT_SUMMARY_MAX_LENGTH = 500;

/** Portfolio management (FEAT-14) */
export const MAX_PORTFOLIOS_PER_USER = 3;
export const PORTFOLIO_DEFAULT_CASH = '100000';
export const PORTFOLIO_MIN_CASH = '0';
export const PORTFOLIO_MAX_CASH = '10000000';
export const PORTFOLIO_SETUP_TIMEOUT_MS = 8_000;
export const PORTFOLIO_REVIEW_TIMEOUT_MS = 15_000;
export const PORTFOLIO_CASH_SYMBOL = 'CASH';

/** Task generation (FEAT-15) */
export const TASK_UPCOMING_DAYS = 7;
export const TASK_CATEGORY_THRESHOLDS = { must: 2, should: 3 } as const;

/** Task Decomposition Engine — Contract v0.1, ADaPT + Kwon */
export const DECOMPOSITION_MAX_DEPTH = 3;
export const DECOMPOSITION_MAX_CHILDREN = 4;
export const DECOMPOSITION_MAX_CANDIDATES = 12;
export const DECOMPOSITION_TIMEOUT_MS = 15_000;
export const DECOMPOSITION_RETRY_MAX = 3;
export const DECOMPOSITION_MIN_EVIDENCE_REFS = 1;

/** M3 Retry — Exponential backoff (Round 2 — P1) */
export const DECOMPOSITION_RETRY_BASE_MS = 1_000;    // 1s base delay
export const DECOMPOSITION_RETRY_MAX_MS = 15_000;    // 15s max delay
export const DECOMPOSITION_RETRY_JITTER_MS = 500;    // ±500ms jitter

/** M3 LLM Rate Limiter — per-minute call limit for external AI API */
export const LLM_RATE_LIMIT_RPM = 30;                // 30 requests per minute
export const LLM_RATE_LIMIT_WINDOW_MS = 60_000;      // 1 minute window

/** Kwon complexity routing thresholds */
export const COMPLEXITY_ROUTE_A_MAX = 2;  // score 0–2 → Rule Planner only
export const COMPLEXITY_ROUTE_B_MAX = 5;  // score 3–5 → Rule Planner + Scoring
                                          // score 6+   → Full pipeline (Route C)

/** Candidate task type enum (proposal-level, distinct from execution-level actionType) */
export const CANDIDATE_TASK_TYPES = [
  'rebalance_review',
  'risk_alert',
  'watchlist_action',
  'research_task',
  'execution_check',
  'strategy_update_review',
] as const;

/** Priority hint enum */
export const PRIORITY_HINTS = ['critical', 'high', 'medium', 'low'] as const;

/** Evidence reference types */
export const EVIDENCE_REF_TYPES = [
  'portfolio_snapshot',
  'market_snapshot',
  'signal',
  'news',
  'constraint',
  'tactic',
  'open_task',
] as const;

/** Market volatility regimes (aligned with Contract v0.1) */
export const VOLATILITY_REGIMES = [
  'low_vol',
  'normal',
  'elevated_vol',
  'high_vol',
  'crisis',
] as const;

/** Generation triggers */
export const GENERATION_TRIGGERS = [
  'scheduled_refresh',
  'market_event',
  'portfolio_change',
  'user_open_app',
  'user_chat_request',
  'goal_changed',
  'strategy_changed',
  'manual_recompute',
] as const;

// ── Data Freshness SLA (Round 2 — P2) ──
/** Market snapshot considered "fresh" within these minutes */
export const FRESHNESS_SNAPSHOT_FRESH_MIN = 10;
/** Market snapshot considered "acceptable" within these minutes */
export const FRESHNESS_SNAPSHOT_ACCEPTABLE_MIN = 30;
/** Market snapshot considered "stale" within these minutes (beyond = expired) */
export const FRESHNESS_SNAPSHOT_STALE_MIN = 120;
/** Sentiment data freshness thresholds (minutes) */
export const FRESHNESS_SENTIMENT_FRESH_MIN = 20;
export const FRESHNESS_SENTIMENT_ACCEPTABLE_MIN = 60;
export const FRESHNESS_SENTIMENT_STALE_MIN = 240;
/** News freshness thresholds (minutes) */
export const FRESHNESS_NEWS_FRESH_MIN = 60;
export const FRESHNESS_NEWS_ACCEPTABLE_MIN = 120;
export const FRESHNESS_NEWS_STALE_MIN = 480;

// ── OHLCV Freshness SLA ──
/** OHLCV bars considered "fresh" within these minutes (intra-day / just-synced) */
export const FRESHNESS_OHLCV_FRESH_MIN = 60;
/** OHLCV bars considered "acceptable" (same trading day) */
export const FRESHNESS_OHLCV_ACCEPTABLE_MIN = 1440;
/** OHLCV bars considered "stale" (beyond = must refetch from API) */
export const FRESHNESS_OHLCV_STALE_MIN = 4320;

// ── Quote Freshness SLA (seconds; live quotes turn over fast) ──
export const FRESHNESS_QUOTE_FRESH_SEC = 60;
export const FRESHNESS_QUOTE_ACCEPTABLE_SEC = 300;
export const FRESHNESS_QUOTE_STALE_SEC = 1800;

// ── Indicator Freshness SLA ──
export const FRESHNESS_INDICATOR_FRESH_MIN = 30;
export const FRESHNESS_INDICATOR_ACCEPTABLE_MIN = 120;
export const FRESHNESS_INDICATOR_STALE_MIN = 1440;

// ── Chart Lookback Windows (days) ──
export const CHART_LOOKBACK_DAYS_CANDLESTICK = 90;
export const CHART_LOOKBACK_DAYS_OHLC = 90;
export const CHART_LOOKBACK_DAYS_HEIKIN_ASHI = 90;
export const CHART_LOOKBACK_DAYS_RENKO = 180;
export const CHART_LOOKBACK_DAYS_KAGI = 180;
export const CHART_LOOKBACK_DAYS_FOOTPRINT = 30;

// ── Backtest Configuration ──
export const BACKTEST_LOOKBACK_DAYS = 365;
export const BACKTEST_MIN_BARS = 30;

// ── Market Sync Job Limits ──
export const SYNC_SENTIMENT_SYMBOL_LIMIT = 10;
export const SYNC_NEWS_SYMBOL_LIMIT = 10;
export const SYNC_NEWS_ARTICLE_LIMIT = 50;

// ── News Article Freshness (per-article refresh policy) ──
export const NEWS_STALE_THRESHOLD_HOURS = 6;
export const NEWS_MIN_FRESH_COUNT = 5;

// ── External Service Timeouts (centralized) ──
/** AI provider call timeout (non-streaming) */
export const AI_PROVIDER_TIMEOUT_MS = 30_000;
/** AI provider streaming timeout */
export const AI_STREAM_TIMEOUT_MS = 300_000;
/** Market data adapter request timeout */
export const MARKET_ADAPTER_TIMEOUT_MS = 15_000;
/** Database connection timeout */
export const DB_CONNECT_TIMEOUT_MS = 10_000;
/** Database connection retry attempts */
export const DB_CONNECT_MAX_RETRIES = 5;
/** Database connection retry base delay (exponential backoff) */
export const DB_CONNECT_RETRY_BASE_MS = 1_000;
/** Health check timeout for external services */
export const HEALTH_CHECK_TIMEOUT_MS = 5_000;

// ── Circuit Breaker for L3 Adapters (Round 2 — P3) ──
/** Number of consecutive failures before circuit opens */
export const CIRCUIT_BREAKER_FAILURE_THRESHOLD = 5;
/** How long (ms) circuit stays open before transitioning to half-open */
export const CIRCUIT_BREAKER_RESET_TIMEOUT_MS = 60_000;
/** Successful probes needed in half-open state to close circuit */
export const CIRCUIT_BREAKER_HALF_OPEN_SUCCESS = 2;

// ── Sensing Layer — Portfolio thresholds (Round 2) ──
export const PORTFOLIO_MIN_POSITION_WEIGHT_PCT = 1;
export const PORTFOLIO_SINGLE_STOCK_ALERT_PCT = 15;
export const PORTFOLIO_SECTOR_ALERT_PCT = 35;
export const PORTFOLIO_MIN_CASH_PCT = 5;
export const PORTFOLIO_DRIFT_THRESHOLD_PCT = 5;
export const PORTFOLIO_WEIGHT_CHANGE_THRESHOLD_PCT = 2;
export const MARKET_RECENT_NEWS_LIMIT = 5;
export const MARKET_SIGNAL_RELEVANCE_THRESHOLD = 0.5;
export const TRIGGER_COOLDOWN_MS = 5 * 60 * 1000;
export const USER_CONTEXT_COMPLETION_WINDOW_DAYS = 7;
export const USER_CONTEXT_RECENT_INTENTS_LIMIT = 3;

// ── Context-Aware Rule Engine (Round 2 — Phase 6) ──
/** Max drift-based rebalance tasks per run */
export const CONTEXT_MAX_DRIFT_TASKS = 5;
/** Max constraint-violation alert tasks per run */
export const CONTEXT_MAX_VIOLATION_TASKS = 3;
/** Max signal-based research tasks per run */
export const CONTEXT_MAX_SIGNAL_TASKS = 3;
/** Completion rate below which task volume is reduced */
export const CONTEXT_LOW_COMPLETION_THRESHOLD = 0.4;
/** Signal relevance score to generate a research task */
export const CONTEXT_SIGNAL_TASK_THRESHOLD = 0.7;

// ── Market Data Sync Scheduler (Round 2 — P0) ──

/** Sync intervals during US market trading hours (ms) */
export const SYNC_INTERVAL_QUOTES_TRADING = 5 * 60 * 1000;       // 5min
export const SYNC_INTERVAL_SNAPSHOT_TRADING = 5 * 60 * 1000;     // 5min
export const SYNC_INTERVAL_SENTIMENT_TRADING = 15 * 60 * 1000;   // 15min
export const SYNC_INTERVAL_NEWS_TRADING = 30 * 60 * 1000;        // 30min

/** Sync intervals outside trading hours (ms) */
export const SYNC_INTERVAL_QUOTES_OFF = 30 * 60 * 1000;          // 30min
export const SYNC_INTERVAL_SNAPSHOT_OFF = 30 * 60 * 1000;        // 30min
export const SYNC_INTERVAL_SENTIMENT_OFF = 60 * 60 * 1000;       // 60min
export const SYNC_INTERVAL_NEWS_OFF = 60 * 60 * 1000;            // 60min

/** Daily sync — sectors and movers (once per day) */
export const SYNC_INTERVAL_SECTORS = 24 * 60 * 60 * 1000;        // 24h
export const SYNC_INTERVAL_MOVERS = 24 * 60 * 60 * 1000;         // 24h

/** Health check interval */
export const SYNC_INTERVAL_HEALTH_CHECK = 5 * 60 * 1000;         // 5min

/** US market trading hours (ET) — 9:30 to 16:00, Mon-Fri */
export const MARKET_OPEN_HOUR = 9;
export const MARKET_OPEN_MINUTE = 30;
export const MARKET_CLOSE_HOUR = 16;
export const MARKET_CLOSE_MINUTE = 0;

// ═══════════════════════════════════════════════════════════
// SSOT Enums — Single authoritative source for all business enums.
// Schema (Drizzle), API (Zod), and Frontend MUST import from here.
// ═══════════════════════════════════════════════════════════

/** Strategy statuses */
export const STRATEGY_STATUSES = ['draft', 'active', 'paused', 'archived'] as const;
export type StrategyStatus = (typeof STRATEGY_STATUSES)[number];

/** Tactic statuses */
export const TACTIC_STATUSES = ['active', 'paused', 'completed', 'cancelled'] as const;
export type TacticStatus = (typeof TACTIC_STATUSES)[number];

/** Tactic action types */
export const TACTIC_ACTION_TYPES = ['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research'] as const;
export type TacticActionType = (typeof TACTIC_ACTION_TYPES)[number];

/** Tactic frequencies */
export const TACTIC_FREQUENCIES = ['once', 'daily', 'weekly', 'monthly', 'quarterly'] as const;
export type TacticFrequency = (typeof TACTIC_FREQUENCIES)[number];

/** Goal statuses */
export const GOAL_STATUSES = ['active', 'achieved', 'abandoned'] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

/** Portfolio types */
export const PORTFOLIO_TYPES = ['live', 'paper', 'mock'] as const;
export type PortfolioType = (typeof PORTFOLIO_TYPES)[number];

/** Asset types */
export const ASSET_TYPES = ['stock', 'etf', 'bond', 'crypto', 'cash'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

/** Execution intent types */
export const EXECUTION_INTENT_TYPES = ['buy', 'sell', 'rebalance'] as const;
export type ExecutionIntentType = (typeof EXECUTION_INTENT_TYPES)[number];

/** Risk levels */
export const RISK_LEVELS = ['low', 'medium', 'high'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** Execution intent statuses */
export const EXECUTION_STATUSES = ['proposed', 'approved', 'rejected'] as const;
export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];

/** Order types */
export const ORDER_TYPES = ['market', 'limit', 'stop'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

/** Order sides */
export const ORDER_SIDES = ['buy', 'sell'] as const;
export type OrderSide = (typeof ORDER_SIDES)[number];

/** Time in force */
export const TIME_IN_FORCE = ['day', 'gtc', 'ioc'] as const;
export type TimeInForce = (typeof TIME_IN_FORCE)[number];

/** Report types */
export const REPORT_TYPES = ['daily', 'weekly', 'monthly', 'strategy_review'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** Report statuses */
export const REPORT_STATUSES = ['generating', 'completed', 'failed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Task statuses */
export const TASK_STATUSES = ['pending', 'active', 'completed', 'skipped', 'expired'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Actor types (audit/events) */
export const ACTOR_TYPES = ['user', 'system', 'ai'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/** Market trend bias */
export const TREND_BIASES = ['bullish', 'neutral', 'bearish'] as const;
export type TrendBias = (typeof TREND_BIASES)[number];

/** News/sentiment values */
export const SENTIMENT_VALUES = ['positive', 'neutral', 'negative'] as const;
export type SentimentValue = (typeof SENTIMENT_VALUES)[number];

/** Sentiment regimes */
export const SENTIMENT_REGIMES = ['fear', 'neutral', 'greed'] as const;
export type SentimentRegime = (typeof SENTIMENT_REGIMES)[number];

/** Notification types */
export const NOTIFICATION_TYPES = ['info', 'warning', 'success', 'error', 'action'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** OHLCV timeframes */
export const OHLCV_TIMEFRAMES = ['daily', 'weekly', 'monthly'] as const;
export type OhlcvTimeframe = (typeof OHLCV_TIMEFRAMES)[number];

/** Financial statement types */
export const FINANCIAL_STATEMENT_TYPES = ['income', 'balance_sheet', 'cash_flow'] as const;
export type FinancialStatementType = (typeof FINANCIAL_STATEMENT_TYPES)[number];

/** Financial statement periods */
export const FINANCIAL_PERIODS = ['annual', 'quarterly'] as const;
export type FinancialPeriod = (typeof FINANCIAL_PERIODS)[number];

// ═══════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════
// Card Pipeline V2 — FEAT-15
// ═════��════════════════��════════════════════════════════════

/** Feature flag key for Card Pipeline V2 */
export const FF_CARD_PIPELINE_V2 = 'ff_card_pipeline_v2';

/** CardOrchestrator single-card timeout (ms) */
export const CARD_ORCHESTRATOR_TIMEOUT_MS = 30_000;

/** CardOrchestrator composite-card overall timeout (ms) */
export const COMPOSITE_CARD_TIMEOUT_MS = 60_000;

/** Individual slot timeout within composite card (ms) */
export const COMPOSITE_SLOT_TIMEOUT_MS = 20_000;

/** FormCage default TTL (ms) — 30 minutes */
export const FORM_CAGE_TTL_MS = 30 * 60 * 1000;

/** Maximum FormCage edit history snapshots */
export const FORM_CAGE_MAX_SNAPSHOTS = 10;

/** FormCage auto-save debounce interval (ms) */
export const FORM_CAGE_AUTO_SAVE_MS = 3_000;

/** Resolver types */
export const RESOLVER_TYPES = ['UD', 'LF', 'MK', 'CH', 'AN'] as const;
export type ResolverType = (typeof RESOLVER_TYPES)[number];

/** Composite layout types */
export const COMPOSITE_LAYOUTS = ['comparison', 'dashboard', 'drill_down', 'timeline'] as const;
export type CompositeLayout = (typeof COMPOSITE_LAYOUTS)[number];

/** Merge strategies for composite card slot scheduling */
export const MERGE_STRATEGIES = ['parallel', 'sequential', 'waterfall'] as const;
export type MergeStrategy = (typeof MERGE_STRATEGIES)[number];

/** FormCage statuses */
export const FORM_CAGE_STATUSES = ['caged', 'active', 'paused', 'published', 'expired'] as const;
export type FormCageStatus = (typeof FORM_CAGE_STATUSES)[number];

/** CardEvent types (SSE event discrimination) */
export const CARD_EVENT_TYPES = [
  'shell', 'composite_shell', 'slot_loading', 'slot_partial',
  'slot_ready', 'card_ready', 'card_error',
] as const;
export type CardEventType = (typeof CARD_EVENT_TYPES)[number];

// ─── Card Pipeline V2 — Confidence & Threshold Constants ────────────────────

/** Minimum entity confidence for form field pre-fill */
export const FORM_PREFILL_CONFIDENCE_MIN = 0.65;

/** High confidence threshold for card type inference */
export const INFERENCE_CONFIDENCE_HIGH = 0.85;

/** Low confidence threshold (below this, AI uses own judgment) */
export const INFERENCE_CONFIDENCE_LOW = 0.6;

/** Default pagination limit for UserData resolver queries */
export const UD_DEFAULT_PAGE_LIMIT = 50;

/** Default backtest initial capital ($) */
export const BACKTEST_DEFAULT_INITIAL_CAPITAL = 100_000;

/** Default SMA fast period for crossover strategy */
export const BACKTEST_DEFAULT_SMA_FAST = 10;

/** Default SMA slow period for crossover strategy */
export const BACKTEST_DEFAULT_SMA_SLOW = 30;

/** Default commission percentage (0.001 = 0.1%) */
export const BACKTEST_DEFAULT_COMMISSION_PCT = 0.001;

/** SSE event names — single source of truth for backend emitter + frontend normalizer */
export const SSE_EVENTS = {
  SESSION: 'session',
  EMOTION: 'emotion',
  STATE: 'state',
  CHUNK: 'chunk',
  CARD_SHELL: 'card_shell',
  CARD_DATA: 'card_data',
  CARD_ERROR: 'card_error',
  COMPOSITE_SHELL: 'composite_shell',
  SLOT_LOADING: 'slot_loading',
  SLOT_PARTIAL: 'slot_partial',
  SLOT_READY: 'slot_ready',
  DONE: 'done',
} as const;

// ═══════════════════════════════════════════════════════════

/** Valid strategy state transitions */
export const STRATEGY_TRANSITIONS: Record<string, readonly string[]> = {
  draft: ['active', 'archived'],
  active: ['paused', 'archived'],
  paused: ['active', 'archived'],
  archived: [],
};

/** Valid tactic state transitions */
export const TACTIC_TRANSITIONS: Record<string, readonly string[]> = {
  active: ['paused', 'completed', 'cancelled'],
  paused: ['active', 'cancelled'],
  completed: [],    // terminal
  cancelled: [],    // terminal
};

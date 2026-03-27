/**
 * Task Generation Context — Round 2 immutable context types.
 *
 * The TaskGenerationContext is an immutable, versioned snapshot of the world
 * at the moment a task generation run begins. All downstream modules
 * (M2 Rule Engine, M3 LLM Decomposer, M4 Validator, M5 Scorer) read the
 * same frozen Context — they never mutate it or fetch additional data.
 *
 * Produced by: S1 Portfolio Sensor + S2 Market Sensor + S3 User Context Sensor
 * Assembled by: S5 Snapshot Manager
 * Triggered by: S4 Event Triggering Layer
 */

import type {
  GenerationTrigger,
  VolatilityRegime,
  TacticSummary,
  OpenTaskSummary,
  ExecutionIntentSummary,
  SignalSummary,
  NewsSummary,
} from './task-generation.js';

// ── Top-Level Context ───────────────────────────────────

export interface TaskGenerationContext {
  /** Unique ID for this context snapshot — referenced by all downstream modules */
  context_id: string;
  generation_run_id: string;
  user_id: string;
  trigger: GenerationTrigger;
  /** ISO 8601 — frozen at context creation time */
  created_at: string;

  /** S1: Portfolio state */
  portfolio: PortfolioStateSnapshot;

  /** S2: Market environment */
  market: MarketEnvironmentSnapshot;

  /** S3: User context */
  user_context: UserContextSnapshot;

  /** Derived: constraint evaluation (S1 × strategy constraints) */
  constraint_evaluation: ConstraintEvaluation;

  /** Derived: drift report (S1 × tactic target allocations) */
  drift_report: DriftReport;
}

// ── S1: Portfolio State Snapshot ─────────────────────────

export interface PortfolioStateSnapshot {
  snapshot_id: string;
  snapshot_time: string;
  portfolio_id: string;
  total_value: number;
  cash_balance: number;
  cash_pct: number;
  positions: PositionDetail[];
  sector_weights: Record<string, number>;
  concentration_flags: string[];
  pnl_summary: PnlSummary;
  position_changes: PositionChanges;
}

export interface PositionDetail {
  symbol: string;
  asset_type: string;
  quantity: number;
  cost_basis: number;
  market_value: number;
  weight_pct: number;
  unrealized_pnl_pct: number;
  holding_days?: number;
}

export interface PnlSummary {
  total_unrealized_pnl: number;
  total_unrealized_pnl_pct: number;
  best_performer?: { symbol: string; pnl_pct: number };
  worst_performer?: { symbol: string; pnl_pct: number };
}

export interface PositionChanges {
  /** Symbols present now but absent in previous snapshot */
  added: string[];
  /** Symbols absent now but present in previous snapshot */
  removed: string[];
  /** Symbols whose weight changed by more than 2% since last snapshot */
  weight_changed: Array<{
    symbol: string;
    previous_weight_pct: number;
    current_weight_pct: number;
    delta_pct: number;
  }>;
  /** Whether any meaningful change was detected */
  has_changes: boolean;
}

/** Degradation metadata for sensor snapshots (ADR-009 T-008). */
export interface SensorDegradationMeta {
  /** Field names whose data source failed and fell back to defaults */
  degraded_fields: string[];
  /** ISO timestamp when degradation was detected */
  detected_at: string;
}

// ── S2: Market Environment Snapshot ─────────────────────

export interface MarketEnvironmentSnapshot {
  snapshot_id: string;
  snapshot_time: string;
  regime: VolatilityRegime;
  regime_changed: boolean;
  previous_regime?: VolatilityRegime;
  sentiment: SentimentSnapshot;
  key_indices: Record<string, IndexData>;
  relevant_signals: SignalSummary[];
  sector_heatmap: Record<string, SectorHeat>;
  recent_news_digest: NewsSummary[];
  /** Data freshness assessment — how stale is this market data? */
  data_freshness?: DataFreshness;
  /** Degradation metadata — which fields fell back to defaults due to errors (T-008) */
  _meta?: SensorDegradationMeta;
}

/** Freshness assessment for market data used in decision-making. */
export interface DataFreshness {
  /** Age of the most recent market snapshot in minutes */
  snapshot_age_minutes: number;
  /** Age of the most recent sentiment data in minutes */
  sentiment_age_minutes: number;
  /** Age of the most recent news item in minutes */
  news_age_minutes: number;
  /** Overall freshness status */
  status: 'fresh' | 'acceptable' | 'stale' | 'expired';
  /** Human-readable summary */
  summary: string;
}

export type SectorHeat = 'hot' | 'neutral' | 'cold';

export interface SentimentSnapshot {
  regime: 'fear' | 'neutral' | 'greed';
  fear_greed_index: number;
  confidence: number;
}

export interface IndexData {
  value: number;
  change_1d_pct: number;
  change_5d_pct?: number;
}

// ── S3: User Context Snapshot ───────────────────────────

export interface UserContextSnapshot {
  goal_summary?: string;
  strategy_summary?: string;
  strategy_id: string;
  active_tactics: TacticSummary[];
  open_tasks: OpenTaskSummary[];
  pending_executions: ExecutionIntentSummary[];
  /** Task completion rate over last 7 days (0.0–1.0) */
  completion_rate_7d: number;
  /** Recent conversation intents (e.g. 'portfolio_review', 'risk_check') */
  recent_intents: string[];
  preferences: UserPreferences;
  /** Degradation metadata — which fields fell back to defaults due to errors (T-008) */
  _meta?: SensorDegradationMeta;
}

export interface UserPreferences {
  risk_tolerance: 'conservative' | 'moderate' | 'aggressive';
  language?: string;
  notification_enabled?: boolean;
}

// ── Derived: Constraint Evaluation ──────────────────────

export interface ConstraintEvaluation {
  risk_tolerance: 'conservative' | 'moderate' | 'aggressive';
  max_single_position_pct: number;
  max_sector_concentration_pct: number;
  min_cash_pct: number;
  restricted_assets: string[];
  violations: ConstraintViolationItem[];
}

export interface ConstraintViolationItem {
  constraint_type: 'single_position' | 'sector_concentration' | 'cash_minimum' | 'restricted_asset';
  key: string;
  current_value: number;
  threshold_value: number;
  severity: 'violation' | 'warning' | 'approaching';
  description: string;
}

// ── Derived: Drift Report ───────────────────────────────

export interface DriftReport {
  /** Per-position drift items (only for tactics with target_allocation) */
  items: DriftItem[];
  /** RMS drift score: sqrt(mean(drift²)) */
  total_drift_score: number;
  /** Whether any position exceeds the drift threshold */
  has_actionable_drift: boolean;
}

export interface DriftItem {
  symbol: string;
  tactic_id: string;
  target_weight_pct: number;
  current_weight_pct: number;
  drift_pct: number;
  /** absolute drift exceeds threshold */
  actionable: boolean;
}

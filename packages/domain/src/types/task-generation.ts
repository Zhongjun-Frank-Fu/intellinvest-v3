/**
 * Task Generation Pipeline — TypeScript types.
 *
 * These types mirror the GPT Prompt Contract v0.1 input/output schemas
 * and provide the in-memory representations used across the pipeline:
 *   M1 Context Builder → M3 LLM Decomposer → M4 Validator → M5 Scorer → Orchestrator
 */

// ── Enum Types (mirrors constants in @intellinvest/config) ──

export type CandidateTaskType =
  | 'rebalance_review'
  | 'risk_alert'
  | 'watchlist_action'
  | 'research_task'
  | 'execution_check'
  | 'strategy_update_review';

export type PriorityHint = 'critical' | 'high' | 'medium' | 'low';

export type EvidenceRefType =
  | 'portfolio_snapshot'
  | 'market_snapshot'
  | 'signal'
  | 'news'
  | 'constraint'
  | 'tactic'
  | 'open_task';

export type VolatilityRegime = 'low_vol' | 'normal' | 'elevated_vol' | 'high_vol' | 'crisis';

export type GenerationTrigger =
  | 'scheduled_refresh'
  | 'market_event'
  | 'portfolio_change'
  | 'user_open_app'
  | 'user_chat_request'
  | 'goal_changed'
  | 'strategy_changed'
  | 'manual_recompute';

// ── Contract §3: TaskDecompositionInput ──────────────────

export interface TaskDecompositionInput {
  generation_run_id: string;
  user_id: string;
  generation_trigger: GenerationTrigger;
  generation_time: string; // ISO 8601

  goal_summary?: string;
  strategy_summary?: string;

  active_tactic: TacticSummary;
  portfolio_summary: PortfolioSummary;
  market_summary: MarketSummary;
  constraint_summary: ConstraintSummary;
  open_tasks: OpenTaskSummary[];
  recent_execution_intents: ExecutionIntentSummary[];
  decomposition_context: DecompositionContext;

  /** User preferences from chat semantic pipeline (Phase 2).
   *  Present when trigger = 'user_chat_request' and EnrichedContext is available. */
  user_preferences?: UserPreferences;
}

/** Semantic pipeline signals forwarded to task decomposition LLM. */
export interface UserPreferences {
  preferred_tickers?: string[];
  preferred_sectors?: string[];
  investment_style?: string;
  risk_tolerance?: string;
  time_horizon?: string;
}

export interface TacticSummary {
  tactic_id: string;
  tactic_type: string;
  description: string;
  target_allocation?: Record<string, {
    target_pct: number;
    lower_band: number;
    upper_band: number;
  }>;
  parameters?: Record<string, unknown>;
}

export interface PortfolioSummary {
  snapshot_id: string;
  snapshot_time: string;
  total_value: number;
  cash_pct: number;
  positions: PositionSummary[];
  sector_weights?: Record<string, number>;
  concentration_flags?: string[];
}

export interface PositionSummary {
  symbol: string;
  sector?: string;
  weight_pct: number;
  unrealized_pnl_pct?: number;
  holding_days?: number;
}

export interface MarketSummary {
  snapshot_id: string;
  snapshot_time: string;
  regime?: VolatilityRegime;
  key_indices?: Record<string, {
    value: number;
    change_1d_pct: number;
    change_5d_pct?: number;
  }>;
  relevant_signals?: SignalSummary[];
  recent_news_digest?: NewsSummary[];
}

export interface SignalSummary {
  signal_id: string;
  signal_type: string;
  summary: string;
  relevance_score: number;
}

export interface NewsSummary {
  headline: string;
  related_assets: string[];
  sentiment: 'positive' | 'neutral' | 'negative';
  published_at: string;
}

export interface ConstraintSummary {
  risk_tolerance?: 'conservative' | 'moderate' | 'aggressive';
  max_single_position_pct?: number;
  max_sector_concentration_pct?: number;
  min_cash_pct?: number;
  restricted_assets?: string[];
  active_constraints_triggered?: string[];
}

export interface OpenTaskSummary {
  task_id: string;
  task_type: string;
  title: string;
  target_assets: string[];
  status: string;
  created_at: string;
}

export interface ExecutionIntentSummary {
  intent_id: string;
  action: string;
  symbol: string;
  status: string;
}

export interface DecompositionContext {
  parent_candidate_id: string | null;
  current_depth: number;
  max_depth: number;
  expansion_reason: string;
}

// ── Contract §4: TaskDecompositionOutput ─────────────────

export interface TaskDecompositionOutput {
  candidates: CandidateTask[];
  decomposition_meta: DecompositionMeta;
}

export interface CandidateTask {
  candidate_id: string;
  task_type: CandidateTaskType;
  summary: string;
  reasoning: string;
  target_assets: string[];
  priority_hint: PriorityHint;
  evidence_refs: EvidenceRef[];
  needs_further_decomposition: boolean;
  expansion_hints?: string[];
  supersedes_task_id?: string | null;
  confidence?: number;
}

export interface EvidenceRef {
  ref_type: EvidenceRefType;
  ref_id: string;
  detail?: string;
}

export interface DecompositionMeta {
  tactic_id: string;
  depth: number;
  total_candidates: number;
  stopped_reason?: 'all_terminal' | 'max_depth_reached' | 'max_candidates_reached' | 'tactic_fully_covered';
  skipped_areas?: string[];
}

// ── M4: Validation Types ─────────────────────────────────

export interface ValidationResult {
  status: 'pass' | 'partial' | 'fail';
  valid_candidates: CandidateTask[];
  invalid_candidates: Array<{
    candidate: CandidateTask;
    errors: string[];
  }>;
  errors: string[];
}

// ── M5: Complexity Scoring Types ─────────────────────────

export type RouteDecision = 'A' | 'B' | 'C';

export interface ScoredCandidate {
  candidate: CandidateTask;
  complexity_score: number;
  route: RouteDecision;
}

// ── Pipeline Types ───────────────────────────────────────

export interface TaskGenerationRunResult {
  generation_run_id: string;
  tactic_id: string;
  trigger: GenerationTrigger;
  source: 'rule' | 'llm' | 'hybrid' | 'fallback';
  candidates_produced: number;
  candidates_valid: number;
  candidates_materialized: number;
  validation_result: ValidationResult['status'] | 'skipped';
  latency_ms: number;
  token_input?: number;
  token_output?: number;
}

/** Full pipeline result aggregating all tactics for a user. */
export interface TaskGenerationResult {
  user_id: string;
  runs: TaskGenerationRunResult[];
  total_tasks_created: number;
  total_daily_tasks_created: number;
  strategy_ids: string[];
}

// ── Task Refresh Types (Phase 5 — diff-based) ───────────

export interface TacticDiff {
  added: string[];    // new tactic IDs
  removed: string[];  // deleted tactic IDs
  changed: Array<{
    tactic_id: string;
    changed_fields: string[];
  }>;
  unchanged: string[];
}

export interface TaskRefreshPlan {
  tasks_to_cancel: string[];   // task IDs linked to removed tactics
  tasks_to_refresh: string[];  // task IDs linked to changed tactics
  tactics_to_generate: string[]; // new/changed tactic IDs needing generation
  refresh_reason: string;
}

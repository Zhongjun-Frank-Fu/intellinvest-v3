/**
 * Task Generator — Pure function that generates daily tasks from tactics.
 *
 * Zero I/O, fully deterministic, easily testable.
 * Scheduling rules:
 *   daily    → 1 task per day
 *   weekly   → 1 task per week (Mon-Sun window)
 *   monthly  → 1 task per month
 *   quarterly→ 1 task per quarter
 *   once     → 1 task ever (if no non-cancelled task exists)
 */

import type {
  TaskGenerationContext,
  DriftItem,
  ConstraintViolationItem,
  SignalSummary,
} from '@intellinvest/domain';
import {
  TASK_GENERATE_MAX_PER_TACTIC,
  TASK_GENERATE_MAX_TOTAL,
  CONTEXT_MAX_DRIFT_TASKS,
  CONTEXT_MAX_VIOLATION_TASKS,
  CONTEXT_MAX_SIGNAL_TASKS,
  CONTEXT_LOW_COMPLETION_THRESHOLD,
  CONTEXT_SIGNAL_TASK_THRESHOLD,
} from '@intellinvest/config';

// ─── Input / Output Types ──────────────────────────────

export interface TacticInput {
  id: string;
  title: string;
  description: string;
  actionType: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research';
  targetAsset: string | null;
  frequency: 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly';
  priority: number;
  status: string;
  parameters: Record<string, unknown> | null;
}

export interface ExistingTask {
  id: string;
  tacticId: string;
  scheduledDate: string | null; // from daily_tasks join
  status: string;
}

export interface NewTaskSpec {
  tacticId: string;
  title: string;
  description: string;
  actionType: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research' | 'alert';
  targetAsset?: string;
  targetQuantity?: string;
  scheduledDate: string;
  category: 'must' | 'should' | 'optional';
}

// ─── Helpers ───────────────────────────────────────────

/** Map tactic priority to task category. */
function priorityToCategory(priority: number): 'must' | 'should' | 'optional' {
  if (priority <= 2) return 'must';
  if (priority === 3) return 'should';
  return 'optional';
}

/** Get ISO week start (Monday) for a date. */
function weekStart(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDay(); // 0=Sun,1=Mon...
  const diff = day === 0 ? -6 : 1 - day; // Monday offset
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/** Get month key "YYYY-MM" from a date string. */
function monthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

/** Get quarter key "YYYY-Q1/Q2/Q3/Q4" from a date string. */
function quarterKey(dateStr: string): string {
  const month = parseInt(dateStr.slice(5, 7), 10);
  const q = Math.ceil(month / 3);
  return `${dateStr.slice(0, 4)}-Q${q}`;
}

/** Extract target quantity from tactic parameters if available. */
export function extractQuantity(tactic: TacticInput): string | undefined {
  const params = tactic.parameters;
  if (params && params.amount != null) return String(params.amount);
  if (params && params.quantity != null) return String(params.quantity);
  return undefined;
}

/**
 * Build task title + description from tactic, differentiated by action_type.
 *
 * Trade types (buy/sell/rebalance):
 *   Title: "Buy $500 NVDA" or "Rebalance BND allocation"
 *   Desc:  Tactic description + quantity context
 *
 * Monitor types (monitor/hold/alert):
 *   Title: "Check AAPL — Mar 25"
 *   Desc:  Tactic description
 *
 * Research types (research):
 *   Title: "Research AMD: sector comparison"
 *   Desc:  Full tactic description
 */
export function buildTaskContent(
  tactic: TacticInput,
  today: string,
): { title: string; description: string } {
  const asset = tactic.targetAsset ?? '';
  const quantity = extractQuantity(tactic);
  const dateLabel = formatShortDate(today);

  switch (tactic.actionType) {
    // ── Trade ──────────────────────────────────────────
    case 'buy':
    case 'sell':
    case 'rebalance': {
      const verb = tactic.actionType.charAt(0).toUpperCase() + tactic.actionType.slice(1);
      const amountStr = quantity ? ` $${quantity}` : '';
      const assetStr = asset ? ` ${asset}` : '';
      const title = `${verb}${amountStr}${assetStr}`.trim() || tactic.title;
      const desc = tactic.description + (quantity ? ` (target: $${quantity})` : '');
      return { title, description: desc };
    }

    // ── Monitor ───────────────────────────────────────
    case 'monitor':
    case 'hold': {
      const subject = asset || summarize(tactic.description, 40);
      const title = `Check ${subject} — ${dateLabel}`;
      return { title, description: tactic.description };
    }

    // ── Research ──────────────────────────────────────
    case 'research': {
      const topic = asset || 'portfolio';
      const brief = summarize(tactic.description, 50);
      const title = `Research ${topic}: ${brief}`;
      return { title, description: tactic.description };
    }

    default:
      return { title: tactic.title, description: tactic.description };
  }
}

/** Format YYYY-MM-DD to short label like "Mar 25". */
function formatShortDate(dateStr: string): string {
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const month = parseInt(dateStr.slice(5, 7), 10) - 1;
  const day = parseInt(dateStr.slice(8, 10), 10);
  return `${months[month]} ${day}`;
}

/** Truncate text to maxLen, appending "…" if needed. */
function summarize(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1).replace(/\s+$/, '') + '…';
}

// ─── Main Generator ────────────────────────────────────

export function generateTasksFromTactics(
  tactics: TacticInput[],
  existingTasks: ExistingTask[],
  today: string, // YYYY-MM-DD
): NewTaskSpec[] {
  const activeTactics = tactics.filter(t => t.status === 'active');
  const results: NewTaskSpec[] = [];

  // Group existing non-cancelled tasks by tactic ID
  const tasksByTactic = new Map<string, ExistingTask[]>();
  for (const t of existingTasks) {
    if (t.status === 'cancelled') continue;
    const list = tasksByTactic.get(t.tacticId) ?? [];
    list.push(t);
    tasksByTactic.set(t.tacticId, list);
  }

  for (const tactic of activeTactics) {
    const existing = tasksByTactic.get(tactic.id) ?? [];

    // Enforce per-tactic limit
    const pendingActive = existing.filter(t => t.status === 'pending' || t.status === 'active' || t.status === 'in_progress');
    if (pendingActive.length >= TASK_GENERATE_MAX_PER_TACTIC) continue;

    // Check if we should generate based on frequency
    const shouldGenerate = checkFrequency(tactic.frequency, existing, today);
    if (!shouldGenerate) continue;

    // Enforce total limit
    if (results.length >= TASK_GENERATE_MAX_TOTAL) break;

    const content = buildTaskContent(tactic, today);
    results.push({
      tacticId: tactic.id,
      title: content.title,
      description: content.description,
      actionType: tactic.actionType,
      targetAsset: tactic.targetAsset ?? undefined,
      targetQuantity: extractQuantity(tactic),
      scheduledDate: today,
      category: priorityToCategory(tactic.priority),
    });
  }

  return results;
}

/** Determine whether a new task should be generated for this frequency. */
function checkFrequency(
  frequency: TacticInput['frequency'],
  existing: ExistingTask[],
  today: string,
): boolean {
  switch (frequency) {
    case 'daily':
      // Generate if no task scheduled for today
      return !existing.some(t => t.scheduledDate === today);

    case 'weekly': {
      const ws = weekStart(today);
      return !existing.some(t => {
        if (!t.scheduledDate) return false;
        return weekStart(t.scheduledDate) === ws;
      });
    }

    case 'monthly': {
      const mk = monthKey(today);
      return !existing.some(t => {
        if (!t.scheduledDate) return false;
        return monthKey(t.scheduledDate) === mk;
      });
    }

    case 'quarterly': {
      const qk = quarterKey(today);
      return !existing.some(t => {
        if (!t.scheduledDate) return false;
        return quarterKey(t.scheduledDate) === qk;
      });
    }

    case 'once':
      // Generate only if no non-cancelled tasks exist at all
      return existing.length === 0;

    default:
      return false;
  }
}

// ─── Context-Aware Rule Engine (Phase 6) ────────────────
//
// Pure function: reads the frozen TaskGenerationContext and produces
// additional tasks driven by drift, constraint violations, regime
// changes, and high-relevance signals.
//
// These tasks supplement (not replace) the frequency-based tasks
// from generateTasksFromTactics above.

export interface ContextAwareResult {
  tasks: NewTaskSpec[];
  /** Human-readable reasons for each generated task category */
  reasons: string[];
}

/**
 * Generate context-aware tasks from the immutable TaskGenerationContext.
 * Pure function — zero I/O, fully deterministic.
 */
export function generateContextAwareTasks(
  context: TaskGenerationContext,
  today: string,
): ContextAwareResult {
  const tasks: NewTaskSpec[] = [];
  const reasons: string[] = [];

  // Check if user has low completion rate — reduce volume
  const lowCompletion = context.user_context.completion_rate_7d < CONTEXT_LOW_COMPLETION_THRESHOLD;

  // 1. Drift-based rebalance tasks
  const driftTasks = generateDriftTasks(context, today);
  if (driftTasks.length > 0) {
    const limit = lowCompletion ? Math.ceil(CONTEXT_MAX_DRIFT_TASKS / 2) : CONTEXT_MAX_DRIFT_TASKS;
    tasks.push(...driftTasks.slice(0, limit));
    reasons.push(`Drift: ${driftTasks.length} actionable positions (${tasks.length} tasks generated)`);
  }

  // 2. Constraint violation tasks
  const violationTasks = generateViolationTasks(context, today);
  if (violationTasks.length > 0) {
    // Violations are always high priority — don't reduce for low completion
    tasks.push(...violationTasks.slice(0, CONTEXT_MAX_VIOLATION_TASKS));
    reasons.push(`Violations: ${violationTasks.length} constraint violations detected`);
  }

  // 3. Regime change task
  const regimeTask = generateRegimeChangeTask(context, today);
  if (regimeTask) {
    tasks.push(regimeTask);
    reasons.push(`Regime: changed from ${context.market.previous_regime ?? 'unknown'} to ${context.market.regime}`);
  }

  // 4. Signal-based research tasks (skip if user is behind on tasks)
  if (!lowCompletion) {
    const signalTasks = generateSignalTasks(context, today);
    if (signalTasks.length > 0) {
      tasks.push(...signalTasks.slice(0, CONTEXT_MAX_SIGNAL_TASKS));
      reasons.push(`Signals: ${signalTasks.length} high-relevance signals`);
    }
  }

  return { tasks, reasons };
}

// ── Drift Tasks ──────────────────────────────────────────

function generateDriftTasks(
  context: TaskGenerationContext,
  today: string,
): NewTaskSpec[] {
  if (!context.drift_report.has_actionable_drift) return [];

  const actionableItems = context.drift_report.items
    .filter(d => d.actionable)
    .sort((a, b) => Math.abs(b.drift_pct) - Math.abs(a.drift_pct));

  return actionableItems.map(item => driftItemToTask(item, context, today));
}

function driftItemToTask(
  item: DriftItem,
  context: TaskGenerationContext,
  today: string,
): NewTaskSpec {
  const direction = item.drift_pct > 0 ? 'overweight' : 'underweight';
  const action: NewTaskSpec['actionType'] = item.drift_pct > 0 ? 'sell' : 'buy';

  return {
    tacticId: item.tactic_id,
    title: `Rebalance ${item.symbol}: ${direction} by ${Math.abs(item.drift_pct).toFixed(1)}%`,
    description: `${item.symbol} is at ${item.current_weight_pct}% vs target ${item.target_weight_pct}%. ` +
      `Portfolio drift score: ${context.drift_report.total_drift_score}. ` +
      `Consider ${action === 'sell' ? 'trimming' : 'adding to'} position.`,
    actionType: 'rebalance',
    targetAsset: item.symbol,
    scheduledDate: today,
    category: Math.abs(item.drift_pct) > 10 ? 'must' : 'should',
  };
}

// ── Constraint Violation Tasks ───────────────────────────

function generateViolationTasks(
  context: TaskGenerationContext,
  today: string,
): NewTaskSpec[] {
  const violations = context.constraint_evaluation.violations
    .filter(v => v.severity === 'violation' || v.severity === 'warning')
    .sort((a, b) => severityRank(a.severity) - severityRank(b.severity));

  return violations.map(v => violationToTask(v, today));
}

function severityRank(severity: ConstraintViolationItem['severity']): number {
  return severity === 'violation' ? 0 : severity === 'warning' ? 1 : 2;
}

function violationToTask(
  violation: ConstraintViolationItem,
  today: string,
): NewTaskSpec {
  const categoryMap: Record<ConstraintViolationItem['severity'], NewTaskSpec['category']> = {
    violation: 'must',
    warning: 'should',
    approaching: 'optional',
  };

  const actionMap: Record<ConstraintViolationItem['constraint_type'], NewTaskSpec['actionType']> = {
    single_position: 'rebalance',
    sector_concentration: 'rebalance',
    cash_minimum: 'sell',
    restricted_asset: 'sell',
  };

  return {
    tacticId: '', // No specific tactic — portfolio-level constraint
    title: `Risk Alert: ${violation.description}`,
    description: `Constraint ${violation.constraint_type} violated: ${violation.key} ` +
      `at ${violation.current_value}% (threshold: ${violation.threshold_value}%). ` +
      `Severity: ${violation.severity}.`,
    actionType: actionMap[violation.constraint_type] ?? 'alert',
    targetAsset: violation.constraint_type !== 'cash_minimum' ? violation.key : undefined,
    scheduledDate: today,
    category: categoryMap[violation.severity],
  };
}

// ── Regime Change Task ───────────────────────────────────

function generateRegimeChangeTask(
  context: TaskGenerationContext,
  today: string,
): NewTaskSpec | null {
  if (!context.market.regime_changed) return null;

  const regime = context.market.regime;
  const isCrisis = regime === 'crisis' || regime === 'high_vol';

  return {
    tacticId: '',
    title: `Market Regime Change: ${context.market.previous_regime ?? 'unknown'} → ${regime}`,
    description: `Market volatility regime shifted to ${regime}. ` +
      `Fear/Greed Index: ${context.market.sentiment.fear_greed_index}. ` +
      `Review portfolio exposure and risk parameters.`,
    actionType: isCrisis ? 'alert' : 'research',
    scheduledDate: today,
    category: isCrisis ? 'must' : 'should',
  };
}

// ── Signal-Based Tasks ───────────────────────────────────

function generateSignalTasks(
  context: TaskGenerationContext,
  today: string,
): NewTaskSpec[] {
  const highRelevanceSignals = context.market.relevant_signals
    .filter(s => s.relevance_score >= CONTEXT_SIGNAL_TASK_THRESHOLD)
    .sort((a, b) => b.relevance_score - a.relevance_score);

  return highRelevanceSignals.map(s => signalToTask(s, today));
}

function signalToTask(
  signal: SignalSummary,
  today: string,
): NewTaskSpec {
  const typeActionMap: Record<string, NewTaskSpec['actionType']> = {
    technical_breakout: 'monitor',
    analyst_upgrade: 'research',
    analyst_downgrade: 'research',
    earnings_upcoming: 'research',
    economic_event: 'research',
    news_sentiment_cluster: 'monitor',
    sector_rotation: 'research',
  };

  // Extract target asset from signal_id if present (e.g. "tech_overbought_AAPL")
  const parts = signal.signal_id.split('_');
  const maybeSymbol = parts[parts.length - 1];
  const isSymbol = maybeSymbol !== undefined
    && maybeSymbol.length <= 5
    && maybeSymbol === maybeSymbol.toUpperCase()
    && /^[A-Z]+$/.test(maybeSymbol);

  return {
    tacticId: '',
    title: `Signal: ${signal.summary}`,
    description: `${signal.signal_type}: ${signal.summary} (relevance: ${signal.relevance_score})`,
    actionType: typeActionMap[signal.signal_type] ?? 'research',
    targetAsset: isSymbol ? maybeSymbol : undefined,
    scheduledDate: today,
    category: signal.relevance_score >= 0.9 ? 'should' : 'optional',
  };
}

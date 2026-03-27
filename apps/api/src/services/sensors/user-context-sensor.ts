/**
 * S3: User Context Sensor — Reads user goals, strategies, tactics,
 * open tasks, execution intents, completion rate, recent intents, preferences.
 *
 * Outputs UserContextSnapshot — the "who" dimension of the generation context.
 */

import type { Container } from '../../container.js';
import type {
  UserContextSnapshot,
  UserPreferences,
  TacticSummary,
  OpenTaskSummary,
  ExecutionIntentSummary,
  SensorDegradationMeta,
} from '@intellinvest/domain';
import {
  USER_CONTEXT_COMPLETION_WINDOW_DAYS,
  USER_CONTEXT_RECENT_INTENTS_LIMIT,
} from '@intellinvest/config';

// ── Public API ───────────────────────────────────────────

export async function senseUserContext(
  userId: string,
  strategyId: string,
  container: Container,
): Promise<UserContextSnapshot> {
  // Track which data sources degraded (T-008: transparency)
  const degradedFields: string[] = [];

  const [
    goalAndStrategy,
    activeTactics,
    openTasks,
    pendingExecutions,
    completionRate,
    recentIntents,
    preferences,
  ] = await Promise.all([
    buildGoalAndStrategySummary(userId, strategyId, container, degradedFields),
    buildActiveTactics(strategyId, container),
    buildOpenTasks(userId, container),
    buildPendingExecutions(userId, container),
    computeCompletionRate(userId, container),
    extractRecentIntents(userId, container),
    buildPreferences(userId, strategyId, container),
  ]);

  // Build degradation metadata (T-008)
  const meta: SensorDegradationMeta | undefined = degradedFields.length > 0
    ? { degraded_fields: degradedFields, detected_at: new Date().toISOString() }
    : undefined;

  return {
    goal_summary: goalAndStrategy.goalSummary,
    strategy_summary: goalAndStrategy.strategySummary,
    strategy_id: strategyId,
    active_tactics: activeTactics,
    open_tasks: openTasks,
    pending_executions: pendingExecutions,
    completion_rate_7d: completionRate,
    recent_intents: recentIntents,
    preferences,
    _meta: meta,
  };
}

// ── Goal & Strategy Summary ─────────────────────────────

async function buildGoalAndStrategySummary(
  userId: string,
  strategyId: string,
  container: Container,
  degradedFields: string[],
): Promise<{ goalSummary?: string; strategySummary?: string }> {
  const { strategyRepo, goalRepo } = container;

  const strategies = await strategyRepo.findActiveByUserId(userId).catch(() => {
    degradedFields.push('goal_summary', 'strategy_summary');
    return [];
  });
  const strategy = strategies.find(s => s.id === strategyId);
  if (!strategy) return {};

  const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
  const latestVersion = versions.sort((a, b) => b.version - a.version)[0];

  let goalSummary: string | undefined;
  if (strategy.goalId) {
    const goal = await goalRepo.findById(strategy.goalId);
    if (goal) {
      goalSummary = [
        goal.title,
        goal.description,
        goal.targetAmount ? `Target: ${goal.targetAmount}` : null,
        goal.targetDate ? `By: ${goal.targetDate}` : null,
      ].filter(Boolean).join('. ');
    }
  }

  const strategySummary = latestVersion
    ? `${strategy.name}: ${latestVersion.methodology}`
    : strategy.name;

  return { goalSummary, strategySummary };
}

// ── Active Tactics ──────────────────────────────────────

async function buildActiveTactics(
  strategyId: string,
  container: Container,
): Promise<TacticSummary[]> {
  const { tacticRepo, strategyRepo } = container;

  // Get latest version's tactics
  const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
  const latestVersion = versions.sort((a, b) => b.version - a.version)[0];
  if (!latestVersion) return [];

  const tactics = await tacticRepo.findByStrategyId(strategyId);

  return tactics
    .filter(t => t.status === 'active')
    .map(t => {
      const params = t.parameters as Record<string, unknown> | null;
      return {
        tactic_id: t.id,
        tactic_type: t.actionType,
        description: t.description,
        parameters: params ?? undefined,
        // Include target_allocation if present in parameters
        target_allocation: extractTargetAllocation(params),
      };
    });
}

function extractTargetAllocation(
  params: Record<string, unknown> | null,
): TacticSummary['target_allocation'] | undefined {
  if (!params) return undefined;
  const alloc = params.target_allocation ?? params.targetAllocation;
  if (!alloc || typeof alloc !== 'object') return undefined;
  return alloc as TacticSummary['target_allocation'];
}

// ── Open Tasks ──────────────────────────────────────────

async function buildOpenTasks(
  userId: string,
  container: Container,
): Promise<OpenTaskSummary[]> {
  const { dailyTaskRepo } = container;

  const today = new Date().toISOString().slice(0, 10);
  const endDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const tasks = await dailyTaskRepo.findByDateRangeAndUser(userId, today, endDate, 20, 0);

  return tasks
    .filter(t => t.dailyTask.status === 'pending' || t.dailyTask.status === 'in_progress')
    .map(t => ({
      task_id: t.task.id,
      task_type: t.task.actionType ?? 'monitor',
      title: t.task.title,
      target_assets: t.task.targetAsset ? [t.task.targetAsset] : [],
      status: t.dailyTask.status,
      created_at: t.task.createdAt,
    }));
}

// ── Pending Executions ──────────────────────────────────

async function buildPendingExecutions(
  userId: string,
  container: Container,
): Promise<ExecutionIntentSummary[]> {
  const { executionRepo } = container;

  const pending = await executionRepo.findPendingByUserId(userId, 10);

  return pending.map(ei => ({
    intent_id: ei.id,
    action: ei.intentType,
    symbol: ei.symbol,
    status: ei.status,
  }));
}

// ── Completion Rate ─────────────────────────────────────

async function computeCompletionRate(
  userId: string,
  container: Container,
): Promise<number> {
  const { dailyTaskRepo } = container;

  const today = new Date();
  const windowStart = new Date(
    today.getTime() - USER_CONTEXT_COMPLETION_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString().slice(0, 10);
  const todayStr = today.toISOString().slice(0, 10);

  try {
    const tasks = await dailyTaskRepo.findByDateRangeAndUser(userId, windowStart, todayStr, 100, 0);

    if (tasks.length === 0) return 1.0; // No tasks = perfect rate (don't penalize)

    const completed = tasks.filter(t =>
      t.dailyTask.status === 'completed',
    ).length;

    return Math.round((completed / tasks.length) * 100) / 100;
  } catch {
    return 1.0; // Default to perfect on error
  }
}

// ── Recent Conversation Intents ─────────────────────────

async function extractRecentIntents(
  userId: string,
  container: Container,
): Promise<string[]> {
  const { conversationRepo } = container;

  try {
    const conversations = await conversationRepo.findByUser(userId, USER_CONTEXT_RECENT_INTENTS_LIMIT);

    const intents: string[] = [];
    for (const conv of conversations) {
      // Extract intent from conversation metadata or session state
      const state = await conversationRepo.getSessionState(conv.id);
      if (state) {
        try {
          const parsed = JSON.parse(state) as Record<string, unknown>;
          const intent = parsed.intent ?? parsed.last_intent;
          if (typeof intent === 'string' && intent) {
            intents.push(intent);
          }
        } catch {
          // Not JSON — ignore
        }
      }
    }

    return [...new Set(intents)]; // Deduplicate
  } catch {
    return [];
  }
}

// ── User Preferences ────────────────────────────────────

async function buildPreferences(
  userId: string,
  strategyId: string,
  container: Container,
): Promise<UserPreferences> {
  const { settingsRepo, strategyRepo } = container;

  // Get risk tolerance from strategy version
  let riskTolerance: UserPreferences['risk_tolerance'] = 'moderate';
  try {
    const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
    const latest = versions.sort((a, b) => b.version - a.version)[0];
    if (latest) {
      const riskParams = (latest.riskParameters ?? {}) as Record<string, unknown>;
      const rt = String(riskParams.risk_tolerance ?? riskParams.riskTolerance ?? 'moderate');
      if (rt === 'conservative' || rt === 'moderate' || rt === 'aggressive') {
        riskTolerance = rt;
      }
    }
  } catch {
    // Default moderate
  }

  // Get user settings
  let language: string | undefined;
  let notificationEnabled: boolean | undefined;
  try {
    const settings = await settingsRepo.getByUserId(userId);
    if (settings) {
      const data = settings as Record<string, unknown>;
      language = data.language as string | undefined;
      notificationEnabled = data.notificationsEnabled as boolean | undefined;
    }
  } catch {
    // Defaults
  }

  return {
    risk_tolerance: riskTolerance,
    language,
    notification_enabled: notificationEnabled,
  };
}

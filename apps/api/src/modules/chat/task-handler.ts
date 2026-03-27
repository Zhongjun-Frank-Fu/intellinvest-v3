/**
 * Chat→Task Bridge Handler (FEAT-9)
 *
 * Handles task management commands detected in chat messages.
 * Sub-intents: today, generate, complete, summary.
 * Flow: intent detection → parameter extraction → sub-intent routing → DB operation → card response
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { safePublish } from '../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { runTaskGeneration } from '../../services/task-generation-orchestrator.js';
import {
  TASK_SETUP_TIMEOUT_MS,
  TASK_GENERATE_MAX_PER_TACTIC,
  TASK_GENERATE_MAX_TOTAL,
  TASK_SUMMARY_DEFAULT_RANGE,
  TASK_MATCH_SCORE_THRESHOLD,
  TASK_MATCH_CONFIDENT_SCORE,
  TASK_MATCH_SCORE_EXACT_TITLE,
  TASK_MATCH_SCORE_TITLE_CONTAINS,
  TASK_MATCH_SCORE_TITLE_REVERSE,
  TASK_MATCH_SCORE_ASSET,
  TASK_MATCH_SCORE_ACTION_TYPE,
  TASK_MATCH_SCORE_CATEGORY,
  TASK_TITLE_MAX_LENGTH,
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_GENERATION_PERIOD,
  TASK_GENERATION_MARKET_DEFAULT,
} from '@intellinvest/config';
import { z } from 'zod';

/** Zod schema for runtime validation of AI-extracted task setup parameters */
const taskSetupSchema = z.object({
  intent_subtype: z.enum(['today', 'generate', 'complete', 'summary']),
  strategy_name: z.string().nullable().default(null),
  task_identifier: z.string().nullable().default(null),
  action: z.enum(['complete', 'skip']).nullable().default('complete'),
  note: z.string().nullable().default(null),
  time_range: z.enum(['today', 'this_week', 'this_month']).nullable().default('today'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  confidence: z.number().min(0).max(1).default(0.5),
});

/** AI-extracted task setup parameters */
type TaskSetupResult = z.infer<typeof taskSetupSchema>;

/**
 * Map action_type to Material Symbols icon name.
 */
function actionTypeIcon(actionType: string): string {
  const icons: Record<string, string> = {
    buy: 'shopping_cart',
    sell: 'sell',
    hold: 'front_hand',
    rebalance: 'balance',
    monitor: 'monitoring',
    research: 'search',
    alert: 'notifications',
  };
  return icons[actionType] ?? 'task_alt';
}

/**
 * Parse a YYYY-MM-DD string into epoch millis (UTC noon to avoid TZ edge cases).
 */
function dateToMs(d: string): number {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, day, 12);
}

/**
 * Format epoch millis back to YYYY-MM-DD.
 */
function msToDate(ms: number): string {
  const d = new Date(ms);
  return d.toISOString().slice(0, 10);
}

/**
 * Find the first active tactic for a user (fallback for tasks without explicit tactic_id).
 */
async function findDefaultTacticForUser(userId: string, container: Container): Promise<string | null> {
  const strategies = await container.strategyRepo.findActiveByUserId(userId);
  for (const s of strategies) {
    const tactics = await container.tacticRepo.findByStrategyId(String(s.id));
    if (tactics.length > 0) return String(tactics[0]!.id);
  }
  return null;
}

// ─── Language Detection (Fix #1: Respond in user's language) ────────────────

/** Detect primary language from user message text. */
function detectLanguage(text: string): 'zh' | 'en' {
  // Count CJK characters vs ASCII letters
  const cjk = (text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length;
  const ascii = (text.match(/[a-zA-Z]/g) ?? []).length;
  return cjk > ascii * 0.3 ? 'zh' : 'en';
}

/** Bilingual response text lookup keyed by language. */
const i18n = {
  no_pending_tasks: {
    zh: '今天没有待处理的任务。所有任务都已完成或跳过了！',
    en: 'No pending tasks for today. All tasks have been completed or skipped!',
  },
  no_active_strategy: {
    zh: '您还没有活跃的投资策略，无法创建任务。请先创建策略。',
    en: 'You don\'t have any active strategies yet. Please create a strategy first before creating tasks.',
  },
  no_active_strategy_for_tasks: {
    zh: '您还没有活跃的投资策略，因此没有可执行的任务。试试先创建一个投资策略吧！',
    en: 'You don\'t have any active strategies, so there are no executable tasks. Try creating an investment strategy first!',
  },
  no_tasks_today: (date: string, stratCount: number) => ({
    zh: `今天（${date}）暂时没有待办任务。您有 ${stratCount} 个活跃策略，需要我帮您生成执行任务吗？`,
    en: `No tasks scheduled for today (${date}). You have ${stratCount} active strategies — would you like me to generate execution tasks?`,
  }),
  tasks_today: (date: string, total: number, completed: number) => ({
    zh: `今天（${date}）有 ${total} 个投资任务${completed > 0 ? `，已完成 ${completed} 个` : ''}：`,
    en: `You have ${total} investment task${total > 1 ? 's' : ''} for today (${date})${completed > 0 ? `, ${completed} completed` : ''}:`,
  }),
  provide_task_title: {
    zh: '请提供任务名称。',
    en: 'Please provide a task title.',
  },
  task_created: (title: string) => ({
    zh: `已创建任务「${title}」！`,
    en: `Task "${title}" created!`,
  }),
  task_completed_text: (title: string, note: string | null) => ({
    zh: `已完成「${title}」${note ? ` (备注: ${note})` : ''}`,
    en: `Completed "${title}"${note ? ` (note: ${note})` : ''}`,
  }),
  task_skipped_text: (title: string, note: string | null) => ({
    zh: `已跳过「${title}」${note ? ` (备注: ${note})` : ''}`,
    en: `Skipped "${title}"${note ? ` (note: ${note})` : ''}`,
  }),
  no_match: (identifier: string) => ({
    zh: `没有找到匹配「${identifier}」的任务。`,
    en: `No task matching "${identifier}" was found.`,
  }),
  multiple_pending: (count: number, action: string) => ({
    zh: `您今天有 ${count} 个待处理任务，请告诉我要${action === 'skip' ? '跳过' : '完成'}哪一个：`,
    en: `You have ${count} pending tasks today. Which one would you like to ${action === 'skip' ? 'skip' : 'complete'}?`,
  }),
  multiple_match: (action: string) => ({
    zh: `找到多个匹配的任务，请确认要${action === 'skip' ? '跳过' : '完成'}哪一个：`,
    en: `Found multiple matching tasks. Which one would you like to ${action === 'skip' ? 'skip' : 'complete'}?`,
  }),
  task_action_failed: {
    zh: '任务操作失败，请稍后重试。',
    en: 'Task operation failed. Please try again later.',
  },
  task_not_found: {
    zh: '未找到该任务或无权操作。',
    en: 'Task not found or you don\'t have permission to modify it.',
  },
  no_strategy_for_generate: {
    zh: '您还没有活跃的投资策略。需要先创建策略才能生成执行任务。',
    en: 'You don\'t have any active strategies. Please create a strategy first before generating tasks.',
  },
  ai_unavailable: (date: string, total: number) => ({
    zh: total > 0
      ? `AI 分析暂时不可用，以下是今天（${date}）的 ${total} 个任务：`
      : `AI 分析暂时不可用。今天（${date}）暂无待办任务。`,
    en: total > 0
      ? `AI analysis is temporarily unavailable. Here are your ${total} task${total > 1 ? 's' : ''} for today (${date}):`
      : `AI analysis is temporarily unavailable. No tasks scheduled for today (${date}).`,
  }),
  ai_unavailable_fallback: {
    zh: '任务操作暂时不可用，请稍后再试或前往任务页面查看。',
    en: 'Task operations are temporarily unavailable. Please try again later or visit the tasks page.',
  },
  remaining_pending: (count: number) => ({
    zh: `还有 ${count} 个待处理`,
    en: `${count} pending remaining`,
  }),
  no_records_period: (period: string) => ({
    zh: `${period}还没有任务记录。需要帮您生成执行任务吗？`,
    en: `No task records for ${period}. Would you like me to generate execution tasks?`,
  }),
  tasks_generated: (stratName: string, count: number, autoTactics: boolean) => ({
    zh: `已为策略「${stratName}」通过 AI 规划 ${count} 个执行任务${autoTactics ? '（同时自动生成了战术规则）' : ''}，请确认后加入任务列表：`,
    en: `AI has planned ${count} execution task${count > 1 ? 's' : ''} for strategy "${stratName}"${autoTactics ? ' (tactics were auto-generated)' : ''}. Please review and add them to your task list:`,
  }),
  no_new_tasks: (stratName: string) => ({
    zh: `策略「${stratName}」当前没有需要生成的新任务。所有频率窗口已覆盖。`,
    en: `Strategy "${stratName}" has no new tasks to generate. All frequency windows are covered.`,
  }),
  no_version_data: (stratName: string) => ({
    zh: `策略「${stratName}」还没有版本数据，无法生成任务。请先完善策略。`,
    en: `Strategy "${stratName}" has no version data. Please complete the strategy setup first.`,
  }),
  period_label: (timeRange: string) => ({
    zh: timeRange === 'today' ? '今天' : timeRange === 'this_week' ? '本周' : '本月',
    en: timeRange === 'today' ? 'today' : timeRange === 'this_week' ? 'this week' : 'this month',
  }),
  // Button/action labels
  label_create_strategy: { zh: '创建策略', en: 'Create Strategy' },
  label_view_tasks: { zh: '查看任务', en: 'View Tasks' },
  label_view_all_tasks: { zh: '查看所有任务', en: 'View All Tasks' },
  label_view_strategies: { zh: '查看策略', en: 'View Strategies' },
  label_generate_tasks: { zh: '生成任务', en: 'Generate Tasks' },
  label_add_all: { zh: '全部加入任务列表', en: 'Add All to Task List' },
  label_regenerate: (stratName: string) => ({
    zh: `重新生成 ${stratName} 的执行任务`,
    en: `Regenerate tasks for ${stratName}`,
  }),
  card_title_new_task: { zh: '新任务已创建', en: 'New Task Created' },
  card_title_today: { zh: '今日任务', en: "Today's Tasks" },
  card_title_completed: { zh: '任务已完成', en: 'Task Completed' },
  card_title_skipped: { zh: '任务已跳过', en: 'Task Skipped' },
  card_title_proposals: { zh: '任务建议', en: 'Task Proposals' },
} as const;

/** Helper: resolve i18n entry for a detected language. */
function t(entry: { zh: string; en: string }, lang: 'zh' | 'en'): string {
  return entry[lang];
}

/** Raw task proposal from AI before date shifting / persistence */
interface TaskProposal {
  title: string;
  description?: string;
  action_type: string;
  target_asset: string | null;
  target_quantity: string | null;
  category: string;
  due_date: string;
  rationale: string | null;
  tactic_id: string;
  ai_run_id: string;
}

/**
 * Date Shift Algorithm (S1)
 *
 * When AI returns dates in the past (e.g. a 7-day schedule starting 2023-10-31),
 * shift ALL dates forward so that the earliest date becomes `today`, preserving
 * the relative intervals between tasks.
 *
 * Example: tasks on [Oct 31, Nov 2, Nov 5] with today = Mar 25
 *   → offset = Mar 25 - Oct 31 = +146 days
 *   → shifted = [Mar 25, Mar 27, Mar 30]
 */
function shiftProposalDates(proposals: TaskProposal[], today: string): TaskProposal[] {
  if (proposals.length === 0) return proposals;

  const todayMs = dateToMs(today);
  const DAY_MS = 86_400_000;

  // Collect all valid dates
  const validDates = proposals
    .map((p) => p.due_date)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

  if (validDates.length === 0) {
    // All dates invalid → clamp everything to today
    return proposals.map((p) => ({ ...p, due_date: today }));
  }

  const minDateMs = Math.min(...validDates.map(dateToMs));

  // If the earliest date is already today or in the future, no shift needed
  if (minDateMs >= todayMs) return proposals;

  // Calculate offset: how many days to shift forward
  const offsetMs = todayMs - minDateMs;

  return proposals.map((p) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.due_date)) {
      return { ...p, due_date: today };
    }
    const shiftedMs = dateToMs(p.due_date) + offsetMs;
    // Safety cap: don't schedule more than 30 days out
    const cappedMs = Math.min(shiftedMs, todayMs + 30 * DAY_MS);
    return { ...p, due_date: msToDate(cappedMs) };
  });
}

/**
 * Compute date range boundaries for a given time_range value.
 */
function getDateRange(timeRange: string): { startDate: string; endDate: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  if (timeRange === 'today') {
    return { startDate: today, endDate: today };
  }

  if (timeRange === 'this_month') {
    const year = now.getFullYear();
    const month = now.getMonth();
    const start = new Date(year, month, 1).toISOString().slice(0, 10);
    return { startDate: start, endDate: today };
  }

  // this_week: Monday to today
  const day = now.getDay();
  const mondayOffset = day === 0 ? 6 : day - 1; // Sunday = 6 days back
  const monday = new Date(now);
  monday.setDate(monday.getDate() - mondayOffset);
  return { startDate: monday.toISOString().slice(0, 10), endDate: today };
}

/**
 * Build stats summary from daily task list.
 */
function buildTaskStats(tasks: Array<{ dailyTask: Record<string, unknown> }>): {
  total: number;
  completed: number;
  pending: number;
  skipped: number;
  completion_pct: number;
} {
  let completed = 0;
  let skipped = 0;
  let pending = 0;
  for (const t of tasks) {
    const status = String(t.dailyTask.status ?? 'pending');
    if (status === 'completed') completed++;
    else if (status === 'skipped') skipped++;
    else pending++;
  }
  const total = tasks.length;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, pending, skipped, completion_pct: pct };
}

/**
 * Fuzzy-match a task identifier against a list of daily tasks.
 * Returns matches sorted by relevance score (descending).
 */
function matchTasks(
  identifier: string,
  taskList: Array<{ dailyTask: Record<string, unknown>; task: Record<string, unknown> }>,
): Array<{ item: typeof taskList[0]; score: number }> {
  const lower = identifier.toLowerCase();
  const results: Array<{ item: typeof taskList[0]; score: number }> = [];

  for (const item of taskList) {
    let score = 0;
    const title = String(item.task.title ?? '').toLowerCase();
    const asset = String(item.task.targetAsset ?? '').toLowerCase();
    const actionType = String(item.task.actionType ?? '').toLowerCase();
    const category = String(item.dailyTask.category ?? '').toLowerCase();

    // Exact title match
    if (title === lower) { score = TASK_MATCH_SCORE_EXACT_TITLE; }
    // Title contains identifier
    else if (title.includes(lower)) { score = TASK_MATCH_SCORE_TITLE_CONTAINS; }
    // Identifier contains title
    else if (lower.includes(title) && title.length > 2) { score = TASK_MATCH_SCORE_TITLE_REVERSE; }
    // Asset match (e.g., "AAPL")
    else if (asset && (asset === lower || lower.includes(asset))) { score = TASK_MATCH_SCORE_ASSET; }
    // Action type match (e.g., "buy", "monitor")
    else if (actionType === lower) { score = TASK_MATCH_SCORE_ACTION_TYPE; }
    // Category match (e.g., "must")
    else if (category === lower) { score = TASK_MATCH_SCORE_CATEGORY; }

    if (score >= TASK_MATCH_SCORE_THRESHOLD) {
      results.push({ item, score });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

/**
 * Fuzzy-match a strategy name against user's strategies.
 */
function matchStrategy(
  name: string | null,
  strategiesList: Array<Record<string, unknown>>,
): Record<string, unknown> | null {
  if (!name) return null;
  const lower = name.toLowerCase();
  return strategiesList.find((s) =>
    String(s.name).toLowerCase().includes(lower) ||
    lower.includes(String(s.name).toLowerCase()),
  ) ?? null;
}

/**
 * Main handler: Chat→Task bridge.
 *
 * Called from chat/routes.ts when intent.category = "command"
 * and intent.target_module = "task".
 */
export async function handleTaskCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  _chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { orchestrator, dailyTaskRepo, strategyRepo } = container;
  const userId = request.user.sub;
  const lang = detectLanguage(userMessage);

  try {
    // ─── form_data fast-path: skip AI extraction ────────────────
    const formData = _chatOutput._form_data as Record<string, unknown> | undefined;
    if (formData) {
      const intent = _chatOutput.intent as { target_command?: string } | null;
      const command = intent?.target_command ?? 'create';

      if (command === 'create') {
        const title = String(formData.title ?? '').trim();
        if (!title) {
          return ok(request, {
            response_text: t(i18n.provide_task_title, lang),
            intent: { category: 'command', target_module: 'task', target_command: 'create', confidence: 1 },
            suggested_actions: [],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        const today = new Date().toISOString().slice(0, 10);
        const validActionTypes = ['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research', 'alert'] as const;
        const rawAction = String(formData.action_type ?? 'monitor');
        const actionType = (validActionTypes as readonly string[]).includes(rawAction)
          ? rawAction as typeof validActionTypes[number]
          : 'monitor' as const;
        const scheduledDate = formData.due_date ? String(formData.due_date) : today;
        const validCategories = ['must', 'should', 'optional'] as const;
        const rawCat = String(formData.category ?? 'should');
        const category = (validCategories as readonly string[]).includes(rawCat)
          ? rawCat as typeof validCategories[number]
          : 'should' as const;

        // Resolve tactic: use provided tactic_id or auto-assign from user's strategy
        const resolvedTacticId = formData.tactic_id
          ? String(formData.tactic_id)
          : await findDefaultTacticForUser(userId, container);

        if (!resolvedTacticId) {
          return ok(request, {
            response_text: t(i18n.no_active_strategy, lang),
            intent: { category: 'command', target_module: 'task', target_command: 'create', confidence: 1 },
            suggested_actions: [{ action_type: 'navigate', label: t(i18n.label_create_strategy, lang), href: '/chat?msg=帮我生成一个投资策略' }],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        const task = await dailyTaskRepo.createTask({
          tacticId: resolvedTacticId,
          title: title.slice(0, TASK_TITLE_MAX_LENGTH),
          description: formData.description ? String(formData.description).slice(0, TASK_DESCRIPTION_MAX_LENGTH) : undefined,
          actionType,
          targetAsset: formData.target_asset ? String(formData.target_asset) : undefined,
          targetQuantity: formData.target_quantity ? String(formData.target_quantity) : undefined,
          dueDate: scheduledDate,
        });

        const dailyTask = await dailyTaskRepo.createDailyTask({
          taskId: task.id,
          scheduledDate,
          category,
        });

        return ok(request, {
          response_text: t(i18n.task_created(title), lang),
          intent: { category: 'command', target_module: 'task', target_command: 'create', confidence: 1 },
          suggested_actions: [
            { action_type: 'navigate', label: t(i18n.label_view_tasks, lang), href: '/tasks' },
          ],
          requires_confirmation: false,
          card_data: {
            card_type: 'task_today',
            title: t(i18n.card_title_new_task, lang),
            data: {
              date: scheduledDate,
              tasks: [{
                daily_task_id: dailyTask.id,
                title: task.title,
                action_type: actionType,
                target_asset: formData.target_asset ?? null,
                target_quantity: formData.target_quantity ?? null,
                category,
                status: 'pending',
              }],
              stats: { total: 1, completed: 0, pending: 1, skipped: 0, completion_pct: 0 },
            },
          },
          emotion: 'neutral',
        });
      }

      if (command === 'edit') {
        const dailyTaskId = String(formData.daily_task_id ?? formData.task_id ?? '');
        if (!dailyTaskId) {
          return ok(request, {
            response_text: lang === 'zh' ? '未找到要修改的任务。' : 'Task to edit not found.',
            intent: { category: 'command', target_module: 'task', target_command: 'edit', confidence: 1 },
            suggested_actions: [],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        // Check if the task should be completed or skipped
        const newStatus = String(formData.status ?? '');
        if (newStatus === 'completed') {
          const note = formData.description ? String(formData.description) : undefined;
          await dailyTaskRepo.complete(dailyTaskId, note);
          return ok(request, {
            response_text: lang === 'zh' ? '任务已完成！' : 'Task completed!',
            intent: { category: 'command', target_module: 'task', target_command: 'edit', confidence: 1 },
            suggested_actions: [{ action_type: 'navigate', label: t(i18n.label_view_tasks, lang), href: '/tasks' }],
            requires_confirmation: false,
            card_data: {
              card_type: 'task_completed',
              title: String(formData.title ?? 'Task'),
              data: {
                title: formData.title ?? 'Task',
                action: 'completed',
                note,
                updated_stats: { total: 0, completed: 0, pending: 0, completion_pct: 0 },
              },
            },
            emotion: 'neutral',
          });
        }

        if (newStatus === 'skipped') {
          const note = formData.description ? String(formData.description) : undefined;
          await dailyTaskRepo.skip(dailyTaskId, note);
          return ok(request, {
            response_text: lang === 'zh' ? '任务已跳过。' : 'Task skipped.',
            intent: { category: 'command', target_module: 'task', target_command: 'edit', confidence: 1 },
            suggested_actions: [{ action_type: 'navigate', label: t(i18n.label_view_tasks, lang), href: '/tasks' }],
            requires_confirmation: false,
            card_data: {
              card_type: 'task_completed',
              title: String(formData.title ?? 'Task'),
              data: {
                title: formData.title ?? 'Task',
                action: 'skipped',
                updated_stats: { total: 0, completed: 0, pending: 0, completion_pct: 0 },
              },
            },
            emotion: 'neutral',
          });
        }

        // For other field updates, return guidance since generic update isn't supported yet
        return ok(request, {
          response_text: lang === 'zh' ? '任务修改请求已收到。请前往任务页面查看详情。' : 'Task edit request received. Please visit the tasks page for details.',
          intent: { category: 'command', target_module: 'task', target_command: 'edit', confidence: 1 },
          suggested_actions: [{ action_type: 'navigate', label: t(i18n.label_view_tasks, lang), href: '/tasks' }],
          requires_confirmation: false,
          card_data: null,
          emotion: 'neutral',
        });
      }
    }

    // ─── 1. Load context for AI ───────────────────────────────
    const today = new Date().toISOString().slice(0, 10);

    // If no orchestrator, skip AI classification and show today's tasks
    if (!orchestrator) {
      const dummyAiResult = { ai_run_id: 'no-ai', usage: { input_tokens: 0, output_tokens: 0 } };
      return handleTaskToday(userId, today, container, request, dummyAiResult, lang);
    }

    const activeStrategies = await strategyRepo.findActiveByUserId(userId);
    const strategiesStr = activeStrategies.length > 0
      ? activeStrategies.map((s: Record<string, unknown>) => `- ${s.name} (id: ${s.id})`).join('\n')
      : 'No active strategies';

    const pendingTasks = await dailyTaskRepo.findPendingByDateAndUser(userId, today);
    const pendingStr = pendingTasks.length > 0
      ? pendingTasks.map((t) =>
          `- [${t.dailyTask.id}] ${t.task.title} (${t.task.actionType}${t.task.targetAsset ? ` ${t.task.targetAsset}` : ''}, ${t.dailyTask.category})`,
        ).join('\n')
      : 'No pending tasks today';

    // ─── 2. AI sub-intent classification ──────────────────────
    const setupResult = await orchestrator.execute({
      use_case: 'task.setup',
      input: {
        user_message: userMessage,
        active_strategies: strategiesStr,
        pending_tasks: pendingStr,
        current_date: today,
      },
      user_id: userId,
      trace_id: request.traceId,
      options: { timeout_ms: TASK_SETUP_TIMEOUT_MS },
    });

    const parsed = taskSetupSchema.safeParse(setupResult.output);
    if (!parsed.success) {
      console.error('[chat/task-handler] AI output validation failed:', parsed.error.issues);
      reply.status(422);
      return fail(request, 'AI_OUTPUT_INVALID', 'AI returned an invalid task classification. Please try rephrasing.');
    }
    const setup = parsed.data;

    // ─── 3. Route to sub-handler ──────────────────────────────
    switch (setup.intent_subtype) {
      case 'today':
        return handleTaskToday(userId, setup.date ?? today, container, request, setupResult, lang);

      case 'generate':
        return handleTaskGenerate(setup, userId, container, request, setupResult, enrichedContext, lang);

      case 'complete':
        return handleTaskComplete(setup, userId, container, request, setupResult, lang);

      case 'summary':
        return handleTaskSummary(setup, userId, container, request, setupResult, lang);

      default:
        // Fallback to today
        return handleTaskToday(userId, today, container, request, setupResult, lang);
    }
  } catch (err) {
    console.warn('[chat/task-handler] Task command failed, degrading to DB lookup:', err instanceof Error ? err.message : err);

    // Graceful degradation: return today's tasks from DB without AI
    try {
      const today = new Date().toISOString().slice(0, 10);
      const rows = await dailyTaskRepo.findByDateAndUser(userId, today, 20, 0);
      const taskItems = rows.map((r) => ({
        daily_task_id: String(r.dailyTask.id),
        title: String(r.task.title),
        action_type: String(r.task.actionType),
        target_asset: (r.task.targetAsset as string | null) ?? null,
        target_quantity: (r.task.targetQuantity as string | null) ?? null,
        category: String(r.dailyTask.category) as 'must' | 'should' | 'optional',
        status: String(r.dailyTask.status),
        strategy_name: ('strategyName' in r ? String(r.strategyName) : null) as string | null,
        rationale: (r.task.description as string | null) ?? null,
        icon: actionTypeIcon(String(r.task.actionType)),
      }));
      const stats = buildTaskStats(rows as Array<{ dailyTask: Record<string, unknown> }>);

      return ok(request, {
        response_text: t(i18n.ai_unavailable(today, stats.total), lang),
        intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.5 },
        suggested_actions: [{ action_type: 'navigate', label: t(i18n.label_view_all_tasks, lang), href: '/tasks' }],
        requires_confirmation: false,
        card_data: rows.length > 0 ? {
          card_type: 'task_today',
          title: t(i18n.card_title_today, lang),
          data: { date: today, tasks: taskItems, stats },
        } : null,
        emotion: 'neutral',
      });
    } catch {
      // Even DB lookup failed — return minimal text response
      return ok(request, {
        response_text: t(i18n.ai_unavailable_fallback, lang),
        intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.5 },
        suggested_actions: [{ action_type: 'navigate', label: t(i18n.label_view_tasks, lang), href: '/tasks' }],
        requires_confirmation: false,
        card_data: null,
        emotion: 'neutral',
      });
    }
  }
}

// ────────────────────────────────────────────────────────────────
// Sub-handlers
// ────────────────────────────────────────────────────────────────

/**
 * Show today's tasks from DB.
 */
async function handleTaskToday(
  userId: string,
  date: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  lang: 'zh' | 'en' = 'zh',
): Promise<unknown> {
  const { dailyTaskRepo, strategyRepo } = container;

  const rows = await dailyTaskRepo.findByDateAndUser(userId, date, 20, 0);

  // No tasks — guide user
  if (rows.length === 0) {
    const activeStrategies = await strategyRepo.findActiveByUserId(userId);

    if (activeStrategies.length === 0) {
      return ok(request, {
        response_text: t(i18n.no_active_strategy_for_tasks, lang),
        intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
        suggested_actions: [
          { action_type: 'navigate', label: t(i18n.label_create_strategy, lang), href: '/chat?msg=帮我生成一个投资策略' },
        ],
        requires_confirmation: false,
        card_data: null,
        emotion: 'neutral',
        ai_run_id: aiResult.ai_run_id,
        usage: aiResult.usage,
      });
    }

    return ok(request, {
      response_text: t(i18n.no_tasks_today(date, activeStrategies.length), lang),
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
      suggested_actions: [
        { action_type: 'generate_tasks_for_strategy', label: t(i18n.label_generate_tasks, lang), strategy_id: String(activeStrategies[0]!.id), strategy_name: String(activeStrategies[0]!.name) },
        { action_type: 'navigate', label: t(i18n.label_view_strategies, lang), href: '/strategies' },
      ],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Build task list with strategy names
  const taskItems = rows.map((r) => ({
    daily_task_id: String(r.dailyTask.id),
    title: String(r.task.title),
    action_type: String(r.task.actionType),
    target_asset: (r.task.targetAsset as string | null) ?? null,
    target_quantity: (r.task.targetQuantity as string | null) ?? null,
    category: String(r.dailyTask.category) as 'must' | 'should' | 'optional',
    status: String(r.dailyTask.status),
    strategy_name: ('strategyName' in r ? String(r.strategyName) : null) as string | null,
    rationale: (r.task.description as string | null) ?? null,
    icon: actionTypeIcon(String(r.task.actionType)),
  }));

  const stats = buildTaskStats(rows as Array<{ dailyTask: Record<string, unknown> }>);

  return ok(request, {
    response_text: t(i18n.tasks_today(date, stats.total, stats.completed), lang),
    intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: t(i18n.label_view_all_tasks, lang), href: '/tasks' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'task_today',
      title: t(i18n.card_title_today, lang),
      data: {
        date,
        tasks: taskItems,
        stats,
      },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * Generate tasks for a strategy.
 *
 * Uses unified TaskGenerationService (rule engine + AI fallback).
 * Falls back to per-tactic AI generation when rule engine and fallback
 * both yield nothing AND orchestrator is available.
 */
async function handleTaskGenerate(
  setup: TaskSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
  lang: 'zh' | 'en' = 'zh',
): Promise<unknown> {
  const { orchestrator, strategyRepo, tacticRepo, dailyTaskRepo, eventBus } = container;

  // Find matching strategy
  const activeStrategies = await strategyRepo.findActiveByUserId(userId);

  if (activeStrategies.length === 0) {
    return ok(request, {
      response_text: t(i18n.no_strategy_for_generate, lang),
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
      suggested_actions: [
        { action_type: 'navigate', label: t(i18n.label_create_strategy, lang), href: '/chat?msg=帮我生成一个投资策略' },
      ],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Match strategy by name or use first active
  const strategy = matchStrategy(setup.strategy_name, activeStrategies as Array<Record<string, unknown>>)
    ?? (activeStrategies[0] as Record<string, unknown>);
  const strategyId = String(strategy.id);
  const strategyName = String(strategy.name);

  // Auto-generate tactics if none exist (CT-16)
  let tacticsList = await tacticRepo.findByStrategyId(strategyId);
  let autoGeneratedTactics = false;

  if (tacticsList.length === 0 && orchestrator) {
    const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
    if (versions.length === 0) {
      return ok(request, {
        response_text: t(i18n.no_version_data(strategyName), lang),
        intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.8 },
        suggested_actions: [{ action_type: 'navigate', label: t(i18n.label_view_strategies, lang), href: '/strategies' }],
        requires_confirmation: false,
        card_data: null,
        emotion: 'neutral',
        ai_run_id: aiResult.ai_run_id,
        usage: aiResult.usage,
      });
    }

    const latestVersion = versions[0] as Record<string, unknown>;
    const allocation = latestVersion.assetAllocation as Record<string, unknown> | null;
    const riskParams = latestVersion.riskParameters as Record<string, unknown> | null;

    const tacticResult = await orchestrator.execute({
      use_case: 'tactic.generate',
      input: {
        strategy: strategyName,
        asset_allocation: JSON.stringify(allocation ?? {}),
        risk_parameters: JSON.stringify(riskParams ?? {}),
        constraints: '{}',
      },
      user_id: userId,
      trace_id: request.traceId,
    });

    const tacticOutput = tacticResult.output as { tactics?: unknown[] } | unknown[];
    const rawTactics = Array.isArray(tacticOutput) ? tacticOutput : (tacticOutput.tactics ?? []);

    const tacticsToCreate = (rawTactics as Array<Record<string, unknown>>).map((t) => ({
      strategyVersionId: String(latestVersion.id),
      title: String(t.title ?? 'Unnamed Tactic').slice(0, TASK_TITLE_MAX_LENGTH),
      description: String(t.description ?? '').slice(0, TASK_DESCRIPTION_MAX_LENGTH),
      actionType: (t.action_type ?? 'monitor') as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research',
      targetAsset: t.target_asset ? String(t.target_asset) : undefined,
      frequency: (t.frequency ?? 'weekly') as 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly',
      priority: Number(t.priority ?? 3),
      aiRunId: tacticResult.ai_run_id,
    }));

    if (tacticsToCreate.length > 0) {
      tacticsList = await tacticRepo.createMany(tacticsToCreate);
      autoGeneratedTactics = true;
    }
  }

  if (tacticsList.length === 0) {
    return ok(request, {
      response_text: `无法为策略「${strategyName}」生成战术，因此无法创建任务。`,
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.8 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // ── Chat path: AI generation primary, rule engine as fallback ──
  // Chat = explicit user request → always try AI first (no frequency dedup).
  // Rule engine (runTaskGeneration) is for automated/scheduled generation only.
  const today = new Date().toISOString().slice(0, 10);

  if (!orchestrator) {
    // No AI available → fall back to rule engine
    const genResult = await runTaskGeneration(userId, container, {
      strategyId,
      traceId: request.traceId,
      enableAIFallback: false,
    });

    if (genResult.tasksCreated > 0) {
      const rows = await dailyTaskRepo.findByDateAndUser(userId, today, 50, 0);
      const createdTasks = rows.map((r) => ({
        daily_task_id: String(r.dailyTask.id),
        title: String(r.task.title),
        action_type: String(r.task.actionType),
        target_asset: (r.task.targetAsset as string | null) ?? null,
        category: String(r.dailyTask.category),
        due_date: String(r.dailyTask.scheduledDate),
        rationale: (r.task.description as string | null) ?? null,
      }));
      return ok(request, {
        response_text: `已为策略「${strategyName}」生成 ${genResult.tasksCreated} 个执行任务（规则引擎）：`,
        intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
        suggested_actions: [{ action_type: 'navigate', label: '查看所有任务', href: '/tasks' }],
        requires_confirmation: false,
        card_data: {
          card_type: 'task_generated',
          title: '任务已生成',
          data: {
            strategy_name: strategyName,
            strategy_id: strategyId,
            tasks_created: genResult.tasksCreated,
            tasks: createdTasks,
            date_range: today,
            auto_generated_tactics: autoGeneratedTactics,
            source: 'rule',
          },
        },
        emotion: 'neutral',
        ai_run_id: aiResult.ai_run_id,
        usage: aiResult.usage,
      });
    }

    return ok(request, {
      response_text: `AI 服务不可用，规则引擎也未产出新任务。请检查策略「${strategyName}」的战术配置。`,
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
      suggested_actions: [{ action_type: 'navigate', label: '查看现有任务', href: '/tasks' }],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // ── Primary path: Per-tactic AI generation ──
  // Phase 1: Collect raw proposals from AI (no DB writes yet)
  let rawProposals: TaskProposal[] = [];

  let totalUsageIn = Number(aiResult.usage.input_tokens ?? 0);
  let totalUsageOut = Number(aiResult.usage.output_tokens ?? 0);

  for (const tactic of tacticsList) {
    if (rawProposals.length >= TASK_GENERATE_MAX_TOTAL) break;

    const tacticRecord = tactic as Record<string, unknown>;
    const tacticStr = `${tacticRecord.title}: ${tacticRecord.description} (action: ${tacticRecord.actionType}, asset: ${tacticRecord.targetAsset ?? 'none'}, frequency: ${tacticRecord.frequency})`;

    // Enrich market context with semantic pipeline signals (Pattern A)
    const ecMarketParts: string[] = [TASK_GENERATION_MARKET_DEFAULT];
    if (enrichedContext) {
      if (enrichedContext.tickers.length > 0) {
        ecMarketParts.push(`User focus tickers: ${enrichedContext.tickers.map(t => t.ticker).join(', ')}`);
      }
      if (enrichedContext.sectors.length > 0) {
        ecMarketParts.push(`User sector interest: ${enrichedContext.sectors.map(s => s.name_en).join(', ')}`);
      }
      if (enrichedContext.risk_preference) {
        ecMarketParts.push(`Risk preference: ${enrichedContext.risk_preference}`);
      }
      if (enrichedContext.style_hints.length > 0) {
        ecMarketParts.push(`Style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}`);
      }
    }

    const taskResult = await orchestrator.execute({
      use_case: 'task.generate',
      input: {
        tactic: tacticStr,
        period: TASK_GENERATION_PERIOD,
        market: ecMarketParts.join('. '),
        current_date: today,
      },
      user_id: userId,
      trace_id: request.traceId,
    });

    totalUsageIn += Number(taskResult.usage.input_tokens ?? 0);
    totalUsageOut += Number(taskResult.usage.output_tokens ?? 0);

    // AI may return { tasks: [...] } or a plain array [...] depending on prompt interpretation
    const rawOutput = taskResult.output;
    const taskArray = Array.isArray(rawOutput)
      ? rawOutput as Array<Record<string, unknown>>
      : ((rawOutput as Record<string, unknown>).tasks as Array<Record<string, unknown>> | undefined) ?? [];
    const remaining = TASK_GENERATE_MAX_TOTAL - rawProposals.length;
    const perTacticLimit = Math.min(TASK_GENERATE_MAX_PER_TACTIC, remaining);
    const generatedTasks = taskArray.slice(0, perTacticLimit);

    for (const gt of generatedTasks) {
      const rawDueDate = gt.due_date ? String(gt.due_date) : today;
      const dueDateStr = /^\d{4}-\d{2}-\d{2}$/.test(rawDueDate) ? rawDueDate : today;

      rawProposals.push({
        title: String(gt.title ?? 'Task').slice(0, TASK_TITLE_MAX_LENGTH),
        description: gt.description ? String(gt.description).slice(0, TASK_DESCRIPTION_MAX_LENGTH) : undefined,
        action_type: String(gt.action_type ?? tacticRecord.actionType ?? 'monitor'),
        target_asset: gt.target_asset ? String(gt.target_asset) : (tacticRecord.targetAsset ? String(tacticRecord.targetAsset) : null),
        target_quantity: gt.target_quantity ? String(gt.target_quantity) : null,
        category: String(gt.category ?? 'should'),
        due_date: dueDateStr,
        rationale: gt.rationale ? String(gt.rationale).slice(0, TASK_DESCRIPTION_MAX_LENGTH) : null,
        tactic_id: String(tacticRecord.id),
        ai_run_id: taskResult.ai_run_id,
      });
    }
  }

  // Phase 2: Date Shift — preserve relative intervals, shift past dates to today+
  rawProposals = shiftProposalDates(rawProposals, today);

  // Phase 3 (S2): Return proposals WITHOUT persisting — user confirms via batch API
  const proposals = rawProposals.map((p, i) => ({
    proposal_id: `prop-${i}`,
    title: p.title,
    description: p.description ?? null,
    action_type: p.action_type,
    target_asset: p.target_asset,
    target_quantity: p.target_quantity,
    category: p.category,
    due_date: p.due_date,
    rationale: p.rationale,
    tactic_id: p.tactic_id,
  }));

  const dates = proposals.map((p) => p.due_date).sort();
  const dateRange = dates.length > 0
    ? `${dates[0]} ~ ${dates[dates.length - 1]}`
    : today;

  return ok(request, {
    response_text: proposals.length > 0
      ? t(i18n.tasks_generated(strategyName, proposals.length, autoGeneratedTactics), lang)
      : t(i18n.no_new_tasks(strategyName), lang),
    intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
    suggested_actions: proposals.length > 0
      ? [
          { action_type: 'batch_create_tasks', label: t(i18n.label_add_all, lang), strategy_id: strategyId },
          { action_type: 'send_message', label: lang === 'zh' ? '重新生成' : 'Regenerate', message: t(i18n.label_regenerate(strategyName), lang) },
        ]
      : [],
    requires_confirmation: false,
    card_data: proposals.length > 0 ? {
      card_type: 'task_generated',
      title: t(i18n.card_title_proposals, lang),
      data: {
        strategy_name: strategyName,
        strategy_id: strategyId,
        proposals_count: proposals.length,
        proposals,
        date_range: dateRange,
        auto_generated_tactics: autoGeneratedTactics,
        source: 'chat-ai',
      },
    } : null,
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: {
      input_tokens: totalUsageIn,
      output_tokens: totalUsageOut,
      total_tokens: totalUsageIn + totalUsageOut,
    },
  });
}

/**
 * Complete or skip a daily task.
 */
async function handleTaskComplete(
  setup: TaskSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  lang: 'zh' | 'en' = 'zh',
): Promise<unknown> {
  const { dailyTaskRepo, eventBus } = container;
  const today = new Date().toISOString().slice(0, 10);

  // Fix #4: For skip actions, search ALL tasks (not just pending) since user may want
  // to skip a task that's in any status. For complete actions, only search pending tasks.
  const pendingTasks = setup.action === 'skip'
    ? await dailyTaskRepo.findByDateAndUser(userId, today, 50, 0)
    : await dailyTaskRepo.findPendingByDateAndUser(userId, today);

  if (pendingTasks.length === 0) {
    return ok(request, {
      response_text: t(i18n.no_pending_tasks, lang),
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Match task by identifier
  if (!setup.task_identifier) {
    // No identifier — if only 1 pending task, auto-match; otherwise ask
    if (pendingTasks.length === 1) {
      const only = pendingTasks[0]!;
      return executeTaskAction(
        String(only.dailyTask.id),
        String(only.task.title),
        setup.action,
        setup.note,
        userId,
        today,
        container,
        request,
        aiResult,
        lang,
      );
    }

    // Multiple pending — ask which one
    const taskList = pendingTasks.map((tk) =>
      `• ${tk.task.title}${tk.task.targetAsset ? ` (${tk.task.targetAsset})` : ''}`).join('\n');
    return ok(request, {
      response_text: `${t(i18n.multiple_pending(pendingTasks.length, setup.action ?? 'complete'), lang)}\n${taskList}`,
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.8 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const matches = matchTasks(
    setup.task_identifier,
    pendingTasks as Array<{ dailyTask: Record<string, unknown>; task: Record<string, unknown> }>,
  );

  if (matches.length === 0) {
    const taskList = pendingTasks.map((tk) =>
      `• ${tk.task.title}${tk.task.targetAsset ? ` (${tk.task.targetAsset})` : ''}`).join('\n');
    return ok(request, {
      response_text: `${t(i18n.no_match(setup.task_identifier!), lang)}\n${taskList}`,
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.7 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  if (matches.length === 1 || matches[0]!.score >= TASK_MATCH_CONFIDENT_SCORE) {
    // Confident match — execute
    const matched = matches[0]!.item;
    return executeTaskAction(
      String(matched.dailyTask.id),
      String(matched.task.title),
      setup.action,
      setup.note,
      userId,
      today,
      container,
      request,
      aiResult,
      lang,
    );
  }

  // Multiple ambiguous matches — ask user to clarify
  const candidates = matches.slice(0, 5).map((m) =>
    `• ${(m.item.task as Record<string, unknown>).title}${(m.item.task as Record<string, unknown>).targetAsset ? ` (${(m.item.task as Record<string, unknown>).targetAsset})` : ''}`,
  ).join('\n');
  return ok(request, {
    response_text: `${t(i18n.multiple_match(setup.action ?? 'complete'), lang)}\n${candidates}`,
    intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.7 },
    suggested_actions: [],
    requires_confirmation: false,
    card_data: null,
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * Execute the actual complete/skip operation on a daily task.
 */
async function executeTaskAction(
  dailyTaskId: string,
  taskTitle: string,
  action: 'complete' | 'skip' | null,
  note: string | null,
  userId: string,
  date: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  lang: 'zh' | 'en' = 'zh',
): Promise<unknown> {
  const { dailyTaskRepo, eventBus } = container;

  // Ownership verification — prevent cross-user task manipulation
  const owned = await dailyTaskRepo.belongsToUser(dailyTaskId, userId);
  if (!owned) {
    return ok(request, {
      response_text: t(i18n.task_not_found, lang),
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const dt = action === 'skip'
    ? await dailyTaskRepo.skip(dailyTaskId, note ?? undefined)
    : await dailyTaskRepo.complete(dailyTaskId, note ?? undefined);

  if (!dt) {
    return ok(request, {
      response_text: t(i18n.task_action_failed, lang),
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const eventType = action === 'skip' ? 'task.skipped' : 'task.completed';
  await safePublish(eventBus, createDomainEvent({
    event_type: eventType,
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { daily_task_id: dailyTaskId, task_id: dt.taskId, source: 'chat' },
  }), request.log);

  // Refresh stats
  const allToday = await dailyTaskRepo.findByDateAndUser(userId, date, 50, 0);
  const stats = buildTaskStats(allToday as Array<{ dailyTask: Record<string, unknown> }>);

  const responseText = action === 'skip'
    ? t(i18n.task_skipped_text(taskTitle, note), lang)
    : t(i18n.task_completed_text(taskTitle, note), lang);

  return ok(request, {
    response_text: responseText,
    intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
    suggested_actions: stats.pending > 0
      ? [{ action_type: 'navigate', label: t(i18n.remaining_pending(stats.pending), lang), href: '/tasks' }]
      : [],
    requires_confirmation: false,
    card_data: {
      card_type: 'task_completed',
      title: action === 'skip' ? t(i18n.card_title_skipped, lang) : t(i18n.card_title_completed, lang),
      data: {
        daily_task_id: dailyTaskId,
        title: taskTitle,
        action: action === 'skip' ? 'skipped' : 'completed',
        note,
        updated_stats: stats,
      },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * Aggregate task completion stats for a date range.
 */
async function handleTaskSummary(
  setup: TaskSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  lang: 'zh' | 'en' = 'zh',
): Promise<unknown> {
  const { dailyTaskRepo } = container;

  const timeRange = setup.time_range ?? TASK_SUMMARY_DEFAULT_RANGE;
  const { startDate, endDate } = getDateRange(timeRange);

  const counts = await dailyTaskRepo.countByDateRangeAndUser(userId, startDate, endDate);

  if (counts.length === 0) {
    const periodLabel = t(i18n.period_label(timeRange), lang);
    return ok(request, {
      response_text: t(i18n.no_records_period(periodLabel), lang),
      intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
      suggested_actions: [
        { action_type: 'navigate', label: t(i18n.label_generate_tasks, lang), href: '/chat?msg=帮我生成执行任务' },
      ],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Aggregate
  let total = 0;
  let completed = 0;
  let skipped = 0;
  let pending = 0;
  const byCategory: Record<string, { total: number; completed: number; completion_pct: number }> = {};
  const byActionType: Record<string, number> = {};

  for (const row of counts) {
    const count = Number(row.count);
    total += count;
    const status = String(row.status);
    const category = String(row.category);
    const actionType = String(row.actionType);

    if (status === 'completed') completed += count;
    else if (status === 'skipped') skipped += count;
    else pending += count;

    if (!byCategory[category]) {
      byCategory[category] = { total: 0, completed: 0, completion_pct: 0 };
    }
    byCategory[category]!.total += count;
    if (status === 'completed') byCategory[category]!.completed += count;

    byActionType[actionType] = (byActionType[actionType] ?? 0) + count;
  }

  // Calculate percentages
  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
  for (const cat of Object.values(byCategory)) {
    cat.completion_pct = cat.total > 0 ? Math.round((cat.completed / cat.total) * 100) : 0;
  }

  const periodLabel = lang === 'zh'
    ? (timeRange === 'today' ? '今日' : timeRange === 'this_week' ? '本周' : '本月')
    : (timeRange === 'today' ? 'Today' : timeRange === 'this_week' ? 'This Week' : 'This Month');

  return ok(request, {
    response_text: lang === 'zh'
      ? `${periodLabel}任务完成率 ${completionPct}%（${completed}/${total}）：`
      : `${periodLabel} task completion rate: ${completionPct}% (${completed}/${total}):`,
    intent: { category: 'command', target_module: 'task', target_command: null, confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: t(i18n.label_view_all_tasks, lang), href: '/tasks' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'task_summary',
      title: lang === 'zh' ? `${periodLabel}任务进度` : `${periodLabel} Task Progress`,
      data: {
        period: timeRange,
        date_range: `${startDate} ~ ${endDate}`,
        overall: { total, completed, skipped, pending, completion_pct: completionPct },
        by_category: byCategory,
        by_action_type: byActionType,
      },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

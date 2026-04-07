/**
 * Chat→Goal Bridge Handler (FEAT-8)
 *
 * Handles goal management commands detected in chat messages.
 * Sub-intents: create, list, progress, update.
 * Flow: intent detection → parameter extraction → sub-intent routing → DB operation → card response
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { safePublish } from '../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import {
  GOAL_DEFAULT_PRIORITY,
  GOAL_MAX_LOAD_LIMIT,
  MS_PER_DAY,
  DAYS_PER_MONTH_APPROX,
  DEFAULT_CURRENCY_SYMBOL,
} from '@intellinvest/config';

/** Parameter structure extracted by goal.setup PromptSpec */
interface GoalSetupParameters {
  title: string | null;
  target_amount: string | null;
  target_date: string | null;
  description: string | null;
  priority: number | null;
}

interface GoalSetupResult {
  ready: boolean;
  parameters: GoalSetupParameters;
  missing: string[];
  intent_subtype: 'create' | 'list' | 'progress' | 'update' | 'advise' | 'refine';
  clarification_question: string | null;
  confidence: number;
  existing_goal_match: string | null;
  update_fields: Record<string, unknown> | null;
}

/** Form field definition for goal_setup_form card */
interface GoalFormField {
  key: string;
  label: string;
  label_zh: string;
  value: unknown;
  required: boolean;
  type: 'text' | 'currency' | 'date' | 'select';
  options?: Array<{ value: string; label: string }>;
}

/**
 * Build the 5 form field definitions for the goal setup form card.
 */
function buildGoalFormFields(params: GoalSetupParameters): GoalFormField[] {
  return [
    {
      key: 'title',
      label: 'Goal Title',
      label_zh: '目标名称',
      value: params.title,
      required: true,
      type: 'text',
    },
    {
      key: 'target_amount',
      label: 'Target Amount',
      label_zh: '目标金额',
      value: params.target_amount,
      required: false,
      type: 'currency',
    },
    {
      key: 'target_date',
      label: 'Target Date',
      label_zh: '目标日期',
      value: params.target_date,
      required: false,
      type: 'date',
    },
    {
      key: 'description',
      label: 'Description',
      label_zh: '描述',
      value: params.description,
      required: false,
      type: 'text',
    },
    {
      key: 'priority',
      label: 'Priority',
      label_zh: '优先级',
      value: params.priority,
      required: false,
      type: 'select',
      options: [
        { value: '1', label: '最高 (P1)' },
        { value: '2', label: '高 (P2)' },
        { value: '3', label: '中等 (P3)' },
        { value: '4', label: '低 (P4)' },
        { value: '5', label: '最低 (P5)' },
      ],
    },
  ];
}

/**
 * Merge multi-turn setup state: non-null current values overwrite, null preserves previous.
 */
function mergeGoalSetupState(
  previous: Partial<GoalSetupParameters>,
  current: GoalSetupParameters,
): GoalSetupParameters {
  const merged = { ...current };
  for (const key of Object.keys(previous) as Array<keyof GoalSetupParameters>) {
    if (merged[key] === null && previous[key] != null) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (merged as any)[key] = previous[key];
    }
  }
  return merged;
}

/**
 * Format a raw number string as currency with thousands separators.
 */
function formatAmount(raw: string | null): string {
  if (!raw) return '—';
  const num = Number(raw);
  if (isNaN(num)) return raw;
  return `${DEFAULT_CURRENCY_SYMBOL}${num.toLocaleString()}`;
}

/**
 * Compute days remaining from today to a target date.
 */
function daysRemaining(targetDate: string | null): number | null {
  if (!targetDate) return null;
  const target = new Date(targetDate);
  const now = new Date();
  const diff = Math.ceil((target.getTime() - now.getTime()) / MS_PER_DAY);
  return diff > 0 ? diff : 0;
}

/**
 * Fuzzy-match a goal name against existing goals.
 * Returns the first matching goal or null.
 */
function matchGoal(
  name: string | null,
  existingGoals: Array<Record<string, unknown>>,
): Record<string, unknown> | null {
  if (!name) return null;
  const lower = name.toLowerCase();
  return existingGoals.find((g) =>
    String(g.title).toLowerCase().includes(lower) ||
    lower.includes(String(g.title).toLowerCase()),
  ) ?? null;
}

/**
 * Main handler: Chat→Goal bridge.
 *
 * Called from chat/routes.ts when intent.category = "command" and
 * intent.target_module = "goal".
 */
export async function handleGoalCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { orchestrator, goalRepo, strategyRepo, eventBus } = container;
  const userId = request.user.sub;

  if (!orchestrator) {
    reply.status(503);
    return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
  }

  try {
    // ─── form_data fast-path: skip AI extraction ────────────────
    const formData = chatOutput._form_data as Record<string, unknown> | undefined;
    if (formData) {
      const intent = chatOutput.intent as { target_command?: string } | null;
      const command = intent?.target_command ?? 'create';

      if (command === 'create') {
        // Direct goal creation from interactive form card
        const title = String(formData.title ?? '').trim();
        if (!title) {
          return ok(request, {
            response_text: '请提供目标名称。',
            intent: { category: 'command', target_module: 'goal', target_command: 'create', confidence: 1 },
            suggested_actions: [],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        const newGoal = await goalRepo.create({
          userId,
          title,
          targetAmount: formData.target_amount ? String(formData.target_amount) : undefined,
          targetDate: formData.target_date ? String(formData.target_date) : undefined,
          description: formData.description ? String(formData.description) : undefined,
          priority: formData.priority ? Number(formData.priority) : GOAL_DEFAULT_PRIORITY,
        });

        await safePublish(eventBus, createDomainEvent({
          event_type: 'goal.created',
          trace_id: request.traceId,
          actor_id: userId,
          actor_type: 'user',
          source_module: 'chat',
          payload: { goal_id: newGoal.id, title, source: 'chat_form' },
        }), request.log);

        return ok(request, {
          response_text: `已为您创建投资目标「${title}」！`,
          intent: { category: 'command', target_module: 'goal', target_command: 'create', confidence: 1 },
          suggested_actions: [
            { action_type: 'generate_strategy_for_goal', label: '为此目标生成策略', goal_id: newGoal.id },
            { action_type: 'navigate', label: '查看目标', href: '/goals' },
          ],
          requires_confirmation: false,
          card_data: {
            card_type: 'goal_created',
            title,
            data: {
              goal_id: newGoal.id,
              title,
              target_amount: formData.target_amount ?? null,
              target_date: formData.target_date ?? null,
              priority: formData.priority ?? null,
              description: formData.description ?? null,
            },
          },
          emotion: 'neutral',
        });
      }

      if (command === 'update') {
        const goalId = String(formData.goal_id ?? '');
        if (!goalId) {
          return ok(request, {
            response_text: '未找到要修改的目标。',
            intent: { category: 'command', target_module: 'goal', target_command: 'update', confidence: 1 },
            suggested_actions: [],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        const updates: Record<string, unknown> = {};
        if (formData.title) updates.title = String(formData.title);
        if (formData.target_amount) updates.targetAmount = String(formData.target_amount);
        if (formData.target_date) updates.targetDate = String(formData.target_date);
        if (formData.description) updates.description = String(formData.description);
        if (formData.priority) updates.priority = Number(formData.priority);
        if (formData.status) updates.status = String(formData.status);

        await goalRepo.update(goalId, userId, updates);

        return ok(request, {
          response_text: `目标已更新！`,
          intent: { category: 'command', target_module: 'goal', target_command: 'update', confidence: 1 },
          suggested_actions: [{ action_type: 'navigate', label: '查看目标', href: '/goals' }],
          requires_confirmation: false,
          card_data: {
            card_type: 'goal_updated',
            title: String(formData.title ?? 'Goal'),
            data: {
              goal_id: goalId,
              title: formData.title,
              changes: Object.entries(updates).map(([field, newValue]) => ({
                field: field.replace(/([A-Z])/g, '_$1').toLowerCase(),
                new_value: newValue,
              })),
            },
          },
          emotion: 'neutral',
        });
      }
    }

    // ─── 1. Load user's existing goals for context ────────────
    const existingGoals = await goalRepo.findByUserId(userId, GOAL_MAX_LOAD_LIMIT, 0);
    const goalsStr = existingGoals.length > 0
      ? existingGoals.map((g: Record<string, unknown>) => `- ${g.title} (id: ${g.id}, amount: ${g.targetAmount ?? 'unset'}, date: ${g.targetDate ?? 'unset'}, status: ${g.status})`).join('\n')
      : 'No existing goals';

    // Multi-turn: read previous _setup_state from chat output
    const rawState = chatOutput._setup_state as Record<string, unknown> | null;
    const previousState = rawState?._setup_type === 'goal'
      ? (rawState.parameters as Partial<GoalSetupParameters>) ?? null
      : null;

    // ─── 2. Parameter extraction (AI call: goal.setup) ────────
    // Pattern A: Build semantic hints for AI prompt
    const goalSemanticHints: string[] = [];
    if (enrichedContext) {
      if (enrichedContext.risk_preference) {
        goalSemanticHints.push(`[Pre-detected risk preference: ${enrichedContext.risk_preference}]`);
      }
      if (enrichedContext.time_horizon) {
        goalSemanticHints.push(`[Pre-detected time horizon: ${enrichedContext.time_horizon}]`);
      }
      if (enrichedContext.style_hints.length > 0) {
        goalSemanticHints.push(`[Pre-detected investment style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}]`);
      }
    }
    const goalContextStr = goalSemanticHints.length > 0
      ? `${goalsStr}\n--- Semantic analysis ---\n${goalSemanticHints.join('\n')}`
      : goalsStr;

    const setupResult = await orchestrator.execute({
      use_case: 'goal.setup',
      input: {
        user_message: userMessage,
        existing_goals: goalContextStr,
      },
      user_id: userId,
      trace_id: request.traceId,
      options: { timeout_ms: 10_000 },
    });

    const setup = setupResult.output as GoalSetupResult;

    // ─── 3. Multi-turn merge (for create intent) ──────────────
    if (previousState && setup.intent_subtype === 'create') {
      setup.parameters = mergeGoalSetupState(previousState, setup.parameters);
      // Re-evaluate readiness
      setup.ready = !!setup.parameters.title;
      setup.missing = [];
      if (!setup.parameters.title) setup.missing.push('title');
    }

    // ─── 4. Route to sub-handler ──────────────────────────────
    switch (setup.intent_subtype) {
      case 'list':
        return handleGoalList(existingGoals, container, request, setupResult);

      case 'progress':
        return handleGoalProgress(setup, existingGoals, container, request, setupResult);

      case 'update':
        return handleGoalUpdate(setup, existingGoals, container, request, setupResult);

      case 'advise':
        return handleGoalAdvise(setup, userMessage, existingGoals, container, request, setupResult, enrichedContext);

      case 'refine':
        return handleGoalRefine(setup, userMessage, existingGoals, container, request, setupResult, chatOutput);

      case 'create':
      default:
        return handleGoalCreate(setup, existingGoals, userId, container, request, setupResult);
    }
  } catch (err) {
    console.error('[chat/goal-handler] Goal command failed:', err);
    reply.status(500);
    return fail(request, 'AI_ERROR', 'Goal operation failed. Please try again.');
  }
}

/**
 * Create a new Goal from extracted parameters.
 * Returns goal_created card on success, goal_setup_form card if not ready.
 */
async function handleGoalCreate(
  setup: GoalSetupResult,
  existingGoals: Array<Record<string, unknown>>,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown> {
  const { goalRepo, eventBus } = container;

  // Not ready → return form card
  if (!setup.ready) {
    return ok(request, {
      response_text: setup.clarification_question ?? '请告诉我这个投资目标的名称：',
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.9 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: {
        card_type: 'goal_setup_form',
        title: '设定投资目标',
        data: {
          fields: buildGoalFormFields(setup.parameters),
          collected: setup.parameters,
          missing: setup.missing,
          confidence: setup.confidence,
        },
      },
      _setup_state: { _setup_type: 'goal', parameters: setup.parameters },
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const params = setup.parameters;
  const title = params.title!;

  // Check for duplicate goal names
  const duplicate = existingGoals.find((g) =>
    String(g.title).toLowerCase() === title.toLowerCase(),
  );
  if (duplicate) {
    return ok(request, {
      response_text: `您已有名为「${String(duplicate.title)}」的投资目标。要查看它的进度，还是创建一个新的同名目标？`,
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.9 },
      suggested_actions: [
        { action_type: 'goal_detail', label: '查看进度', goal_id: String(duplicate.id), goal_title: String(duplicate.title) },
      ],
      requires_confirmation: false,
      card_data: null,
      _setup_state: { _setup_type: 'goal', parameters: setup.parameters },
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Create the Goal
  const goal = await goalRepo.create({
    userId,
    title,
    description: params.description ?? undefined,
    targetAmount: params.target_amount ?? undefined,
    targetDate: params.target_date ?? undefined,
    priority: params.priority ?? undefined,
  });

  await safePublish(eventBus, createDomainEvent({
    event_type: 'goal.created',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { goal_id: goal.id, title, source: 'chat' },
  }), request.log);

  const days = daysRemaining(params.target_date);

  return ok(request, {
    response_text: `已为您创建投资目标「${title}」${params.target_amount ? `，目标金额 ${formatAmount(params.target_amount)}` : ''}${params.target_date ? `，预计在 ${params.target_date} 前完成` : ''}。`,
    intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'generate_strategy_for_goal', label: '生成策略', goal_id: goal.id, goal_title: title },
      { action_type: 'navigate', label: '查看详情', href: '/goals' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'goal_created',
      title: '目标已创建',
      data: {
        goal_id: goal.id,
        title,
        description: params.description ?? null,
        target_amount: params.target_amount,
        target_date: params.target_date,
        priority: params.priority ?? GOAL_DEFAULT_PRIORITY,
        status: 'active',
        days_remaining: days,
      },
    },
    _setup_state: null,
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * List all user goals with strategy counts.
 * No additional AI call — direct DB query.
 */
async function handleGoalList(
  existingGoals: Array<Record<string, unknown>>,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown> {
  const { strategyRepo } = container;

  if (existingGoals.length === 0) {
    return ok(request, {
      response_text: '您还没有设定投资目标。试试说「帮我设个退休目标」开始吧！',
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Count strategies per goal
  const goalsWithStrategies = await Promise.all(
    existingGoals.map(async (g) => {
      const strategyCount = await strategyRepo.countByGoalId(String(g.id));
      return {
        goal_id: String(g.id),
        title: String(g.title),
        target_amount: g.targetAmount as string | null,
        target_date: g.targetDate as string | null,
        status: String(g.status),
        priority: Number(g.priority ?? GOAL_DEFAULT_PRIORITY),
        strategy_count: strategyCount,
      };
    }),
  );

  const totalTarget = goalsWithStrategies
    .reduce((sum, g) => sum + (g.target_amount ? Number(g.target_amount) : 0), 0);
  const withStrategies = goalsWithStrategies.filter((g) => g.strategy_count > 0).length;

  return ok(request, {
    response_text: `您目前有 ${existingGoals.length} 个投资目标：`,
    intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
    suggested_actions: goalsWithStrategies.length > 0
      ? [{ action_type: 'goal_detail', label: '查看进度', goal_id: goalsWithStrategies[0]!.goal_id, goal_title: goalsWithStrategies[0]!.title }]
      : [],
    requires_confirmation: false,
    card_data: {
      card_type: 'goal_list',
      title: '你的投资目标',
      data: {
        goals: goalsWithStrategies,
        summary: {
          total: existingGoals.length,
          total_target: String(totalTarget),
          with_strategies: withStrategies,
        },
      },
    },
    _setup_state: null,
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * Show progress for a specific goal (matched by name).
 * Queries associated strategies for allocation info.
 */
async function handleGoalProgress(
  setup: GoalSetupResult,
  existingGoals: Array<Record<string, unknown>>,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown> {
  const { strategyRepo } = container;

  // Match goal by existing_goal_match or by parameters.title
  const goalName = setup.existing_goal_match ?? setup.parameters.title;
  const matched = matchGoal(goalName, existingGoals);

  if (!matched) {
    // Can't determine which goal — show list instead
    return handleGoalList(existingGoals, container, request, aiResult);
  }

  const goalId = String(matched.id);
  const title = String(matched.title);
  const targetAmount = matched.targetAmount as string | null;
  const targetDate = matched.targetDate as string | null;

  // Find associated strategies
  const strategies = await strategyRepo.findByGoalId(goalId);
  const strategyData = await Promise.all(
    strategies.map(async (s: Record<string, unknown>) => {
      const versions = await strategyRepo.findVersionsByStrategyId(String(s.id));
      const latest = versions[0];
      const allocation = latest?.assetAllocation as Record<string, unknown> | null;
      const allocSummary = allocation?.allocations
        ? (allocation.allocations as Array<{ category: string; weight: number }>)
            .map((a) => `${a.weight}% ${a.category}`)
            .join(' / ')
        : '—';
      return {
        strategy_id: String(s.id),
        title: String(s.name),
        name: String(s.name),
        status: String(s.status),
        allocation_summary: allocSummary,
      };
    }),
  );

  // Simulated progress (real data comes after Part D)
  const target = targetAmount ? Number(targetAmount) : 0;
  const simulated = target > 0 ? Math.round(target * (0.15 + Math.random() * 0.35)) : 0;
  const progressPct = target > 0 ? Math.round((simulated / target) * 100) : 0;
  const days = daysRemaining(targetDate);
  const monthsRemaining = days ? Math.max(1, Math.round(days / DAYS_PER_MONTH_APPROX)) : null;
  const monthlyRequired = target > 0 && monthsRemaining
    ? String(Math.round((target - simulated) / monthsRemaining))
    : null;

  return ok(request, {
    response_text: `「${title}」目标进展如下：`,
    intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'edit_goal', label: '调整目标', goal_id: goalId, goal_title: title },
      { action_type: 'generate_strategy_for_goal', label: '生成策略', goal_id: goalId, goal_title: title },
      { action_type: 'mark_goal_achieved', label: '标记完成', goal_id: goalId },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'goal_progress',
      title: `${title} — 目标进度`,
      data: {
        goal_id: goalId,
        title,
        target_amount: targetAmount,
        current_amount: String(simulated),
        progress_pct: progressPct,
        target_date: targetDate,
        days_remaining: days,
        monthly_required: monthlyRequired,
        status: String(matched.status),
        strategies: strategyData,
        is_simulated: true, // Flag for frontend to show "模拟数据" badge
      },
    },
    _setup_state: null,
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * Update a goal's fields (amount, date, priority, status).
 */
async function handleGoalUpdate(
  setup: GoalSetupResult,
  existingGoals: Array<Record<string, unknown>>,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown> {
  const { goalRepo, eventBus } = container;
  const userId = request.user.sub;

  // Match goal
  const goalName = setup.existing_goal_match ?? setup.parameters.title;
  const matched = matchGoal(goalName, existingGoals);

  if (!matched) {
    const goalNames = existingGoals.map((g) => `「${String(g.title)}」`).join('、');
    return ok(request, {
      response_text: goalNames
        ? `没有找到匹配的目标。您目前的目标有: ${goalNames}`
        : '您还没有投资目标。试试说「帮我设个退休目标」开始吧！',
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.8 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const goalId = String(matched.id);
  const title = String(matched.title);
  const updateFields = setup.update_fields ?? {};

  // Map AI-extracted fields to DTO
  const dto: Record<string, unknown> = {};
  const changes: Array<{ field: string; label: string; old_value: string; new_value: string }> = [];

  const fieldLabels: Record<string, string> = {
    target_amount: '目标金额',
    target_date: '目标日期',
    priority: '优先级',
    status: '状态',
    title: '目标名称',
    description: '描述',
  };

  for (const [key, newValue] of Object.entries(updateFields)) {
    if (newValue == null) continue;

    const dtoKey = key === 'target_amount' ? 'targetAmount'
      : key === 'target_date' ? 'targetDate'
      : key;

    dto[dtoKey] = newValue;

    const oldValue = String((matched as Record<string, unknown>)[dtoKey] ?? matched[key] ?? '—');
    changes.push({
      field: key,
      label: fieldLabels[key] ?? key,
      old_value: key.includes('amount') ? formatAmount(oldValue) : oldValue,
      new_value: key.includes('amount') ? formatAmount(String(newValue)) : String(newValue),
    });
  }

  if (changes.length === 0) {
    return ok(request, {
      response_text: `请告诉我您想修改「${title}」的哪些信息？比如目标金额、日期或优先级。`,
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.7 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  await goalRepo.update(goalId, userId, dto);

  await safePublish(eventBus, createDomainEvent({
    event_type: 'goal.updated',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { goal_id: goalId, fields: changes.map((c) => c.field), source: 'chat' },
  }), request.log);

  const statusChange = changes.find((c) => c.field === 'status');
  const statusText = statusChange?.new_value === 'achieved'
    ? `恭喜！「${title}」已标记为完成！🎉`
    : statusChange?.new_value === 'abandoned'
    ? `「${title}」已标记为放弃。`
    : `已更新「${title}」：`;

  return ok(request, {
    response_text: statusText,
    intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'goal_detail', label: '查看进度', goal_id: goalId, goal_title: title },
      { action_type: 'generate_strategy_for_goal', label: '生成策略', goal_id: goalId, goal_title: title },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'goal_updated',
      title: '目标已更新',
      data: {
        goal_id: goalId,
        title,
        changes,
        new_status: statusChange?.new_value ?? String(dto.status ?? matched.status ?? 'active'),
      },
    },
    _setup_state: null,
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * Provide AI-powered advice for a specific goal (FEAT-12).
 * Calls goal.advise PromptSpec with full goal context.
 */
async function handleGoalAdvise(
  setup: GoalSetupResult,
  userMessage: string,
  existingGoals: Array<Record<string, unknown>>,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { orchestrator, strategyRepo } = container;

  // Match goal
  const goalName = setup.existing_goal_match ?? setup.parameters.title;
  const matched = matchGoal(goalName, existingGoals);

  if (!matched) {
    const goalNames = existingGoals.map((g) => `「${String(g.title)}」`).join('、');
    return ok(request, {
      response_text: goalNames
        ? `请指定您想分析的目标。您目前的目标有: ${goalNames}`
        : '您还没有投资目标。试试说「帮我设个退休目标」开始吧！',
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.7 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  if (!orchestrator) {
    return ok(request, {
      response_text: `「${String(matched.title)}」目标状态良好。AI 分析功能即将上线。`,
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.8 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const goalId = String(matched.id);
  const title = String(matched.title);
  const targetAmount = matched.targetAmount as string | null;
  const targetDate = matched.targetDate as string | null;

  // Load strategies context
  const strategies = await strategyRepo.findByGoalId(goalId);
  const strategiesContext = await Promise.all(
    strategies.map(async (s: Record<string, unknown>) => {
      const versions = await strategyRepo.findVersionsByStrategyId(String(s.id));
      const latest = versions[0];
      return {
        name: String(s.name),
        status: String(s.status),
        methodology: latest?.methodology ?? 'unknown',
      };
    }),
  );

  // Simulated progress (real data after portfolio integration)
  const target = targetAmount ? Number(targetAmount) : 0;
  const simulated = target > 0 ? Math.round(target * (0.15 + Math.random() * 0.35)) : 0;
  const progressPct = target > 0 ? Math.round((simulated / target) * 100) : 0;
  const days = daysRemaining(targetDate);

  // Detect question type from URL params or message content
  const urlMatch = userMessage.match(/question=(\w+)/);
  let questionType = urlMatch?.[1] ?? 'general';
  if (/可行|feasib|能实现|达得到/.test(userMessage)) questionType = 'feasibility';
  else if (/调整|adjust|改|优化|optimize/.test(userMessage)) questionType = 'adjustment';
  else if (/税|tax|节税/.test(userMessage)) questionType = 'optimization';

  try {
    // Pattern A: Enrich advise input with semantic context
    const adviseHints: string[] = [];
    if (enrichedContext) {
      if (enrichedContext.risk_preference) {
        adviseHints.push(`User's risk preference: ${enrichedContext.risk_preference}`);
      }
      if (enrichedContext.time_horizon) {
        adviseHints.push(`User's time horizon: ${enrichedContext.time_horizon}`);
      }
      if (enrichedContext.style_hints.length > 0) {
        adviseHints.push(`Investment style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}`);
      }
      if (enrichedContext.sectors.length > 0) {
        adviseHints.push(`Interested sectors: ${enrichedContext.sectors.map(s => s.name_en).join(', ')}`);
      }
    }
    const enrichedUserMsg = adviseHints.length > 0
      ? `${userMessage}\n[Semantic context: ${adviseHints.join('; ')}]`
      : userMessage;

    const adviseResult = await orchestrator.execute({
      use_case: 'goal.advise',
      input: {
        goal_json: JSON.stringify({
          title,
          description: matched.description ?? null,
          target_amount: targetAmount,
          target_date: targetDate,
          priority: matched.priority ?? GOAL_DEFAULT_PRIORITY,
          status: String(matched.status),
        }),
        strategies_json: JSON.stringify(strategiesContext),
        progress_json: JSON.stringify({
          current_amount: String(simulated),
          target_amount: targetAmount,
          progress_pct: progressPct,
          days_remaining: days,
        }),
        question_type: questionType,
        user_message: enrichedUserMsg,
      },
      user_id: request.user.sub,
      trace_id: request.traceId,
      options: { timeout_ms: 15_000 },
    });

    const advice = adviseResult.output as Record<string, unknown>;

    return ok(request, {
      response_text: String(advice.assessment ?? `关于「${title}」的分析：`),
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
      suggested_actions: [
        { action_type: 'navigate', label: '查看目标详情', href: `/goals/${goalId}` },
        { action_type: 'generate_strategy_for_goal', label: '生成策略', goal_id: goalId, goal_title: title },
      ],
      requires_confirmation: false,
      card_data: {
        card_type: 'goal_advice',
        title: `${title} — AI 建议`,
        data: {
          goal_id: goalId,
          goal_title: title,
          assessment: String(advice.assessment ?? ''),
          recommendations: Array.isArray(advice.recommendations) ? advice.recommendations : [],
          risk_factors: Array.isArray(advice.risk_factors) ? advice.risk_factors : [],
          confidence: Number(advice.confidence ?? 0.5),
          question_type: questionType,
          progress_pct: progressPct,
          is_simulated: true,
        },
      },
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: adviseResult.ai_run_id,
      usage: adviseResult.usage,
    });
  } catch (err) {
    console.error('[chat/goal-handler] Goal advise failed:', err);
    return ok(request, {
      response_text: `AI 分析暂时无法完成，请稍后再试。您可以直接查看「${title}」的详情。`,
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.7 },
      suggested_actions: [
        { action_type: 'navigate', label: '查看目标', href: `/goals/${goalId}` },
      ],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }
}

/**
 * Interactive Goal Refinement — multi-turn AI Q&A to improve a goal.
 *
 * Flow:
 *   1. Match goal → load context
 *   2. If first turn (_setup_state has no refine history) → AI asks clarifying questions
 *   3. If subsequent turn → AI proposes refined field values
 *   4. User confirms → goalRepo.update() + publish goal.updated event
 */
async function handleGoalRefine(
  setup: GoalSetupResult,
  userMessage: string,
  existingGoals: Array<Record<string, unknown>>,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  chatOutput: Record<string, unknown>,
): Promise<unknown> {
  const { orchestrator, goalRepo, strategyRepo, eventBus } = container;
  const userId = request.user.sub;

  // Match goal
  const goalName = setup.existing_goal_match ?? setup.parameters.title;
  const matched = matchGoal(goalName, existingGoals);

  if (!matched) {
    const goalNames = existingGoals.map((g) => `「${String(g.title)}」`).join('、');
    return ok(request, {
      response_text: goalNames
        ? `请指定要精化的目标。您目前的目标有: ${goalNames}`
        : '您还没有投资目标。试试说「帮我设个退休目标」开始吧！',
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.7 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  if (!orchestrator) {
    return ok(request, {
      response_text: `AI 精化功能暂时不可用，请稍后再试。`,
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.7 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const goalId = String(matched.id);
  const title = String(matched.title);

  // Load strategies context for refinement
  const strategies = await strategyRepo.findByGoalId(goalId);
  const strategiesContext = strategies.map((s: Record<string, unknown>) => ({
    name: String(s.name),
    status: String(s.status),
  }));

  // Read multi-turn refine state
  const rawState = chatOutput._setup_state as Record<string, unknown> | null;
  const refineState = rawState?._setup_type === 'goal_refine'
    ? rawState as { _setup_type: string; goal_id: string; turn: number; proposed?: Record<string, unknown> }
    : null;

  // If user is confirming a previous proposal
  if (refineState?.proposed && /确认|好的|可以|apply|confirm|yes|对/.test(userMessage)) {
    const proposed = refineState.proposed;
    const dto: Record<string, unknown> = {};
    const changes: Array<{ field: string; label: string; old_value: string; new_value: string }> = [];

    const fieldLabels: Record<string, string> = {
      title: '目标名称', description: '描述', target_amount: '目标金额',
      target_date: '目标日期', priority: '优先级',
    };

    for (const [key, newValue] of Object.entries(proposed)) {
      if (newValue == null) continue;
      const dtoKey = key === 'target_amount' ? 'targetAmount'
        : key === 'target_date' ? 'targetDate' : key;
      dto[dtoKey] = newValue;
      const oldValue = String((matched as Record<string, unknown>)[dtoKey] ?? matched[key] ?? '—');
      changes.push({
        field: key,
        label: fieldLabels[key] ?? key,
        old_value: key.includes('amount') ? formatAmount(oldValue) : oldValue,
        new_value: key.includes('amount') ? formatAmount(String(newValue)) : String(newValue),
      });
    }

    if (changes.length > 0) {
      await goalRepo.update(goalId, userId, dto);

      await safePublish(eventBus, createDomainEvent({
        event_type: 'goal.updated',
        trace_id: request.traceId,
        actor_id: userId,
        actor_type: 'user',
        source_module: 'chat',
        payload: { goal_id: goalId, fields: changes.map((c) => c.field), source: 'chat_refine' },
      }), request.log);

      return ok(request, {
        response_text: `已完成「${title}」的精化更新：`,
        intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
        suggested_actions: [
          { action_type: 'navigate', label: '查看目标详情', href: `/goals/${goalId}` },
          { action_type: 'generate_strategy_for_goal', label: '重新生成策略', goal_id: goalId, goal_title: title },
        ],
        requires_confirmation: false,
        card_data: {
          card_type: 'goal_updated',
          title: '目标已精化',
          data: {
            goal_id: goalId,
            title: String(dto.title ?? title),
            changes,
            new_status: String(matched.status),
            refined: true,
          },
        },
        _setup_state: null,
        emotion: 'neutral',
        ai_run_id: aiResult.ai_run_id,
        usage: aiResult.usage,
      });
    }
  }

  // AI refinement call — ask advise PromptSpec with refinement focus
  try {
    const goalData = {
      title,
      description: matched.description ?? null,
      target_amount: matched.targetAmount ?? null,
      target_date: matched.targetDate ?? null,
      priority: matched.priority ?? GOAL_DEFAULT_PRIORITY,
      status: String(matched.status),
    };

    const turn = (refineState?.turn ?? 0) + 1;

    const refineResult = await orchestrator.execute({
      use_case: 'goal.advise',
      input: {
        goal_json: JSON.stringify(goalData),
        strategies_json: JSON.stringify(strategiesContext),
        progress_json: JSON.stringify({ current_amount: '0', target_amount: matched.targetAmount ?? '0', progress_pct: 0, days_remaining: null }),
        question_type: 'adjustment',
        user_message: turn === 1
          ? `Please refine this goal. Analyze its completeness and suggest specific improvements to title, description, target amount, target date, and priority. Output concrete proposed values.`
          : userMessage,
      },
      user_id: userId,
      trace_id: request.traceId,
      options: { timeout_ms: 15_000 },
    });

    const advice = refineResult.output as Record<string, unknown>;
    const recommendations = Array.isArray(advice.recommendations) ? advice.recommendations : [];

    // Build proposed changes from recommendations
    const proposed: Record<string, unknown> = {};
    for (const rec of recommendations) {
      const r = rec as Record<string, unknown>;
      if (r.action_type === 'change_timeline' && matched.targetDate) {
        // Keep existing — user will specify
      }
      if (r.action_type === 'increase_contribution' && matched.targetAmount) {
        // Keep existing — user will specify
      }
    }

    // Build a preview card showing AI suggestions
    return ok(request, {
      response_text: String(advice.assessment ?? `关于「${title}」的精化建议：`),
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 1.0 },
      suggested_actions: [
        { action_type: 'navigate', label: '查看目标详情', href: `/goals/${goalId}` },
      ],
      requires_confirmation: false,
      card_data: {
        card_type: 'goal_refine_preview',
        title: `${title} — 精化建议`,
        data: {
          goal_id: goalId,
          goal_title: title,
          current: goalData,
          assessment: String(advice.assessment ?? ''),
          recommendations,
          risk_factors: Array.isArray(advice.risk_factors) ? advice.risk_factors : [],
          confidence: Number(advice.confidence ?? 0.5),
          turn,
          linked_strategies: strategiesContext.length,
        },
      },
      _setup_state: {
        _setup_type: 'goal_refine',
        goal_id: goalId,
        turn,
        proposed,
      },
      emotion: 'neutral',
      ai_run_id: refineResult.ai_run_id,
      usage: refineResult.usage,
    });
  } catch (err) {
    console.error('[chat/goal-handler] Goal refine failed:', err);
    return ok(request, {
      response_text: `AI 精化暂时无法完成，请稍后再试。`,
      intent: { category: 'command', target_module: 'goal', target_command: 'manage', confidence: 0.7 },
      suggested_actions: [
        { action_type: 'navigate', label: '查看目标', href: `/goals/${goalId}` },
      ],
      requires_confirmation: false,
      card_data: null,
      _setup_state: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }
}

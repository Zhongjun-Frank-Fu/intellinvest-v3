/**
 * Chat→Strategy Bridge Handler (FEAT-7 / CC-20)
 *
 * Handles strategy generation commands detected in chat messages.
 * Flow: intent detection → parameter extraction → Goal resolve/create → strategy generate → DB persist → card response
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import type { EnrichedContext } from './hsm/message-decomposer.js';
import { ok, fail } from '../../utils/envelope.js';
import { safePublish } from '../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { MAX_STRATEGIES_PER_GOAL } from '@intellinvest/config';
import { BudgetExceededError, OrchestratorError } from '@intellinvest/ai';
import { triggerAutoBacktest } from './backtest-trigger.js';

/** Parameter structure extracted by strategy.setup PromptSpec */
interface SetupParameters {
  goal_title: string | null;
  target_amount: string | null;
  target_date: string | null;
  risk_tolerance: 'conservative' | 'moderate' | 'aggressive' | null;
  investment_horizon: 'short' | 'medium' | 'long' | null;
  monthly_budget: string | null;
  experience_level: 'beginner' | 'intermediate' | 'advanced' | null;
  preferred_assets: string[] | null;
  existing_goal_name: string | null;
}

interface SetupResult {
  ready: boolean;
  parameters: SetupParameters;
  missing: string[];
  clarification_question: string | null;
  confidence: number;
}

/** Form field definition for strategy_setup_form card */
interface FormField {
  key: string;
  label: string;
  label_zh: string;
  value: unknown;
  required: boolean;
  type: 'text' | 'currency' | 'date' | 'select';
  options?: Array<{ value: string; label: string }>;
}

/**
 * Build the 7 form field definitions for the setup form card.
 */
function buildFormFields(params: SetupParameters): FormField[] {
  return [
    {
      key: 'goal_title',
      label: 'Goal Title',
      label_zh: '投资目标',
      value: params.goal_title,
      required: true,
      type: 'text',
    },
    {
      key: 'risk_tolerance',
      label: 'Risk Tolerance',
      label_zh: '风险偏好',
      value: params.risk_tolerance,
      required: true,
      type: 'select',
      options: [
        { value: 'conservative', label: '保守 Conservative' },
        { value: 'moderate', label: '中等 Moderate' },
        { value: 'aggressive', label: '激进 Aggressive' },
      ],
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
      key: 'investment_horizon',
      label: 'Investment Horizon',
      label_zh: '投资期限',
      value: params.investment_horizon,
      required: false,
      type: 'select',
      options: [
        { value: 'short', label: '短期 (<2年)' },
        { value: 'medium', label: '中期 (2-7年)' },
        { value: 'long', label: '长期 (>7年)' },
      ],
    },
    {
      key: 'experience_level',
      label: 'Experience Level',
      label_zh: '投资经验',
      value: params.experience_level,
      required: false,
      type: 'select',
      options: [
        { value: 'beginner', label: '新手 Beginner' },
        { value: 'intermediate', label: '有经验 Intermediate' },
        { value: 'advanced', label: '资深 Advanced' },
      ],
    },
    {
      key: 'preferred_assets',
      label: 'Preferred Assets',
      label_zh: '偏好资产',
      value: params.preferred_assets,
      required: false,
      type: 'text',
    },
  ];
}

/**
 * Build a summary text for the strategy result card.
 */
function buildStrategyResponseText(
  strategyName: string,
  goalTitle: string,
  riskTolerance: string,
): string {
  return `已为您的目标「${goalTitle}」生成投资策略「${strategyName}」（风险偏好: ${riskTolerance}）。您可以激活策略或生成每日执行任务。`;
}

/**
 * Merge multi-turn setup state: new non-null values override, null preserves previous.
 */
function mergeSetupState(
  previous: Partial<SetupParameters>,
  current: SetupParameters,
): SetupParameters {
  const merged = { ...current };
  for (const key of Object.keys(previous) as Array<keyof SetupParameters>) {
    if (merged[key] === null && previous[key] != null) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (merged as any)[key] = previous[key];
    }
  }
  // Recompute readiness after merge
  return merged;
}

/**
 * Main handler: Chat→Strategy bridge.
 *
 * Called from chat/routes.ts when intent.category = "command" and
 * intent.target_module = "strategy" and intent.target_command = "generate".
 */
export async function handleStrategyGeneration(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: EnrichedContext | null,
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
      const command = intent?.target_command ?? 'generate';

      if (command === 'generate') {
        // Direct strategy generation from interactive form card
        const goalTitle = String(formData.goal_title ?? '').trim();
        const riskTolerance = String(formData.risk_tolerance ?? 'moderate');

        if (!goalTitle || !riskTolerance) {
          return ok(request, {
            response_text: '请提供目标名称和风险偏好。',
            intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 1 },
            suggested_actions: [],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        // Resolve or create goal
        const existingGoals = await goalRepo.findByUserId(userId, 10, 0);
        const goalMatch = existingGoals.find((g: Record<string, unknown>) =>
          String(g.title).toLowerCase().includes(goalTitle.toLowerCase()),
        );

        let goalId: string;
        let resolvedGoalTitle: string;
        if (goalMatch) {
          goalId = String(goalMatch.id);
          resolvedGoalTitle = String(goalMatch.title);
        } else {
          const newGoal = await goalRepo.create({
            userId,
            title: goalTitle,
            targetAmount: formData.target_amount ? String(formData.target_amount) : undefined,
            targetDate: formData.target_date ? String(formData.target_date) : undefined,
          });
          goalId = newGoal.id;
          resolvedGoalTitle = goalTitle;
          await safePublish(eventBus, createDomainEvent({
            event_type: 'goal.created',
            trace_id: request.traceId,
            actor_id: userId,
            actor_type: 'user',
            source_module: 'chat',
            payload: { goal_id: goalId, title: resolvedGoalTitle, source: 'chat_form' },
          }), request.log);
        }

        // Check strategy limit
        const existingStrategyCount = await strategyRepo.countByGoalId(goalId);
        if (existingStrategyCount >= MAX_STRATEGIES_PER_GOAL) {
          return ok(request, {
            response_text: `目标「${resolvedGoalTitle}」已有 ${existingStrategyCount} 个策略，已达上限。`,
            intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 1 },
            suggested_actions: [{ action_type: 'navigate', label: '管理策略', href: '/strategies' }],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        // Build profile string
        const profileStr = [
          `risk_tolerance: ${riskTolerance}`,
          formData.investment_horizon ? `horizon: ${formData.investment_horizon}` : null,
          formData.experience_level ? `experience: ${formData.experience_level}` : null,
          formData.preferred_assets ? `preferred: ${formData.preferred_assets}` : null,
        ].filter(Boolean).join(', ');

        const goalStr = [
          resolvedGoalTitle,
          formData.target_amount ? `target: ${formData.target_amount}` : null,
          formData.target_date ? `date: ${formData.target_date}` : null,
        ].filter(Boolean).join(' — ');

        // Generate strategy via AI
        const generateResult = await orchestrator!.execute({
          use_case: 'strategy.generate',
          input: {
            goal: goalStr,
            profile: profileStr,
            market: 'current market conditions',
            holdings: 'no existing holdings',
          },
          user_id: userId,
          trace_id: request.traceId,
        });

        const genOutput = generateResult.output as Record<string, unknown>;

        // Persist
        const aiName = typeof genOutput.name === 'string' && genOutput.name.length > 0
          ? genOutput.name : `AI Strategy for ${resolvedGoalTitle}`;
        const aiMethodology = typeof genOutput.methodology === 'string' && genOutput.methodology.length > 0
          ? genOutput.methodology : 'ai-generated';
        const aiAllocation = genOutput.asset_allocation != null && typeof genOutput.asset_allocation === 'object' && !Array.isArray(genOutput.asset_allocation)
          ? genOutput.asset_allocation as Record<string, unknown> : {};
        const aiRiskParams = genOutput.risk_parameters != null && typeof genOutput.risk_parameters === 'object' && !Array.isArray(genOutput.risk_parameters)
          ? genOutput.risk_parameters as Record<string, unknown> : {};
        const aiConstraints = genOutput.constraints != null && typeof genOutput.constraints === 'object' && !Array.isArray(genOutput.constraints)
          ? genOutput.constraints as Record<string, unknown> : null;
        const aiRationale = typeof genOutput.rationale === 'string' ? genOutput.rationale : '';
        const aiBacktestConfig = genOutput.backtest_config != null && typeof genOutput.backtest_config === 'object' && !Array.isArray(genOutput.backtest_config)
          ? genOutput.backtest_config as Record<string, unknown> : null;

        const nextVersion = await strategyRepo.getNextVersionNumber(goalId);
        const strategy = await strategyRepo.create({ userId, goalId, name: aiName });
        const version = await strategyRepo.createVersion({
          strategyId: strategy.id,
          version: nextVersion,
          methodology: aiMethodology,
          assetAllocation: aiAllocation,
          riskParameters: aiRiskParams,
          constraints: aiConstraints,
          rationale: aiRationale,
          aiRunId: generateResult.ai_run_id,
          backtestConfig: aiBacktestConfig,
        });

        await safePublish(eventBus, createDomainEvent({
          event_type: 'strategy.created',
          trace_id: request.traceId,
          actor_id: userId,
          actor_type: 'user',
          source_module: 'chat',
          payload: { strategy_id: strategy.id, version_id: version.id, ai_generated: true, source: 'chat_form' },
        }), request.log);

        // Fire-and-forget backtest after strategy creation
        triggerAutoBacktest(strategy.id, version.id, container, request.log);

        const allocations = (aiAllocation as { allocations?: unknown[] }).allocations ?? [];
        return ok(request, {
          response_text: buildStrategyResponseText(aiName, resolvedGoalTitle, riskTolerance),
          intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 1 },
          suggested_actions: [
            { action_type: 'activate_strategy', label: '激活策略', strategy_id: strategy.id },
            { action_type: 'generate_tasks', label: '生成任务', strategy_id: strategy.id },
            { action_type: 'navigate', label: '查看详情', href: '/strategies' },
          ],
          requires_confirmation: false,
          card_data: {
            card_type: 'strategy_setup_result',
            title: aiName,
            data: {
              strategy_id: strategy.id,
              goal_id: goalId,
              goal_title: resolvedGoalTitle,
              methodology: aiMethodology,
              asset_allocation: aiAllocation,
              risk_parameters: aiRiskParams,
              constraints: aiConstraints,
              backtest_config: aiBacktestConfig,
              rationale: aiRationale,
              user_archetype: typeof genOutput.user_archetype === 'string' ? genOutput.user_archetype : undefined,
              profile: { risk_tolerance: riskTolerance, investment_horizon: formData.investment_horizon ?? 'medium', experience_level: formData.experience_level ?? 'intermediate' },
              allocations,
            },
          },
          emotion: 'neutral',
          ai_run_id: generateResult.ai_run_id,
          usage: generateResult.usage,
        });
      }

      if (command === 'modify') {
        // Strategy modification via form — use refine endpoint with full context
        const strategyId = String(formData.strategy_id ?? '');
        if (!strategyId) {
          return ok(request, {
            response_text: '未找到要修改的策略。',
            intent: { category: 'command', target_module: 'strategy', target_command: 'modify', confidence: 1 },
            suggested_actions: [{ action_type: 'navigate', label: '查看策略', href: '/strategies' }],
            requires_confirmation: false,
            card_data: null,
            emotion: 'neutral',
          });
        }

        const instructions = String(formData.refinement_instructions ?? '');
        const riskTolerance = String(formData.risk_tolerance ?? 'unchanged');

        if (orchestrator) {
          try {
            // Load current strategy + version for full refine context
            const currentStrategy = await strategyRepo.findById(strategyId, userId);
            if (!currentStrategy) {
              return ok(request, {
                response_text: '策略未找到或无权限。',
                intent: { category: 'command', target_module: 'strategy', target_command: 'modify', confidence: 1 },
                suggested_actions: [{ action_type: 'navigate', label: '查看策略', href: '/strategies' }],
                requires_confirmation: false,
                card_data: null,
                emotion: 'neutral',
              });
            }

            const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
            const latestVersion = versions[0];
            if (!latestVersion) {
              return ok(request, {
                response_text: '策略没有可用版本。',
                intent: { category: 'command', target_module: 'strategy', target_command: 'modify', confidence: 1 },
                suggested_actions: [],
                requires_confirmation: false,
                card_data: null,
                emotion: 'neutral',
              });
            }

            // Load goal context
            const strategyGoalId = (currentStrategy as Record<string, unknown>).goalId as string;
            const goal = strategyGoalId ? await goalRepo.findById(strategyGoalId) : null;
            const goalTitle = goal ? String((goal as Record<string, unknown>).title) : 'unknown';

            const refineResult = await orchestrator.execute({
              use_case: 'strategy.refine',
              input: {
                strategy_name: (currentStrategy as Record<string, unknown>).name,
                goal: goalTitle,
                current_methodology: latestVersion.methodology,
                current_allocation: JSON.stringify(latestVersion.assetAllocation),
                current_risk: JSON.stringify(latestVersion.riskParameters),
                current_constraints: JSON.stringify(latestVersion.constraints ?? {}),
                current_backtest_config: JSON.stringify(latestVersion.backtestConfig ?? {}),
                instructions: instructions || `Update risk tolerance to ${riskTolerance}`,
                risk_tolerance: riskTolerance,
                market_context: 'current market conditions',
              },
              user_id: userId,
              trace_id: request.traceId,
            });

            return ok(request, {
              response_text: '策略优化方案已生成！请查看建议并确认应用。',
              intent: { category: 'command', target_module: 'strategy', target_command: 'modify', confidence: 1 },
              suggested_actions: [
                { action_type: 'navigate', label: '查看策略', href: `/strategies/${strategyId}` },
                { action_type: 'apply_refinement', label: '应用优化', strategy_id: strategyId },
              ],
              requires_confirmation: false,
              card_data: {
                card_type: 'strategy_refine',
                title: String((currentStrategy as Record<string, unknown>).name ?? 'Strategy'),
                data: refineResult.output,
              },
              emotion: 'neutral',
              ai_run_id: refineResult.ai_run_id,
              usage: refineResult.usage,
            });
          } catch (refineErr) {
            console.warn('[chat/strategy-handler] Strategy refine AI failed:', refineErr instanceof Error ? refineErr.message : refineErr);
            return ok(request, {
              response_text: 'AI 策略优化暂时不可用。您可以前往策略页面手动修改参数。',
              intent: { category: 'command', target_module: 'strategy', target_command: 'modify', confidence: 0.5 },
              suggested_actions: [{ action_type: 'navigate', label: '查看策略', href: `/strategies/${strategyId}` }],
              requires_confirmation: false,
              card_data: null,
              emotion: 'neutral',
            });
          }
        }
      }
    }

    // ─── 1. Load context ─────────────────────────────────────
    const existingGoals = await goalRepo.findByUserId(userId, 10, 0);
    const goalsStr = existingGoals.length > 0
      ? existingGoals.map((g: Record<string, unknown>) => `- ${g.title} (id: ${g.id})`).join('\n')
      : 'No existing goals';

    // Multi-turn: read previous _setup_state from chat output (FEAT-8: type-safe wrapper)
    const rawState = chatOutput._setup_state as Record<string, unknown> | null;
    const previousState = (rawState?._setup_type === 'strategy'
      ? rawState.parameters as Partial<SetupParameters>
      : rawState && !rawState._setup_type  // Legacy: raw parameters without wrapper
        ? rawState as Partial<SetupParameters>
        : null);

    // ─── 2. Parameter extraction (AI call: strategy.setup) ───
    // Build semantic hints from EnrichedContext to guide AI extraction
    const semanticHints: string[] = [];
    if (enrichedContext) {
      if (enrichedContext.tickers.length > 0) {
        semanticHints.push(`[Pre-detected tickers: ${enrichedContext.tickers.map(t => t.ticker).join(', ')}]`);
      }
      if (enrichedContext.sectors.length > 0) {
        semanticHints.push(`[Pre-detected sectors: ${enrichedContext.sectors.map(s => s.name_en).join(', ')}]`);
      }
      if (enrichedContext.risk_preference) {
        semanticHints.push(`[Pre-detected risk preference: ${enrichedContext.risk_preference}]`);
      }
      if (enrichedContext.time_horizon) {
        semanticHints.push(`[Pre-detected time horizon: ${enrichedContext.time_horizon}]`);
      }
      if (enrichedContext.style_hints.length > 0) {
        semanticHints.push(`[Pre-detected investment style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}]`);
      }
    }
    const contextWithHints = [
      String(chatOutput.response_text ?? ''),
      ...(semanticHints.length > 0 ? ['--- Semantic analysis ---', ...semanticHints] : []),
    ].join('\n');

    const setupResult = await orchestrator.execute({
      use_case: 'strategy.setup',
      input: {
        user_message: userMessage,
        conversation_context: contextWithHints,
        existing_goals: goalsStr,
      },
      user_id: userId,
      trace_id: request.traceId,
      options: { timeout_ms: 10_000 },
    });

    const setup = setupResult.output as SetupResult;

    // ─── 2b. Merge EnrichedContext signals into AI-extracted params ───
    // Fill gaps the AI may have missed using rule-based semantic extraction
    if (enrichedContext) {
      if (!setup.parameters.risk_tolerance && enrichedContext.risk_preference) {
        setup.parameters.risk_tolerance = enrichedContext.risk_preference as SetupParameters['risk_tolerance'];
      }
      if (!setup.parameters.investment_horizon && enrichedContext.time_horizon) {
        setup.parameters.investment_horizon = enrichedContext.time_horizon as SetupParameters['investment_horizon'];
      }
      if (!setup.parameters.preferred_assets && enrichedContext.tickers.length > 0) {
        setup.parameters.preferred_assets = enrichedContext.tickers.map(t => t.ticker);
      }
      // Re-evaluate readiness after EC merge
      if (setup.parameters.goal_title && setup.parameters.risk_tolerance) {
        setup.ready = true;
        setup.missing = setup.missing.filter(m => m !== 'risk_tolerance' && m !== 'investment_horizon');
      }
    }

    // ─── 3. Multi-turn merge ─────────────────────────────────
    if (previousState) {
      setup.parameters = mergeSetupState(previousState, setup.parameters);
      // Re-evaluate readiness
      setup.ready = !!(setup.parameters.goal_title && setup.parameters.risk_tolerance);
      // Recompute missing
      setup.missing = [];
      if (!setup.parameters.goal_title) setup.missing.push('goal_title');
      if (!setup.parameters.risk_tolerance) setup.missing.push('risk_tolerance');
    }

    // ─── 4a. Not ready → return form card ────────────────────
    if (!setup.ready) {
      return ok(request, {
        response_text: setup.clarification_question ?? '请补充以下信息以便生成策略：',
        intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 0.9 },
        suggested_actions: [],
        requires_confirmation: false,
        card_data: {
          card_type: 'strategy_setup_form',
          title: 'Strategy Setup',
          data: {
            fields: buildFormFields(setup.parameters),
            collected: setup.parameters,
            missing: setup.missing,
            confidence: setup.confidence,
          },
        },
        _setup_state: { _setup_type: 'strategy', parameters: setup.parameters },
        emotion: 'neutral',
        ai_run_id: setupResult.ai_run_id,
        usage: setupResult.usage,
      });
    }

    // ─── 4b. Ready → resolve or create Goal ──────────────────
    const params = setup.parameters;
    let goalId: string;
    let goalTitle: string;

    // Try to match existing goal by name
    if (params.existing_goal_name) {
      const match = existingGoals.find((g: Record<string, unknown>) =>
        String(g.title).toLowerCase().includes(params.existing_goal_name!.toLowerCase()),
      );
      if (match) {
        goalId = String(match.id);
        goalTitle = String(match.title);
      } else {
        // No match — create new goal with the name
        const newGoal = await goalRepo.create({
          userId,
          title: params.existing_goal_name,
          targetAmount: params.target_amount ?? undefined,
          targetDate: params.target_date ?? undefined,
        });
        goalId = newGoal.id;
        goalTitle = params.existing_goal_name;

        await safePublish(eventBus, createDomainEvent({
          event_type: 'goal.created',
          trace_id: request.traceId,
          actor_id: userId,
          actor_type: 'user',
          source_module: 'chat',
          payload: { goal_id: goalId, title: goalTitle, source: 'chat' },
        }), request.log);
      }
    } else {
      // Create new goal from extracted title
      const newGoal = await goalRepo.create({
        userId,
        title: params.goal_title!,
        targetAmount: params.target_amount ?? undefined,
        targetDate: params.target_date ?? undefined,
      });
      goalId = newGoal.id;
      goalTitle = params.goal_title!;

      await safePublish(eventBus, createDomainEvent({
        event_type: 'goal.created',
        trace_id: request.traceId,
        actor_id: userId,
        actor_type: 'user',
        source_module: 'chat',
        payload: { goal_id: goalId, title: goalTitle, source: 'chat' },
      }), request.log);
    }

    // Check strategy limit per goal
    const existingStrategyCount = await strategyRepo.countByGoalId(goalId);
    if (existingStrategyCount >= MAX_STRATEGIES_PER_GOAL) {
      return ok(request, {
        response_text: `目标「${goalTitle}」已有 ${existingStrategyCount} 个策略，已达上限。请先归档或暂停现有策略。`,
        intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 0.9 },
        suggested_actions: [{ action_type: 'navigate', label: '管理策略', href: '/strategies' }],
        requires_confirmation: false,
        card_data: null,
        emotion: 'neutral',
        ai_run_id: setupResult.ai_run_id,
        usage: setupResult.usage,
      });
    }

    // ─── 5. Generate strategy (AI call: strategy.generate) ───
    const profileParts = [
      `risk_tolerance: ${params.risk_tolerance}`,
      params.investment_horizon ? `horizon: ${params.investment_horizon}` : null,
      params.experience_level ? `experience: ${params.experience_level}` : null,
      params.monthly_budget ? `monthly_budget: ${params.monthly_budget}` : null,
      params.preferred_assets?.length ? `preferred: ${params.preferred_assets.join(', ')}` : null,
    ];
    // Enrich profile with semantic context signals the AI can use
    if (enrichedContext) {
      if (enrichedContext.sectors.length > 0 && !params.preferred_assets?.length) {
        profileParts.push(`interested_sectors: ${enrichedContext.sectors.map(s => `${s.name_en}(${s.name_zh})`).join(', ')}`);
      }
      if (enrichedContext.style_hints.length > 0) {
        profileParts.push(`investment_style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}`);
      }
    }
    const profileStr = profileParts.filter(Boolean).join(', ');

    const goalStr = [
      goalTitle,
      params.target_amount ? `target: ${params.target_amount}` : null,
      params.target_date ? `date: ${params.target_date}` : null,
    ].filter(Boolean).join(' — ');

    const generateResult = await orchestrator.execute({
      use_case: 'strategy.generate',
      input: {
        goal: goalStr,
        profile: profileStr,
        market: 'current market conditions',
        holdings: 'no existing holdings',
      },
      user_id: userId,
      trace_id: request.traceId,
    });

    const genOutput = generateResult.output as Record<string, unknown>;

    // ─── 6. Persist to DB ────────────────────────────────────
    const aiName = typeof genOutput.name === 'string' && genOutput.name.length > 0
      ? genOutput.name
      : `AI Strategy for ${goalTitle}`;
    const aiMethodology = typeof genOutput.methodology === 'string' && genOutput.methodology.length > 0
      ? genOutput.methodology
      : 'ai-generated';
    const aiAllocation = genOutput.asset_allocation != null && typeof genOutput.asset_allocation === 'object' && !Array.isArray(genOutput.asset_allocation)
      ? genOutput.asset_allocation as Record<string, unknown>
      : {};
    const aiRiskParams = genOutput.risk_parameters != null && typeof genOutput.risk_parameters === 'object' && !Array.isArray(genOutput.risk_parameters)
      ? genOutput.risk_parameters as Record<string, unknown>
      : {};
    const aiConstraints = genOutput.constraints != null && typeof genOutput.constraints === 'object' && !Array.isArray(genOutput.constraints)
      ? genOutput.constraints as Record<string, unknown>
      : null;
    const aiRationale = typeof genOutput.rationale === 'string' ? genOutput.rationale : '';
    const aiBacktestConfig = genOutput.backtest_config != null && typeof genOutput.backtest_config === 'object' && !Array.isArray(genOutput.backtest_config)
      ? genOutput.backtest_config as Record<string, unknown> : null;

    const nextVersion = await strategyRepo.getNextVersionNumber(goalId);

    const strategy = await strategyRepo.create({
      userId,
      goalId,
      name: aiName,
    });

    const version = await strategyRepo.createVersion({
      strategyId: strategy.id,
      version: nextVersion,
      methodology: aiMethodology,
      assetAllocation: aiAllocation,
      riskParameters: aiRiskParams,
      constraints: aiConstraints,
      rationale: aiRationale,
      aiRunId: generateResult.ai_run_id,
      backtestConfig: aiBacktestConfig,
    });

    await safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.created',
      trace_id: request.traceId,
      actor_id: userId,
      actor_type: 'user',
      source_module: 'chat',
      payload: {
        strategy_id: strategy.id,
        version_id: version.id,
        ai_generated: true,
        ai_run_id: generateResult.ai_run_id,
        source: 'chat',
      },
    }), request.log);

    // ─── 7. Auto-backtest + return result card ────────────────
    triggerAutoBacktest(strategy.id, version.id, container, request.log);

    const allocations = (aiAllocation as { allocations?: unknown[] }).allocations ?? [];

    return ok(request, {
      response_text: buildStrategyResponseText(aiName, goalTitle, params.risk_tolerance!),
      intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 1.0 },
      suggested_actions: [
        { action_type: 'activate_strategy', label: '激活策略', strategy_id: strategy.id },
        { action_type: 'generate_tasks', label: '生成任务', strategy_id: strategy.id },
        { action_type: 'navigate', label: '查看详情', href: '/strategies' },
      ],
      requires_confirmation: false,
      card_data: {
        card_type: 'strategy_setup_result',
        title: aiName,
        data: {
          strategy_id: strategy.id,
          goal_id: goalId,
          goal_title: goalTitle,
          methodology: aiMethodology,
          asset_allocation: aiAllocation,
          risk_parameters: aiRiskParams,
          constraints: aiConstraints,
          rationale: aiRationale,
          profile: {
            risk_tolerance: params.risk_tolerance,
            investment_horizon: params.investment_horizon ?? 'medium',
            experience_level: params.experience_level ?? 'intermediate',
          },
          allocations,
        },
      },
      emotion: 'neutral',
      ai_run_id: generateResult.ai_run_id,
      usage: {
        input_tokens: (setupResult.usage.input_tokens ?? 0) + (generateResult.usage.input_tokens ?? 0),
        output_tokens: (setupResult.usage.output_tokens ?? 0) + (generateResult.usage.output_tokens ?? 0),
        total_tokens: (setupResult.usage.total_tokens ?? 0) + (generateResult.usage.total_tokens ?? 0),
      },
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    request.log.error({ err, errType: err?.constructor?.name }, '[chat/strategy-handler] Strategy generation failed');

    // Build user-facing diagnostic message based on error type
    let userDiag: string;
    if (err instanceof BudgetExceededError) {
      userDiag = `AI 预算已用尽（${err.reason}）。请稍后再试或联系管理员。`;
    } else if (err instanceof OrchestratorError && errMsg.includes('All providers failed')) {
      userDiag = `AI 服务连接失败：${errMsg}。请检查 API 密钥配置和网络连接。`;
    } else if (err instanceof OrchestratorError && errMsg.includes('parse')) {
      userDiag = `AI 返回了无效的输出格式。请重试或换一种表述方式。`;
    } else if (errMsg.includes('timed out')) {
      userDiag = `AI 服务响应超时。请稍后再试。`;
    } else {
      userDiag = `AI 策略生成暂时不可用（${errMsg}）。您可以使用下方表单手动设定策略参数，或前往策略页面创建。`;
    }

    return ok(request, {
      response_text: userDiag,
      intent: { category: 'command', target_module: 'strategy', target_command: null, confidence: 0.5 },
      suggested_actions: [{ action_type: 'navigate', label: '前往策略页面', href: '/strategies' }],
      requires_confirmation: false,
      card_data: {
        card_type: 'strategy_setup_form',
        title: 'Create Investment Strategy',
        subtitle: 'AI unavailable — manual setup',
        data: { collected: {}, missing: ['goal_title', 'risk_tolerance'] },
      },
      emotion: 'neutral',
    });
  }
}

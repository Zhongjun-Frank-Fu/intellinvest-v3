/**
 * Goal Management Flow — Multi-intent goal CRUD + AI advice.
 *
 * Pages: entry → collecting → confirming → executing → completed | error
 *
 * Sub-intents: create, list, progress, update, advise
 * Migrated from legacy goal-handler.ts into the HSM flow framework.
 */

import type { FlowDefinition, FlowContext, PageResult } from '../types.js';
import { PAGE } from '../types.js';
import { getFlowStatusText } from '../preset-texts.js';
import { safePublish } from '../../../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';

// ─── Sub-intent Detection ───────────────────────────────────────────────────

type SubIntent = 'create' | 'list' | 'progress' | 'update' | 'advise';

function detectSubIntent(message: string): SubIntent {
  const m = message.toLowerCase();

  if (/\b(list|show|查看|我的目标|所有目标|目标列表)\b/.test(m)) return 'list';
  if (/\b(progress|track|进度|追踪|完成度)\b/.test(m)) return 'progress';
  if (/\b(update|change|modify|修改|更新|调整目标)\b/.test(m)) return 'update';
  if (/\b(advise|suggest|advice|建议|推荐|怎么做)\b/.test(m)) return 'advise';

  // Default: create (covers "create", "set", "new goal", "添加", "新建", "设定")
  return 'create';
}

// ─── Required Parameters for Create ─────────────────────────────────────────

const CREATE_REQUIRED_PARAMS = ['title'] as const;

/** @i18n Subject to Translation Dictionary — Parameter prompts */
const PARAM_PROMPTS: Record<string, string> = {
  /** @i18n */ title: '请为您的投资目标命名（如「退休基金」、「买房首付」等）',
  /** @i18n */ target_amount: '您的目标金额是多少？（可选）',
  /** @i18n */ target_date: '您的目标期限是？（可选，如 2025-12-31）',
  /** @i18n */ priority: '优先级是？（1-5，5为最高，可选）',
};

/** @i18n Subject to Translation Dictionary — Parameter display labels */
const PARAM_LABELS: Record<string, string> = {
  /** @i18n */ title: '目标名称',
  /** @i18n */ target_amount: '目标金额',
  /** @i18n */ target_date: '目标日期',
  /** @i18n */ priority: '优先级',
};

// ─── Helper: Extract goal parameters from user message ──────────────────────

function extractGoalParams(
  message: string,
  existingParams: Record<string, unknown>,
): Record<string, unknown> {
  const updates: Record<string, unknown> = {};

  // Title detection
  if (!existingParams.title) {
    const titlePatterns = [
      /(?:目标是|goal is|目标叫|叫做|命名为|for)\s*[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
      /(?:create|set|新建|设定|添加)\s*(?:goal|目标)?\s*[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
    ];
    for (const pattern of titlePatterns) {
      const match = message.match(pattern);
      if (match?.[1] && match[1].trim().length > 0) {
        updates.title = match[1].trim();
        break;
      }
    }
  }

  // Amount detection
  if (!existingParams.target_amount) {
    const amountMatch = message.match(
      /[\$￥]?\s*(\d{1,3}(?:[,，]\d{3})*(?:\.\d+)?)\s*(万|k|K|千|百万|million)?/,
    );
    if (amountMatch) {
      let amount = parseFloat(amountMatch[1]!.replace(/[,，]/g, ''));
      const unit = amountMatch[2];
      if (unit === '万') amount *= 10000;
      else if (unit === 'k' || unit === 'K' || unit === '千') amount *= 1000;
      else if (unit === '百万' || unit === 'million') amount *= 1000000;
      if (amount >= 100) updates.target_amount = amount.toString();
    }
  }

  // Date detection (YYYY-MM-DD or relative terms)
  if (!existingParams.target_date) {
    const dateMatch = message.match(/(\d{4}[-/]\d{1,2}[-/]\d{1,2})/);
    if (dateMatch) {
      updates.target_date = dateMatch[1]!.replace(/\//g, '-');
    }
  }

  // Priority detection
  if (!existingParams.priority) {
    const priorityMatch = message.match(/(?:优先级|priority)\s*[：:=]?\s*(\d)/i);
    if (priorityMatch) {
      const p = parseInt(priorityMatch[1]!, 10);
      if (p >= 1 && p <= 5) updates.priority = p;
    }
  }

  return updates;
}

// ─── Helper: Fuzzy match goal by title ──────────────────────────────────────

function fuzzyMatchGoal(
  goals: Array<Record<string, unknown>>,
  query: string,
): Record<string, unknown> | null {
  const q = query.toLowerCase();
  // Exact match first
  const exact = goals.find(g => String(g.title ?? '').toLowerCase() === q);
  if (exact) return exact;
  // Partial match
  const partial = goals.find(g => String(g.title ?? '').toLowerCase().includes(q));
  if (partial) return partial;
  // Reverse partial
  const reverse = goals.find(g => q.includes(String(g.title ?? '').toLowerCase()));
  return reverse ?? null;
}

// ─── Flow Definition ────────────────────────────────────────────────────────

export const goalManagementFlow: FlowDefinition = {
  id: 'goal-management',
  display_name: 'Goal Management',
  intents: ['goal-setting', 'goal-list', 'goal-progress', 'goal-edit', 'goal-advise'],
  entry_page: PAGE.ENTRY,

  pages: {
    // ── ENTRY: Parse initial message, detect sub-intent, route accordingly ──
    [PAGE.ENTRY]: {
      id: PAGE.ENTRY,
      entry_action: async (ctx): Promise<PageResult> => {
        const subIntent = detectSubIntent(ctx.userMessage);
        const extracted = extractGoalParams(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted, sub_intent: subIntent };

        // For list, progress, advise — go straight to executing (no params needed)
        if (subIntent === 'list' || subIntent === 'progress' || subIntent === 'advise') {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...merged, _params_complete: true },
            },
          };
        }

        // For update — go straight to executing (will find goal + apply changes)
        if (subIntent === 'update') {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...merged, _params_complete: true },
            },
          };
        }

        // For create — check if title (required) is filled
        const hasTitle = Boolean(merged.title);
        return {
          response_text: '',
          awaits_input: false,
          state_updates: {
            parameters: { ...merged, _params_complete: hasTitle },
          },
        };
      },
      transitions: [
        { condition: 'params_complete', target_page: PAGE.EXECUTING },
        { condition: 'always', target_page: PAGE.COLLECTING },
      ],
    },

    // ── COLLECTING: Ask for missing create params (title is required) ──
    [PAGE.COLLECTING]: {
      id: PAGE.COLLECTING,
      required_params: [...CREATE_REQUIRED_PARAMS],
      entry_action: async (ctx): Promise<PageResult> => {
        // Extract params from latest message
        const extracted = extractGoalParams(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted };

        const missing = CREATE_REQUIRED_PARAMS.filter(p => !merged[p]);

        if (missing.length === 0) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...merged, _params_complete: true },
            },
          };
        }

        // Ask for the next missing parameter
        const nextParam = missing[0]!;
        const prompt = PARAM_PROMPTS[nextParam] ?? `Please provide: ${nextParam}`;

        // Build summary of what we already have
        const allParams = ['title', 'target_amount', 'target_date', 'priority'] as const;
        const collected = allParams.filter(p => merged[p]);
        let summary = '';
        if (collected.length > 0) {
          /** @i18n */ summary = '已了解：\n' + collected.map(p =>
            `  ✓ ${PARAM_LABELS[p] ?? p}: ${String(merged[p])}`,
          ).join('\n') + '\n\n';
        }

        return {
          response_text: summary + prompt,
          awaits_input: true,
          state_updates: {
            parameters: merged,
            active_page: PAGE.COLLECTING,
          },
        };
      },
      transitions: [
        { condition: 'params_complete', target_page: PAGE.CONFIRMING },
      ],
    },

    // ── CONFIRMING: Show summary of goal to create, wait for confirmation ──
    [PAGE.CONFIRMING]: {
      id: PAGE.CONFIRMING,
      entry_action: async (ctx): Promise<PageResult> => {
        const m = ctx.userMessage.toLowerCase();
        const isConfirm = /\b(yes|confirm|确认|好的|没问题|ok|sure|对|go|是)\b/.test(m);
        const isDecline = /\b(no|change|modify|修改|不对|改|wait|不|cancel)\b/.test(m);

        if (isConfirm) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...ctx.state.parameters, _user_confirmed: true },
              confirmed_params: { ...ctx.state.confirmed_params, ...ctx.state.parameters },
            },
          };
        }

        if (isDecline) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: {
                ...ctx.state.parameters,
                _user_declined: true,
                _params_complete: false,
              },
            },
          };
        }

        // First visit — show the confirmation summary
        const params = ctx.state.parameters;
        const lines: string[] = [];
        if (params.title) lines.push(`• ${PARAM_LABELS.title}: ${String(params.title)}`);
        if (params.target_amount) lines.push(`• ${PARAM_LABELS.target_amount}: $${params.target_amount}`);
        if (params.target_date) lines.push(`• ${PARAM_LABELS.target_date}: ${String(params.target_date)}`);
        if (params.priority) lines.push(`• ${PARAM_LABELS.priority}: ${String(params.priority)}`);

        const summary = lines.join('\n');
        const text = getFlowStatusText('confirming', { params_summary: summary });

        return {
          response_text: text,
          awaits_input: true,
          state_updates: {
            active_page: PAGE.CONFIRMING,
          },
        };
      },
      transitions: [
        { condition: 'user_confirmed', target_page: PAGE.EXECUTING },
        { condition: 'user_declined', target_page: PAGE.COLLECTING },
      ],
    },

    // ── EXECUTING: Perform the actual goal operation based on sub_intent ──
    [PAGE.EXECUTING]: {
      id: PAGE.EXECUTING,
      entry_action: async (ctx): Promise<PageResult> => {
        const params = ctx.state.parameters;
        const subIntent = (params.sub_intent as SubIntent) ?? 'create';

        try {
          // ── LIST ──
          if (subIntent === 'list') {
            const goals = await ctx.container.goalRepo.findByUserId(ctx.userId, 50, 0);
            return {
              response_text: goals.length === 0
                ? /** @i18n */ '您目前还没有设定任何投资目标。'
                : /** @i18n */ `您共有 ${goals.length} 个投资目标：`,
              card_data: {
                card_type: 'goal_list',
                goals: goals.map(g => ({
                  id: g.id,
                  title: g.title,
                  target_amount: g.targetAmount,
                  target_date: g.targetDate,
                  priority: g.priority,
                  status: g.status,
                })),
              },
              awaits_input: false,
              state_updates: {
                active_flow: null,
                active_page: null,
              },
            };
          }

          // ── PROGRESS ──
          if (subIntent === 'progress') {
            const goals = await ctx.container.goalRepo.findByUserId(ctx.userId, 50, 0);
            if (goals.length === 0) {
              return {
                response_text: /** @i18n */ '您还没有设定投资目标，无法查看进度。',
                awaits_input: false,
                state_updates: { active_flow: null, active_page: null },
              };
            }

            // Fuzzy match by user message
            const matched = fuzzyMatchGoal(
              goals as unknown as Array<Record<string, unknown>>,
              ctx.userMessage,
            );
            const goal = matched ?? (goals[0] as unknown as Record<string, unknown>);

            const targetDate = goal.targetDate ?? goal.target_date;
            let daysRemaining: number | null = null;
            if (targetDate) {
              const diff = new Date(String(targetDate)).getTime() - Date.now();
              daysRemaining = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
            }

            return {
              response_text: /** @i18n */ `目标「${String(goal.title)}」的进度：`,
              card_data: {
                card_type: 'goal_progress',
                id: goal.id,
                title: goal.title,
                target_amount: goal.targetAmount ?? goal.target_amount,
                target_date: targetDate,
                days_remaining: daysRemaining,
                status: goal.status,
                priority: goal.priority,
              },
              awaits_input: false,
              state_updates: {
                active_flow: null,
                active_page: null,
              },
            };
          }

          // ── UPDATE ──
          if (subIntent === 'update') {
            const goals = await ctx.container.goalRepo.findByUserId(ctx.userId, 50, 0);
            if (goals.length === 0) {
              return {
                response_text: /** @i18n */ '您还没有设定投资目标，无法更新。',
                awaits_input: false,
                state_updates: { active_flow: null, active_page: null },
              };
            }

            const matched = fuzzyMatchGoal(
              goals as unknown as Array<Record<string, unknown>>,
              ctx.userMessage,
            );
            if (!matched) {
              return {
                response_text: /** @i18n */ '未找到匹配的目标。请提供更明确的目标名称。',
                awaits_input: false,
                state_updates: { active_flow: null, active_page: null },
              };
            }

            // Build update fields from extracted params
            const updateFields: Record<string, unknown> = {};
            if (params.title) updateFields.title = params.title;
            if (params.target_amount) updateFields.targetAmount = String(params.target_amount);
            if (params.target_date) updateFields.targetDate = String(params.target_date);
            if (params.priority) updateFields.priority = Number(params.priority);

            const updated = await ctx.container.goalRepo.update(
              String(matched.id),
              ctx.userId,
              updateFields,
            );

            if (updated) {
              await safePublish(
                ctx.container.eventBus,
                createDomainEvent({
                  event_type: 'goal.updated',
                  trace_id: ctx.traceId,
                  actor_id: ctx.userId,
                  actor_type: 'user',
                  source_module: 'chat.hsm.goal-management',
                  payload: { goal_id: matched.id, fields: updateFields },
                }),
                ctx.request.log,
              );
            }

            return {
              response_text: updated
                ? /** @i18n */ `目标「${String(matched.title)}」已更新。`
                : /** @i18n */ '目标更新失败，请稍后重试。',
              card_data: updated ? {
                card_type: 'goal_updated',
                id: updated.id,
                title: updated.title,
                target_amount: updated.targetAmount,
                target_date: updated.targetDate,
                priority: updated.priority,
                status: updated.status,
              } : null,
              awaits_input: false,
              state_updates: {
                active_flow: null,
                active_page: null,
              },
            };
          }

          // ── ADVISE ──
          if (subIntent === 'advise') {
            if (!ctx.container.orchestrator) {
              throw new Error('AI provider not configured');
            }

            const goals = await ctx.container.goalRepo.findByUserId(ctx.userId, 50, 0);
            const result = await ctx.container.orchestrator.execute({
              use_case: 'goal.advise',
              input: {
                user_message: ctx.userMessage,
                goals: goals.map(g => ({
                  id: g.id,
                  title: g.title,
                  target_amount: g.targetAmount,
                  target_date: g.targetDate,
                  priority: g.priority,
                  status: g.status,
                })),
              },
              user_id: ctx.userId,
              trace_id: ctx.traceId,
            });

            const output = result.output as Record<string, unknown>;

            return {
              response_text: String(output.response_text ?? /** @i18n */ '以下是关于您投资目标的建议：'),
              card_data: (output.card_data as Record<string, unknown>) ?? null,
              suggested_actions: (output.suggested_actions as any[]) ?? [],
              awaits_input: false,
              state_updates: {
                active_flow: null,
                active_page: null,
              },
            };
          }

          // ── CREATE (default) ──
          const goal = await ctx.container.goalRepo.create({
            userId: ctx.userId,
            title: String(params.title ?? 'Untitled Goal'),
            description: params.description ? String(params.description) : undefined,
            targetAmount: params.target_amount ? String(params.target_amount) : undefined,
            targetDate: params.target_date ? String(params.target_date) : undefined,
            priority: params.priority ? Number(params.priority) : undefined,
          });

          await safePublish(
            ctx.container.eventBus,
            createDomainEvent({
              event_type: 'goal.created',
              trace_id: ctx.traceId,
              actor_id: ctx.userId,
              actor_type: 'user',
              source_module: 'chat.hsm.goal-management',
              payload: { goal_id: goal.id, title: goal.title },
            }),
            ctx.request.log,
          );

          return {
            response_text: /** @i18n */ `投资目标「${goal.title}」已创建成功！`,
            card_data: {
              card_type: 'goal_created',
              id: goal.id,
              title: goal.title,
              target_amount: goal.targetAmount,
              target_date: goal.targetDate,
              priority: goal.priority,
              status: goal.status,
            },
            suggested_actions: [
              { icon: 'visibility', label: '查看所有目标', action_type: 'goal_list' },
              { icon: 'auto_awesome', label: '获取建议', action_type: 'goal_advise' },
            ],
            awaits_input: false,
            state_updates: {
              active_flow: null,
              active_page: null,
            },
            emotion: 'encouraging',
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          return {
            response_text: getFlowStatusText('error', { error_message: message }),
            awaits_input: true,
            state_updates: {
              active_page: PAGE.ERROR,
              error_stack: [
                ...ctx.state.error_stack,
                { page: PAGE.EXECUTING, error_type: 'execution_error', retry_count: 0 },
              ],
            },
          };
        }
      },
      transitions: [],
    },

    // ── COMPLETED: Goal operation finished ──
    [PAGE.COMPLETED]: {
      id: PAGE.COMPLETED,
      entry_action: async (): Promise<PageResult> => ({
        response_text: getFlowStatusText('completed', {}),
        awaits_input: false,
        state_updates: { active_flow: null, active_page: null },
      }),
      transitions: [],
    },

    // ── ERROR: Handle execution failures with retry support ──
    [PAGE.ERROR]: {
      id: PAGE.ERROR,
      entry_action: async (ctx): Promise<PageResult> => {
        const m = ctx.userMessage.toLowerCase();
        const isRetry = /\b(retry|重试|再试|try again)\b/.test(m);
        const isModify = /\b(change|modify|修改|改|adjust)\b/.test(m);

        if (isRetry) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              active_page: PAGE.EXECUTING,
              error_stack: ctx.state.error_stack.slice(0, -1),
            },
          };
        }

        if (isModify) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              active_page: PAGE.COLLECTING,
              parameters: { ...ctx.state.parameters, _params_complete: false },
              error_stack: ctx.state.error_stack.slice(0, -1),
            },
          };
        }

        const lastError = ctx.state.error_stack[ctx.state.error_stack.length - 1];
        /** @i18n */ const errorText = `目标操作遇到问题${lastError ? `（${lastError.error_type}）` : ''}。\n\n您可以：\n• 说「重试」再次尝试\n• 说「修改」调整参数\n• 说「取消」放弃本次操作`;

        return {
          response_text: errorText,
          awaits_input: true,
          state_updates: {},
        };
      },
      transitions: [],
    },
  },
};

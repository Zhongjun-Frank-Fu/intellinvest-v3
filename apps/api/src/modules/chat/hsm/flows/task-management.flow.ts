/**
 * Task Management Flow — Daily task operations via HSM.
 *
 * Pages: entry → collecting | executing → completed | error
 *
 * Sub-intents:
 *   - today:    Load today's tasks
 *   - generate: Generate tasks from a strategy
 *   - complete: Mark a task as completed (fuzzy match)
 *   - summary:  Task stats for a date range
 *
 * Migrated from legacy task-handler.ts.
 */

import type { FlowDefinition, FlowContext, PageResult } from '../types.js';
import { PAGE } from '../types.js';
import { getFlowStatusText } from '../preset-texts.js';
import { runTaskGeneration } from '../../../../services/task-generation-orchestrator.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../../../../utils/events.js';

// ─── Sub-intent Detection ────────────────────────────────────────────────────

type SubIntent = 'today' | 'generate' | 'complete' | 'summary';

function detectSubIntent(message: string): SubIntent {
  const m = message.toLowerCase();

  if (/\b(complete|done|finish|完成|已做|标记完成|mark\s*done)\b/.test(m)) return 'complete';
  if (/\b(generate|create\s*tasks|生成任务|创建任务)\b/.test(m)) return 'generate';
  if (/\b(summary|stats|report|统计|汇总|报告|总结)\b/.test(m)) return 'summary';
  // Default: "today" is the most common sub-intent
  if (/\b(today|my\s*tasks|what\s*to\s*do|今天|我的任务|待办|任务列表|task\s*list)\b/.test(m)) return 'today';

  // Fallback to today if nothing else matches
  return 'today';
}

function extractTaskIdentifier(message: string): string | null {
  // Try to extract a task identifier from the message
  // Patterns: "complete [task name]", "done with [task name]", "finish [task name]"
  const patterns = [
    /(?:complete|done(?:\s+with)?|finish|完成)\s+[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
    /(?:mark|标记)\s+[：:"]?\s*(.+?)\s+(?:as\s+)?(?:done|complete|完成)/i,
  ];
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function extractStrategyName(message: string): string | null {
  const patterns = [
    /(?:generate|create)\s+(?:tasks?\s+)?(?:for|from)\s+[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
    /(?:生成|创建)(?:任务)?\s*(?:从|用|基于)\s*[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
    /(?:strategy|策略)\s*[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
  ];
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function extractDateRange(message: string): { startDate: string; endDate: string } {
  const today = new Date().toISOString().slice(0, 10);
  const m = message.toLowerCase();

  // Last 7 days / this week
  if (/\b(week|本周|这周|7\s*天|七天|last\s*7)\b/.test(m)) {
    const start = new Date();
    start.setDate(start.getDate() - 7);
    return { startDate: start.toISOString().slice(0, 10), endDate: today };
  }

  // Last 30 days / this month
  if (/\b(month|本月|这个月|30\s*天|三十天|last\s*30)\b/.test(m)) {
    const start = new Date();
    start.setDate(start.getDate() - 30);
    return { startDate: start.toISOString().slice(0, 10), endDate: today };
  }

  // Default: last 7 days
  const start = new Date();
  start.setDate(start.getDate() - 7);
  return { startDate: start.toISOString().slice(0, 10), endDate: today };
}

// ─── Fuzzy Task Matching ─────────────────────────────────────────────────────

interface TaskRecord {
  dailyTask: { id: string; status: string; scheduledDate: string };
  task: { id: string; title: string; actionType: string; targetAsset: string | null };
}

function fuzzyMatchTask(
  tasks: TaskRecord[],
  identifier: string,
): TaskRecord | null {
  if (!identifier || tasks.length === 0) return null;

  const needle = identifier.toLowerCase();

  // Weight 1: Exact title match
  const exact = tasks.find(t => t.task.title.toLowerCase() === needle);
  if (exact) return exact;

  // Weight 2: Title contains identifier
  const titleContains = tasks.find(t => t.task.title.toLowerCase().includes(needle));
  if (titleContains) return titleContains;

  // Weight 3: Asset match
  const assetMatch = tasks.find(
    t => t.task.targetAsset?.toLowerCase().includes(needle),
  );
  if (assetMatch) return assetMatch;

  // Weight 4: Action type match
  const actionMatch = tasks.find(t => t.task.actionType.toLowerCase().includes(needle));
  if (actionMatch) return actionMatch;

  // No match
  return null;
}

// ─── Flow Definition ─────────────────────────────────────────────────────────

export const taskManagementFlow: FlowDefinition = {
  id: 'task-management',
  display_name: 'Task Management',
  intents: ['task-today', 'generate-tasks', 'task-complete', 'task-summary'],
  entry_page: PAGE.ENTRY,

  preset_mappings: (params) => {
    const mapped: Record<string, unknown> = {};
    if (params.strategy_name) mapped.strategy_name = params.strategy_name;
    if (params.task_identifier) mapped.task_identifier = params.task_identifier;
    if (params.sub_intent) mapped.sub_intent = params.sub_intent;
    return mapped;
  },

  pages: {
    // ── ENTRY: Detect sub-intent from user message ──
    [PAGE.ENTRY]: {
      id: PAGE.ENTRY,
      entry_action: async (ctx): Promise<PageResult> => {
        const subIntent = (ctx.state.parameters.sub_intent as SubIntent) ?? detectSubIntent(ctx.userMessage);
        const params: Record<string, unknown> = { ...ctx.state.parameters, sub_intent: subIntent };

        switch (subIntent) {
          case 'today':
          case 'summary':
            // These go directly to executing — no params needed
            return {
              response_text: '',
              awaits_input: false,
              state_updates: {
                parameters: { ...params, _params_complete: true },
              },
            };

          case 'complete': {
            const taskId = extractTaskIdentifier(ctx.userMessage) ?? (ctx.state.parameters.task_identifier as string);
            if (taskId) {
              params.task_identifier = taskId;
            }
            // Even without identifier, go to executing — we'll try to match or ask there
            return {
              response_text: '',
              awaits_input: false,
              state_updates: {
                parameters: { ...params, _params_complete: true },
              },
            };
          }

          case 'generate': {
            const strategyName = extractStrategyName(ctx.userMessage) ?? (ctx.state.parameters.strategy_name as string);
            if (strategyName) {
              params.strategy_name = strategyName;
              return {
                response_text: '',
                awaits_input: false,
                state_updates: {
                  parameters: { ...params, _params_complete: true },
                },
              };
            }
            // Need to collect strategy name
            return {
              response_text: '',
              awaits_input: false,
              state_updates: {
                parameters: params,
              },
            };
          }

          default:
            return {
              response_text: '',
              awaits_input: false,
              state_updates: {
                parameters: { ...params, _params_complete: true },
              },
            };
        }
      },
      transitions: [
        { condition: 'params_complete', target_page: PAGE.EXECUTING },
        { condition: 'always', target_page: PAGE.COLLECTING },
      ],
    },

    // ── COLLECTING: For 'generate' sub-intent — ask which strategy ──
    [PAGE.COLLECTING]: {
      id: PAGE.COLLECTING,
      required_params: ['strategy_name'],
      entry_action: async (ctx): Promise<PageResult> => {
        // Check if user just provided a strategy name
        const message = ctx.userMessage.trim();
        if (message && ctx.state.active_page === PAGE.COLLECTING) {
          // User replied with strategy name
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: {
                ...ctx.state.parameters,
                strategy_name: message,
                _params_complete: true,
              },
            },
          };
        }

        // First visit — load active strategies and ask user to pick one
        try {
          const { strategyRepo } = ctx.container;
          const activeStrategies = await strategyRepo.findActiveByUserId(ctx.userId);

          if (activeStrategies.length === 0) {
            /** @i18n */
            return {
              response_text: '您目前没有活跃的投资策略。请先创建一个策略，然后再生成任务。',
              awaits_input: false,
              state_updates: {
                active_flow: null,
                active_page: null,
              },
            };
          }

          const strategyList = activeStrategies
            .map((s, i) => `  ${i + 1}. ${String(s.name)}`)
            .join('\n');

          /** @i18n */
          return {
            response_text: `请选择要生成任务的策略：\n\n${strategyList}\n\n请输入策略名称或编号。`,
            awaits_input: true,
            state_updates: {
              active_page: PAGE.COLLECTING,
              parameters: {
                ...ctx.state.parameters,
                _available_strategies: activeStrategies.map(s => ({ id: s.id, name: String(s.name) })),
              },
            },
          };
        } catch (err) {
          const message2 = err instanceof Error ? err.message : 'Unknown error';
          return {
            response_text: getFlowStatusText('error', { error_message: message2 }),
            awaits_input: false,
            state_updates: {
              active_page: PAGE.ERROR,
              error_stack: [
                ...ctx.state.error_stack,
                { page: PAGE.COLLECTING, error_type: 'repo_error', retry_count: 0 },
              ],
            },
          };
        }
      },
      transitions: [
        { condition: 'params_complete', target_page: PAGE.EXECUTING },
      ],
    },

    // ── EXECUTING: Route by sub-intent ──
    [PAGE.EXECUTING]: {
      id: PAGE.EXECUTING,
      entry_action: async (ctx): Promise<PageResult> => {
        const subIntent = ctx.state.parameters.sub_intent as SubIntent ?? 'today';
        const today = new Date().toISOString().slice(0, 10);

        try {
          switch (subIntent) {
            // ── TODAY: Load today's tasks ──
            case 'today': {
              const rows = await ctx.container.dailyTaskRepo.findByDateAndUser(
                ctx.userId, today, 50, 0,
              );

              const total = rows.length;
              const completed = rows.filter(r => r.dailyTask.status === 'completed').length;
              const pending = rows.filter(r => r.dailyTask.status === 'pending').length;
              const skipped = rows.filter(r => r.dailyTask.status === 'skipped').length;

              /** @i18n */
              const statusText = total === 0
                ? '今天暂无投资任务。您可以说「生成任务」来根据策略创建今日任务。'
                : `今日任务概览：共 ${total} 个任务，已完成 ${completed}，待执行 ${pending}，已跳过 ${skipped}。`;

              return {
                response_text: statusText,
                card_data: {
                  card_type: 'task_today',
                  title: '今日任务',
                  date: today,
                  stats: { total, completed, pending, skipped },
                  tasks: rows.map(r => ({
                    id: r.dailyTask.id,
                    title: r.task.title,
                    action_type: r.task.actionType,
                    target_asset: r.task.targetAsset,
                    status: r.dailyTask.status,
                    strategy_name: r.strategyName,
                    tactic_title: r.tacticTitle,
                  })),
                },
                suggested_actions: [
                  { icon: 'add_task', label: '生成任务', action_type: 'generate_tasks' },
                  { icon: 'bar_chart', label: '任务统计', action_type: 'task_summary' },
                ],
                awaits_input: false,
                state_updates: {
                  active_flow: null,
                  active_page: null,
                },
              };
            }

            // ── GENERATE: Generate tasks from strategy ──
            case 'generate': {
              const strategyName = ctx.state.parameters.strategy_name as string;
              const availableStrategies = ctx.state.parameters._available_strategies as Array<{ id: string; name: string }> | undefined;

              // Find the strategy by name
              let strategyId: string | undefined;

              if (availableStrategies) {
                // Match from cached list (from COLLECTING page)
                const match = availableStrategies.find(
                  s => s.name.toLowerCase() === strategyName?.toLowerCase(),
                ) ?? availableStrategies.find(
                  s => s.name.toLowerCase().includes(strategyName?.toLowerCase() ?? ''),
                );
                if (match) strategyId = match.id;
              }

              if (!strategyId) {
                // Fetch strategies fresh and try to match
                const activeStrategies = await ctx.container.strategyRepo.findActiveByUserId(ctx.userId);

                // Try by name match
                const byName = activeStrategies.find(
                  s => String(s.name).toLowerCase() === (strategyName ?? '').toLowerCase(),
                ) ?? activeStrategies.find(
                  s => String(s.name).toLowerCase().includes((strategyName ?? '').toLowerCase()),
                );

                // Try by numeric index (user may have typed "1", "2", etc.)
                if (!byName && /^\d+$/.test(strategyName ?? '')) {
                  const idx = parseInt(strategyName!, 10) - 1;
                  if (idx >= 0 && idx < activeStrategies.length) {
                    strategyId = activeStrategies[idx]!.id;
                  }
                } else if (byName) {
                  strategyId = byName.id;
                }

                // If still no match and only one strategy, use it
                if (!strategyId && activeStrategies.length === 1) {
                  strategyId = activeStrategies[0]!.id;
                }

                if (!strategyId) {
                  /** @i18n */
                  return {
                    response_text: `未找到名为「${strategyName ?? ''}」的策略。请检查策略名称后重试。`,
                    awaits_input: false,
                    state_updates: {
                      active_flow: null,
                      active_page: null,
                    },
                  };
                }
              }

              /** @i18n */
              const progressText = '正在根据策略生成任务，请稍候...';

              const result = await runTaskGeneration(ctx.userId, ctx.container, {
                strategyId,
                traceId: ctx.traceId,
              });

              /** @i18n */
              const resultText = result.tasksCreated > 0
                ? `已成功生成 ${result.tasksCreated} 个任务（来源：${result.source === 'rule' ? '规则引擎' : result.source === 'ai' ? 'AI 生成' : '无'}）。`
                : '当前策略暂无需要生成的新任务。所有策略周期内的任务已存在。';

              return {
                response_text: resultText,
                card_data: {
                  card_type: 'task_generate_result',
                  title: '任务生成结果',
                  tasks_created: result.tasksCreated,
                  daily_tasks_created: result.dailyTasksCreated,
                  strategy_ids: result.strategyIds,
                  source: result.source,
                },
                suggested_actions: [
                  { icon: 'checklist', label: '查看今日任务', action_type: 'task_today', primary: true },
                  { icon: 'refresh', label: '重新生成', action_type: 'generate_tasks' },
                ],
                awaits_input: false,
                state_updates: {
                  active_flow: null,
                  active_page: null,
                },
              };
            }

            // ── COMPLETE: Fuzzy-match and complete a task ──
            case 'complete': {
              const identifier = ctx.state.parameters.task_identifier as string | undefined;
              const rows = await ctx.container.dailyTaskRepo.findByDateAndUser(
                ctx.userId, today, 50, 0,
              );

              const pendingRows = rows.filter(r => r.dailyTask.status === 'pending');

              if (pendingRows.length === 0) {
                /** @i18n */
                return {
                  response_text: '今天没有待完成的任务。',
                  awaits_input: false,
                  state_updates: {
                    active_flow: null,
                    active_page: null,
                  },
                };
              }

              if (!identifier) {
                // No identifier provided — list pending tasks for user to pick
                const taskList = pendingRows
                  .map((r, i) => `  ${i + 1}. ${r.task.title}${r.task.targetAsset ? ` (${r.task.targetAsset})` : ''}`)
                  .join('\n');

                /** @i18n */
                return {
                  response_text: `请指定要完成的任务：\n\n${taskList}\n\n请输入任务名称或编号。`,
                  awaits_input: true,
                  state_updates: {
                    active_page: PAGE.EXECUTING,
                    parameters: {
                      ...ctx.state.parameters,
                      _pending_tasks: pendingRows.map(r => ({
                        daily_task_id: r.dailyTask.id,
                        title: r.task.title,
                        action_type: r.task.actionType,
                        target_asset: r.task.targetAsset,
                      })),
                    },
                  },
                };
              }

              // Try numeric index first
              let matched: TaskRecord | null = null;
              if (/^\d+$/.test(identifier)) {
                const idx = parseInt(identifier, 10) - 1;
                if (idx >= 0 && idx < pendingRows.length) {
                  matched = pendingRows[idx] as TaskRecord;
                }
              }

              if (!matched) {
                matched = fuzzyMatchTask(
                  pendingRows as TaskRecord[],
                  identifier,
                );
              }

              if (!matched) {
                /** @i18n */
                return {
                  response_text: `未找到匹配「${identifier}」的待完成任务。请检查名称后重试。`,
                  awaits_input: false,
                  state_updates: {
                    active_flow: null,
                    active_page: null,
                  },
                };
              }

              // Mark task as completed
              await ctx.container.dailyTaskRepo.complete(matched.dailyTask.id);

              // Publish task.completed event
              await safePublish(
                ctx.container.eventBus,
                createDomainEvent({
                  event_type: 'task.completed',
                  trace_id: ctx.traceId,
                  actor_id: ctx.userId,
                  actor_type: 'user',
                  source_module: 'task-management-flow',
                  payload: {
                    daily_task_id: matched.dailyTask.id,
                    task_title: matched.task.title,
                    user_id: ctx.userId,
                    date: today,
                  },
                }),
                ctx.request.log,
              );

              // Return updated task list
              const updatedRows = await ctx.container.dailyTaskRepo.findByDateAndUser(
                ctx.userId, today, 50, 0,
              );
              const total = updatedRows.length;
              const completedCount = updatedRows.filter(r => r.dailyTask.status === 'completed').length;
              const pendingCount = updatedRows.filter(r => r.dailyTask.status === 'pending').length;
              const skippedCount = updatedRows.filter(r => r.dailyTask.status === 'skipped').length;

              /** @i18n */
              return {
                response_text: `已完成任务「${matched.task.title}」！\n\n今日进度：${completedCount}/${total} 已完成，${pendingCount} 待执行。`,
                card_data: {
                  card_type: 'task_today',
                  title: '今日任务',
                  date: today,
                  stats: { total, completed: completedCount, pending: pendingCount, skipped: skippedCount },
                  tasks: updatedRows.map(r => ({
                    id: r.dailyTask.id,
                    title: r.task.title,
                    action_type: r.task.actionType,
                    target_asset: r.task.targetAsset,
                    status: r.dailyTask.status,
                    strategy_name: r.strategyName,
                    tactic_title: r.tacticTitle,
                  })),
                },
                awaits_input: false,
                state_updates: {
                  active_flow: null,
                  active_page: null,
                },
                emotion: 'encouraging',
              };
            }

            // ── SUMMARY: Compute task stats for a date range ──
            case 'summary': {
              const { startDate, endDate } = extractDateRange(ctx.userMessage);
              const stats = await ctx.container.dailyTaskRepo.countByDateRangeAndUser(
                ctx.userId, startDate, endDate,
              );

              let total = 0;
              let completed = 0;
              let skipped = 0;
              let pending = 0;

              for (const row of stats) {
                const count = Number(row.count);
                total += count;
                if (row.status === 'completed') completed += count;
                else if (row.status === 'skipped') skipped += count;
                else if (row.status === 'pending') pending += count;
              }

              const rate = total > 0 ? Math.round((completed / total) * 100) : 0;

              /** @i18n */
              const summaryText = total === 0
                ? `${startDate} ~ ${endDate} 期间没有任务记录。`
                : `任务统计（${startDate} ~ ${endDate}）：\n\n` +
                  `总计：${total} 个任务\n` +
                  `已完成：${completed}（${rate}%）\n` +
                  `待执行：${pending}\n` +
                  `已跳过：${skipped}`;

              return {
                response_text: summaryText,
                card_data: {
                  card_type: 'task_summary',
                  title: '任务统计',
                  start_date: startDate,
                  end_date: endDate,
                  stats: {
                    total,
                    completed,
                    pending,
                    skipped,
                    completion_rate: rate,
                  },
                  breakdown: stats.map(row => ({
                    status: row.status,
                    category: row.category,
                    action_type: row.actionType,
                    count: Number(row.count),
                  })),
                },
                suggested_actions: [
                  { icon: 'checklist', label: '查看今日任务', action_type: 'task_today', primary: true },
                  { icon: 'date_range', label: '查看本月', action_type: 'task_summary_month' },
                ],
                awaits_input: false,
                state_updates: {
                  active_flow: null,
                  active_page: null,
                },
              };
            }

            default: {
              /** @i18n */
              return {
                response_text: '无法识别的任务操作。您可以说「今日任务」「生成任务」「完成任务」或「任务统计」。',
                awaits_input: false,
                state_updates: {
                  active_flow: null,
                  active_page: null,
                },
              };
            }
          }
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

    // ── ERROR: Handle execution failures ──
    [PAGE.ERROR]: {
      id: PAGE.ERROR,
      entry_action: async (ctx): Promise<PageResult> => {
        const m = ctx.userMessage.toLowerCase();
        const isRetry = /\b(retry|重试|再试|try again)\b/.test(m);
        const isCancel = /\b(cancel|取消|算了|abort)\b/.test(m);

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

        if (isCancel) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              active_flow: null,
              active_page: null,
              error_stack: ctx.state.error_stack.slice(0, -1),
            },
          };
        }

        // Show error recovery options
        const lastError = ctx.state.error_stack[ctx.state.error_stack.length - 1];
        /** @i18n */
        const errorText = `任务操作遇到问题${lastError ? `（${lastError.error_type}）` : ''}。\n\n您可以：\n` +
          `  说「重试」再次尝试\n` +
          `  说「取消」放弃本次操作`;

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

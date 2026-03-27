/**
 * Report Generation Flow — Multi-turn report creation, viewing, and comparison.
 *
 * Pages: entry → collecting → confirming → executing → completed | error
 *
 * Sub-intents:
 *   - generate: Collect report_type + period → gather context → AI call → DB write → card
 *   - view: List recent reports → return report_list card
 *   - compare: Find 2 recent reports of same type → compute deltas → comparison card
 *
 * Ported from: apps/api/src/modules/chat/report-handler.ts
 */

import type { FlowDefinition, FlowContext, PageResult } from '../types.js';
import { PAGE } from '../types.js';
import { getFlowStatusText } from '../preset-texts.js';
import {
  REPORT_GENERATE_TIMEOUT_MS,
  REPORT_RECENT_LIMIT,
  REPORT_SUMMARY_MAX_LENGTH,
} from '@intellinvest/config';
import { safePublish } from '../../../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';

// ─── Sub-intent Detection ────────────────────────────────────────────────────

type ReportSubIntent = 'generate' | 'view' | 'compare';

function detectSubIntent(message: string): ReportSubIntent {
  const m = message.toLowerCase();
  if (/\b(compare|对比|比较|vs|差异|变化)\b/.test(m)) return 'compare';
  if (/\b(view|list|show|查看|看看|列表|最近|history|历史)\b/.test(m)) return 'view';
  return 'generate';
}

// ─── Parameter Extraction ────────────────────────────────────────────────────

const REPORT_TYPES = ['daily', 'weekly', 'monthly', 'strategy_review'] as const;
const PERIODS = ['today', 'this_week', 'last_week', 'this_month', 'last_month', 'this_quarter'] as const;

function extractReportParams(
  message: string,
  existing: Record<string, unknown>,
): Record<string, unknown> {
  const m = message.toLowerCase();
  const updates: Record<string, unknown> = {};

  // Report type detection
  if (!existing.report_type) {
    if (/\b(daily|日报|每日|今天)\b/.test(m)) updates.report_type = 'daily';
    else if (/\b(weekly|周报|每周|本周|上周)\b/.test(m)) updates.report_type = 'weekly';
    else if (/\b(monthly|月报|每月|本月|上月)\b/.test(m)) updates.report_type = 'monthly';
    else if (/\b(strategy.?review|策略回顾|策略报告)\b/.test(m)) updates.report_type = 'strategy_review';
  }

  // Period detection
  if (!existing.period) {
    if (/\b(today|今天|今日)\b/.test(m)) updates.period = 'today';
    else if (/\b(this.?week|本周)\b/.test(m)) updates.period = 'this_week';
    else if (/\b(last.?week|上周)\b/.test(m)) updates.period = 'last_week';
    else if (/\b(this.?month|本月)\b/.test(m)) updates.period = 'this_month';
    else if (/\b(last.?month|上月|上个月)\b/.test(m)) updates.period = 'last_month';
    else if (/\b(this.?quarter|本季|本季度)\b/.test(m)) updates.period = 'this_quarter';
  }

  return updates;
}

// ─── Helper: Compute Period Dates ────────────────────────────────────────────

function computePeriodDates(period: string): { startDate: string; endDate: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  if (period === 'today') {
    return { startDate: today, endDate: today };
  }

  if (period === 'last_week') {
    const day = now.getDay();
    const lastSunday = new Date(now);
    lastSunday.setDate(now.getDate() - day - (day === 0 ? 7 : 0));
    const lastMonday = new Date(lastSunday);
    lastMonday.setDate(lastSunday.getDate() - 6);
    return {
      startDate: lastMonday.toISOString().slice(0, 10),
      endDate: lastSunday.toISOString().slice(0, 10),
    };
  }

  if (period === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    return { startDate: start, endDate: today };
  }

  if (period === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
    };
  }

  if (period === 'this_quarter') {
    const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    return { startDate: quarterStart.toISOString().slice(0, 10), endDate: today };
  }

  // Default: this_week (Monday to today)
  const day = now.getDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  const monday = new Date(now);
  monday.setDate(monday.getDate() - mondayOffset);
  return { startDate: monday.toISOString().slice(0, 10), endDate: today };
}

// ─── Helper: Gather Report Context ──────────────────────────────────────────

async function gatherReportContext(
  userId: string,
  startDate: string,
  endDate: string,
  ctx: FlowContext,
): Promise<{
  portfolio: string;
  strategy: string;
  period: string;
  market: string;
  task_stats: string;
}> {
  const { portfolioRepo, strategyRepo, dailyTaskRepo } = ctx.container;

  // Portfolio summary
  let portfolioStr = 'No portfolio data available';
  try {
    const portfolios = await portfolioRepo.findByUserId(userId, 5, 0);
    if (portfolios.length > 0) {
      const summaries = portfolios.map((p: Record<string, unknown>) =>
        `${p.name ?? 'Portfolio'} (${p.broker ?? 'unknown'})`,
      );
      portfolioStr = summaries.join(', ');
    }
  } catch {
    // Non-critical — continue with empty data
  }

  // Strategy summary
  const activeStrategies = await strategyRepo.findActiveByUserId(userId);
  const strategyStr = activeStrategies.length > 0
    ? activeStrategies.map((s: Record<string, unknown>) => `${s.name}`).join(', ')
    : 'No active strategies';

  // Task stats for the period
  let taskStatsStr = 'No task data for this period';
  try {
    const counts = await dailyTaskRepo.countByDateRangeAndUser(userId, startDate, endDate);
    if (counts.length > 0) {
      let total = 0;
      let completed = 0;
      let skipped = 0;
      for (const row of counts) {
        const count = Number(row.count);
        total += count;
        if (String(row.status) === 'completed') completed += count;
        else if (String(row.status) === 'skipped') skipped += count;
      }
      const pending = total - completed - skipped;
      const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
      taskStatsStr = `${completed}/${total} tasks completed (${pct}%), ${skipped} skipped, ${pending} pending`;
    }
  } catch {
    // Non-critical
  }

  return {
    portfolio: portfolioStr,
    strategy: strategyStr,
    period: `${startDate} to ${endDate}`,
    market: 'Current market conditions (demo mode)',
    task_stats: taskStatsStr,
  };
}

// ─── Parameter Labels ────────────────────────────────────────────────────────

/** @i18n Subject to Translation Dictionary */
const PARAM_LABELS: Record<string, string> = {
  /** @i18n */ report_type: '报告类型',
  /** @i18n */ period: '时间范围',
};

/** @i18n Subject to Translation Dictionary */
const PARAM_PROMPTS: Record<string, string> = {
  /** @i18n */ report_type: '请选择报告类型：日报 / 周报 / 月报 / 策略回顾',
  /** @i18n */ period: '请选择时间范围：今天 / 本周 / 上周 / 本月 / 上月 / 本季度',
};

const TYPE_LABELS: Record<string, string> = {
  daily: '日报',
  weekly: '周报',
  monthly: '月报',
  strategy_review: '策略回顾',
};

const REQUIRED_PARAMS = ['report_type', 'period'] as const;

// ─── Flow Definition ─────────────────────────────────────────────────────────

export const reportGenerationFlow: FlowDefinition = {
  id: 'report-generation',
  display_name: 'Report Generation',
  intents: ['generate-report', 'view-report', 'compare-reports'],
  entry_page: PAGE.ENTRY,

  preset_mappings: (params) => {
    const mapped: Record<string, unknown> = {};
    if (params.report_type) mapped.report_type = params.report_type;
    if (params.period) mapped.period = params.period;
    return mapped;
  },

  pages: {
    // ── ENTRY: Detect sub-intent and route accordingly ──
    [PAGE.ENTRY]: {
      id: PAGE.ENTRY,
      entry_action: async (ctx): Promise<PageResult> => {
        const subIntent = detectSubIntent(ctx.userMessage);
        const extracted = extractReportParams(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted, _sub_intent: subIntent };

        if (subIntent === 'view') {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...merged, _sub_intent: 'view', _route_to_view: true },
            },
          };
        }

        if (subIntent === 'compare') {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...merged, _sub_intent: 'compare', _route_to_compare: true },
            },
          };
        }

        // generate — check if params are complete
        const missing = REQUIRED_PARAMS.filter(p => !merged[p]);
        return {
          response_text: '',
          awaits_input: false,
          state_updates: {
            parameters: {
              ...merged,
              _sub_intent: 'generate',
              _params_complete: missing.length === 0,
            },
          },
        };
      },
      transitions: [
        { condition: 'always', target_page: PAGE.EXECUTING, guard: (ctx) => !!ctx.state.parameters._route_to_view },
        { condition: 'always', target_page: PAGE.EXECUTING, guard: (ctx) => !!ctx.state.parameters._route_to_compare },
        { condition: 'params_complete', target_page: PAGE.CONFIRMING },
        { condition: 'always', target_page: PAGE.COLLECTING },
      ],
    },

    // ── COLLECTING: Ask for missing report parameters ──
    [PAGE.COLLECTING]: {
      id: PAGE.COLLECTING,
      required_params: [...REQUIRED_PARAMS],
      entry_action: async (ctx): Promise<PageResult> => {
        const extracted = extractReportParams(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted };

        const missing = REQUIRED_PARAMS.filter(p => !merged[p]);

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
        const collected = REQUIRED_PARAMS.filter(p => merged[p]);
        let summary = '';
        if (collected.length > 0) {
          /** @i18n */ summary = '已了解：\n' + collected.map(p => {
            const val = String(merged[p]);
            const displayVal = p === 'report_type' ? (TYPE_LABELS[val] ?? val) : val;
            return `  ✓ ${PARAM_LABELS[p] ?? p}: ${displayVal}`;
          }).join('\n') + '\n\n';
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

    // ── CONFIRMING: Show date range summary, wait for confirmation ──
    [PAGE.CONFIRMING]: {
      id: PAGE.CONFIRMING,
      entry_action: async (ctx): Promise<PageResult> => {
        const m = ctx.userMessage.toLowerCase();
        const isConfirm = /\b(yes|confirm|确认|好的|没问题|ok|sure|对|go)\b/.test(m);
        const isDecline = /\b(no|change|modify|修改|不对|改|wait|不)\b/.test(m);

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

        // First visit — show confirmation summary
        const params = ctx.state.parameters;
        const reportType = String(params.report_type ?? 'weekly');
        const period = String(params.period ?? 'this_week');
        const { startDate, endDate } = computePeriodDates(period);
        const typeLabel = TYPE_LABELS[reportType] ?? reportType;

        const summary = [
          `• ${PARAM_LABELS.report_type}: ${typeLabel}`,
          `• ${PARAM_LABELS.period}: ${startDate} ~ ${endDate}`,
        ].join('\n');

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

    // ── EXECUTING: Route to generate / view / compare sub-handler ──
    [PAGE.EXECUTING]: {
      id: PAGE.EXECUTING,
      entry_action: async (ctx): Promise<PageResult> => {
        const subIntent = ctx.state.parameters._sub_intent as ReportSubIntent ?? 'generate';

        try {
          switch (subIntent) {
            case 'view':
              return await executeView(ctx);
            case 'compare':
              return await executeCompare(ctx);
            case 'generate':
            default:
              return await executeGenerate(ctx);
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
                { page: PAGE.EXECUTING, error_type: 'ai_error', retry_count: 0 },
              ],
            },
          };
        }
      },
      transitions: [],
    },

    // ── COMPLETED: Report operation finished ──
    [PAGE.COMPLETED]: {
      id: PAGE.COMPLETED,
      entry_action: async (): Promise<PageResult> => ({
        response_text: getFlowStatusText('completed', {}),
        awaits_input: false,
        state_updates: { active_flow: null, active_page: null },
      }),
      transitions: [],
    },

    // ── ERROR: Handle execution failures ──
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
        /** @i18n */ const errorText = `报告操作遇到问题${lastError ? `（${lastError.error_type}）` : ''}。\n\n您可以：\n• 说「重试」再次尝试\n• 说「修改」调整参数\n• 说「取消」放弃本次操作`;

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

// ─── Sub-intent Executors ────────────────────────────────────────────────────

/**
 * Generate a new report via AI pipeline.
 */
async function executeGenerate(ctx: FlowContext): Promise<PageResult> {
  const { orchestrator, reportRepo, strategyRepo, eventBus } = ctx.container;

  /** @i18n */ const progressText = '正在为您生成投资报告，请稍候...';

  if (!orchestrator) {
    throw new Error('AI provider not configured');
  }

  // Check if user has strategies (required for meaningful report)
  const activeStrategies = await strategyRepo.findActiveByUserId(ctx.userId);
  if (activeStrategies.length === 0) {
    return {
      response_text: '建议先创建投资策略，报告将基于策略表现进行分析。',
      suggested_actions: [
        { icon: 'add', label: '创建策略', action_type: 'navigate', href: '/chat?msg=帮我生成一个投资策略' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  // Compute period
  const params = ctx.state.parameters;
  const reportType = String(params.report_type ?? 'weekly');
  const period = String(params.period ?? 'this_week');
  const { startDate, endDate } = computePeriodDates(period);

  // Gather context
  const context = await gatherReportContext(ctx.userId, startDate, endDate, ctx);

  // Call report.generate AI
  const generateResult = await orchestrator.execute({
    use_case: 'report.generate',
    input: {
      portfolio: context.portfolio,
      strategy: context.strategy,
      period: context.period,
      market: context.market,
    },
    user_id: ctx.userId,
    trace_id: ctx.traceId,
    options: { timeout_ms: REPORT_GENERATE_TIMEOUT_MS },
  });

  const reportContent = generateResult.output as Record<string, unknown>;

  // Sanitize summary length
  const summary = String(reportContent.summary ?? '').slice(0, REPORT_SUMMARY_MAX_LENGTH);

  // Persist report to DB
  const report = await reportRepo.create({
    userId: ctx.userId,
    reportType: reportType as 'daily' | 'weekly' | 'monthly' | 'strategy_review',
    periodStart: startDate,
    periodEnd: endDate,
  });

  await reportRepo.updateContent(report.id, JSON.stringify(reportContent));

  // Publish domain event
  await safePublish(eventBus, createDomainEvent({
    event_type: 'report.generated',
    trace_id: ctx.traceId,
    actor_id: ctx.userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: {
      report_id: report.id,
      report_type: reportType,
      source: 'chat',
    },
  }), ctx.request.log);

  // Extract metrics for card
  const metrics = reportContent.metrics as Record<string, unknown> | undefined;
  const perfAnalysis = reportContent.performance_analysis as Record<string, unknown> | undefined;
  const recommendations = reportContent.recommendations as Record<string, unknown> | undefined;

  const typeLabel = TYPE_LABELS[reportType] ?? '报告';
  const overallScore = Number(metrics?.overall_score ?? 0);

  return {
    response_text: `已生成${typeLabel}（总评分 ${overallScore}/100）：`,
    card_data: {
      card_type: 'report_generated',
      title: `${typeLabel} — ${startDate} ~ ${endDate}`,
      data: {
        report_id: report.id,
        report_type: reportType,
        period: `${startDate} ~ ${endDate}`,
        summary,
        metrics: {
          overall_score: overallScore,
          discipline_score: Number(metrics?.discipline_score ?? 0),
          performance_score: Number(metrics?.performance_score ?? 0),
        },
        performance_analysis: perfAnalysis ?? null,
        task_stats: context.task_stats,
        recommendations: recommendations ?? null,
      },
    },
    suggested_actions: [
      { icon: 'description', label: '查看完整报告', action_type: 'view_report', primary: true },
      { icon: 'list', label: '所有报告', action_type: 'navigate', href: '/reports' },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
    emotion: 'confident',
  };
}

/**
 * List user's recent reports.
 */
async function executeView(ctx: FlowContext): Promise<PageResult> {
  const { reportRepo } = ctx.container;

  const reports = await reportRepo.findByUserId(ctx.userId, REPORT_RECENT_LIMIT, 0);

  if (reports.length === 0) {
    return {
      response_text: '您还没有生成过投资报告。需要我帮您生成一份吗？',
      suggested_actions: [
        { icon: 'add', label: '生成报告', action_type: 'navigate', href: '/chat?msg=帮我生成本周投资报告' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const reportItems = reports.map((r: Record<string, unknown>) => {
    let overallScore: number | null = null;
    if (r.content) {
      try {
        const content = JSON.parse(String(r.content));
        overallScore = Number(content.metrics?.overall_score ?? null);
      } catch { /* ignore parse errors */ }
    }
    return {
      id: String(r.id),
      report_type: String(r.reportType),
      type_label: TYPE_LABELS[String(r.reportType)] ?? String(r.reportType),
      period: `${r.periodStart} ~ ${r.periodEnd}`,
      overall_score: overallScore,
      status: String(r.status),
      created_at: String(r.createdAt),
    };
  });

  return {
    response_text: `您最近有 ${reports.length} 份报告：`,
    card_data: {
      card_type: 'report_list',
      title: '最近报告',
      data: {
        reports: reportItems,
        total: reports.length,
      },
    },
    suggested_actions: [
      { icon: 'list', label: '查看所有报告', action_type: 'navigate', href: '/reports' },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
  };
}

/**
 * Compare current vs previous period report.
 */
async function executeCompare(ctx: FlowContext): Promise<PageResult> {
  const { reportRepo } = ctx.container;

  // Determine report type to compare (default: weekly)
  const params = ctx.state.parameters;
  const reportType = (params.report_type ?? 'weekly') as 'daily' | 'weekly' | 'monthly' | 'strategy_review';

  // Find the two most recent reports of this type
  const recentReports = await reportRepo.findByTypeAndUser(ctx.userId, reportType, 2, 0);

  if (recentReports.length < 2) {
    const typeLabel = TYPE_LABELS[reportType] ?? '报告';
    return {
      response_text: `需要至少 2 份${typeLabel}才能进行对比。目前只有 ${recentReports.length} 份。需要生成新报告吗？`,
      suggested_actions: [
        { icon: 'add', label: '生成报告', action_type: 'navigate', href: '/chat?msg=帮我生成本周投资报告' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const current = recentReports[0] as Record<string, unknown>;
  const previous = recentReports[1] as Record<string, unknown>;

  // Parse content for metrics
  let currentMetrics = { overall_score: 0, discipline_score: 0, performance_score: 0 };
  let previousMetrics = { overall_score: 0, discipline_score: 0, performance_score: 0 };

  try {
    if (current.content) {
      const c = JSON.parse(String(current.content));
      currentMetrics = {
        overall_score: Number(c.metrics?.overall_score ?? 0),
        discipline_score: Number(c.metrics?.discipline_score ?? 0),
        performance_score: Number(c.metrics?.performance_score ?? 0),
      };
    }
  } catch { /* ignore */ }

  try {
    if (previous.content) {
      const p = JSON.parse(String(previous.content));
      previousMetrics = {
        overall_score: Number(p.metrics?.overall_score ?? 0),
        discipline_score: Number(p.metrics?.discipline_score ?? 0),
        performance_score: Number(p.metrics?.performance_score ?? 0),
      };
    }
  } catch { /* ignore */ }

  const deltas = {
    overall_score: currentMetrics.overall_score - previousMetrics.overall_score,
    discipline_score: currentMetrics.discipline_score - previousMetrics.discipline_score,
    performance_score: currentMetrics.performance_score - previousMetrics.performance_score,
  };

  const highlights: string[] = [];
  if (deltas.overall_score > 0) highlights.push(`综合评分提升 +${deltas.overall_score}`);
  if (deltas.overall_score < 0) highlights.push(`综合评分下降 ${deltas.overall_score}`);
  if (deltas.discipline_score > 3) highlights.push(`纪律性显著提升 +${deltas.discipline_score}`);
  if (deltas.performance_score > 3) highlights.push(`业绩评分显著改善 +${deltas.performance_score}`);
  if (highlights.length === 0) highlights.push('各项指标基本持平');

  return {
    response_text: `报告对比（${current.periodStart} ~ ${current.periodEnd} vs ${previous.periodStart} ~ ${previous.periodEnd}）：`,
    card_data: {
      card_type: 'report_comparison',
      title: '报告对比',
      data: {
        current: {
          report_id: String(current.id),
          period: `${current.periodStart} ~ ${current.periodEnd}`,
          metrics: currentMetrics,
        },
        previous: {
          report_id: String(previous.id),
          period: `${previous.periodStart} ~ ${previous.periodEnd}`,
          metrics: previousMetrics,
        },
        deltas,
        highlights,
      },
    },
    suggested_actions: [
      { icon: 'list', label: '查看所有报告', action_type: 'navigate', href: '/reports' },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
  };
}

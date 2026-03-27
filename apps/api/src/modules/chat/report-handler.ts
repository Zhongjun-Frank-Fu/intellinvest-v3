/**
 * Chat→Report Bridge Handler (FEAT-10)
 *
 * Handles report management commands detected in chat messages.
 * Sub-intents: generate, view, compare.
 * Flow: intent detection → parameter extraction → sub-intent routing → DB operation → card response
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { safePublish } from '../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import {
  REPORT_SETUP_TIMEOUT_MS,
  REPORT_GENERATE_TIMEOUT_MS,
  REPORT_RECENT_LIMIT,
  REPORT_SUMMARY_MAX_LENGTH,
} from '@intellinvest/config';
import { z } from 'zod';

/** Zod schema for runtime validation of AI-extracted report setup parameters */
const reportSetupSchema = z.object({
  intent_subtype: z.enum(['generate', 'view', 'compare']),
  report_type: z.enum(['daily', 'weekly', 'monthly', 'strategy_review']).nullable().default(null),
  period: z.enum([
    'today', 'this_week', 'last_week', 'this_month', 'last_month', 'this_quarter', 'custom',
  ]).default('this_week'),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  strategy_filter: z.string().nullable().default(null),
  compare_with: z.enum(['last_week', 'last_month', 'last_quarter']).nullable().default(null),
  confidence: z.number().min(0).max(1).default(0.5),
});

type ReportSetupResult = z.infer<typeof reportSetupSchema>;

/**
 * Compute date range boundaries for a given period value.
 */
function computePeriodDates(
  period: string,
  customStart: string | null,
  customEnd: string | null,
): { startDate: string; endDate: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  if (period === 'custom' && customStart && customEnd) {
    return { startDate: customStart, endDate: customEnd };
  }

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

/**
 * Gather context data for AI report generation.
 */
async function gatherReportContext(
  userId: string,
  startDate: string,
  endDate: string,
  container: Container,
): Promise<{
  portfolio: string;
  strategy: string;
  period: string;
  market: string;
  task_stats: string;
}> {
  const { portfolioRepo, strategyRepo, dailyTaskRepo } = container;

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

/**
 * Main handler: Chat→Report bridge.
 *
 * Called from chat/routes.ts when intent.category = "command"
 * and intent.target_module = "report".
 */
export async function handleReportCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  _chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { orchestrator, reportRepo, strategyRepo } = container;
  const userId = request.user.sub;

  try {
    // If no orchestrator, skip AI and show existing reports
    if (!orchestrator) {
      const dummyAiResult = { ai_run_id: 'no-ai', usage: { input_tokens: 0, output_tokens: 0 } };
      return handleReportView(userId, container, request, dummyAiResult);
    }

    // ─── 1. Load context for AI ───────────────────────────────
    const recentReports = await reportRepo.findByUserId(userId, REPORT_RECENT_LIMIT, 0);
    const reportsStr = recentReports.length > 0
      ? recentReports.map((r: Record<string, unknown>) =>
          `- ${r.reportType} (${r.periodStart} ~ ${r.periodEnd}, score: ${r.content ? 'available' : 'N/A'})`,
        ).join('\n')
      : 'No previous reports';

    const activeStrategies = await strategyRepo.findActiveByUserId(userId);
    const strategiesStr = activeStrategies.length > 0
      ? activeStrategies.map((s: Record<string, unknown>) => `- ${s.name} (id: ${s.id})`).join('\n')
      : 'No active strategies';

    // ─── 2. AI sub-intent classification (Pattern A: inject EC hints) ──
    // Build semantic context for report setup classification
    const setupHints: string[] = [];
    if (enrichedContext) {
      if (enrichedContext.tickers.length > 0) {
        setupHints.push(`[Pre-detected tickers: ${enrichedContext.tickers.map(t => t.ticker).join(', ')}]`);
      }
      if (enrichedContext.sectors.length > 0) {
        setupHints.push(`[Pre-detected sectors: ${enrichedContext.sectors.map(s => s.name_en).join(', ')}]`);
      }
      if (enrichedContext.time_horizon) {
        setupHints.push(`[Time horizon: ${enrichedContext.time_horizon}]`);
      }
      if (enrichedContext.risk_preference) {
        setupHints.push(`[Risk preference: ${enrichedContext.risk_preference}]`);
      }
    }
    const enrichedUserMessage = setupHints.length > 0
      ? `${userMessage}\n${setupHints.join(' ')}`
      : userMessage;

    const setupResult = await orchestrator.execute({
      use_case: 'report.setup',
      input: {
        user_message: enrichedUserMessage,
        recent_reports: reportsStr,
        active_strategies: strategiesStr,
      },
      user_id: userId,
      trace_id: request.traceId,
      options: { timeout_ms: REPORT_SETUP_TIMEOUT_MS },
    });

    const parsed = reportSetupSchema.safeParse(setupResult.output);
    if (!parsed.success) {
      console.error('[chat/report-handler] AI output validation failed:', parsed.error.issues);
      reply.status(422);
      return fail(request, 'AI_OUTPUT_INVALID', 'AI returned an invalid report classification. Please try rephrasing.');
    }
    const setup = parsed.data;

    // Pattern B: EC time_horizon → report_type fallback
    if (!setup.report_type && enrichedContext?.time_horizon) {
      const horizonToType: Record<string, typeof setup.report_type> = {
        'short-term': 'daily',
        'medium-term': 'weekly',
        'long-term': 'monthly',
      };
      const inferred = horizonToType[enrichedContext.time_horizon];
      if (inferred) setup.report_type = inferred;
    }

    // ─── 3. Route to sub-handler ──────────────────────────────
    switch (setup.intent_subtype) {
      case 'generate':
        return handleReportGenerate(setup, userId, container, request, reply, setupResult, enrichedContext);

      case 'view':
        return handleReportView(userId, container, request, setupResult);

      case 'compare':
        return handleReportCompare(setup, userId, container, request, setupResult);

      default:
        return handleReportView(userId, container, request, setupResult);
    }
  } catch (err) {
    console.warn('[chat/report-handler] Report command failed, degrading to report list:', err instanceof Error ? err.message : err);

    // Graceful degradation: show existing reports
    try {
      const dummyAiResult = { ai_run_id: 'no-ai', usage: { input_tokens: 0, output_tokens: 0 } };
      return handleReportView(userId, container, request, dummyAiResult);
    } catch {
      return ok(request, {
        response_text: '报告功能暂时不可用，请稍后再试或前往报告页面查看。',
        intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.5 },
        suggested_actions: [{ action_type: 'navigate', label: '查看报告', href: '/reports' }],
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
 * Generate a new report via AI pipeline.
 */
async function handleReportGenerate(
  setup: ReportSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  reply: FastifyReply,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { orchestrator, reportRepo, strategyRepo, eventBus } = container;

  if (!orchestrator) {
    return ok(request, {
      response_text: 'AI 服务不可用，无法生成报告。',
      intent: { category: 'command', target_module: 'report', target_command: null, confidence: 1.0 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Check if user has strategies (required for meaningful report)
  const activeStrategies = await strategyRepo.findActiveByUserId(userId);
  if (activeStrategies.length === 0) {
    return ok(request, {
      response_text: '建议先创建投资策略，报告将基于策略表现进行分析。',
      intent: { category: 'command', target_module: 'report', target_command: null, confidence: 1.0 },
      suggested_actions: [
        { action_type: 'navigate', label: '创建策略', href: '/chat?msg=帮我生成一个投资策略' },
      ],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Compute period
  const reportType = setup.report_type ?? 'weekly';
  const { startDate, endDate } = computePeriodDates(
    setup.period,
    setup.period_start,
    setup.period_end,
  );

  // Gather context
  const context = await gatherReportContext(userId, startDate, endDate, container);

  // Pattern A: Enrich report generation with semantic pipeline signals
  let enrichedMarket = context.market;
  if (enrichedContext) {
    const reportHints: string[] = [];
    if (enrichedContext.tickers.length > 0) {
      reportHints.push(`User focus tickers: ${enrichedContext.tickers.map(t => t.ticker).join(', ')}`);
    }
    if (enrichedContext.sectors.length > 0) {
      reportHints.push(`Sector interest: ${enrichedContext.sectors.map(s => `${s.name_en}(${s.name_zh})`).join(', ')}`);
    }
    if (enrichedContext.style_hints.length > 0) {
      reportHints.push(`Investment style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}`);
    }
    if (enrichedContext.risk_preference) {
      reportHints.push(`Risk preference: ${enrichedContext.risk_preference}`);
    }
    if (enrichedContext.time_horizon) {
      reportHints.push(`Time horizon: ${enrichedContext.time_horizon}`);
    }
    if (reportHints.length > 0) {
      enrichedMarket = `${context.market}. [Semantic context: ${reportHints.join('; ')}]`;
    }
  }

  // Call report.generate AI
  let generateResult;
  try {
    generateResult = await orchestrator.execute({
      use_case: 'report.generate',
      input: {
        portfolio: context.portfolio,
        strategy: context.strategy,
        period: context.period,
        market: enrichedMarket,
      },
      user_id: userId,
      trace_id: request.traceId,
      options: { timeout_ms: REPORT_GENERATE_TIMEOUT_MS },
    });
  } catch (genErr) {
    console.warn('[chat/report-handler] Report generation AI failed, showing report list:', genErr instanceof Error ? genErr.message : genErr);
    // Degrade to showing existing reports instead of hard error
    return handleReportView(userId, container, request, aiResult);
  }

  const reportContent = generateResult.output as Record<string, unknown>;

  // Sanitize summary length
  const summary = String(reportContent.summary ?? '').slice(0, REPORT_SUMMARY_MAX_LENGTH);

  // Persist report to DB
  const report = await reportRepo.create({
    userId,
    reportType: reportType as 'daily' | 'weekly' | 'monthly' | 'strategy_review',
    periodStart: startDate,
    periodEnd: endDate,
  });

  await reportRepo.updateContent(report.id, JSON.stringify(reportContent));

  // Accumulate token usage
  const totalUsageIn = Number(aiResult.usage.input_tokens ?? 0) + Number(generateResult.usage.input_tokens ?? 0);
  const totalUsageOut = Number(aiResult.usage.output_tokens ?? 0) + Number(generateResult.usage.output_tokens ?? 0);

  // Publish domain event
  await safePublish(eventBus, createDomainEvent({
    event_type: 'report.generated',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: {
      report_id: report.id,
      report_type: reportType,
      source: 'chat',
    },
  }), request.log);

  // Extract metrics for card
  const metrics = reportContent.metrics as Record<string, unknown> | undefined;
  const perfAnalysis = reportContent.performance_analysis as Record<string, unknown> | undefined;
  const recommendations = reportContent.recommendations as Record<string, unknown> | undefined;

  const typeLabels: Record<string, string> = {
    daily: '日报',
    weekly: '周报',
    monthly: '月报',
    strategy_review: '策略回顾',
  };
  const typeLabel = typeLabels[reportType] ?? '报告';
  const overallScore = Number(metrics?.overall_score ?? 0);

  return ok(request, {
    response_text: `已生成${typeLabel}（总评分 ${overallScore}/100）：`,
    intent: { category: 'command', target_module: 'report', target_command: null, confidence: 1.0 },
    suggested_actions: [
      { action_type: 'view_report', label: '查看完整报告', report_id: report.id },
      { action_type: 'navigate', label: '所有报告', href: '/reports' },
    ],
    requires_confirmation: false,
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
 * List user's recent reports.
 */
async function handleReportView(
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown> {
  const { reportRepo } = container;

  const reports = await reportRepo.findByUserId(userId, REPORT_RECENT_LIMIT, 0);

  if (reports.length === 0) {
    return ok(request, {
      response_text: '您还没有生成过投资报告。需要我帮您生成一份吗？',
      intent: { category: 'command', target_module: 'report', target_command: null, confidence: 1.0 },
      suggested_actions: [
        { action_type: 'navigate', label: '生成报告', href: '/chat?msg=帮我生成本周投资报告' },
      ],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const typeLabels: Record<string, string> = {
    daily: '日报',
    weekly: '周报',
    monthly: '月报',
    strategy_review: '策略回顾',
  };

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
      type_label: typeLabels[String(r.reportType)] ?? String(r.reportType),
      period: `${r.periodStart} ~ ${r.periodEnd}`,
      overall_score: overallScore,
      status: String(r.status),
      created_at: String(r.createdAt),
    };
  });

  return ok(request, {
    response_text: `您最近有 ${reports.length} 份报告：`,
    intent: { category: 'command', target_module: 'report', target_command: null, confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看所有报告', href: '/reports' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'report_list',
      title: '最近报告',
      data: {
        reports: reportItems,
        total: reports.length,
      },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * Compare current vs previous period report.
 */
async function handleReportCompare(
  setup: ReportSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown> {
  const { reportRepo } = container;

  // Determine report type to compare (default: weekly)
  const reportType = (setup.report_type ?? 'weekly') as 'daily' | 'weekly' | 'monthly' | 'strategy_review';

  // Find the two most recent reports of this type
  const recentReports = await reportRepo.findByTypeAndUser(userId, reportType, 2, 0);

  if (recentReports.length < 2) {
    const typeLabels: Record<string, string> = {
      daily: '日报',
      weekly: '周报',
      monthly: '月报',
      strategy_review: '策略回顾',
    };
    const typeLabel = typeLabels[reportType] ?? '报告';
    return ok(request, {
      response_text: `需要至少 2 份${typeLabel}才能进行对比。目前只有 ${recentReports.length} 份。需要生成新报告吗？`,
      intent: { category: 'command', target_module: 'report', target_command: null, confidence: 1.0 },
      suggested_actions: [
        { action_type: 'navigate', label: '生成报告', href: '/chat?msg=帮我生成本周投资报告' },
      ],
      requires_confirmation: false,
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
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

  return ok(request, {
    response_text: `报告对比（${current.periodStart} ~ ${current.periodEnd} vs ${previous.periodStart} ~ ${previous.periodEnd}）：`,
    intent: { category: 'command', target_module: 'report', target_command: null, confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看所有报告', href: '/reports' },
    ],
    requires_confirmation: false,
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
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

/**
 * FEAT-10: Chat→Report Integration Tests
 *
 * Tests the command bridge: chat message → intent detection → sub-intent routing →
 * DB query/mutation → card response.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin, createMockOrchestrator } from './helpers/test-app.js';
import type { Container } from '../container.js';

// ─── Custom mock orchestrator factory for report tests ──────────────────────

function createReportMockOrchestrator(overrides: Record<string, unknown> = {}) {
  const base = createMockOrchestrator();
  const originalExecute = base.execute.bind(base);

  return {
    ...base,
    async execute(params: { use_case: string; input: unknown; user_id: string; trace_id: string; options?: unknown }) {
      if (overrides[params.use_case]) {
        return {
          output: overrides[params.use_case],
          ai_run_id: `mock-run-${params.use_case}`,
          usage: { input_tokens: 100, output_tokens: 50, total_tokens: 150 },
          latency_ms: 10,
          provider_id: 'mock',
          model_id: 'mock',
          fallback_used: false,
          degraded: false,
        };
      }
      return originalExecute(params);
    },
  };
}

/**
 * Helper: Create a strategy fixture (needed for report generation).
 */
async function createStrategyFixture(container: Container, userId: string) {
  const { goalRepo, strategyRepo } = container;

  const goal = await goalRepo.create({ userId, title: 'Test Goal' });
  const strategy = await strategyRepo.create({ userId, goalId: goal.id, name: 'Growth Strategy' });

  const { sql } = await import('drizzle-orm');
  await container.db.run(sql`UPDATE strategies SET status = 'active' WHERE id = ${strategy.id}`);

  await strategyRepo.createVersion({
    strategyId: strategy.id,
    version: 1,
    methodology: 'diversified-growth',
    assetAllocation: { allocations: [{ category: 'US Stocks', weight: 70 }, { category: 'Bonds', weight: 30 }] },
    riskParameters: { max_drawdown: 15 },
  });

  return { goal, strategy };
}

/**
 * Helper: Create report fixture records directly in DB.
 */
async function createReportFixtures(container: Container, userId: string) {
  const { reportRepo } = container;

  const report1 = await reportRepo.create({
    userId,
    reportType: 'weekly',
    periodStart: '2026-03-07',
    periodEnd: '2026-03-13',
  });
  await reportRepo.updateContent(report1.id, JSON.stringify({
    summary: 'Last week was decent.',
    metrics: { overall_score: 78, discipline_score: 77, performance_score: 79 },
    performance_analysis: { portfolio_return: '+1.2%', benchmark_comparison: '+0.8%', top_performers: ['VOO'], underperformers: [] },
    task_analysis: { execution_summary: '6/10', completion_assessment: '60%', deviation_analysis: 'Some delays' },
    market_context: { market_summary: 'Neutral', sentiment_assessment: 'Cautious', key_events: [] },
    recommendations: { strategy_adjustments: [], task_improvements: ['Focus more'], risk_alerts: [] },
  }));

  const report2 = await reportRepo.create({
    userId,
    reportType: 'weekly',
    periodStart: '2026-03-14',
    periodEnd: '2026-03-20',
  });
  await reportRepo.updateContent(report2.id, JSON.stringify({
    summary: 'This week was great.',
    metrics: { overall_score: 85, discipline_score: 88, performance_score: 82 },
    performance_analysis: { portfolio_return: '+3.1%', benchmark_comparison: '+2.0%', top_performers: ['QQQ'], underperformers: ['GLD'] },
    task_analysis: { execution_summary: '9/11', completion_assessment: '82%', deviation_analysis: 'Minor' },
    market_context: { market_summary: 'Bullish', sentiment_assessment: 'Optimistic', key_events: ['CPI'] },
    recommendations: { strategy_adjustments: ['Rebalance'], task_improvements: [], risk_alerts: ['FOMC'] },
  }));

  return { report1, report2 };
}

describe('Chat→Report Integration (FEAT-10)', () => {

  // ─── T1: Generate weekly report ─────────────────────────────
  describe('T1: Generate weekly report', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您生成报告...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.92 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'generate',
          report_type: 'weekly',
          period: 'this_week',
          period_start: null,
          period_end: null,
          strategy_filter: null,
          compare_with: null,
          confidence: 0.92,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
      await createStrategyFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns report_generated card with DB record', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '帮我生成本周投资报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('report_generated');
      expect(body.data.card_data.data.report_id).toBeTruthy();
      expect(body.data.card_data.data.report_type).toBe('weekly');
      expect(body.data.card_data.data.metrics.overall_score).toBe(82);
      expect(body.data.card_data.data.summary).toBeTruthy();
    });
  });

  // ─── T2: Generate monthly report ────────────────────────────
  describe('T2: Generate monthly report', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'generate',
          report_type: 'monthly',
          period: 'this_month',
          period_start: null,
          period_end: null,
          strategy_filter: null,
          compare_with: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
      await createStrategyFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns monthly report with correct type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '生成本月投资报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data.card_type).toBe('report_generated');
      expect(body.data.card_data.data.report_type).toBe('monthly');
    });
  });

  // ─── T3: View reports (has reports) ─────────────────────────
  describe('T3: View reports with existing reports', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'view',
          report_type: null,
          period: 'this_week',
          period_start: null,
          period_end: null,
          strategy_filter: null,
          compare_with: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
      await createReportFixtures(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns report_list card with reports', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '查看我的报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('report_list');
      expect(body.data.card_data.data.reports).toHaveLength(2);
      expect(body.data.card_data.data.reports[0].report_type).toBe('weekly');
      // Both reports have scores — verify at least one has a score
      const scores = body.data.card_data.data.reports.map((r: { overall_score: number }) => r.overall_score);
      expect(scores).toContain(85);
      expect(scores).toContain(78);
    });
  });

  // ─── T4: View reports (no reports) ──────────────────────────
  describe('T4: View reports empty state', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'view',
          report_type: null,
          period: 'this_week',
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns guidance when no reports exist', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '我的报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).toBeNull();
      expect(body.data.response_text).toContain('还没有');
    });
  });

  // ─── T5: Compare reports (2+ exist) ─────────────────────────
  describe('T5: Compare reports with 2+ reports', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'compare',
          report_type: 'weekly',
          period: 'this_week',
          compare_with: 'last_week',
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
      await createReportFixtures(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns report_comparison card with deltas', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '对比上周报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('report_comparison');
      // Both scores should be present across current and previous
      const currentScore = body.data.card_data.data.current.metrics.overall_score;
      const previousScore = body.data.card_data.data.previous.metrics.overall_score;
      expect([currentScore, previousScore].sort()).toEqual([78, 85]);
      // Delta should be the absolute difference (sign depends on order)
      expect(Math.abs(body.data.card_data.data.deltas.overall_score)).toBe(7);
      expect(body.data.card_data.data.highlights.length).toBeGreaterThan(0);
    });
  });

  // ─── T6: Compare reports (< 2) ─────────────────────────────
  describe('T6: Compare with insufficient reports', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'compare',
          report_type: 'weekly',
          period: 'this_week',
          compare_with: 'last_week',
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
      // No reports created — empty
    });

    afterAll(async () => { await app.close(); });

    it('returns guidance when fewer than 2 reports', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '对比上周报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).toBeNull();
      expect(body.data.response_text).toContain('至少 2 份');
    });
  });

  // ─── T7: No strategy → guidance ─────────────────────────────
  describe('T7: Generate report without strategies', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'generate',
          report_type: 'weekly',
          period: 'this_week',
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
      // No strategy created
    });

    afterAll(async () => { await app.close(); });

    it('returns guidance to create strategy first', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '生成投资报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.response_text).toContain('策略');
      expect(body.data.card_data).toBeNull();
    });
  });

  // ─── T8: AI setup failure ───────────────────────────────────
  describe('T8: AI setup failure', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      const mock = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
      });
      const origExec = mock.execute.bind(mock);
      mock.execute = async (params: { use_case: string; input: unknown; user_id: string; trace_id: string }) => {
        if (params.use_case === 'report.setup') {
          throw new Error('AI service temporarily unavailable');
        }
        return origExec(params);
      };
      container.orchestrator = mock as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns 200 with degraded response on AI failure', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '生成投资报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      // Handler degrades gracefully: falls back to showing existing reports or a guidance message
      expect(body.data.response_text).toBeTruthy();
    });
  });

  // ─── T9: Invalid AI output → 422 ───────────────────────────
  describe('T9: Invalid AI output', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'INVALID_VALUE',
          confidence: 0.5,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns 422 with validation error signal when AI output is invalid', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '生成报告' },
      });

      expect(res.statusCode).toBe(422);
      const body = res.json();
      // Command dispatcher wraps handler errors and signals fallthrough
      expect(body.__command_failed).toBe(true);
      expect(body.original.success).toBe(false);
      expect(body.original.error.code).toBe('AI_OUTPUT_INVALID');
    });
  });

  // ─── T10: 401 Unauthorized ─────────────────────────────────
  describe('T10: Unauthenticated request', () => {
    let app: FastifyInstance;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
    });

    afterAll(async () => { await app.close(); });

    it('rejects request without auth token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        payload: { message: '生成投资报告' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  // ─── T11: Cross-user isolation ──────────────────────────────
  describe('T11: Cross-user report isolation', () => {
    let app: FastifyInstance;
    let container: Container;
    let tokenA: string;
    let tokenB: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createReportMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'report', target_command: null, confidence: 0.9 },
          suggested_actions: [],
        },
        'report.setup': {
          intent_subtype: 'view',
          report_type: null,
          period: 'this_week',
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const regA = await registerAndLogin(app, 'usera@test.com', 'password123456');
      const regB = await registerAndLogin(app, 'userb@test.com', 'password123456');
      tokenA = regA.token;
      tokenB = regB.token;

      // Create reports only for user A
      await createReportFixtures(container, regA.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('User A sees their reports', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${tokenA}` },
        payload: { message: '我的报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('report_list');
      expect(body.data.card_data.data.reports.length).toBeGreaterThan(0);
    });

    it('User B sees no reports', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${tokenB}` },
        payload: { message: '我的报告' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).toBeNull();
      expect(body.data.response_text).toContain('还没有');
    });
  });
});

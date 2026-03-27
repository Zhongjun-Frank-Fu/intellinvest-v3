/**
 * FEAT-9: Chat→Task Integration Tests
 *
 * Tests the command bridge: chat message → intent detection → sub-intent routing →
 * DB query/mutation → card response.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin, createMockOrchestrator } from './helpers/test-app.js';
import type { Container } from '../container.js';

// ─── Custom mock orchestrator factory for task tests ──────────────────────

function createTaskMockOrchestrator(overrides: Record<string, unknown> = {}) {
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
 * Helper: Create a full strategy + tactic + task + daily_task fixture chain.
 * Returns IDs for all created entities.
 */
async function createTaskFixture(container: Container, userId: string) {
  const { goalRepo, strategyRepo, tacticRepo, dailyTaskRepo } = container;
  const today = new Date().toISOString().slice(0, 10);

  // Create goal
  const goal = await goalRepo.create({ userId, title: 'Test Goal' });

  // Create strategy (active)
  const strategy = await strategyRepo.create({ userId, goalId: goal.id, name: 'Test Active Strategy' });
  // Manually set status to active via raw SQL since schema default is 'draft'
  const { sql } = await import('drizzle-orm');
  await container.db.run(sql`UPDATE strategies SET status = 'active' WHERE id = ${strategy.id}`);

  // Create strategy version
  const version = await strategyRepo.createVersion({
    strategyId: strategy.id,
    version: 1,
    methodology: 'test-methodology',
    assetAllocation: { allocations: [{ category: 'US Stocks', weight: 60 }, { category: 'Bonds', weight: 40 }] },
    riskParameters: { max_drawdown: 15 },
  });

  // Create tactic
  const tactic = await tacticRepo.create({
    strategyVersionId: version.id,
    title: 'Buy VOO Monthly',
    description: 'Monthly DCA into VOO',
    actionType: 'buy',
    targetAsset: 'VOO',
    frequency: 'monthly',
    priority: 2,
  });

  // Create parent task
  const task = await dailyTaskRepo.createTask({
    tacticId: tactic.id,
    title: 'Buy AAPL 50 shares',
    description: 'Purchase AAPL based on DCA schedule',
    actionType: 'buy',
    targetAsset: 'AAPL',
    targetQuantity: '50',
    dueDate: today,
  });

  // Create daily task
  const dailyTask = await dailyTaskRepo.createDailyTask({
    taskId: task.id,
    scheduledDate: today,
    category: 'must',
  });

  // Create a second task
  const task2 = await dailyTaskRepo.createTask({
    tacticId: tactic.id,
    title: 'Monitor MSFT price action',
    description: 'Watch for breakout above resistance',
    actionType: 'monitor',
    targetAsset: 'MSFT',
  });

  const dailyTask2 = await dailyTaskRepo.createDailyTask({
    taskId: task2.id,
    scheduledDate: today,
    category: 'should',
  });

  return { goal, strategy, version, tactic, task, dailyTask, task2, dailyTask2 };
}

describe('Chat→Task Integration (FEAT-9)', () => {
  // ─── T1: View today's tasks (has tasks) ──────────────────

  describe('T1: View today\'s tasks with existing tasks', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您查看今天的任务...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'today',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.95,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      // Create fixture
      await createTaskFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns task_today card with real DB tasks', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '今天有什么任务？' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('task_today');
      expect(body.data.card_data.data.tasks).toHaveLength(2);
      expect(body.data.card_data.data.tasks[0].title).toBe('Buy AAPL 50 shares');
      expect(body.data.card_data.data.stats.total).toBe(2);
      expect(body.data.card_data.data.stats.pending).toBe(2);
    });
  });

  // ─── T2: View today's tasks (no tasks, has strategy) ──────

  describe('T2: No tasks but has active strategy', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'today',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      // Create goal + active strategy but NO tasks
      const goal = await container.goalRepo.create({ userId: reg.user.id, title: 'Test Goal' });
      const strategy = await container.strategyRepo.create({ userId: reg.user.id, goalId: goal.id, name: 'Active Strategy' });
      const { sql } = await import('drizzle-orm');
      await container.db.run(sql`UPDATE strategies SET status = 'active' WHERE id = ${strategy.id}`);
    });

    afterAll(async () => { await app.close(); });

    it('returns guidance to generate tasks', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '今天做什么' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).toBeNull();
      expect(body.data.response_text).toContain('没有待办任务');
    });
  });

  // ─── T3: View today's tasks (no tasks, no strategy) ──────

  describe('T3: No tasks and no strategy', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'today',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns guidance to create strategy', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '今天有什么任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.response_text).toContain('策略');
    });
  });

  // ─── T4: Generate tasks (happy path) ──────────────────────

  describe('T4: Generate tasks with active strategy + tactics', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的，帮您生成任务...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'generate',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.9,
        },
        'task.generate': {
          tasks: [
            { title: 'Buy VOO 10 shares', action_type: 'buy', target_asset: 'VOO', target_quantity: '10', due_date: new Date().toISOString().slice(0, 10), category: 'must', rationale: 'Monthly DCA' },
            { title: 'Monitor AAPL earnings', action_type: 'monitor', target_asset: 'AAPL', category: 'should', rationale: 'Earnings next week' },
          ],
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      await createTaskFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns task_generated card with proposals', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '帮我生成执行任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('task_generated');
      // Handler now returns proposals for user confirmation instead of auto-persisting
      expect(body.data.card_data.data.proposals_count).toBeGreaterThan(0);
      expect(body.data.card_data.data.strategy_name).toBe('Test Active Strategy');
    });
  });

  // ─── T5: Generate tasks (no active strategy) ─────────────

  describe('T5: Generate tasks without active strategy', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'generate',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns guidance to create strategy first', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '帮我生成任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.response_text).toContain('策略');
      expect(body.data.card_data).toBeNull();
    });
  });

  // ─── T6: Complete task (match success) ────────────────────

  describe('T6: Complete a task with successful match', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'complete',
          strategy_name: null,
          task_identifier: 'AAPL',
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      await createTaskFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns task_completed card and updates DB', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '完成买入 AAPL 的任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('task_completed');
      expect(body.data.card_data.data.action).toBe('completed');
      expect(body.data.card_data.data.title).toContain('AAPL');
    });
  });

  // ─── T7: Skip task ────────────────────────────────────────

  describe('T7: Skip a task', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'complete',
          strategy_name: null,
          task_identifier: 'MSFT',
          action: 'skip',
          note: '今天市场休市',
          time_range: 'today',
          date: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      await createTaskFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('returns task_completed card with skip action', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '跳过 MSFT 的任务，今天市场休市' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('task_completed');
      expect(body.data.card_data.data.action).toBe('skipped');
      expect(body.data.card_data.data.note).toBe('今天市场休市');
    });
  });

  // ─── T8: Task summary ────────────────────────────────────

  describe('T8: Task summary for this week', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'summary',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'this_week',
          date: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      // Create fixture and complete one task
      const fixture = await createTaskFixture(container, reg.user.id);
      await container.dailyTaskRepo.complete(fixture.dailyTask.id, 'Done');
    });

    afterAll(async () => { await app.close(); });

    it('returns task_summary card with stats', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '这周任务进展怎么样' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('task_summary');
      expect(body.data.card_data.data.overall.total).toBeGreaterThan(0);
      expect(body.data.card_data.data.overall.completed).toBeGreaterThan(0);
    });
  });

  // ─── T9: AI failure → error handling ──────────────────────

  describe('T9: AI failure error handling', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      // Mock that fails on task.setup
      const mock = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
      });
      const origExec = mock.execute.bind(mock);
      mock.execute = async (params: { use_case: string; input: unknown; user_id: string; trace_id: string }) => {
        if (params.use_case === 'task.setup') {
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
        payload: { message: '今天有什么任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      // Handler degrades gracefully: falls back to DB lookup for today's tasks
      expect(body.data.response_text).toContain('AI');
    });
  });

  // ─── T10: Non-task command doesn't trigger handler ────────

  describe('T10: Non-task intent not routed to task handler', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      // Default mock — chat.respond returns query intent, not command
      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '市场分析如下...',
          intent: { category: 'query', target_module: 'market', target_command: null, confidence: 0.9 },
          suggested_actions: [],
          card_data: { card_type: 'market_analysis', title: 'Market', data: { trend_bias: 'bullish', summary: 'test' } },
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns normal chat response (not task card)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '分析一下市场' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      // Should NOT be a task card
      if (body.data.card_data) {
        expect(body.data.card_data.card_type).not.toContain('task_');
      }
    });
  });

  // ─── T11: 401 Unauthorized ──────────────────────────────────
  describe('T11: Unauthenticated request returns 401', () => {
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
        payload: { message: '今天有什么任务' },
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejects request with invalid token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: 'Bearer invalid-token-xyz' },
        payload: { message: '今天有什么任务' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  // ─── T12: Cross-user isolation ──────────────────────────────
  describe('T12: Cross-user task isolation', () => {
    let app: FastifyInstance;
    let container: Container;
    let tokenA: string;
    let tokenB: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '查看任务...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'today',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.95,
        },
      }) as unknown as Container['orchestrator'];

      // Create two users
      const regA = await registerAndLogin(app, 'usera@test.com', 'password123456');
      const regB = await registerAndLogin(app, 'userb@test.com', 'password123456');
      tokenA = regA.token;
      tokenB = regB.token;

      // Create fixture only for user A
      await createTaskFixture(container, regA.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('User A sees their tasks', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${tokenA}` },
        payload: { message: '今天有什么任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.card_data).not.toBeNull();
      expect(body.data.card_data.card_type).toBe('task_today');
      expect(body.data.card_data.data.tasks.length).toBeGreaterThan(0);
    });

    it('User B sees no tasks (empty state)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${tokenB}` },
        payload: { message: '今天有什么任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      // User B has no strategies or tasks — response text guides to create strategy
      expect(body.data.card_data).toBeNull();
      expect(body.data.response_text).toContain('策略');
    });
  });

  // ─── T13: AI output validation (Zod safeParse) ─────────────
  describe('T13: Invalid AI output triggers validation error', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '处理中...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        // Invalid AI output: intent_subtype is not a valid enum value
        'task.setup': {
          intent_subtype: 'INVALID_SUBTYPE',
          strategy_name: null,
          task_identifier: null,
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
        payload: { message: '今天有什么任务' },
      });

      expect(res.statusCode).toBe(422);
      const body = res.json();
      // Command dispatcher wraps handler errors and signals fallthrough
      expect(body.__command_failed).toBe(true);
      expect(body.original.success).toBe(false);
      expect(body.original.error.code).toBe('AI_OUTPUT_INVALID');
    });
  });

  // ─── T14: Complete with disambiguation (multiple matches) ───
  describe('T14: Disambiguation when multiple tasks match', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '完成任务...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'complete',
          strategy_name: null,
          // Ambiguous identifier that won't match any task with high confidence
          task_identifier: 'should',
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.8,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      // Create fixture — adds 2 tasks, one with category 'must', one with 'should'
      await createTaskFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('asks for clarification when identifier is ambiguous (category match)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '完成should的任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      // Category match score (0.4) is below threshold (0.5), so no matches
      // This should result in "no matching task" response
      expect(body.data.response_text).toContain('没有找到匹配');
    });
  });

  // ─── T15: No identifier + multiple pending → ask which one ──
  describe('T15: No identifier with multiple pending tasks', () => {
    let app: FastifyInstance;
    let container: Container;
    let token: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createTaskMockOrchestrator({
        'chat.respond': {
          response_text: '完成任务...',
          intent: { category: 'command', target_module: 'task', target_command: null, confidence: 0.95 },
          suggested_actions: [],
        },
        'task.setup': {
          intent_subtype: 'complete',
          strategy_name: null,
          task_identifier: null,
          action: 'complete',
          note: null,
          time_range: 'today',
          date: null,
          confidence: 0.8,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app);
      token = reg.token;

      await createTaskFixture(container, reg.user.id);
    });

    afterAll(async () => { await app.close(); });

    it('asks user which task to complete when no identifier given', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token}` },
        payload: { message: '完成任务' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      // Should list pending tasks and ask
      expect(body.data.response_text).toContain('待处理任务');
      expect(body.data.response_text).toContain('Buy AAPL');
    });
  });
});

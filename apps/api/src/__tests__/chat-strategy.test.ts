/**
 * FEAT-7: Chat→Strategy Integration Tests
 *
 * Tests the command bridge: chat message → intent detection → parameter extraction →
 * Goal creation → strategy generation → DB persistence → card response.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin, createMockOrchestrator } from './helpers/test-app.js';
import type { Container } from '../container.js';

// ─── Custom mock orchestrator factory for strategy tests ──────────────────────

function createStrategyMockOrchestrator(overrides: Record<string, unknown> = {}) {
  const base = createMockOrchestrator();
  const originalExecute = base.execute.bind(base);

  return {
    ...base,
    async execute(params: { use_case: string; input: unknown; user_id: string; trace_id: string }) {
      // Apply per-use_case overrides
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

describe('Chat→Strategy Integration (FEAT-7)', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ─── T1: Single-turn complete — enough parameters → strategy generated ──────

  describe('T1: Single-turn strategy generation', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      // Override orchestrator with strategy-aware mock
      container.orchestrator = createStrategyMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您生成投资策略...',
          intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 0.95 },
          suggested_actions: [],
        },
        'strategy.setup': {
          ready: true,
          parameters: {
            goal_title: '退休基金',
            target_amount: '500000',
            target_date: '2035-01-01',
            risk_tolerance: 'moderate',
            investment_horizon: 'long',
            monthly_budget: null,
            experience_level: 'intermediate',
            preferred_assets: null,
            existing_goal_name: null,
          },
          missing: [],
          clarification_question: null,
          confidence: 0.85,
        },
        'strategy.generate': {
          name: 'Balanced Growth Strategy',
          methodology: 'Core-satellite approach with diversified ETFs',
          asset_allocation: {
            allocations: [
              { asset_class: 'US Equities', target_pct: 50, symbols: ['VTI'] },
              { asset_class: 'Bonds', target_pct: 30, symbols: ['BND'] },
              { asset_class: 'International', target_pct: 20, symbols: ['VXUS'] },
            ],
          },
          risk_parameters: { max_drawdown_pct: 15, stop_loss_pct: 8 },
          constraints: { excluded_sectors: ['Crypto'] },
          rationale: 'A balanced approach for long-term retirement savings.',
        },
      }) as unknown as Container['orchestrator'];

      ({ token } = await registerAndLogin(app, 'strategy-t1@test.com'));
    });

    afterAll(async () => { await app.close(); });

    it('generates strategy from chat and returns strategy_setup_result card', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '帮我为退休基金创建策略，目标50万，中等风险' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);

      // Card type should be strategy_setup_result
      const cardData = body.data.card_data;
      expect(cardData).toBeTruthy();
      expect(cardData.card_type).toBe('strategy_setup_result');
      expect(cardData.title).toBe('Balanced Growth Strategy');

      // Strategy ID should be present
      expect(cardData.data.strategy_id).toBeTruthy();
      expect(cardData.data.goal_id).toBeTruthy();
      expect(cardData.data.goal_title).toBe('退休基金');
      expect(cardData.data.methodology).toBe('Core-satellite approach with diversified ETFs');

      // Profile info preserved
      expect(cardData.data.profile.risk_tolerance).toBe('moderate');
      expect(cardData.data.profile.investment_horizon).toBe('long');

      // Suggested actions should include activate + generate_tasks
      expect(body.data.suggested_actions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ action_type: 'activate_strategy' }),
          expect.objectContaining({ action_type: 'generate_tasks' }),
          expect.objectContaining({ action_type: 'navigate' }),
        ]),
      );

      // Response text should be present
      expect(body.data.response_text).toBeTruthy();
    });

    it('creates Goal in DB', async () => {
      // List goals for the user
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const goals = res.json().data.goals;
      expect(goals.length).toBeGreaterThanOrEqual(1);
      expect(goals.some((g: any) => g.title === '退休基金')).toBe(true);
    });

    it('creates Strategy in DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const strategies = res.json().data.strategies;
      expect(strategies.length).toBeGreaterThanOrEqual(1);
      expect(strategies.some((s: any) => s.name === 'Balanced Growth Strategy')).toBe(true);
    });
  });

  // ─── T2: Parameters insufficient → return form card ─────────────────────────

  describe('T2: Insufficient parameters → setup form', () => {
    let app2: FastifyInstance;
    let container2: Container;
    let token2: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app2 = result.app;
      container2 = result.container;

      container2.orchestrator = createStrategyMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您生成策略...',
          intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 0.9 },
          suggested_actions: [],
        },
        'strategy.setup': {
          ready: false,
          parameters: {
            goal_title: null,
            target_amount: null,
            target_date: null,
            risk_tolerance: null,
            investment_horizon: null,
            monthly_budget: null,
            experience_level: null,
            preferred_assets: null,
            existing_goal_name: null,
          },
          missing: ['goal_title', 'risk_tolerance'],
          clarification_question: '请告诉我您的投资目标名称和风险偏好（保守/中等/激进）',
          confidence: 0.1,
        },
      }) as unknown as Container['orchestrator'];

      ({ token: token2 } = await registerAndLogin(app2, 'strategy-t2@test.com'));
    });

    afterAll(async () => { await app2.close(); });

    it('returns strategy_setup_form card with missing fields', async () => {
      const res = await app2.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token2}` },
        payload: { message: '生成策略' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      const cardData = body.data.card_data;

      expect(cardData).toBeTruthy();
      expect(cardData.card_type).toBe('strategy_setup_form');
      expect(cardData.data.missing).toContain('goal_title');
      expect(cardData.data.missing).toContain('risk_tolerance');
      expect(cardData.data.fields).toBeTruthy();
      expect(cardData.data.fields.length).toBeGreaterThan(0);

      // _setup_state should be present for multi-turn
      expect(body.data._setup_state).toBeTruthy();
    });

    it('does NOT create Goal or Strategy when not ready', async () => {
      const goalsRes = await app2.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: { authorization: `Bearer ${token2}` },
      });
      expect(goalsRes.json().data.goals.length).toBe(0);

      const strategiesRes = await app2.inject({
        method: 'GET',
        url: '/v3/strategies',
        headers: { authorization: `Bearer ${token2}` },
      });
      expect(strategiesRes.json().data.strategies.length).toBe(0);
    });
  });

  // ─── T3: Non-command message → normal chat response ─────────────────────────

  describe('T3: Non-command message → normal response', () => {
    let app3: FastifyInstance;
    let token3: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app3 = result.app;

      // Default mock: chat.respond returns query intent (not command)
      result.container.orchestrator = createStrategyMockOrchestrator({
        'chat.respond': {
          response_text: '当前市场整体呈上涨趋势。',
          intent: { category: 'query', target_module: 'market', target_command: null, confidence: 0.9 },
          suggested_actions: [],
          card_data: { card_type: 'market_analysis', title: 'Market Overview', data: { trend_bias: 'bullish', volatility_regime: 'normal', sentiment_regime: 'neutral', fear_greed_index: 55, key_drivers: [], summary: 'Markets stable' } },
        },
      }) as unknown as Container['orchestrator'];

      ({ token: token3 } = await registerAndLogin(app3, 'strategy-t3@test.com'));
    });

    afterAll(async () => { await app3.close(); });

    it('returns normal chat response without triggering strategy handler', async () => {
      const res = await app3.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token3}` },
        payload: { message: '分析一下当前市场' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();

      // Should NOT be a strategy card
      expect(body.data.card_data?.card_type).not.toBe('strategy_setup_form');
      expect(body.data.card_data?.card_type).not.toBe('strategy_setup_result');

      // Should not have _setup_state
      expect(body.data._setup_state).toBeUndefined();
    });
  });

  // ─── T4: Existing Goal matching ────────────────────────────────────────────

  describe('T4: Existing Goal matching', () => {
    let app4: FastifyInstance;
    let container4: Container;
    let token4: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app4 = result.app;
      container4 = result.container;

      container4.orchestrator = createStrategyMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来为您的紧急储备目标生成策略...',
          intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 0.9 },
          suggested_actions: [],
        },
        'strategy.setup': {
          ready: true,
          parameters: {
            goal_title: null,
            target_amount: null,
            target_date: null,
            risk_tolerance: 'conservative',
            investment_horizon: 'short',
            monthly_budget: null,
            experience_level: null,
            preferred_assets: null,
            existing_goal_name: 'Emergency Fund',
          },
          missing: [],
          clarification_question: null,
          confidence: 0.7,
        },
        'strategy.generate': {
          name: 'Safe Haven Strategy',
          methodology: 'Conservative bonds and money market',
          asset_allocation: { allocations: [{ asset_class: 'Bonds', target_pct: 70 }, { asset_class: 'Money Market', target_pct: 30 }] },
          risk_parameters: { max_drawdown_pct: 5 },
          constraints: null,
          rationale: 'Low-risk approach for emergency savings.',
        },
      }) as unknown as Container['orchestrator'];

      ({ token: token4 } = await registerAndLogin(app4, 'strategy-t4@test.com'));

      // Pre-create an existing goal
      await app4.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: { authorization: `Bearer ${token4}` },
        payload: { title: 'Emergency Fund', target_amount: '30000' },
      });
    });

    afterAll(async () => { await app4.close(); });

    it('matches existing Goal by name and uses its goal_id', async () => {
      // Get the existing goal ID
      const goalsRes = await app4.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: { authorization: `Bearer ${token4}` },
      });
      const existingGoalId = goalsRes.json().data.goals[0].id;

      // Chat to generate strategy for existing goal
      const res = await app4.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token4}` },
        payload: { message: '给我的 Emergency Fund 生成一个保守策略' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      const cardData = body.data.card_data;

      expect(cardData.card_type).toBe('strategy_setup_result');
      // Should reuse existing goal
      expect(cardData.data.goal_id).toBe(existingGoalId);
      expect(cardData.data.goal_title).toBe('Emergency Fund');

      // Should NOT create a new goal
      const goalsAfter = await app4.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: { authorization: `Bearer ${token4}` },
      });
      // Still only 1 goal
      expect(goalsAfter.json().data.goals.length).toBe(1);
    });
  });

  // ─── T5: AI failure → graceful degradation ──────────────────────────────────

  describe('T5: AI failure → error handling', () => {
    let app5: FastifyInstance;
    let token5: string;

    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app5 = result.app;

      // chat.respond returns command intent, but strategy.setup throws
      const mock = createStrategyMockOrchestrator({
        'chat.respond': {
          response_text: '好的...',
          intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 0.9 },
          suggested_actions: [],
        },
      });
      // Override strategy.setup to throw
      const origExec = mock.execute.bind(mock);
      mock.execute = async (params: any) => {
        if (params.use_case === 'strategy.setup') {
          throw new Error('AI service temporarily unavailable');
        }
        return origExec(params);
      };
      result.container.orchestrator = mock as unknown as Container['orchestrator'];

      ({ token: token5 } = await registerAndLogin(app5, 'strategy-t5@test.com'));
    });

    afterAll(async () => { await app5.close(); });

    it('returns 200 with degraded form card on AI failure', async () => {
      const res = await app5.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: { authorization: `Bearer ${token5}` },
        payload: { message: '帮我生成策略' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      // Handler degrades gracefully: returns a manual setup form instead of 500
      expect(body.data.response_text).toContain('AI');
      expect(body.data.card_data).toBeTruthy();
      expect(body.data.card_data.card_type).toBe('strategy_setup_form');
      expect(body.data.card_data.data.missing).toContain('goal_title');
    });
  });
});

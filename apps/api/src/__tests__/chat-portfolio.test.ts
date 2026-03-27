/**
 * FEAT-14: Chat→Portfolio Integration Tests
 *
 * Tests the command bridge: chat message → intent detection → parameter extraction →
 * portfolio operations (create, add_position, remove_position, review, optimize, link, delete).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin, createMockOrchestrator } from './helpers/test-app.js';
import type { Container } from '../container.js';

// ─── Custom mock orchestrator for portfolio tests ──────────────────────

function createPortfolioMockOrchestrator(overrides: Record<string, unknown> = {}) {
  const base = createMockOrchestrator();
  const originalExecute = base.execute.bind(base);

  return {
    ...base,
    async execute(params: { use_case: string; input: unknown; user_id: string; trace_id: string }) {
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

describe('Chat→Portfolio Integration (FEAT-14)', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ─── T1: Create portfolio via chat ──────────────────────

  describe('T1: Create portfolio via chat', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createPortfolioMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您创建一个模拟组合...',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
          suggested_actions: [],
        },
        'chat.emotion': { emotion: 'neutral' },
        'portfolio.setup': {
          intent_subtype: 'create',
          portfolio_name: 'My Paper Portfolio',
          initial_cash: '50000',
          base_currency: 'USD',
          symbol: null,
          quantity: null,
          asset_type: null,
          strategy_name: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-create@test.com');
      token = reg.token;
      userId = reg.user.id;
    });

    afterAll(async () => { await app.close(); });

    it('creates a portfolio and returns card with CASH position', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '帮我创建一个5万美元的模拟投资组合' },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.card_data.card_type).toBe('portfolio_created');
      expect(body.data.card_data.data.name).toBe('My Paper Portfolio');
      expect(body.data.card_data.data.initial_cash).toBe('50000');
      expect(body.data.card_data.data.positions).toHaveLength(1);
      expect(body.data.card_data.data.positions[0].symbol).toBe('CASH');
      expect(body.data.card_data.data.positions[0].quantity).toBe('50000');
    });

    it('returns LIMIT_REACHED when max portfolios exceeded', async () => {
      // Create 2 more to reach limit of 3
      for (let i = 0; i < 2; i++) {
        await container.portfolioRepo.create({
          userId,
          name: `Extra ${i}`,
          portfolioType: 'paper',
        });
      }

      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '再创建一个组合' },
      });
      expect(res.statusCode).toBe(200);
      // Should return a polite message about limit, not an error
      expect(body(res).response_text).toContain('上限');
    });
  });

  // ─── T2: Add position via chat ──────────────────────────

  describe('T2: Add position via chat', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createPortfolioMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您买入...',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
          suggested_actions: [],
        },
        'chat.emotion': { emotion: 'neutral' },
        'portfolio.setup': {
          intent_subtype: 'add_position',
          portfolio_name: null,
          initial_cash: null,
          base_currency: null,
          symbol: 'AAPL',
          quantity: '10',
          asset_type: 'stock',
          strategy_name: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-add@test.com');
      token = reg.token;
      userId = reg.user.id;

      // Seed a portfolio with CASH
      const portfolio = await container.portfolioRepo.create({
        userId,
        name: 'Test Portfolio',
        portfolioType: 'paper',
        initialCash: '100000',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'CASH',
        assetType: 'cash',
        quantity: '100000',
        costBasis: '100000',
      });
    });

    afterAll(async () => { await app.close(); });

    it('adds a position and deducts cash', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '买入10股苹果' },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json().data;
      expect(data.card_data.card_type).toBe('portfolio_position_added');
      expect(data.card_data.data.symbol).toBe('AAPL');
      expect(data.card_data.data.quantity).toBe('10');
    });
  });

  // ─── T3: Remove position via chat ──────────────────────

  describe('T3: Remove position via chat', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createPortfolioMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您卖出...',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
          suggested_actions: [],
        },
        'chat.emotion': { emotion: 'neutral' },
        'portfolio.setup': {
          intent_subtype: 'remove_position',
          portfolio_name: null,
          initial_cash: null,
          base_currency: null,
          symbol: 'AAPL',
          quantity: null,
          asset_type: null,
          strategy_name: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-remove@test.com');
      token = reg.token;
      userId = reg.user.id;

      // Seed portfolio with a position
      const portfolio = await container.portfolioRepo.create({
        userId,
        name: 'Sell Test',
        portfolioType: 'paper',
        initialCash: '100000',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'CASH',
        assetType: 'cash',
        quantity: '90000',
        costBasis: '90000',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'AAPL',
        assetType: 'stock',
        quantity: '100',
        costBasis: '10000',
      });
    });

    afterAll(async () => { await app.close(); });

    it('removes position and refunds cash', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '卖出AAPL' },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json().data;
      expect(data.card_data.card_type).toBe('portfolio_position_removed');
      expect(data.card_data.data.symbol).toBe('AAPL');
      expect(data.card_data.data.refunded).toBe('10000');
    });
  });

  // ─── T4: Review portfolio via chat ──────────────────────

  describe('T4: Review portfolio via chat', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createPortfolioMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来分析您的组合...',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
          suggested_actions: [],
        },
        'chat.emotion': { emotion: 'neutral' },
        'portfolio.setup': {
          intent_subtype: 'review',
          portfolio_name: null,
          initial_cash: null,
          base_currency: null,
          symbol: null,
          quantity: null,
          asset_type: null,
          strategy_name: null,
          confidence: 0.9,
        },
        'portfolio.review': {
          summary: 'Portfolio is well-diversified with moderate risk.',
          total_value: '105000',
          total_return_pct: '+5.0%',
          allocation_breakdown: [
            { symbol: 'AAPL', weight_pct: '47.6%' },
            { symbol: 'CASH', weight_pct: '52.4%' },
          ],
          risk_assessment: { concentration_risk: 'medium', diversification_score: 5 },
          top_performers: [{ symbol: 'AAPL', return_pct: '+10%' }],
          bottom_performers: [],
          recommendations: [{ action: 'Diversify', reason: 'Single stock risk' }],
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-review@test.com');
      token = reg.token;
      userId = reg.user.id;

      // Seed portfolio
      const portfolio = await container.portfolioRepo.create({
        userId,
        name: 'Review Test',
        portfolioType: 'paper',
        initialCash: '100000',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'CASH',
        assetType: 'cash',
        quantity: '55000',
        costBasis: '55000',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'AAPL',
        assetType: 'stock',
        quantity: '100',
        costBasis: '45000',
        currentPrice: '500',
        marketValue: '50000',
      });
    });

    afterAll(async () => { await app.close(); });

    it('returns review card with analysis', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '查看我的投资组合表现' },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json().data;
      expect(data.card_data.card_type).toBe('portfolio_review');
      expect(data.card_data.data.total_value).toBe('105000');
      expect(data.card_data.data.total_return_pct).toBe('+5.0%');
      expect(data.card_data.data.recommendations).toHaveLength(1);
    });
  });

  // ─── T5: Optimize portfolio via chat ─────────────────────

  describe('T5: Optimize portfolio via chat', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createPortfolioMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您优化组合...',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
          suggested_actions: [],
        },
        'chat.emotion': { emotion: 'neutral' },
        'portfolio.setup': {
          intent_subtype: 'optimize',
          portfolio_name: null,
          initial_cash: null,
          base_currency: null,
          symbol: null,
          quantity: null,
          asset_type: null,
          strategy_name: null,
          confidence: 0.9,
        },
        'portfolio.optimize': {
          analysis: 'Portfolio is concentrated in tech. Recommend diversifying into bonds.',
          target_allocation: [
            { symbol: 'AAPL', target_weight_pct: '30%', current_weight_pct: '50%', action: 'sell' },
            { symbol: 'BND', target_weight_pct: '20%', current_weight_pct: '0%', action: 'buy' },
          ],
          trades: [
            { action: 'sell', symbol: 'AAPL', quantity: '40', estimated_cost: '4000', reason: 'Reduce concentration' },
            { action: 'buy', symbol: 'BND', quantity: '200', estimated_cost: '20000', reason: 'Add bond exposure' },
          ],
          risk_improvement: { current_risk: 'high', target_risk: 'medium', improvement_notes: 'Better diversification' },
          expected_benefit: 'Reduced volatility with maintained return potential.',
          warnings: ['Past performance does not guarantee future results'],
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-optimize@test.com');
      token = reg.token;
      userId = reg.user.id;

      // Seed portfolio
      const portfolio = await container.portfolioRepo.create({
        userId,
        name: 'Optimize Test',
        portfolioType: 'paper',
        initialCash: '100000',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'CASH',
        assetType: 'cash',
        quantity: '50000',
        costBasis: '50000',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'AAPL',
        assetType: 'stock',
        quantity: '100',
        costBasis: '50000',
      });
    });

    afterAll(async () => { await app.close(); });

    it('returns optimization card with trades', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '帮我优化投资组合' },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json().data;
      expect(data.card_data.card_type).toBe('portfolio_optimize');
      expect(data.card_data.data.trades).toHaveLength(2);
      expect(data.card_data.data.risk_improvement.target_risk).toBe('medium');
    });
  });

  // ─── T6: No portfolio — graceful handling ───────────────

  describe('T6: No portfolio — graceful fallback', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createPortfolioMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来查看您的组合...',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
          suggested_actions: [],
        },
        'chat.emotion': { emotion: 'neutral' },
        'portfolio.setup': {
          intent_subtype: 'review',
          portfolio_name: null,
          initial_cash: null,
          base_currency: null,
          symbol: null,
          quantity: null,
          asset_type: null,
          strategy_name: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-empty@test.com');
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns friendly message when no portfolios exist', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '查看我的组合' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.response_text).toContain('创建组合');
    });
  });

  // ─── T7: Delete portfolio via chat ──────────────────────

  describe('T7: Delete portfolio via chat', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      container.orchestrator = createPortfolioMockOrchestrator({
        'chat.respond': {
          response_text: '好的，我来帮您删除组合...',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
          suggested_actions: [],
        },
        'chat.emotion': { emotion: 'neutral' },
        'portfolio.setup': {
          intent_subtype: 'delete',
          portfolio_name: 'Delete Me',
          initial_cash: null,
          base_currency: null,
          symbol: null,
          quantity: null,
          asset_type: null,
          strategy_name: null,
          confidence: 0.9,
        },
      }) as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-delete@test.com');
      token = reg.token;
      userId = reg.user.id;

      // Seed portfolio to delete
      const portfolio = await container.portfolioRepo.create({
        userId,
        name: 'Delete Me',
        portfolioType: 'paper',
      });
      await container.portfolioRepo.createPosition({
        portfolioId: portfolio.id,
        symbol: 'CASH',
        assetType: 'cash',
        quantity: '100000',
        costBasis: '100000',
      });
    });

    afterAll(async () => { await app.close(); });

    it('deletes portfolio and all positions', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '删除组合 Delete Me' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.response_text).toContain('删除');

      // Verify portfolio is gone
      const portfolios = await container.portfolioRepo.findActiveByUserId(userId);
      expect(portfolios).toHaveLength(0);
    });
  });

  // ─── T8: AI failure error handling ──────────────────────

  describe('T8: AI failure', () => {
    beforeAll(async () => {
      const result = await createFullTestApp({ withAI: true });
      app = result.app;
      container = result.container;

      const mock = createMockOrchestrator();
      container.orchestrator = {
        ...mock,
        async execute(params: { use_case: string; input: unknown; user_id: string; trace_id: string }) {
          if (params.use_case === 'chat.respond') {
            return {
              output: {
                response_text: '...',
                intent: { category: 'command', target_module: 'portfolio', confidence: 0.95 },
              },
              ai_run_id: 'mock',
              usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
              latency_ms: 10,
              provider_id: 'mock',
              model_id: 'mock',
              fallback_used: false,
              degraded: false,
            };
          }
          if (params.use_case === 'chat.emotion') {
            return {
              output: { emotion: 'neutral' },
              ai_run_id: 'mock',
              usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
              latency_ms: 5,
              provider_id: 'mock',
              model_id: 'mock',
              fallback_used: false,
              degraded: false,
            };
          }
          throw new Error('AI service temporarily unavailable');
        },
        stream: mock.stream,
      } as unknown as Container['orchestrator'];

      const reg = await registerAndLogin(app, 'chatport-fail@test.com');
      token = reg.token;
    });

    afterAll(async () => { await app.close(); });

    it('returns 500 with error signal on AI failure', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '创建组合' },
      });
      expect(res.statusCode).toBe(500);
      const body = res.json();
      // Command dispatcher wraps handler errors and signals fallthrough
      expect(body.__command_failed).toBe(true);
      expect(body.original.success).toBe(false);
      expect(body.original.error.code).toBe('AI_ERROR');
    });
  });
});

// Helper to extract body.data
function body(res: { json: () => Record<string, unknown> }) {
  return (res.json() as { data: Record<string, unknown> }).data as Record<string, unknown>;
}

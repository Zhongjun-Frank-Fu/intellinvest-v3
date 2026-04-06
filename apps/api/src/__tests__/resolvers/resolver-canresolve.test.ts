/**
 * Resolver canResolve() — Contract validation for all 5 resolver card_type sets.
 *
 * Ensures every resolver only claims card_types that exist in the
 * CardData contract, preventing orphan card_type production.
 *
 * Sprint 2 · Task 2.6
 */

import { describe, it, expect } from 'vitest';
import { UserDataResolver } from '../../modules/chat/resolvers/user-data.resolver.js';
import { LiveFormResolver } from '../../modules/chat/resolvers/live-form.resolver.js';
import { MarketDataCardResolver } from '../../modules/chat/resolvers/market-data.resolver.js';
import { ChartResolver } from '../../modules/chat/resolvers/chart.resolver.js';
import { AnalyticsResolver } from '../../modules/chat/resolvers/analytics.resolver.js';

// ─── CardData contract card_types (from packages/contracts) ─────────────────

const CARD_DATA_TYPES = new Set([
  'strategy_report', 'portfolio_review', 'rebalance_analysis', 'risk_analysis',
  'market_analysis', 'performance_report', 'compliance_check', 'task_plan',
  'strategy_refine', 'stock_analysis', 'news_impact', 'earnings_analysis',
  'sector_analysis', 'momentum_scan', 'chart_candlestick', 'chart_ohlc',
  'chart_renko', 'chart_heikin_ashi', 'chart_footprint', 'chart_kagi',
  'goal_setup_form', 'goal_edit_form', 'goal_created', 'goal_list',
  'goal_progress', 'goal_updated', 'goal_advice', 'goal_refine_preview',
  'strategy_setup_form', 'strategy_setup_result', 'strategy_edit_form',
  'strategy_fitness', 'task_today', 'task_generated', 'task_completed',
  'task_summary', 'task_create_form', 'task_edit_form', 'report_list',
  'report_generated', 'report_comparison', 'dividend_analysis',
  'backtest_result', 'macro_dashboard', 'comparison_table', 'market_news',
  'news_analysis', 'prompt_guide', 'tactic_list', 'tactic_detail', 'tactic_generated',
  // Split from stock_analysis (Step 1 — false alias removal)
  'etf_analysis', 'watchlist_view',
  // Split from portfolio_review (Step 2 — true alias removal)
  'allocation_review',
  // Portfolio lifecycle (added to schema)
  'portfolio_created', 'portfolio_position_added', 'portfolio_position_removed',
  'portfolio_optimize', 'portfolio_strategy_linked',
]);

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('Resolver canResolve() contract validation', () => {
  const ud = new UserDataResolver();
  const lf = new LiveFormResolver();
  const mk = new MarketDataCardResolver();
  const ch = new ChartResolver();
  const an = new AnalyticsResolver();

  // UD Resolver
  describe('UserDataResolver (UD)', () => {
    const expected = [
      'strategy_report', 'task_plan', 'task_today', 'goal_progress', 'portfolio_review',
      // Extended in Sprint 4
      'goal_list', 'goal_created', 'goal_updated', 'goal_advice',
      'task_generated', 'task_completed', 'task_summary',
      'tactic_list', 'tactic_detail',
      'report_list', 'report_generated', 'report_comparison',
      // Step 2: Split from portfolio_review
      'allocation_review',
    ];

    it.each(expected)('canResolve("%s") → true', (ct) => {
      expect(ud.canResolve(ct)).toBe(true);
    });

    it('does NOT resolve orphan types removed in Sprint 1', () => {
      expect(ud.canResolve('portfolio_summary')).toBe(false);
      expect(ud.canResolve('strategy_list')).toBe(false);
      expect(ud.canResolve('strategy_detail')).toBe(false);
    });

    it('all resolvable types exist in CardData contract', () => {
      for (const ct of expected) {
        expect(CARD_DATA_TYPES.has(ct)).toBe(true);
      }
    });

    it('implements resolveStreaming', () => {
      expect(typeof ud.resolveStreaming).toBe('function');
    });
  });

  // LF Resolver
  describe('LiveFormResolver (LF)', () => {
    const expected = [
      'strategy_setup_form', 'strategy_refine', 'strategy_edit_form',
      'strategy_setup_result', 'strategy_fitness',
      'goal_setup_form', 'goal_edit_form', 'goal_refine_preview',
      'task_create_form', 'task_edit_form',
    ];

    it.each(expected)('canResolve("%s") → true', (ct) => {
      expect(lf.canResolve(ct)).toBe(true);
    });

    it('does NOT resolve report_setup_form (removed in Sprint 1)', () => {
      expect(lf.canResolve('report_setup_form')).toBe(false);
    });

    it('all resolvable types exist in CardData contract', () => {
      for (const ct of expected) {
        expect(CARD_DATA_TYPES.has(ct)).toBe(true);
      }
    });

    it('implements resolveStreaming', () => {
      expect(typeof lf.resolveStreaming).toBe('function');
    });
  });

  // MK Resolver
  describe('MarketDataCardResolver (MK)', () => {
    const expected = [
      'stock_analysis', 'market_analysis', 'market_news', 'news_analysis',
      'news_impact', 'earnings_analysis', 'momentum_scan', 'sector_analysis',
      'comparison_table', 'macro_dashboard',
      // Extended in Sprint 4
      'performance_report', 'dividend_analysis', 'tactic_generated',
      // Split from stock_analysis (Step 1)
      'etf_analysis', 'watchlist_view',
    ];

    it.each(expected)('canResolve("%s") → true', (ct) => {
      expect(mk.canResolve(ct)).toBe(true);
    });

    it('all resolvable types exist in CardData contract', () => {
      for (const ct of expected) {
        expect(CARD_DATA_TYPES.has(ct)).toBe(true);
      }
    });

    it('implements resolveStreaming', () => {
      expect(typeof mk.resolveStreaming).toBe('function');
    });
  });

  // CH Resolver
  describe('ChartResolver (CH)', () => {
    const expected = [
      'chart_candlestick', 'chart_ohlc', 'chart_renko',
      'chart_heikin_ashi', 'chart_footprint', 'chart_kagi',
    ];

    it.each(expected)('canResolve("%s") → true', (ct) => {
      expect(ch.canResolve(ct)).toBe(true);
    });

    it('does NOT resolve orphan chart types removed in Sprint 1', () => {
      expect(ch.canResolve('chart_line')).toBe(false);
      expect(ch.canResolve('chart_area')).toBe(false);
    });

    it('all resolvable types exist in CardData contract', () => {
      for (const ct of expected) {
        expect(CARD_DATA_TYPES.has(ct)).toBe(true);
      }
    });
  });

  // AN Resolver
  describe('AnalyticsResolver (AN)', () => {
    const expected = ['backtest_result', 'risk_analysis', 'rebalance_analysis', 'compliance_check'];

    it.each(expected)('canResolve("%s") → true', (ct) => {
      expect(an.canResolve(ct)).toBe(true);
    });

    it('does NOT resolve orphan analysis types removed in Sprint 1', () => {
      expect(an.canResolve('correlation_matrix')).toBe(false);
      expect(an.canResolve('scenario_analysis')).toBe(false);
    });

    it('all resolvable types exist in CardData contract', () => {
      for (const ct of expected) {
        expect(CARD_DATA_TYPES.has(ct)).toBe(true);
      }
    });
  });

  // Cross-cutting: no resolver handles unknown types
  describe('Unknown card_type rejection', () => {
    const unknowns = ['unknown_type', '', 'stock', 'STOCK_ANALYSIS', 'chart'];

    it.each(unknowns)('no resolver handles "%s"', (ct) => {
      expect(ud.canResolve(ct)).toBe(false);
      expect(lf.canResolve(ct)).toBe(false);
      expect(mk.canResolve(ct)).toBe(false);
      expect(ch.canResolve(ct)).toBe(false);
      expect(an.canResolve(ct)).toBe(false);
    });
  });
});

/**
 * CompositeInferrer — Rule-based composite pattern detection tests.
 *
 * Validates all 5 composite inference rules (R-C1 through R-C5),
 * including the new R-C5 timeline/sequential pipeline rule.
 *
 * Sprint 3 · Task 3.5
 */

import { describe, it, expect } from 'vitest';
import { CompositeInferrer, type CompositeInferContext } from '../../modules/chat/pipeline/composite-inferrer.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ctx(overrides: Partial<CompositeInferContext> = {}): CompositeInferContext {
  return {
    intent: 'analyze-stock',
    intent_confidence: 0.9,
    tickers: [],
    sectors: [],
    indicators: [],
    has_backtest: false,
    has_risk_analysis: false,
    has_comparison: false,
    complexity_level: 'simple',
    entity_count: 1,
    ...overrides,
  };
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('CompositeInferrer', () => {
  const inferrer = new CompositeInferrer();

  // ── R-C1: Comparison + Chart ──────────────────────────────────────

  describe('R-C1: Comparison + Chart', () => {
    it('matches comparison with 2+ tickers and indicators', () => {
      const plan = inferrer.infer(ctx({
        has_comparison: true,
        tickers: ['AAPL', 'MSFT'],
        indicators: ['SMA'],
      }));

      expect(plan).not.toBeNull();
      expect(plan!.layout).toBe('comparison');
      expect(plan!.merge_strategy).toBe('parallel');
      expect(plan!.slots.length).toBe(2);
      expect(plan!.slots[0]!.card_type).toBe('comparison_table');
      expect(plan!.slots[1]!.card_type).toBe('chart_candlestick');
    });

    it('does NOT match comparison with only 1 ticker', () => {
      const plan = inferrer.infer(ctx({
        has_comparison: true,
        tickers: ['AAPL'],
        indicators: ['SMA'],
      }));
      // Falls through to other rules or null
      expect(plan?.layout).not.toBe('comparison');
    });
  });

  // ── R-C2: Analysis + Backtest ─────────────────────────────────────

  describe('R-C2: Analysis + Backtest', () => {
    it('matches backtest with tickers → waterfall drill_down', () => {
      const plan = inferrer.infer(ctx({
        has_backtest: true,
        tickers: ['AAPL'],
      }));

      expect(plan).not.toBeNull();
      expect(plan!.layout).toBe('drill_down');
      expect(plan!.merge_strategy).toBe('waterfall');
      expect(plan!.slots.length).toBe(2);
      expect(plan!.slots[0]!.card_type).toBe('stock_analysis');
      expect(plan!.slots[1]!.card_type).toBe('backtest_result');
      expect(plan!.slots[1]!.depends_on).toEqual(['analysis']);
    });
  });

  // ── R-C3: Chart + Risk ────────────────────────────────────────────

  describe('R-C3: Chart + Risk Analysis', () => {
    it('matches chart intent with risk analysis', () => {
      const plan = inferrer.infer(ctx({
        intent: 'chart-candlestick',
        has_risk_analysis: true,
        tickers: ['AAPL'],
      }));

      expect(plan).not.toBeNull();
      expect(plan!.layout).toBe('dashboard');
      expect(plan!.merge_strategy).toBe('parallel');
      expect(plan!.slots.length).toBe(2);
    });
  });

  // ── R-C5: Sequential Pipeline (timeline) ──────────────────────────

  describe('R-C5: Sequential Pipeline (timeline)', () => {
    it('matches multi_step + risk + 2-4 entities → timeline waterfall', () => {
      const plan = inferrer.infer(ctx({
        complexity_level: 'multi_step',
        has_risk_analysis: true,
        tickers: ['AAPL'],
        entity_count: 3,
      }));

      expect(plan).not.toBeNull();
      expect(plan!.layout).toBe('timeline');
      expect(plan!.merge_strategy).toBe('waterfall');
      expect(plan!.slots.length).toBe(2);
      expect(plan!.slots[0]!.card_type).toBe('stock_analysis');
      expect(plan!.slots[1]!.card_type).toBe('risk_analysis');
      expect(plan!.slots[1]!.depends_on).toEqual(['market']);
    });

    it('backtest + risk at multi_step hits R-C2 first (backtest has priority)', () => {
      // R-C2 matches has_backtest + tickers before R-C5 in rule order
      const plan = inferrer.infer(ctx({
        complexity_level: 'multi_step',
        has_risk_analysis: true,
        has_backtest: true,
        tickers: ['AAPL'],
        entity_count: 3,
      }));

      expect(plan).not.toBeNull();
      // R-C2 fires first — drill_down waterfall (analysis → backtest)
      expect(plan!.layout).toBe('drill_down');
      expect(plan!.merge_strategy).toBe('waterfall');
    });

    it('does NOT match when entity_count >= 5 (falls to R-C4 dashboard)', () => {
      const plan = inferrer.infer(ctx({
        complexity_level: 'multi_step',
        has_risk_analysis: true,
        tickers: ['AAPL', 'MSFT'],
        entity_count: 5,
      }));

      // Should fall through to R-C4 (dashboard) since entity_count >= 5
      expect(plan).not.toBeNull();
      expect(plan!.layout).toBe('dashboard');
    });

    it('does NOT match simple complexity level', () => {
      const plan = inferrer.infer(ctx({
        complexity_level: 'simple',
        has_risk_analysis: true,
        tickers: ['AAPL'],
        entity_count: 3,
      }));

      // simple complexity should not trigger R-C5
      expect(plan).toBeNull();
    });
  });

  // ── R-C4: Multi-step dashboard ────────────────────────────────────

  describe('R-C4: Multi-step Dashboard', () => {
    it('matches high-entity multi_step without backtest → dashboard', () => {
      const plan = inferrer.infer(ctx({
        complexity_level: 'multi_step',
        entity_count: 5,
        tickers: ['AAPL', 'MSFT'],
        indicators: ['SMA'],
        has_backtest: false,
        has_risk_analysis: false,
      }));

      expect(plan).not.toBeNull();
      expect(plan!.layout).toBe('dashboard');
      expect(plan!.merge_strategy).toBe('parallel');
      expect(plan!.slots.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ── No match ──────────────────────────────────────────────────────

  describe('No composite match', () => {
    it('returns null for simple single-card queries', () => {
      const plan = inferrer.infer(ctx({
        intent: 'analyze-stock',
        tickers: ['AAPL'],
        entity_count: 1,
      }));

      expect(plan).toBeNull();
    });
  });
});

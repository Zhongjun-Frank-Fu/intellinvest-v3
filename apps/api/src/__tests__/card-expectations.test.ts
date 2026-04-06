import { describe, it, expect } from 'vitest';
import {
  INTENT_CARD_EXPECTATIONS,
  getCardExpectation,
  isValidCardType,
  getExpectedCardTypeHint,
  validateCardData,
} from '../modules/chat/hsm/card-expectations.js';
import { buildFallbackCard } from '../modules/chat/hsm/fallback-card-builder.js';

describe('Card Expectations (P1-1)', () => {
  it('every intent in the evaluator has a card expectation', () => {
    // All known intents from semantic-evaluator.ts
    const knownIntents = [
      'greeting', 'general-help', 'thanks', 'education',
      'analyze-stock', 'market-analysis', 'analyze-news', 'earnings-analysis',
      'momentum-scan', 'sector-analysis', 'risk-analysis', 'portfolio-review',
      'comparison', 'fear-concern', 'generate-tasks', 'generate-strategy',
      'strategy-refine', 'backtest', 'rebalance', 'today-tasks',
      'generate-report', 'report-list', 'compliance-check',
      'chart-candlestick', 'chart-ohlc', 'chart-renko',
      'chart-heikin-ashi', 'chart-footprint', 'chart-kagi',
      'goal-setting', 'goal-progress', 'goal-edit',
      'dividend-analysis', 'etf-analysis', 'allocation-review',
      'watchlist', 'macro-overview',
    ];

    for (const intent of knownIntents) {
      const expectation = getCardExpectation(intent);
      expect(expectation, `Missing card expectation for intent: ${intent}`).not.toBeNull();
    }
  });

  it('query intents require cards (allow_no_card=false)', () => {
    const cardRequiredIntents = [
      'analyze-stock', 'market-analysis', 'risk-analysis',
      'portfolio-review', 'momentum-scan', 'sector-analysis',
    ];
    for (const intent of cardRequiredIntents) {
      const exp = getCardExpectation(intent);
      expect(exp?.allow_no_card, `${intent} should require a card`).toBe(false);
    }
  });

  it('meta intents allow no card', () => {
    for (const intent of ['greeting', 'general-help', 'thanks', 'education']) {
      const exp = getCardExpectation(intent);
      expect(exp?.allow_no_card, `${intent} should allow no card`).toBe(true);
    }
  });

  it('chart intents map to correct chart card types', () => {
    expect(getCardExpectation('chart-candlestick')?.primary).toBe('chart_candlestick');
    expect(getCardExpectation('chart-renko')?.primary).toBe('chart_renko');
    expect(getCardExpectation('chart-heikin-ashi')?.primary).toBe('chart_heikin_ashi');
    expect(getCardExpectation('chart-kagi')?.primary).toBe('chart_kagi');
  });

  it('returns null for unknown intents', () => {
    expect(getCardExpectation('unknown-intent')).toBeNull();
    expect(getCardExpectation(null)).toBeNull();
  });
});

describe('isValidCardType (P1-3)', () => {
  it('validates primary card type', () => {
    expect(isValidCardType('analyze-stock', 'stock_analysis')).toBe(true);
    expect(isValidCardType('risk-analysis', 'risk_analysis')).toBe(true);
  });

  it('validates alternative card types', () => {
    expect(isValidCardType('portfolio-review', 'allocation_review')).toBe(true);
    expect(isValidCardType('comparison', 'comparison_table')).toBe(true);
  });

  it('rejects wrong card types', () => {
    expect(isValidCardType('analyze-stock', 'market_analysis')).toBe(false);
    expect(isValidCardType('risk-analysis', 'stock_analysis')).toBe(false);
  });

  it('allows no card for meta intents', () => {
    expect(isValidCardType('greeting', null)).toBe(true);
    expect(isValidCardType('thanks', null)).toBe(true);
  });

  it('rejects no card for required-card intents', () => {
    expect(isValidCardType('analyze-stock', null)).toBe(false);
    expect(isValidCardType('market-analysis', null)).toBe(false);
  });

  it('allows any card for unknown intents', () => {
    expect(isValidCardType('unknown', 'anything')).toBe(true);
    expect(isValidCardType(null, 'anything')).toBe(true);
  });
});

describe('getExpectedCardTypeHint (P1-2)', () => {
  it('returns primary type for simple intents', () => {
    expect(getExpectedCardTypeHint('analyze-stock')).toBe('stock_analysis');
    expect(getExpectedCardTypeHint('risk-analysis')).toBe('risk_analysis');
  });

  it('includes alternatives in hint string', () => {
    const hint = getExpectedCardTypeHint('portfolio-review');
    expect(hint).toContain('portfolio_review');
    expect(hint).toContain('allocation_review');
  });

  it('returns null for no-card intents', () => {
    expect(getExpectedCardTypeHint('greeting')).toBeNull();
    expect(getExpectedCardTypeHint('thanks')).toBeNull();
  });

  it('returns null for unknown intents', () => {
    expect(getExpectedCardTypeHint(null)).toBeNull();
    expect(getExpectedCardTypeHint('unknown')).toBeNull();
  });
});

describe('validateCardData (P1-3)', () => {
  it('validates card with all required fields present', () => {
    const result = validateCardData('analyze-stock', {
      card_type: 'stock_analysis',
      data: { symbol: 'AAPL', price: 150 },
    });
    expect(result.valid).toBe(true);
    expect(result.missing_fields).toHaveLength(0);
  });

  it('validates card with no required fields', () => {
    const result = validateCardData('market-analysis', {
      card_type: 'market_analysis',
      data: {},
    });
    expect(result.valid).toBe(true);
  });

  it('reports missing required fields', () => {
    const result = validateCardData('chart-candlestick', {
      card_type: 'chart_candlestick',
      data: { period: '3M' }, // missing symbol
    });
    expect(result.valid).toBe(false);
    expect(result.missing_fields).toContain('symbol');
  });

  it('is valid for null card on allow_no_card intents', () => {
    expect(validateCardData('greeting', null).valid).toBe(true);
  });

  it('is invalid for null card on required-card intents', () => {
    expect(validateCardData('analyze-stock', null).valid).toBe(false);
  });
});

describe('FallbackCardBuilder (P1-4)', () => {
  it('builds stock analysis fallback with ticker from enriched context', () => {
    const card = buildFallbackCard('analyze-stock', {
      tickers: ['AAPL'],
      sectors: [],
      style_hints: [],
      risk_preference: null,
      time_horizon: null,
      dialog_act: 'command',
      is_complex: false,
    });

    expect(card).not.toBeNull();
    expect(card!.card_type).toBe('stock_analysis');
    expect(card!.data.symbol).toBe('AAPL');
    expect(card!._fallback).toBe(true);
    expect(card!._data_source).toBe('fallback');
  });

  it('builds market analysis fallback', () => {
    const card = buildFallbackCard('market-analysis', {
      tickers: [],
      sectors: ['technology'],
      style_hints: [],
      risk_preference: null,
      time_horizon: null,
      dialog_act: 'inquiry',
      is_complex: false,
    });

    expect(card).not.toBeNull();
    expect(card!.card_type).toBe('market_analysis');
    expect(card!.data.sectors_of_interest).toEqual(['technology']);
  });

  it('builds risk analysis fallback with tickers', () => {
    const card = buildFallbackCard('risk-analysis', {
      tickers: ['AAPL', 'MSFT'],
      sectors: [],
      style_hints: [],
      risk_preference: 'moderate',
      time_horizon: 'long',
      dialog_act: 'inquiry',
      is_complex: false,
    });

    expect(card).not.toBeNull();
    expect(card!.card_type).toBe('risk_analysis');
    expect(card!.data.symbols).toEqual(['AAPL', 'MSFT']);
  });

  it('builds chart fallback for candlestick', () => {
    const card = buildFallbackCard('chart-candlestick', {
      tickers: ['TSLA'],
      sectors: [],
      style_hints: [],
      risk_preference: null,
      time_horizon: null,
      dialog_act: 'command',
      is_complex: false,
    });

    expect(card).not.toBeNull();
    expect(card!.card_type).toBe('chart_candlestick');
    expect(card!.data.symbol).toBe('TSLA');
  });

  it('returns null for no-card intents', () => {
    expect(buildFallbackCard('greeting', undefined)).toBeNull();
    expect(buildFallbackCard('thanks', undefined)).toBeNull();
    expect(buildFallbackCard('education', undefined)).toBeNull();
  });

  it('returns null for null intent', () => {
    expect(buildFallbackCard(null, undefined)).toBeNull();
  });

  it('uses partial card data when available', () => {
    const card = buildFallbackCard('analyze-stock', {
      tickers: ['NVDA'],
      sectors: [],
      style_hints: [],
      risk_preference: null,
      time_horizon: null,
      dialog_act: 'command',
      is_complex: false,
    }, {
      price: 850,
      change: 12.5,
    });

    expect(card).not.toBeNull();
    expect(card!.data.symbol).toBe('NVDA');
    expect(card!.data.price).toBe(850);
    expect(card!.data.change).toBe(12.5);
  });

  it('builds comparison fallback with multiple tickers', () => {
    const card = buildFallbackCard('comparison', {
      tickers: ['AAPL', 'MSFT'],
      sectors: [],
      style_hints: [],
      risk_preference: null,
      time_horizon: null,
      dialog_act: 'comparison',
      is_complex: true,
    });

    expect(card).not.toBeNull();
    expect(card!.card_type).toBe('comparison_table');
    expect(card!.title).toContain('AAPL');
    expect(card!.title).toContain('MSFT');
  });

  it('includes suggested_actions with retry option', () => {
    const card = buildFallbackCard('market-analysis', undefined);
    expect(card).not.toBeNull();
    expect(card!.suggested_actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Retry', action_type: 'chat_reply' }),
      ]),
    );
  });
});

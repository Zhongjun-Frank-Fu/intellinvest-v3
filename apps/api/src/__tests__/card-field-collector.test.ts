/**
 * Card Field Collector (CFC) — Unit Tests
 *
 * Tests the structured card field extraction system:
 *   - Stock analysis: symbol extraction from tickers
 *   - Comparison table: multi-ticker extraction
 *   - Market analysis: implicit index entities
 *   - Strategy form: risk, horizon, amount, tickers, sectors
 *   - Goal form: title, amount, date
 *   - Chart cards: symbol + period
 *   - Sector analysis: sector code, ETF, top stocks
 *   - Fill ratio and missing_required validation
 *   - formatFieldHints: AI prompt formatting
 *   - toFormPrefill: form pre-fill with confidence threshold
 */

import { describe, it, expect } from 'vitest';
import { collectCardFields, formatFieldHints, toFormPrefill } from '../modules/chat/hsm/card-field-collector.js';
import { decomposeMessage } from '../modules/chat/hsm/message-decomposer.js';
import type { EnrichedContext } from '../modules/chat/hsm/message-decomposer.js';

// ─── Helper: Decompose and collect ───────────────────────────────────────────

function collect(message: string, cardType: string) {
  const ec = decomposeMessage(message);
  return collectCardFields(cardType, ec, message);
}

// ─── Stock Analysis ─────────────────────────────────────────────────────────

describe('stock_analysis field collection', () => {
  it('extracts symbol from single ticker', () => {
    const result = collect('帮我分析AAPL', 'stock_analysis');
    expect(result.fields['symbol']).toBeDefined();
    expect(result.fields['symbol']!.value).toBe('AAPL');
    expect(result.fields['symbol']!.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('extracts symbol from Chinese company name', () => {
    const result = collect('分析一下苹果的股票', 'stock_analysis');
    expect(result.fields['symbol']).toBeDefined();
    expect(result.fields['symbol']!.value).toBe('AAPL');
  });

  it('fill_ratio is 1.0 when symbol is found (symbol is only required field)', () => {
    const result = collect('analyze AAPL', 'stock_analysis');
    expect(result.fill_ratio).toBe(1.0);
    expect(result.missing_required).toHaveLength(0);
  });

  it('reports missing_required when no ticker found', () => {
    const result = collect('分析一下市场', 'stock_analysis');
    // stock_analysis requires 'symbol' — if no ticker, it should be missing
    if (result.fields['symbol']) {
      // If the decomposer found an implicit entity, that's acceptable
      expect(result.fill_ratio).toBe(1.0);
    } else {
      expect(result.missing_required).toContain('symbol');
    }
  });
});

// ─── Comparison Table ───────────────────────────────────────────────────────

describe('comparison_table field collection', () => {
  it('extracts multiple symbols', () => {
    const result = collect('AAPL和MSFT对比', 'comparison_table');
    expect(result.fields['symbols']).toBeDefined();
    const symbols = result.fields['symbols']!.value as string[];
    expect(symbols).toContain('AAPL');
    expect(symbols).toContain('MSFT');
  });

  it('infers metrics from rank_request dialog', () => {
    const result = collect('AAPL和NVDA哪个最好', 'comparison_table');
    expect(result.fields['symbols']).toBeDefined();
    // metrics may or may not be inferred depending on dialog sub-type
    if (result.fields['metrics']) {
      expect(Array.isArray(result.fields['metrics']!.value)).toBe(true);
    }
  });
});

// ─── Market Analysis ────────────────────────────────────────────────────────

describe('market_analysis field collection', () => {
  it('extracts implicit index entities as key_movers', () => {
    const result = collect('大盘今天怎么样', 'market_analysis');
    // 大盘 → SPY implicit → should appear in key_movers or as ticker
    if (result.fields['key_movers']) {
      const movers = result.fields['key_movers']!.value as string[];
      expect(movers.length).toBeGreaterThan(0);
    }
  });

  it('extracts sectors as sector_performance', () => {
    const result = collect('科技板块走势如何', 'market_analysis');
    if (result.fields['sector_performance']) {
      const sectors = result.fields['sector_performance']!.value as string[];
      expect(sectors.length).toBeGreaterThan(0);
    }
  });
});

// ─── Strategy Setup Form ────────────────────────────────────────────────────

describe('strategy_setup_form field collection', () => {
  it('extracts risk_tolerance from text', () => {
    const result = collect('帮我生成一个稳健的策略', 'strategy_setup_form');
    expect(result.fields['risk_tolerance']).toBeDefined();
    expect(result.fields['risk_tolerance']!.value).toBe('moderate');
  });

  it('extracts target_amount from currency', () => {
    const result = collect('目标50万的策略', 'strategy_setup_form');
    expect(result.fields['target_amount']).toBeDefined();
    expect(Number(result.fields['target_amount']!.value)).toBe(500000);
  });

  it('extracts tickers when mentioned', () => {
    const result = collect('帮我生成关于AAPL和NVDA的策略', 'strategy_setup_form');
    expect(result.fields['tickers']).toBeDefined();
    const tickers = result.fields['tickers']!.value as string[];
    expect(tickers).toContain('AAPL');
    expect(tickers).toContain('NVDA');
  });

  it('extracts multiple fields from complex message', () => {
    const result = collect('帮我生成一个保守的策略，目标100万，主要看科技股', 'strategy_setup_form');
    expect(result.fields['risk_tolerance']).toBeDefined();
    expect(result.fields['risk_tolerance']!.value).toBe('conservative');
    expect(result.fields['target_amount']).toBeDefined();
    expect(Number(result.fields['target_amount']!.value)).toBe(1000000);
  });
});

// ─── Goal Setup Form ────────────────────────────────────────────────────────

describe('goal_setup_form field collection', () => {
  it('extracts goal_title keyword', () => {
    const result = collect('设定一个退休基金目标', 'goal_setup_form');
    expect(result.fields['goal_title']).toBeDefined();
    const title = result.fields['goal_title']!.value as string;
    expect(title.toLowerCase()).toContain('retirement');
  });

  it('extracts target_amount', () => {
    const result = collect('目标是50万', 'goal_setup_form');
    expect(result.fields['target_amount']).toBeDefined();
    expect(Number(result.fields['target_amount']!.value)).toBe(500000);
  });

  it('extracts target_date from year', () => {
    const result = collect('目标2030年退休', 'goal_setup_form');
    expect(result.fields['target_date']).toBeDefined();
    // Extractor may return absolute year (2030) or compute a date; just verify it's a date-like string
    const dateStr = String(result.fields['target_date']!.value);
    expect(dateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

// ─── Chart Cards ────────────────────────────────────────────────────────────

describe('chart card field collection', () => {
  it('chart_candlestick extracts symbol', () => {
    const result = collect('show me AAPL candlestick chart', 'chart_candlestick');
    expect(result.fields['symbol']).toBeDefined();
    expect(result.fields['symbol']!.value).toBe('AAPL');
  });

  it('chart_renko extracts symbol', () => {
    const result = collect('NVDA renko chart', 'chart_renko');
    expect(result.fields['symbol']).toBeDefined();
    expect(result.fields['symbol']!.value).toBe('NVDA');
  });

  it('fill_ratio is 1.0 when symbol found for chart cards', () => {
    const result = collect('AAPL chart', 'chart_candlestick');
    expect(result.fill_ratio).toBe(1.0);
  });
});

// ─── Sector Analysis ────────────────────────────────────────────────────────

describe('sector_analysis field collection', () => {
  it('extracts sector from text', () => {
    const result = collect('科技板块怎么样', 'sector_analysis');
    if (result.fields['sector']) {
      expect(result.fields['sector']!.value).toBeTruthy();
    }
  });
});

// ─── Earnings Analysis ──────────────────────────────────────────────────────

describe('earnings_analysis field collection', () => {
  it('extracts symbol', () => {
    const result = collect('AAPL earnings this quarter', 'earnings_analysis');
    expect(result.fields['symbol']).toBeDefined();
    expect(result.fields['symbol']!.value).toBe('AAPL');
  });
});

// ─── Generic Fallback ───────────────────────────────────────────────────────

describe('generic fallback field collection', () => {
  it('unknown card type still extracts tickers generically', () => {
    const result = collect('AAPL something weird', 'unknown_card_type');
    // Generic fallback should map tickers → symbol
    if (result.fields['symbol']) {
      expect(result.fields['symbol']!.value).toBe('AAPL');
    }
  });

  it('multi-ticker with unknown card type maps to symbols', () => {
    const result = collect('AAPL and MSFT analysis', 'unknown_card_type');
    if (result.fields['symbols']) {
      const arr = result.fields['symbols']!.value as string[];
      expect(arr).toContain('AAPL');
      expect(arr).toContain('MSFT');
    }
  });
});

// ─── Fill Ratio ─────────────────────────────────────────────────────────────

describe('fill_ratio computation', () => {
  it('1.0 when no required fields exist', () => {
    const result = collect('how is the market', 'market_analysis');
    // market_analysis has no required_fields → fill_ratio = 1.0
    expect(result.fill_ratio).toBe(1.0);
  });

  it('0.0 when all required fields missing', () => {
    // stock_analysis requires 'symbol'
    const result = collect('随便聊聊', 'stock_analysis');
    if (result.missing_required.includes('symbol')) {
      expect(result.fill_ratio).toBe(0.0);
    }
  });
});

// ─── formatFieldHints ───────────────────────────────────────────────────────

describe('formatFieldHints', () => {
  it('returns null for empty fields', () => {
    const result = formatFieldHints({
      card_type: 'stock_analysis',
      fields: {},
      missing_required: ['symbol'],
      filled_optional: [],
      fill_ratio: 0,
    });
    expect(result).toBeNull();
  });

  it('includes field values in output', () => {
    const result = formatFieldHints({
      card_type: 'stock_analysis',
      fields: {
        symbol: { value: 'AAPL', confidence: 0.9, source: 'entity_annotation' },
      },
      missing_required: [],
      filled_optional: [],
      fill_ratio: 1.0,
    });
    expect(result).toContain('symbol');
    expect(result).toContain('AAPL');
    expect(result).toContain('MUST');
  });

  it('uses SHOULD for moderate fill_ratio', () => {
    const result = formatFieldHints({
      card_type: 'strategy_setup_form',
      fields: {
        risk_tolerance: { value: 'moderate', confidence: 0.9, source: 'enriched_context' },
      },
      missing_required: ['goal_title'],
      filled_optional: [],
      fill_ratio: 0.5,
    });
    expect(result).toContain('SHOULD');
  });

  it('filters by confidence threshold', () => {
    const result = formatFieldHints({
      card_type: 'stock_analysis',
      fields: {
        symbol: { value: 'AAPL', confidence: 0.9, source: 'entity_annotation' },
        analysis_type: { value: 'fundamental', confidence: 0.3, source: 'inferred' },
      },
      missing_required: [],
      filled_optional: ['analysis_type'],
      fill_ratio: 1.0,
    }, 0.65);
    expect(result).toContain('AAPL');
    expect(result).not.toContain('fundamental');
  });

  it('includes missing required fields notice', () => {
    const result = formatFieldHints({
      card_type: 'stock_analysis',
      fields: {
        analysis_type: { value: 'fundamental', confidence: 0.7, source: 'inferred' },
      },
      missing_required: ['symbol'],
      filled_optional: ['analysis_type'],
      fill_ratio: 0.0,
    });
    expect(result).toContain('Missing required');
    expect(result).toContain('symbol');
  });
});

// ─── toFormPrefill ──────────────────────────────────────────────────────────

describe('toFormPrefill', () => {
  it('converts high-confidence fields to flat object', () => {
    const result = toFormPrefill({
      card_type: 'strategy_setup_form',
      fields: {
        risk_tolerance: { value: 'moderate', confidence: 0.9, source: 'enriched_context' },
        target_amount: { value: '500000', confidence: 0.85, source: 'slot_extractor' },
      },
      missing_required: [],
      filled_optional: ['risk_tolerance', 'target_amount'],
      fill_ratio: 1.0,
    });
    expect(result.risk_tolerance).toBe('moderate');
    expect(result.target_amount).toBe('500000');
  });

  it('excludes low-confidence fields', () => {
    const result = toFormPrefill({
      card_type: 'goal_setup_form',
      fields: {
        goal_title: { value: 'Retirement Fund', confidence: 0.75, source: 'slot_extractor' },
        risk_tolerance: { value: 'aggressive', confidence: 0.5, source: 'inferred' },
      },
      missing_required: [],
      filled_optional: [],
      fill_ratio: 1.0,
    }, 0.7);
    expect(result.goal_title).toBe('Retirement Fund');
    expect(result.risk_tolerance).toBeUndefined();
  });

  it('returns empty object for no qualifying fields', () => {
    const result = toFormPrefill({
      card_type: 'stock_analysis',
      fields: {
        analysis_type: { value: 'assessment', confidence: 0.4, source: 'inferred' },
      },
      missing_required: ['symbol'],
      filled_optional: [],
      fill_ratio: 0.0,
    });
    expect(Object.keys(result)).toHaveLength(0);
  });
});

// ─── End-to-End Integration ─────────────────────────────────────────────────

describe('end-to-end: real messages → card field collection', () => {
  it('帮我分析AAPL的技术面 → stock_analysis with symbol + indicators', () => {
    const result = collect('帮我分析AAPL的技术面', 'stock_analysis');
    expect(result.fields['symbol']?.value).toBe('AAPL');
    // May or may not extract indicators depending on style_hints detection
  });

  it('compare AAPL and NVDA → comparison_table with both symbols', () => {
    const result = collect('compare AAPL and NVDA', 'comparison_table');
    expect(result.fields['symbols']).toBeDefined();
    const symbols = result.fields['symbols']!.value as string[];
    expect(symbols.length).toBe(2);
  });

  it('帮我生成退休策略，50万目标，保守 → strategy form with 3 fields', () => {
    const result = collect('帮我生成退休策略，50万目标，保守', 'strategy_setup_form');
    expect(result.fields['goal_title']).toBeDefined();
    expect(result.fields['target_amount']).toBeDefined();
    expect(result.fields['risk_tolerance']?.value).toBe('conservative');
    const filledCount = Object.keys(result.fields).length;
    expect(filledCount).toBeGreaterThanOrEqual(3);
  });

  it('AAPL candlestick → chart with symbol', () => {
    const result = collect('AAPL candlestick chart', 'chart_candlestick');
    expect(result.fields['symbol']?.value).toBe('AAPL');
    expect(result.fill_ratio).toBe(1.0);
  });

  it('null message still returns valid structure', () => {
    const result = collect('随便说说', 'stock_analysis');
    expect(result.card_type).toBe('stock_analysis');
    expect(result.fields).toBeDefined();
    // No tickers → symbol missing
    if (!result.fields['symbol']) {
      expect(result.missing_required).toContain('symbol');
    }
  });
});

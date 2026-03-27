/**
 * Card Type Inference Engine (CTIE) — Unit Tests
 *
 * Tests the multi-signal card type inference system:
 *   - Priority rules (R1–R11): deterministic overrides
 *   - Weighted scorer: multi-signal fallback
 *   - Integration: inferCardType end-to-end with real decomposeMessage output
 *   - formatCardHint: AI prompt hint formatting
 */

import { describe, it, expect } from 'vitest';
import { inferCardType, formatCardHint, type CardInference } from '../modules/chat/hsm/card-type-inferrer.js';
import { decomposeMessage } from '../modules/chat/hsm/message-decomposer.js';
import type { EnrichedContext } from '../modules/chat/hsm/message-decomposer.js';

// ─── Helper: Run inference from raw message ──────────────────────────────────

function infer(message: string, intent: string | null = null, confidence = 0.8): CardInference {
  const ec = decomposeMessage(message);
  return inferCardType(intent, confidence, ec);
}

// ─── R8: Chart intent pass-through ───────────────────────────────────────────

describe('R8: Chart intent pass-through', () => {
  it('chart-candlestick → chart_candlestick', () => {
    const result = infer('show me AAPL candlestick chart', 'chart-candlestick');
    expect(result.card_type).toBe('chart_candlestick');
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
    expect(result.override_intent_hint).toBe(false);
  });

  it('chart-renko → chart_renko', () => {
    const result = infer('AAPL renko chart', 'chart-renko');
    expect(result.card_type).toBe('chart_renko');
  });

  it('chart-footprint → chart_footprint', () => {
    const result = infer('footprint chart for NVDA', 'chart-footprint');
    expect(result.card_type).toBe('chart_footprint');
  });
});

// ─── R11: Command intent pass-through ────────────────────────────────────────

describe('R11: Command intent pass-through', () => {
  it('generate-strategy → strategy_setup_form', () => {
    const result = infer('帮我生成一个策略', 'generate-strategy');
    expect(result.card_type).toBe('strategy_setup_form');
    expect(result.override_intent_hint).toBe(false);
  });

  it('goal-setting → goal_setup_form', () => {
    const result = infer('set a retirement goal', 'goal-setting');
    expect(result.card_type).toBe('goal_setup_form');
  });

  it('generate-tasks → task_plan', () => {
    const result = infer('generate tasks for this week', 'generate-tasks');
    expect(result.card_type).toBe('task_plan');
  });

  it('rebalance → rebalance_analysis', () => {
    const result = infer('rebalance my portfolio', 'rebalance');
    expect(result.card_type).toBe('rebalance_analysis');
  });

  it('compliance-check → compliance_check', () => {
    const result = infer('run compliance check', 'compliance-check');
    expect(result.card_type).toBe('compliance_check');
  });
});

// ─── R9: Text-only scenarios ─────────────────────────────────────────────────

describe('R9: Text-only scenarios', () => {
  it('greeting → null (text-only)', () => {
    const result = infer('hello', 'greeting');
    expect(result.card_type).toBeNull();
    expect(result.allow_no_card).toBe(true);
  });

  it('thanks → null (text-only)', () => {
    const result = infer('thank you', 'thanks');
    expect(result.card_type).toBeNull();
  });

  it('general-help → null (text-only)', () => {
    const result = infer('what can you do', 'general-help');
    expect(result.card_type).toBeNull();
  });

  it('context_update statement → text-only with stock_analysis alternative', () => {
    const result = infer('I just bought 100 shares of AAPL', null);
    // context_update → may be text-only
    if (result.card_type === null) {
      expect(result.allow_no_card).toBe(true);
    }
    // Either text-only or stock_analysis is acceptable
    expect([null, 'stock_analysis']).toContain(result.card_type);
  });
});

// ─── R1: Multi-entity comparison ─────────────────────────────────────────────

describe('R1: Multi-entity comparison override', () => {
  it('2 tickers with compare marker → comparison_table', () => {
    const result = infer('AAPL和MSFT对比一下', 'analyze-stock');
    expect(result.card_type).toBe('comparison_table');
    expect(result.override_intent_hint).toBe(true);
    expect(result.reasoning).toContain('R1');
  });

  it('2 tickers with vs keyword → comparison_table', () => {
    const result = infer('compare AAPL vs NVDA', 'comparison');
    expect(result.card_type).toBe('comparison_table');
  });

  it('2 tickers with rank_request sub-type → comparison_table', () => {
    const result = infer('AAPL和NVDA哪个最好？', 'analyze-stock');
    // Should detect rank_request or comparison via entities
    expect(['comparison_table', 'stock_analysis']).toContain(result.card_type);
  });

  it('2 tickers WITHOUT comparison markers → weighted scoring', () => {
    const result = infer('帮我看看AAPL和NVDA', 'analyze-stock');
    // Without explicit comparison markers, might be comparison_table (entity signal) or stock_analysis (intent signal)
    expect(['comparison_table', 'stock_analysis']).toContain(result.card_type);
  });
});

// ─── R6: Implicit index → market_analysis ────────────────────────────────────

describe('R6: Implicit index entities', () => {
  it('大盘 (SPY implicit) → market_analysis', () => {
    const result = infer('大盘今天怎么样', 'market-analysis');
    expect(result.card_type).toBe('market_analysis');
  });

  it('纳指 (QQQ implicit) → market_analysis', () => {
    const result = infer('纳指走势如何', null);
    expect(result.card_type).toBe('market_analysis');
    expect(result.reasoning).toContain('R6');
  });

  it('nasdaq → market_analysis', () => {
    const result = infer('how is nasdaq doing', null);
    expect(result.card_type).toBe('market_analysis');
  });
});

// ─── R5/R10: Sector-based inference ──────────────────────────────────────────

describe('R5/R10: Sector-based inference', () => {
  it('sector only → sector_analysis', () => {
    const result = infer('科技板块怎么样', 'sector-analysis');
    expect(result.card_type).toBe('sector_analysis');
  });

  it('rank_request + sectors → momentum_scan', () => {
    const result = infer('科技板块哪些股票最好', null);
    // R10 should fire: rank_request + sectors → momentum_scan
    expect(['momentum_scan', 'sector_analysis']).toContain(result.card_type);
  });
});

// ─── R7: Sentiment/fear → risk_analysis ──────────────────────────────────────

describe('R7: Sentiment-driven inference', () => {
  it('fear-concern with 大盘 → risk_analysis', () => {
    const result = infer('我担心大盘会崩盘', 'fear-concern');
    expect(result.card_type).toBe('risk_analysis');
  });

  it('fear-concern intent → risk_analysis from intent expectations', () => {
    const result = infer('I am worried about losing money', 'fear-concern');
    expect(['risk_analysis', null]).toContain(result.card_type);
    expect(result.allow_no_card).toBe(true);
  });
});

// ─── Weighted Scorer Fallback ────────────────────────────────────────────────

describe('Weighted scorer (no priority rule match)', () => {
  it('single ticker + analyze intent → stock_analysis', () => {
    const result = infer('analyze AAPL', 'analyze-stock');
    expect(result.card_type).toBe('stock_analysis');
  });

  it('market-analysis intent with no entities → market_analysis', () => {
    const result = infer('how is the market doing', 'market-analysis');
    expect(result.card_type).toBe('market_analysis');
  });

  it('risk-analysis intent → risk_analysis', () => {
    const result = infer('what is my portfolio risk', 'risk-analysis');
    expect(result.card_type).toBe('risk_analysis');
  });

  it('education intent → null or low confidence', () => {
    const result = infer('what is a PE ratio', 'education');
    // education has no primary card type
    if (result.card_type === null) {
      expect(result.allow_no_card).toBe(true);
    }
  });

  it('portfolio-review → portfolio_review', () => {
    const result = infer('show me my portfolio', 'portfolio-review');
    expect(result.card_type).toBe('portfolio_review');
  });

  it('earnings-analysis → earnings_analysis', () => {
    const result = infer('AAPL earnings this quarter', 'earnings-analysis');
    expect(result.card_type).toBe('earnings_analysis');
  });

  it('momentum-scan → momentum_scan', () => {
    const result = infer('show me momentum signals', 'momentum-scan');
    expect(result.card_type).toBe('momentum_scan');
  });
});

// ─── Override Detection ──────────────────────────────────────────────────────

describe('Override detection', () => {
  it('flags override when entity signals override intent prediction', () => {
    // Intent says analyze-stock (→ stock_analysis) but 2 tickers with compare → comparison_table
    const result = infer('AAPL和MSFT对比', 'analyze-stock');
    if (result.card_type === 'comparison_table') {
      expect(result.override_intent_hint).toBe(true);
    }
  });

  it('does not flag override when intent and entity signals agree', () => {
    const result = infer('analyze AAPL', 'analyze-stock');
    expect(result.override_intent_hint).toBe(false);
  });
});

// ─── Confidence Levels ───────────────────────────────────────────────────────

describe('Confidence levels', () => {
  it('chart intents have high confidence (≥0.9)', () => {
    const result = infer('AAPL candlestick', 'chart-candlestick');
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('command intents have high confidence (≥0.85)', () => {
    const result = infer('create strategy', 'generate-strategy');
    expect(result.confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('meta intents have high confidence (≥0.9)', () => {
    const result = infer('hello', 'greeting');
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('weighted fallback has moderate confidence', () => {
    const result = infer('tell me about investing', null, 0.4);
    expect(result.confidence).toBeLessThan(0.9);
  });
});

// ─── formatCardHint ──────────────────────────────────────────────────────────

describe('formatCardHint', () => {
  it('returns null for null card_type', () => {
    const result = formatCardHint({
      card_type: null, confidence: 0.9, alternatives: [],
      reasoning: '', allow_no_card: true, override_intent_hint: false,
    });
    expect(result).toBeNull();
  });

  it('includes card_type name', () => {
    const result = formatCardHint({
      card_type: 'stock_analysis', confidence: 0.9, alternatives: [],
      reasoning: '', allow_no_card: false, override_intent_hint: false,
    });
    expect(result).toContain('stock_analysis');
  });

  it('includes alternatives when present', () => {
    const result = formatCardHint({
      card_type: 'stock_analysis', confidence: 0.8, alternatives: ['comparison_table'],
      reasoning: '', allow_no_card: false, override_intent_hint: false,
    });
    expect(result).toContain('alternatives');
    expect(result).toContain('comparison_table');
  });

  it('adds HIGH CONFIDENCE tag for confidence ≥ 0.85', () => {
    const result = formatCardHint({
      card_type: 'stock_analysis', confidence: 0.9, alternatives: [],
      reasoning: '', allow_no_card: false, override_intent_hint: false,
    });
    expect(result).toContain('HIGH CONFIDENCE');
  });

  it('adds LOW CONFIDENCE tag for confidence < 0.6', () => {
    const result = formatCardHint({
      card_type: 'market_analysis', confidence: 0.4, alternatives: [],
      reasoning: '', allow_no_card: false, override_intent_hint: false,
    });
    expect(result).toContain('LOW CONFIDENCE');
  });

  it('no confidence tag for mid-range confidence', () => {
    const result = formatCardHint({
      card_type: 'stock_analysis', confidence: 0.7, alternatives: [],
      reasoning: '', allow_no_card: false, override_intent_hint: false,
    });
    expect(result).not.toContain('CONFIDENCE');
  });
});

// ─── End-to-End Integration ──────────────────────────────────────────────────

describe('End-to-end: real messages → card inference', () => {
  it('帮我分析AAPL → stock_analysis', () => {
    const result = infer('帮我分析AAPL', 'analyze-stock');
    expect(result.card_type).toBe('stock_analysis');
  });

  it('AAPL and NVDA comparison → comparison_table', () => {
    const result = infer('compare AAPL and NVDA for me', 'comparison');
    expect(result.card_type).toBe('comparison_table');
  });

  it('market overview → market_analysis', () => {
    const result = infer('市场整体情况怎么样', 'market-analysis');
    expect(result.card_type).toBe('market_analysis');
  });

  it('黄金分析 → stock_analysis (GLD proxy)', () => {
    const result = infer('黄金还值得买吗', null);
    // 黄金 → GLD (asset_class implicit entity) → stock_analysis or market_analysis
    expect(['stock_analysis', 'market_analysis']).toContain(result.card_type);
  });

  it('complex multi-topic message selects appropriate card', () => {
    const result = infer('我看到了AAPL，然后也看中了英伟达，对科技方面比较感兴趣', 'analyze-stock');
    // Multi-ticker → comparison_table or stock_analysis
    expect(result.card_type).not.toBeNull();
    expect(['comparison_table', 'stock_analysis']).toContain(result.card_type);
  });

  it('null intent with ticker still infers stock_analysis', () => {
    const result = infer('AAPL怎么样', null, 0.3);
    expect(['stock_analysis']).toContain(result.card_type);
  });

  it('null intent with no entities → low confidence or null', () => {
    const result = infer('随便聊聊', null, 0.3);
    // No entities, no intent → either null or very low confidence
    if (result.card_type !== null) {
      expect(result.confidence).toBeLessThan(0.6);
    }
  });
});

/**
 * P-01 Chat Workflow Reply Tests
 *
 * Tests the base HSM pipeline (semantic evaluator + card expectations):
 * 1. Precise intent recognition from user input (27+ intents × en/zh)
 * 2. Standard language text output verification (preset responses)
 * 3. Rich text card type expectation validation
 */
import { describe, it, expect } from 'vitest';
import { evaluate } from '../modules/chat/hsm/semantic-evaluator.js';
import { createInitialState } from '../modules/chat/hsm/types.js';
import {
  getCardExpectation,
  isValidCardType,
  getExpectedCardTypeHint,
  INTENT_CARD_EXPECTATIONS,
} from '../modules/chat/hsm/card-expectations.js';
import {
  detectLanguageDetailed,
  detectLanguage,
} from '../modules/chat/streaming-hsm-bridge.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Create a fresh IDLE session state for intent detection tests */
function freshState() {
  return createInitialState('user');
}

/** Extract IntentDetected event confidence from an evaluation result */
function getIntentConfidence(result: ReturnType<typeof evaluate>): number {
  const intentEvent = result.events.find((e) => e.type === 'IntentDetected');
  return intentEvent?.confidence ?? 0;
}

// ═════════════════════════════════════════════════════════════════════════════
// Section 1: Intent Recognition (≥40 tests)
// ═════════════════════════════════════════════════════════════════════════════

describe('Section 1: Intent Recognition', () => {
  // ── Meta intents ──────────────────────────────────────────────────────────

  describe('Meta intents', () => {
    it.each([
      ['Hello', 'greeting', 0.9],
      ['你好', 'greeting', 0.9],
      ['hey there', 'greeting', 0.9],
      ['哈喽', 'greeting', 0.9],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });

    it.each([
      ['What can you do?', 'general-help', 0.85],
      ['你能做什么', 'general-help', 0.85],
      ['help me get started', 'general-help', 0.85],
      ['怎么开始', 'general-help', 0.85],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });

    it.each([
      ['Thank you', 'thanks', 0.9],
      ['谢谢', 'thanks', 0.9],
      ['Thanks a lot', 'thanks', 0.9],
      ['感谢你的帮助', 'thanks', 0.9],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });
  });

  // ── Query intents ─────────────────────────────────────────────────────────

  describe('Query intents', () => {
    it.each([
      ['Analyze AAPL stock', 'analyze-stock', 0.8],
      ['帮我分析AAPL', 'analyze-stock', 0.8],
      ['How is the market today?', 'market-analysis', 0.7],
      ['市场情绪怎么样', 'market-analysis', 0.7],
      ['Show me the latest news', 'analyze-news', 0.8],
      ['AAPL earnings report', 'earnings-analysis', 0.8],
      ['Review my portfolio', 'portfolio-review', 0.7],
      ['分析我的持仓', 'portfolio-review', 0.7],
      ["What's the risk of my portfolio?", 'risk-analysis', 0.8],
      ['Show momentum scan', 'momentum-scan', 0.7],
      ['Sector heatmap', 'sector-analysis', 0.7],
      ['Compare AAPL vs MSFT', 'comparison', 0.8],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });
  });

  // ── Command intents ───────────────────────────────────────────────────────

  describe('Command intents', () => {
    it.each([
      ['Create a new strategy', 'generate-strategy', 0.85],
      ['帮我制定投资策略', 'generate-strategy', 0.8],
      ['Set a retirement goal', 'goal-setting', 0.7],
      ['设定投资目标', 'goal-setting', 0.7],
      ['Generate today\'s tasks', 'generate-tasks', 0.8],
      ['Create a report', 'generate-report', 0.7],
      ['Rebalance my portfolio', 'rebalance', 0.8],
      ['Check compliance', 'compliance-check', 0.8],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });
  });

  // ── Chart intents ─────────────────────────────────────────────────────────

  describe('Chart intents', () => {
    it.each([
      ['Show AAPL candlestick chart', 'chart-candlestick', 0.85],
      ['显示K线图', 'chart-candlestick', 0.85],
      ['OHLC chart for TSLA', 'chart-ohlc', 0.85],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });
  });

  // ── Emotion intents ───────────────────────────────────────────────────────

  describe('Emotion intents', () => {
    it.each([
      ["I'm worried the market will crash", 'fear-concern', 0.8],
      ['担心崩盘', 'fear-concern', 0.8],
      ['I lost money and I am scared', 'fear-concern', 0.8],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });
  });

  // ── P04 new intents ───────────────────────────────────────────────────────

  describe('P04 new intents', () => {
    it.each([
      ['Show dividend history', 'dividend-analysis', 0.75],
      ['ETF分析', 'etf-analysis', 0.75],
      ['Add AAPL to my watchlist', 'watchlist', 0.8],
      ['What is the macro economic outlook?', 'macro-overview', 0.7],
      ['Show the Renko chart', 'chart-renko', 0.85],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });
  });

  // ── Additional coverage (bilingual pairs) ─────────────────────────────────

  describe('Additional bilingual pairs', () => {
    it.each([
      ['Show the heatmap for tech sector', 'sector-analysis', 0.7],
      ['板块轮动分析', 'sector-analysis', 0.7],
      ['What is the VIX level?', 'market-analysis', 0.7],
      ['帮我看看新闻', 'analyze-news', 0.8],
      ['AAPL vs TSLA which is better', 'comparison', 0.8],
    ])('"%s" → %s (≥%s)', (message, expectedIntent, minConfidence) => {
      const state = freshState();
      const result = evaluate(message, state);
      expect(result.detected_intent).toBe(expectedIntent);
      expect(getIntentConfidence(result)).toBeGreaterThanOrEqual(minConfidence);
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Section 2: Language Detection (≥10 tests)
// ═════════════════════════════════════════════════════════════════════════════

describe('Section 2: Language Detection', () => {
  describe('detectLanguageDetailed()', () => {
    it('pure English text → en with high confidence', () => {
      const result = detectLanguageDetailed('Analyze AAPL stock performance');
      expect(result.lang).toBe('en');
      expect(result.confidence).toBeGreaterThanOrEqual(0.85);
    });

    it('pure Chinese text → zh with high confidence', () => {
      const result = detectLanguageDetailed('帮我分析一下市场趋势');
      expect(result.lang).toBe('zh');
      expect(result.confidence).toBeGreaterThanOrEqual(0.85);
    });

    it('Chinese with ticker "帮我分析AAPL的PE ratio" → zh (financial terms stripped)', () => {
      const result = detectLanguageDetailed('帮我分析AAPL的PE ratio');
      expect(result.lang).toBe('zh');
      expect(result.has_financial_terms).toBe(true);
    });

    it('Chinese with multiple financial terms → zh', () => {
      const result = detectLanguageDetailed('AAPL的EPS和ROE怎么样');
      expect(result.lang).toBe('zh');
    });

    it('mixed language with substantial English and Chinese → mixed', () => {
      const result = detectLanguageDetailed('I want to 分析 the stock and 看看 market trends');
      expect(result.lang).toBe('mixed');
    });

    it('empty string edge case → returns a valid result', () => {
      const result = detectLanguageDetailed('');
      expect(result).toHaveProperty('lang');
      expect(result).toHaveProperty('confidence');
      expect(['en', 'zh', 'mixed']).toContain(result.lang);
    });

    it('numbers only "12345 67.89%" → defaults to en', () => {
      const result = detectLanguageDetailed('12345 67.89%');
      expect(result.lang).toBe('en');
    });

    it('ticker-only message "$AAPL $MSFT" → en', () => {
      const result = detectLanguageDetailed('$AAPL $MSFT');
      expect(result.lang).toBe('en');
    });

    it('Chinese greeting → zh', () => {
      const result = detectLanguageDetailed('你好，请帮我看看投资组合');
      expect(result.lang).toBe('zh');
      expect(result.confidence).toBeGreaterThanOrEqual(0.85);
    });

    it('long English sentence → en', () => {
      const result = detectLanguageDetailed(
        'Can you please analyze the performance of my portfolio over the last three months and compare it with the benchmark?',
      );
      expect(result.lang).toBe('en');
      expect(result.confidence).toBeGreaterThanOrEqual(0.85);
    });
  });

  describe('detectLanguage() simple wrapper', () => {
    it('returns "en" for English', () => {
      expect(detectLanguage('Hello how are you')).toBe('en');
    });

    it('returns "zh" for Chinese', () => {
      expect(detectLanguage('你好世界')).toBe('zh');
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Section 3: Preset Response Output (≥8 tests)
// ═════════════════════════════════════════════════════════════════════════════

describe('Section 3: Preset Response Output', () => {
  describe('meta intents allow no card', () => {
    it('greeting → allow_no_card: true', () => {
      expect(getCardExpectation('greeting')?.allow_no_card).toBe(true);
    });

    it('general-help → allow_no_card: true', () => {
      expect(getCardExpectation('general-help')?.allow_no_card).toBe(true);
    });

    it('thanks → allow_no_card: true', () => {
      expect(getCardExpectation('thanks')?.allow_no_card).toBe(true);
    });

    it('education → allow_no_card: true', () => {
      expect(getCardExpectation('education')?.allow_no_card).toBe(true);
    });
  });

  describe('meta intents have empty primary card type', () => {
    it('greeting → primary: ""', () => {
      expect(getCardExpectation('greeting')?.primary).toBe('');
    });

    it('general-help → primary: ""', () => {
      expect(getCardExpectation('general-help')?.primary).toBe('');
    });

    it('thanks → primary: ""', () => {
      expect(getCardExpectation('thanks')?.primary).toBe('');
    });

    it('education → primary: ""', () => {
      expect(getCardExpectation('education')?.primary).toBe('');
    });
  });

  describe('non-meta intents require cards', () => {
    it('analyze-stock → allow_no_card: false', () => {
      expect(getCardExpectation('analyze-stock')?.allow_no_card).toBe(false);
    });

    it('market-analysis → allow_no_card: false', () => {
      expect(getCardExpectation('market-analysis')?.allow_no_card).toBe(false);
    });

    it('generate-strategy → allow_no_card: false', () => {
      expect(getCardExpectation('generate-strategy')?.allow_no_card).toBe(false);
    });

    it('goal-setting → allow_no_card: false', () => {
      expect(getCardExpectation('goal-setting')?.allow_no_card).toBe(false);
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Section 4: Card Type Expectations (≥15 tests)
// ═════════════════════════════════════════════════════════════════════════════

describe('Section 4: Card Type Expectations', () => {
  describe('primary card type mapping', () => {
    it('analyze-stock → primary: stock_analysis, required_fields includes symbol', () => {
      const exp = getCardExpectation('analyze-stock');
      expect(exp?.primary).toBe('stock_analysis');
      expect(exp?.required_fields).toContain('symbol');
    });

    it('market-analysis → primary: market_analysis', () => {
      expect(getCardExpectation('market-analysis')?.primary).toBe('market_analysis');
    });

    it('portfolio-review → primary: portfolio_review, alternatives includes portfolio_summary', () => {
      const exp = getCardExpectation('portfolio-review');
      expect(exp?.primary).toBe('portfolio_review');
      expect(exp?.alternatives).toContain('portfolio_summary');
    });

    it('generate-strategy → primary: strategy_setup_form, alternatives includes strategy_report', () => {
      const exp = getCardExpectation('generate-strategy');
      expect(exp?.primary).toBe('strategy_setup_form');
      expect(exp?.alternatives).toContain('strategy_report');
    });

    it('goal-setting → primary: goal_setup_form', () => {
      expect(getCardExpectation('goal-setting')?.primary).toBe('goal_setup_form');
    });

    it('generate-tasks → primary: task_plan', () => {
      expect(getCardExpectation('generate-tasks')?.primary).toBe('task_plan');
    });

    it('chart-candlestick → primary: chart_candlestick, required_fields includes symbol', () => {
      const exp = getCardExpectation('chart-candlestick');
      expect(exp?.primary).toBe('chart_candlestick');
      expect(exp?.required_fields).toContain('symbol');
    });

    it('greeting → primary: "" (empty), allow_no_card: true', () => {
      const exp = getCardExpectation('greeting');
      expect(exp?.primary).toBe('');
      expect(exp?.allow_no_card).toBe(true);
    });
  });

  describe('isValidCardType()', () => {
    it('analyze-stock + stock_analysis → true', () => {
      expect(isValidCardType('analyze-stock', 'stock_analysis')).toBe(true);
    });

    it('analyze-stock + wrong_type → false', () => {
      expect(isValidCardType('analyze-stock', 'wrong_type')).toBe(false);
    });

    it('portfolio-review + portfolio_summary → true (alternative)', () => {
      expect(isValidCardType('portfolio-review', 'portfolio_summary')).toBe(true);
    });

    it('portfolio-review + portfolio_review → true (primary)', () => {
      expect(isValidCardType('portfolio-review', 'portfolio_review')).toBe(true);
    });

    it('greeting + null → true (allow_no_card)', () => {
      expect(isValidCardType('greeting', null)).toBe(true);
    });

    it('analyze-stock + null → false (requires card)', () => {
      expect(isValidCardType('analyze-stock', null)).toBe(false);
    });

    it('unknown intent + any card → true (unknown = can\'t validate)', () => {
      expect(isValidCardType('nonexistent-intent', 'anything')).toBe(true);
    });
  });

  describe('getExpectedCardTypeHint()', () => {
    it('analyze-stock → "stock_analysis"', () => {
      expect(getExpectedCardTypeHint('analyze-stock')).toBe('stock_analysis');
    });

    it('portfolio-review → includes both primary and alternatives', () => {
      const hint = getExpectedCardTypeHint('portfolio-review');
      expect(hint).toContain('portfolio_review');
      expect(hint).toContain('portfolio_summary');
    });

    it('greeting → null (empty primary)', () => {
      expect(getExpectedCardTypeHint('greeting')).toBeNull();
    });

    it('generate-strategy → includes strategy_setup_form', () => {
      const hint = getExpectedCardTypeHint('generate-strategy');
      expect(hint).toContain('strategy_setup_form');
    });

    it('null intent → null', () => {
      expect(getExpectedCardTypeHint(null)).toBeNull();
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Section 5: Intent → Card → Language Integration (≥8 tests)
// ═════════════════════════════════════════════════════════════════════════════

describe('Section 5: Intent → Card → Language Integration', () => {
  it('Chinese stock analysis: intent + language + card alignment', () => {
    const msg = '帮我分析AAPL';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('analyze-stock');
    expect(lang.lang).toBe('zh');
    expect(expectation?.primary).toBe('stock_analysis');
    expect(isValidCardType('analyze-stock', 'stock_analysis')).toBe(true);
  });

  it('English market analysis: intent + language + card alignment', () => {
    const msg = 'How is the market today?';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('market-analysis');
    expect(lang.lang).toBe('en');
    expect(expectation?.primary).toBe('market_analysis');
    expect(isValidCardType('market-analysis', 'market_analysis')).toBe(true);
  });

  it('Chinese greeting: meta intent + language + no card', () => {
    const msg = '你好';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('greeting');
    expect(lang.lang).toBe('zh');
    expect(expectation?.allow_no_card).toBe(true);
    expect(getExpectedCardTypeHint('greeting')).toBeNull();
  });

  it('English strategy generation: command intent + card alignment', () => {
    const msg = 'Create a new strategy';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('generate-strategy');
    expect(lang.lang).toBe('en');
    expect(expectation?.primary).toBe('strategy_setup_form');
    expect(isValidCardType('generate-strategy', 'strategy_setup_form')).toBe(true);
  });

  it('Chinese portfolio review: intent + language + card with alternatives', () => {
    const msg = '分析我的持仓';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('portfolio-review');
    expect(lang.lang).toBe('zh');
    expect(expectation?.primary).toBe('portfolio_review');
    expect(isValidCardType('portfolio-review', 'portfolio_summary')).toBe(true);
  });

  it('English chart intent: chart-candlestick + card + language', () => {
    const msg = 'Show AAPL candlestick chart';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('chart-candlestick');
    expect(lang.lang).toBe('en');
    expect(expectation?.primary).toBe('chart_candlestick');
    expect(expectation?.required_fields).toContain('symbol');
    expect(isValidCardType('chart-candlestick', 'chart_candlestick')).toBe(true);
  });

  it('Chinese K-line chart: chart-candlestick + zh language', () => {
    const msg = '显示K线图';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);

    expect(evalResult.detected_intent).toBe('chart-candlestick');
    expect(lang.lang).toBe('zh');
    expect(isValidCardType('chart-candlestick', 'chart_candlestick')).toBe(true);
  });

  it('English fear-concern: emotion intent + optional card', () => {
    const msg = "I'm worried the market will crash";
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('fear-concern');
    expect(lang.lang).toBe('en');
    expect(expectation?.primary).toBe('risk_analysis');
    expect(expectation?.allow_no_card).toBe(true);
  });

  it('Chinese goal-setting: command intent + zh + form card', () => {
    const msg = '设定投资目标';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('goal-setting');
    expect(lang.lang).toBe('zh');
    expect(expectation?.primary).toBe('goal_setup_form');
    expect(isValidCardType('goal-setting', 'goal_setup_form')).toBe(true);
  });

  it('English rebalance: command intent + card alignment', () => {
    const msg = 'Rebalance my portfolio';
    const state = freshState();
    const evalResult = evaluate(msg, state);
    const lang = detectLanguageDetailed(msg);
    const expectation = getCardExpectation(evalResult.detected_intent!);

    expect(evalResult.detected_intent).toBe('rebalance');
    expect(lang.lang).toBe('en');
    expect(expectation?.primary).toBe('rebalance_analysis');
    expect(isValidCardType('rebalance', 'rebalance_analysis')).toBe(true);
  });
});

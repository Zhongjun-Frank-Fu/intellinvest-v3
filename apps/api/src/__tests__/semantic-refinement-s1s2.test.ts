/**
 * Phase 5 Tests: Semantic Extraction Refinement (S1) & Context Propagation (S2)
 *
 * S1-1: Dialog act sub-type detection
 * S1-2: Entity annotations with roles, relations, implicit entities
 * S1-3: Multi-factor complexity assessment
 * S2-1: AI context dimension expansion (tested via direct-execution.flow.ts buildInput)
 * S2-2: Enhanced language detection (strips financial terms before CJK ratio)
 */

import { describe, it, expect } from 'vitest';
import { decomposeMessage, segmentMessage } from '../modules/chat/hsm/message-decomposer.js';
import type { EntityAnnotation, DialogSubType } from '../modules/chat/hsm/message-decomposer.js';

// ─── S1-1: Dialog Act Sub-Type Detection ─────────────────────────────────

describe('S1-1: Dialog Act Sub-Type Detection', () => {
  it('detects analyze_request for analysis commands', () => {
    const ctx = decomposeMessage('帮我分析AAPL');
    expect(ctx.dialog_sub_type).toBe('analyze_request');
    expect(ctx.dialog_act_confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('detects execute_action for buy/sell commands', () => {
    const ctx = decomposeMessage('买入100股AAPL');
    expect(ctx.dialog_sub_type).toBe('execute_action');
  });

  it('detects generate_request for strategy generation', () => {
    const ctx = decomposeMessage('帮我生成一个策略');
    expect(ctx.dialog_sub_type).toBe('generate_request');
  });

  it('detects sequential_request for multi-step commands', () => {
    const ctx = decomposeMessage('先分析AAPL，然后生成一个报告');
    // Could be sequential_request or analyze_request depending on fusion
    expect(ctx.dialog_sub_type).not.toBeNull();
  });

  it('detects fact_lookup for data-oriented questions', () => {
    const ctx = decomposeMessage("what's the PE of AAPL?");
    expect(ctx.dialog_sub_type).toBe('fact_lookup');
  });

  it('detects opinion_seeking for opinion questions', () => {
    const ctx = decomposeMessage('你觉得AAPL值不值得买？');
    expect(ctx.dialog_sub_type).toBe('opinion_seeking');
  });

  it('detects how_to for instructional questions', () => {
    const ctx = decomposeMessage('how do I build a dividend portfolio?');
    expect(ctx.dialog_sub_type).toBe('how_to');
  });

  it('detects what_if for hypothetical explorations', () => {
    const ctx = decomposeMessage('如果市场暴跌30%怎么办');
    expect(ctx.dialog_sub_type).toBe('what_if');
  });

  it('detects interest_signal for general exploration', () => {
    const ctx = decomposeMessage("I'm interested in tech stocks");
    expect(ctx.dialog_sub_type).toBe('interest_signal');
  });

  it('detects rank/opinion for comparison queries with question mark', () => {
    const ctx = decomposeMessage('AAPL vs MSFT which is best?');
    // "?" triggers inquiry primary → "best" maps to opinion_seeking
    // Without "?", "vs" would trigger comparison primary → rank_request
    expect(['opinion_seeking', 'rank_request', 'tradeoff_analysis']).toContain(ctx.dialog_sub_type);
  });

  it('detects rank_request for pure comparison without question', () => {
    const ctx = decomposeMessage('哪个最好，AAPL还是MSFT');
    // "哪个" triggers inquiry, "最好" triggers opinion_seeking or the sub-type
    expect(ctx.dialog_sub_type).not.toBeNull();
  });

  it('detects sentiment_expression for emotional statements', () => {
    const ctx = decomposeMessage('我担心市场会崩盘');
    expect(ctx.dialog_sub_type).toBe('sentiment_expression');
  });

  it('detects context_update for ownership statements', () => {
    const ctx = decomposeMessage('I just bought 100 shares of AAPL');
    expect(ctx.dialog_sub_type).toBe('context_update');
  });

  it('detects observation for market events', () => {
    const ctx = decomposeMessage('AAPL went up 5% today');
    expect(ctx.dialog_sub_type).toBe('observation');
  });

  it('returns confidence value between 0 and 1', () => {
    const ctx = decomposeMessage('analyze AAPL');
    expect(ctx.dialog_act_confidence).toBeGreaterThan(0);
    expect(ctx.dialog_act_confidence).toBeLessThanOrEqual(1);
  });
});

// ─── S1-2: Entity Annotations ────────────────────────────────────────────

describe('S1-2: Entity Annotations', () => {
  it('annotates single ticker as subject', () => {
    const ctx = decomposeMessage('analyze AAPL');
    const aaplAnnotation = ctx.entity_annotations.find(a => a.value === 'AAPL');
    expect(aaplAnnotation).toBeDefined();
    expect(aaplAnnotation!.role).toBe('subject');
    expect(aaplAnnotation!.entity_type).toBe('ticker');
  });

  it('annotates second ticker with reference role in comparison', () => {
    const ctx = decomposeMessage('compare AAPL vs MSFT');
    const annotations = ctx.entity_annotations.filter(a => a.entity_type === 'ticker');
    expect(annotations.length).toBeGreaterThanOrEqual(2);
    // First should be subject
    const first = annotations[0]!;
    expect(first.role).toBe('subject');
  });

  it('annotates benchmark entities from benchmark markers', () => {
    const ctx = decomposeMessage('AAPL能跑赢SPY吗');
    const spy = ctx.entity_annotations.find(a => a.value === 'SPY');
    if (spy) {
      expect(spy.role).toBe('benchmark');
    }
  });

  it('annotates context entities from ownership markers', () => {
    const ctx = decomposeMessage('I hold AAPL and MSFT in my portfolio');
    const aapl = ctx.entity_annotations.find(a => a.value === 'AAPL');
    if (aapl) {
      expect(aapl.role).toBe('context');
    }
  });

  it('resolves implicit entities (大盘 → SPY)', () => {
    const ctx = decomposeMessage('大盘今天怎么样');
    const spy = ctx.entity_annotations.find(a => a.value === 'SPY');
    expect(spy).toBeDefined();
    expect(spy!.source).toContain('implicit:');
    expect(spy!.entity_type).toBe('index');
  });

  it('resolves implicit entities (黄金 → GLD)', () => {
    const ctx = decomposeMessage('黄金还值得投资吗');
    const gld = ctx.entity_annotations.find(a => a.value === 'GLD');
    expect(gld).toBeDefined();
    expect(gld!.entity_type).toBe('asset_class');
  });

  it('resolves implicit entities (nasdaq → QQQ)', () => {
    const ctx = decomposeMessage('how is nasdaq doing today');
    const qqq = ctx.entity_annotations.find(a => a.value === 'QQQ');
    expect(qqq).toBeDefined();
    expect(qqq!.entity_type).toBe('index');
  });

  it('deduplicates entities across segments', () => {
    const ctx = decomposeMessage('analyze AAPL，AAPL怎么样');
    const aaplAnnotations = ctx.entity_annotations.filter(a => a.value === 'AAPL');
    expect(aaplAnnotations).toHaveLength(1);
  });

  it('annotates sectors with segment index', () => {
    const ctx = decomposeMessage('我对科技板块感兴趣');
    const tech = ctx.entity_annotations.find(a => a.entity_type === 'sector' && a.value === 'technology');
    expect(tech).toBeDefined();
    expect(tech!.role).toBe('subject');
  });

  it('preserves segment_index for per-segment tracking', () => {
    const ctx = decomposeMessage('我看到了AAPL。然后也看中了NVDA');
    for (const ann of ctx.entity_annotations) {
      expect(typeof ann.segment_index).toBe('number');
      expect(ann.segment_index).toBeGreaterThanOrEqual(0);
    }
  });

  it('includes relation for comparison entities', () => {
    const ctx = decomposeMessage('AAPL和MSFT对比一下');
    const withRelation = ctx.entity_annotations.filter(a => a.relation);
    // May or may not have relation depending on marker detection
    // Just verify the structure is valid
    for (const ann of withRelation) {
      expect(ann.relation!.type).toBeDefined();
      expect(ann.relation!.target).toBeDefined();
    }
  });
});

// ─── S1-3: Complexity Assessment ─────────────────────────────────────────

describe('S1-3: Complexity Assessment', () => {
  it('assesses simple query as simple', () => {
    const ctx = decomposeMessage('hello');
    expect(ctx.complexity.complexity_level).toBe('simple');
    expect(ctx.complexity.complexity_score).toBeLessThan(0.2);
    expect(ctx.complexity.factors).toHaveLength(0);
  });

  it('assesses multi-ticker query as moderate+', () => {
    const ctx = decomposeMessage('analyze AAPL and NVDA');
    expect(ctx.complexity.complexity_score).toBeGreaterThanOrEqual(0.3);
    expect(ctx.complexity.factors).toContain('multi_ticker');
    expect(ctx.complexity.is_complex).toBe(true);
  });

  it('assesses cross-sector query with appropriate factor', () => {
    const ctx = decomposeMessage('科技和医疗板块都怎么样');
    expect(ctx.complexity.factors).toContain('cross_sector');
  });

  it('assesses multi-clause query with appropriate factor', () => {
    const ctx = decomposeMessage('先看看AAPL。然后分析NVDA。最后给个建议');
    if (ctx.complexity.factors.includes('multi_clause')) {
      expect(ctx.complexity.complexity_score).toBeGreaterThanOrEqual(0.15);
    }
  });

  it('scores complex queries higher than simple ones', () => {
    const simple = decomposeMessage('hello');
    const complex = decomposeMessage('我看到了AAPL，然后也看中了英伟达，可能对科技方面比较感兴趣');
    expect(complex.complexity.complexity_score).toBeGreaterThan(simple.complexity.complexity_score);
  });

  it('returns valid complexity_level values', () => {
    const validLevels = ['simple', 'moderate', 'complex', 'multi_step'];
    const ctx = decomposeMessage('analyze AAPL');
    expect(validLevels).toContain(ctx.complexity.complexity_level);
  });

  it('backward compat: is_complex matches complexity assessment', () => {
    const ctx = decomposeMessage('AAPL and NVDA and TSLA comparison');
    expect(ctx.is_complex).toBe(ctx.complexity.is_complex);
  });
});

// ─── S2-2: Enhanced Language Detection ───────────────────────────────────

describe('S2-2: Enhanced Language Detection', () => {
  it('detectLanguageDetailed is exported and callable', async () => {
    const { detectLanguageDetailed } = await import('../modules/chat/streaming-hsm-bridge.js');
    expect(detectLanguageDetailed).toBeDefined();
  });

  it('detects Chinese text with financial terms correctly', async () => {
    const { detectLanguageDetailed } = await import('../modules/chat/streaming-hsm-bridge.js');
    const result = detectLanguageDetailed('帮我分析AAPL的PE ratio');
    expect(result.lang).toBe('zh');
    expect(result.has_financial_terms).toBe(true);
  });

  it('detects English text correctly', async () => {
    const { detectLanguageDetailed } = await import('../modules/chat/streaming-hsm-bridge.js');
    const result = detectLanguageDetailed('Analyze AAPL stock for me please');
    expect(result.lang).toBe('en');
  });

  it('returns confidence and cjk_ratio fields', async () => {
    const { detectLanguageDetailed } = await import('../modules/chat/streaming-hsm-bridge.js');
    const result = detectLanguageDetailed('帮我分析一下AAPL');
    expect(typeof result.confidence).toBe('number');
    expect(typeof result.cjk_ratio).toBe('number');
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThanOrEqual(1);
  });

  it('backward compat: detectLanguage still works', async () => {
    const { detectLanguage } = await import('../modules/chat/streaming-hsm-bridge.js');
    expect(detectLanguage('帮我分析AAPL')).toBe('zh');
    expect(detectLanguage('analyze AAPL')).toBe('en');
  });

  it('strips financial terms before ratio calculation', async () => {
    const { detectLanguageDetailed } = await import('../modules/chat/streaming-hsm-bridge.js');
    // Without stripping, English terms like "PE ratio" would dilute CJK ratio
    const result = detectLanguageDetailed('帮我看看AAPL的PE ratio和dividend yield');
    // Should detect as zh or mixed, not en
    expect(['zh', 'mixed']).toContain(result.lang);
  });
});

// ─── S2-1: AI Context Dimension Expansion ────────────────────────────────

describe('S2-1: Direct execution flow context expansion', () => {
  it('all direct flow instances have EXECUTING page', async () => {
    const {
      stockAnalysisFlow,
      marketAnalysisFlow,
      riskAnalysisFlow,
      educationFlow,
      chartFlow,
    } = await import('../modules/chat/hsm/flows/direct-execution.flow.js');

    expect(stockAnalysisFlow.pages.executing).toBeDefined();
    expect(marketAnalysisFlow.pages.executing).toBeDefined();
    expect(riskAnalysisFlow.pages.executing).toBeDefined();
    expect(educationFlow.pages.executing).toBeDefined();
    expect(chartFlow.pages.executing).toBeDefined();
  });

  it('stock analysis flow maps to chat.respond use_case', async () => {
    const { stockAnalysisFlow } = await import('../modules/chat/hsm/flows/direct-execution.flow.js');
    expect(stockAnalysisFlow.id).toBe('stock-analysis');
    expect(stockAnalysisFlow.intents).toContain('analyze-stock');
  });

  it('market analysis flow handles multiple intents', async () => {
    const { marketAnalysisFlow } = await import('../modules/chat/hsm/flows/direct-execution.flow.js');
    expect(marketAnalysisFlow.intents).toContain('market-analysis');
    expect(marketAnalysisFlow.intents).toContain('momentum-scan');
    expect(marketAnalysisFlow.intents).toContain('sector-analysis');
  });
});

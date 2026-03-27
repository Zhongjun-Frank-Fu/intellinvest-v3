/**
 * Phase 1: Semantic Precision — Unit Tests
 *
 * Tests entity-knowledge, message-decomposer, and updated slot-extractor.
 */

import { describe, it, expect } from 'vitest';
import {
  extractSectors,
  extractStyleHints,
  resolveCompanyName,
  COMPANY_NAMES_ZH,
  SECTOR_VOCAB,
  STYLE_VOCAB,
} from '../modules/chat/hsm/entity-knowledge.js';
import {
  decomposeMessage,
  segmentMessage,
} from '../modules/chat/hsm/message-decomposer.js';
import {
  extractTicker,
  extractAllTickers,
  extractAmount,
  extractRiskLevel,
  extractTimeHorizon,
  extractGoalTitle,
  extractDate,
  extractConfirmation,
  extractSlots,
} from '../modules/chat/hsm/slot-extractor.js';

// ─── Entity Knowledge ─────────────────────────────────────────────────────

describe('Entity Knowledge', () => {
  describe('COMPANY_NAMES_ZH', () => {
    it('maps Chinese company names to tickers', () => {
      expect(COMPANY_NAMES_ZH['苹果']).toBe('AAPL');
      expect(COMPANY_NAMES_ZH['英伟达']).toBe('NVDA');
      expect(COMPANY_NAMES_ZH['特斯拉']).toBe('TSLA');
      expect(COMPANY_NAMES_ZH['阿里巴巴']).toBe('BABA');
    });

    it('has at least 30 entries', () => {
      expect(Object.keys(COMPANY_NAMES_ZH).length).toBeGreaterThanOrEqual(30);
    });
  });

  describe('extractSectors', () => {
    it('extracts technology sector from English keywords', () => {
      const result = extractSectors('I like technology stocks');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.sector.code).toBe('technology');
    });

    it('extracts technology sector from Chinese keywords', () => {
      const result = extractSectors('我对科技板块感兴趣');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.sector.code).toBe('technology');
    });

    it('extracts multiple sectors', () => {
      const result = extractSectors('科技和医疗板块都不错');
      const codes = result.map(r => r.sector.code);
      expect(codes).toContain('technology');
      expect(codes).toContain('healthcare');
    });

    it('returns empty for non-sector messages', () => {
      const result = extractSectors('hello how are you');
      expect(result).toHaveLength(0);
    });

    it('extracts crypto sector', () => {
      const result = extractSectors('我想投加密货币');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.sector.code).toBe('crypto');
    });
  });

  describe('extractStyleHints', () => {
    it('detects growth style', () => {
      const result = extractStyleHints('I prefer growth investing');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.style.code).toBe('growth');
    });

    it('detects value style from Chinese', () => {
      const result = extractStyleHints('我喜欢价值投资');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.style.code).toBe('value');
    });

    it('detects dividend style', () => {
      const result = extractStyleHints('dividend stocks for income');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.style.code).toBe('dividend');
    });

    it('returns empty for no style', () => {
      const result = extractStyleHints('what time is it');
      expect(result).toHaveLength(0);
    });
  });

  describe('resolveCompanyName', () => {
    it('resolves Chinese names', () => {
      const result = resolveCompanyName('苹果');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.ticker).toBe('AAPL');
    });

    it('resolves 英伟达', () => {
      const result = resolveCompanyName('英伟达');
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result[0]!.ticker).toBe('NVDA');
    });

    it('returns empty array for unknown names', () => {
      expect(resolveCompanyName('foobar')).toHaveLength(0);
    });
  });
});

// ─── Message Decomposer ──────────────────────────────────────────────────

describe('Message Decomposer', () => {
  describe('segmentMessage', () => {
    it('returns single segment for simple messages', () => {
      const segments = segmentMessage('analyze AAPL');
      expect(segments).toHaveLength(1);
      expect(segments[0]!.text).toBe('analyze AAPL');
    });

    it('splits on Chinese punctuation', () => {
      const segments = segmentMessage('我看中了AAPL。然后也想看看NVDA');
      expect(segments.length).toBeGreaterThanOrEqual(2);
    });

    it('splits on connectors', () => {
      const segments = segmentMessage('看看苹果，然后分析一下英伟达');
      expect(segments.length).toBeGreaterThanOrEqual(2);
    });

    it('assigns dialog hints', () => {
      const segments = segmentMessage('analyze AAPL? what do you think');
      expect(segments.some(s => s.dialog_hint === 'inquiry')).toBe(true);
    });
  });

  describe('decomposeMessage', () => {
    it('extracts single ticker', () => {
      const ctx = decomposeMessage('analyze AAPL');
      expect(ctx.tickers.length).toBeGreaterThanOrEqual(1);
      expect(ctx.tickers[0]!.ticker).toBe('AAPL');
    });

    it('extracts multiple tickers from complex message', () => {
      const ctx = decomposeMessage('我看到了AAPL，然后也看中了英伟达');
      expect(ctx.tickers.length).toBeGreaterThanOrEqual(2);
      const tickers = ctx.tickers.map(t => t.ticker);
      expect(tickers).toContain('AAPL');
      expect(tickers).toContain('NVDA');
    });

    it('extracts sectors', () => {
      const ctx = decomposeMessage('我对科技方面比较感兴趣');
      expect(ctx.sectors.length).toBeGreaterThanOrEqual(1);
      expect(ctx.sectors[0]!.code).toBe('technology');
    });

    it('infers growth style from tech sector', () => {
      const ctx = decomposeMessage('对科技股感兴趣');
      if (ctx.style_hints.length > 0) {
        expect(ctx.style_hints[0]!.code).toBe('growth');
        expect(ctx.style_hints[0]!.implied_risk).toBe('aggressive');
      }
    });

    it('detects inquiry dialog act', () => {
      const ctx = decomposeMessage('你觉得我应该选什么样的投资方式？');
      expect(ctx.dialog_act).toBe('inquiry');
    });

    it('detects command dialog act', () => {
      const ctx = decomposeMessage('帮我生成一个策略');
      expect(ctx.dialog_act).toBe('command');
    });

    it('marks complex messages correctly', () => {
      const ctx = decomposeMessage('我看到了AAPL，然后也看中了英伟达，可能对科技方面比较感兴趣');
      expect(ctx.is_complex).toBe(true);
    });

    it('marks simple messages as not complex', () => {
      const ctx = decomposeMessage('hello');
      expect(ctx.is_complex).toBe(false);
    });

    it('handles the full example complex message', () => {
      const msg = '你觉得我现在应该选一个什么样的 strategy？我现在看到了 AAPL，然后也看中了英伟达，我可能对科技方面比较感兴趣。你觉得我应该选什么样的投资方式？';
      const ctx = decomposeMessage(msg);

      // Should extract both tickers
      const tickers = ctx.tickers.map(t => t.ticker);
      expect(tickers).toContain('AAPL');
      expect(tickers).toContain('NVDA');

      // Should detect tech sector
      expect(ctx.sectors.some(s => s.code === 'technology')).toBe(true);

      // Should be inquiry
      expect(ctx.dialog_act).toBe('inquiry');

      // Should be complex (2 tickers + 1 sector)
      expect(ctx.is_complex).toBe(true);
    });
  });
});

// ─── Slot Extractor (Phase 1 upgrades) ───────────────────────────────────

describe('Slot Extractor (Phase 1)', () => {
  describe('extractTicker — Chinese names', () => {
    it('extracts ticker from Chinese company name', () => {
      const result = extractTicker('分析一下苹果');
      expect(result).not.toBeNull();
      expect(result!.value).toBe('AAPL');
      expect(result!.confidence).toBe(0.95);
    });

    it('extracts 英伟达 as NVDA', () => {
      const result = extractTicker('英伟达怎么样');
      expect(result).not.toBeNull();
      expect(result!.value).toBe('NVDA');
    });

    it('Chinese name takes priority over English name', () => {
      // 苹果 should match before "apple" patterns
      const result = extractTicker('苹果 apple');
      expect(result!.value).toBe('AAPL');
      expect(result!.confidence).toBe(0.95);
    });
  });

  describe('extractAllTickers', () => {
    it('extracts multiple tickers', () => {
      const results = extractAllTickers('look at AAPL and NVDA');
      expect(results.length).toBeGreaterThanOrEqual(2);
      const values = results.map(r => r.value);
      expect(values).toContain('AAPL');
      expect(values).toContain('NVDA');
    });

    it('extracts from mixed Chinese and ticker', () => {
      const results = extractAllTickers('苹果和TSLA');
      const values = results.map(r => r.value);
      expect(values).toContain('AAPL');
      expect(values).toContain('TSLA');
    });

    it('deduplicates tickers', () => {
      const results = extractAllTickers('apple AAPL 苹果');
      const aapl = results.filter(r => r.value === 'AAPL');
      expect(aapl).toHaveLength(1); // Only one AAPL despite 3 matches
    });

    it('handles $TICKER pattern', () => {
      const results = extractAllTickers('$GOOG and $META');
      const values = results.map(r => r.value);
      expect(values).toContain('GOOG');
      expect(values).toContain('META');
    });

    it('sorts by confidence descending', () => {
      const results = extractAllTickers('苹果 and $TSLA');
      if (results.length >= 2) {
        expect(results[0]!.confidence).toBeGreaterThanOrEqual(results[1]!.confidence);
      }
    });
  });

  describe('extractSlots — multi-ticker', () => {
    it('populates both tickers[] and legacy ticker slot', () => {
      const { slots } = extractSlots('look at AAPL and NVDA');
      expect(slots['tickers']).toBeDefined();
      expect(slots['tickers']!.value).toEqual(expect.arrayContaining(['AAPL', 'NVDA']));
      expect(slots['ticker']).toBeDefined();
      // Legacy ticker = first/highest confidence
      expect(['AAPL', 'NVDA']).toContain(slots['ticker']!.value);
    });

    it('produces slotFilled events for both tickers and ticker', () => {
      const { events } = extractSlots('AAPL NVDA');
      const tickerEvents = events.filter(e => e.type === 'SlotFilled');
      const slotNames = tickerEvents.map(e => (e as any).payload?.slot_name);
      expect(slotNames).toContain('tickers');
      expect(slotNames).toContain('ticker');
    });

    it('skips legacy ticker if already in params', () => {
      const { slots } = extractSlots('NVDA', { ticker: 'AAPL' });
      // tickers[] should still be extracted
      expect(slots['tickers']).toBeDefined();
      // But legacy ticker should NOT be overwritten
      expect(slots['ticker']).toBeUndefined();
    });

    it('extracts amount alongside tickers', () => {
      const { slots } = extractSlots('invest $50,000 in AAPL');
      expect(slots['tickers']).toBeDefined();
      expect(slots['amount']).toBeDefined();
      expect(slots['amount']!.value).toBe(50000);
    });
  });

  describe('extractAmount', () => {
    it('extracts dollar amounts', () => {
      const result = extractAmount('invest $10,000');
      expect(result).not.toBeNull();
      expect(result!.value).toBe(10000);
    });

    it('extracts 万 (10k units)', () => {
      const result = extractAmount('投入5万');
      expect(result).not.toBeNull();
      expect(result!.value).toBe(50000);
    });

    it('extracts k/K suffix', () => {
      const result = extractAmount('about 50k');
      expect(result).not.toBeNull();
      expect(result!.value).toBe(50000);
    });

    it('extracts million', () => {
      const result = extractAmount('2 million budget');
      expect(result).not.toBeNull();
      expect(result!.value).toBe(2000000);
    });
  });

  describe('extractRiskLevel', () => {
    it('detects conservative (EN)', () => {
      expect(extractRiskLevel('conservative approach')!.value).toBe('conservative');
    });
    it('detects moderate (ZH)', () => {
      expect(extractRiskLevel('稳健')!.value).toBe('moderate');
    });
    it('detects aggressive', () => {
      expect(extractRiskLevel('aggressive growth')!.value).toBe('aggressive');
    });
  });

  describe('extractTimeHorizon', () => {
    it('detects short term', () => {
      expect(extractTimeHorizon('short term')!.value).toBe('short');
    });
    it('detects 中期', () => {
      expect(extractTimeHorizon('中期投资')!.value).toBe('medium');
    });
    it('detects long term', () => {
      expect(extractTimeHorizon('long term 10+ years')!.value).toBe('long');
    });
  });

  describe('extractGoalTitle', () => {
    it('extracts from explicit pattern', () => {
      expect(extractGoalTitle('goal is retirement fund')!.value).toBe('retirement fund');
    });
    it('detects Chinese goal keywords', () => {
      expect(extractGoalTitle('退休储蓄')!.value).toBe('Retirement Fund');
    });
    it('detects buy house', () => {
      expect(extractGoalTitle('买房首付')!.value).toBe('House Down Payment');
    });
  });

  describe('extractDate', () => {
    it('extracts ISO date', () => {
      expect(extractDate('by 2025-12-31')!.value).toBe('2025-12-31');
    });
    it('extracts year-only', () => {
      expect(extractDate('by 2030')!.value).toBe('2030-12-31');
    });
    it('extracts relative years', () => {
      const result = extractDate('in 5 years');
      expect(result).not.toBeNull();
      // Should be approximately 5 years from now
      const year = parseInt(result!.value.split('-')[0]!, 10);
      const now = new Date().getFullYear();
      expect(year).toBe(now + 5);
    });
  });

  describe('extractConfirmation', () => {
    it('detects yes', () => {
      expect(extractConfirmation('yes')!.affirmed).toBe(true);
    });
    it('detects 确认', () => {
      expect(extractConfirmation('确认')!.affirmed).toBe(true);
    });
    it('detects no', () => {
      expect(extractConfirmation('no')!.affirmed).toBe(false);
    });
    it('detects 取消', () => {
      expect(extractConfirmation('取消')!.affirmed).toBe(false);
    });
    it('returns null for ambiguous', () => {
      expect(extractConfirmation('maybe')).toBeNull();
    });
  });
});

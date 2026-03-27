/**
 * Phase 3: AI Intent Fallback — Tests
 *
 * Verifies the lightweight AI-powered intent disambiguation:
 * - High confidence → skip AI
 * - Low confidence → call AI
 * - Rate limiting
 * - AI failure handling
 * - Valid/invalid AI responses
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  confirmIntentWithAI,
  AI_CONFIRM_THRESHOLD,
  AI_CONFIRMED_CONFIDENCE,
} from '../modules/chat/hsm/ai-intent-fallback.js';
import type { EnrichedContext } from '../modules/chat/hsm/message-decomposer.js';
import type { IRateLimiter } from '../utils/rate-limiter.js';

// ─── Mock AI Orchestrator ─────────────────────────────────────────────────

function createMockOrchestrator(returnValue: unknown, shouldThrow = false) {
  return {
    async execute() {
      if (shouldThrow) throw new Error('AI timeout');
      return { output: returnValue };
    },
  };
}

const EMPTY_CONTEXT: EnrichedContext = {
  tickers: [],
  sectors: [],
  style_hints: [],
  risk_preference: null,
  time_horizon: null,
  dialog_act: 'statement',
  segments: [{ text: 'test', index: 0 }],
  is_complex: false,
};

/** Mock rate limiter — allows configurable max calls per key */
function createMockRateLimiter(maxCalls = 5): IRateLimiter {
  const counts = new Map<string, number>();
  return {
    check(key: string) {
      const current = counts.get(key) ?? 0;
      if (current >= maxCalls) return false;
      counts.set(key, current + 1);
      return true;
    },
    getHeaders() {
      return { limit: maxCalls, remaining: maxCalls, reset: 0, retryAfter: null };
    },
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────

let mockLimiter: IRateLimiter;

describe('Phase 3: AI Intent Fallback', () => {
  beforeEach(() => {
    mockLimiter = createMockRateLimiter();
  });

  describe('Gate: High confidence skips AI', () => {
    it('skips AI when rule confidence >= threshold', async () => {
      const result = await confirmIntentWithAI(
        'analyze AAPL',
        'analyze-stock',
        0.85,
        EMPTY_CONTEXT,
        createMockOrchestrator('should-not-be-called'),
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(false);
      expect(result.skip_reason).toBe('high_confidence');
      expect(result.intent).toBe('analyze-stock');
      expect(result.confidence).toBe(0.85);
    });

    it('skips AI at exact threshold boundary', async () => {
      const result = await confirmIntentWithAI(
        'test',
        'market-analysis',
        AI_CONFIRM_THRESHOLD,
        EMPTY_CONTEXT,
        createMockOrchestrator('x'),
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(false);
      expect(result.skip_reason).toBe('high_confidence');
    });
  });

  describe('Gate: No orchestrator skips AI', () => {
    it('skips when orchestrator is null', async () => {
      const result = await confirmIntentWithAI(
        'some message',
        null,
        0,
        EMPTY_CONTEXT,
        null,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(false);
      expect(result.skip_reason).toBe('no_orchestrator');
    });
  });

  describe('Gate: Rate limiting', () => {
    it('allows up to 5 calls per user per minute', async () => {
      const orch = createMockOrchestrator('freeform');

      for (let i = 0; i < 5; i++) {
        const result = await confirmIntentWithAI('msg', null, 0, EMPTY_CONTEXT, orch, 'user-rate', 'trace', mockLimiter);
        expect(result.ai_called).toBe(true);
      }

      // 6th call should be rate limited
      const result = await confirmIntentWithAI('msg', null, 0, EMPTY_CONTEXT, orch, 'user-rate', 'trace', mockLimiter);
      expect(result.ai_called).toBe(false);
      expect(result.skip_reason).toBe('rate_limited');
    });

    it('different users have independent limits', async () => {
      const orch = createMockOrchestrator('freeform');

      // User A: 5 calls
      for (let i = 0; i < 5; i++) {
        await confirmIntentWithAI('msg', null, 0, EMPTY_CONTEXT, orch, 'userA', 'trace', mockLimiter);
      }

      // User B: should still be allowed
      const result = await confirmIntentWithAI('msg', null, 0, EMPTY_CONTEXT, orch, 'userB', 'trace', mockLimiter);
      expect(result.ai_called).toBe(true);
    });
  });

  describe('AI confirms valid intent', () => {
    it('returns AI-confirmed intent with upgraded confidence', async () => {
      const orch = createMockOrchestrator('analyze-stock');

      const result = await confirmIntentWithAI(
        'what about NVDA',
        null,
        0,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(true);
      expect(result.ai_succeeded).toBe(true);
      expect(result.intent).toBe('analyze-stock');
      expect(result.confidence).toBe(AI_CONFIRMED_CONFIDENCE);
      expect(result.event).not.toBeNull();
      expect(result.event!.type).toBe('IntentDetected');
      expect(result.event!.source).toBe('ai');
    });

    it('handles AI response as object with intent field', async () => {
      const orch = createMockOrchestrator({ intent: 'portfolio-review' });

      const result = await confirmIntentWithAI(
        'show my holdings',
        null,
        0,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.intent).toBe('portfolio-review');
      expect(result.ai_succeeded).toBe(true);
    });

    it('handles AI response as object with response_text field', async () => {
      const orch = createMockOrchestrator({ response_text: 'generate-strategy' });

      const result = await confirmIntentWithAI(
        'make an investment plan',
        null,
        0,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.intent).toBe('generate-strategy');
    });

    it('cleans up quotes and whitespace from AI response', async () => {
      const orch = createMockOrchestrator('"analyze-stock"');

      const result = await confirmIntentWithAI(
        'check AAPL',
        null,
        0,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.intent).toBe('analyze-stock');
    });
  });

  describe('AI returns freeform', () => {
    it('returns null intent for freeform response', async () => {
      const orch = createMockOrchestrator('freeform');

      const result = await confirmIntentWithAI(
        'tell me a joke',
        null,
        0,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(true);
      expect(result.ai_succeeded).toBe(true);
      expect(result.intent).toBeNull();
      expect(result.event).toBeNull();
    });

    it('returns null intent for empty AI response', async () => {
      const orch = createMockOrchestrator('');

      const result = await confirmIntentWithAI(
        'hmm',
        null,
        0,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.intent).toBeNull();
      expect(result.event).toBeNull();
    });
  });

  describe('AI returns invalid intent', () => {
    it('falls back to rule result for unknown intent', async () => {
      const orch = createMockOrchestrator('make-coffee');

      const result = await confirmIntentWithAI(
        'some message',
        'education',
        0.4,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(true);
      expect(result.ai_succeeded).toBe(false);
      expect(result.intent).toBe('education');
      expect(result.confidence).toBe(0.4);
      expect(result.event).toBeNull();
    });
  });

  describe('AI failure handling', () => {
    it('falls back gracefully on AI timeout/error', async () => {
      const orch = createMockOrchestrator(null, true); // throws

      const result = await confirmIntentWithAI(
        'analyze something',
        'analyze-stock',
        0.3,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(true);
      expect(result.ai_succeeded).toBe(false);
      // Falls back to rule result
      expect(result.intent).toBe('analyze-stock');
      expect(result.confidence).toBe(0.3);
    });
  });

  describe('Enriched context injection', () => {
    it('includes context hints in AI call for better classification', async () => {
      let capturedInput: Record<string, unknown> = {};
      const orch = {
        async execute(params: { input: Record<string, unknown> }) {
          capturedInput = params.input;
          return { output: 'analyze-stock' };
        },
      };

      const context: EnrichedContext = {
        tickers: [{ ticker: 'NVDA', confidence: 0.95, source: 'zh:英伟达' }],
        sectors: [{ code: 'technology', name_en: 'Technology', name_zh: '科技', confidence: 0.9, top_tickers: [] }],
        style_hints: [],
        dialog_act: 'inquiry',
        segments: [{ text: 'test', index: 0 }],
        is_complex: false,
      };

      await confirmIntentWithAI('英伟达怎么样', null, 0, context, orch, 'user1', 'trace1', mockLimiter);

      const msg = String(capturedInput.user_message ?? '');
      expect(msg).toContain('tickers: NVDA');
      expect(msg).toContain('sectors: technology');
      expect(msg).toContain('dialog_type: inquiry');
    });
  });

  describe('Low-confidence rule intent + AI upgrade', () => {
    it('upgrades low-confidence rule intent when AI agrees', async () => {
      const orch = createMockOrchestrator('analyze-stock');

      const result = await confirmIntentWithAI(
        'check stock',
        'analyze-stock',
        0.4, // Below threshold
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.ai_called).toBe(true);
      expect(result.intent).toBe('analyze-stock');
      expect(result.confidence).toBe(AI_CONFIRMED_CONFIDENCE); // Upgraded
    });

    it('corrects wrong rule intent when AI disagrees', async () => {
      const orch = createMockOrchestrator('portfolio-review');

      const result = await confirmIntentWithAI(
        'show my portfolio allocation',
        'allocation-review', // Rule guess
        0.3,
        EMPTY_CONTEXT,
        orch,
        'user1',
        'trace1',
        mockLimiter,
      );

      expect(result.intent).toBe('portfolio-review'); // AI correction
      expect(result.confidence).toBe(AI_CONFIRMED_CONFIDENCE);
    });
  });
});

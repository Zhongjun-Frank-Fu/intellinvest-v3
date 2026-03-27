/**
 * Phase 3 Tests: SSE Card Event Reliability
 *
 * Verifies:
 * P3-1: STREAM_CANCEL clears streamCardsRef (frontend — tested structurally)
 * P3-2: Cross-chunk JSON buffering (already correct — fullText accumulation)
 * P3-3: Card deduplication by card_type (server-side)
 * P3-4: Non-streaming fallback multi-card support
 */
import { describe, it, expect, vi } from 'vitest';
import {
  emitCardEvents,
  emitTextAsChunks,
} from '../modules/chat/streaming-hsm-bridge.js';
import type { BridgeResult } from '../modules/chat/streaming-hsm-bridge.js';

describe('Phase 3: SSE Card Event Reliability', () => {
  describe('P3-3: Card deduplication (emitCardEvents)', () => {
    it('emits each card from result.cards', () => {
      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      const result = {
        cards: [
          { card_type: 'stock_analysis', title: 'AAPL', data: { ticker: 'AAPL' } },
          { card_type: 'risk_analysis', title: 'Risk', data: { risk: 'low' } },
        ],
      } as unknown as BridgeResult;

      emitCardEvents(sse, result);

      expect(events.length).toBe(2);
      expect(events[0]!.event).toBe('card');
      expect(events[0]!.data.card_type).toBe('stock_analysis');
      expect(events[1]!.event).toBe('card');
      expect(events[1]!.data.card_type).toBe('risk_analysis');
    });

    it('emits card_done for legacy card_data', () => {
      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      const result = {
        card_data: { card_type: 'portfolio_review', title: 'Portfolio' },
      } as unknown as BridgeResult;

      emitCardEvents(sse, result);

      expect(events.length).toBe(1);
      expect(events[0]!.event).toBe('card_done');
    });

    it('emits nothing when no cards or card_data', () => {
      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      emitCardEvents(sse, {} as BridgeResult);

      expect(events.length).toBe(0);
    });
  });

  describe('P3-2: emitTextAsChunks', () => {
    it('emits short text as single chunk', () => {
      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      emitTextAsChunks(sse, 'Hello world');

      expect(events.length).toBe(1);
      expect(events[0]!.data.text).toBe('Hello world');
    });

    it('splits long text at sentence boundaries', () => {
      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      const longText = 'First sentence. Second sentence. Third sentence. ' +
        'Fourth sentence that is quite long indeed. Fifth sentence. ' +
        'Sixth sentence. Seventh sentence. Eighth sentence here. ' +
        'Ninth sentence comes. And the tenth is finally here.';

      emitTextAsChunks(sse, longText);

      // Should have multiple chunks (one per sentence)
      expect(events.length).toBeGreaterThan(1);
      // All events should be 'chunk'
      for (const e of events) {
        expect(e.event).toBe('chunk');
      }
      // Reconstructed text should match original
      const reconstructed = events.map(e => e.data.text).join('');
      expect(reconstructed).toBe(longText);
    });
  });

  describe('P3-1: STREAM_CANCEL structural verification', () => {
    it('streamCardsRef clear is present in ChatPanel source', async () => {
      // This is a structural test — verify the fix exists in the source code
      const fs = await import('fs');
      const chatPanelPath = new URL(
        '../../../../apps/web/src/islands/ChatPanel.tsx',
        import.meta.url,
      ).pathname.replace(/^\/([A-Z]:)/, '$1'); // Fix Windows path
      const source = fs.readFileSync(chatPanelPath, 'utf-8');

      // P3-1a: STREAM_CANCEL handler should clear streamCardsRef
      expect(source).toContain('streamCardsRef.current = []');

      // P3-1b: handleStop should also clear streamCardsRef
      const handleStopSection = source.slice(
        source.indexOf('const handleStop'),
        source.indexOf('const handleStop') + 300,
      );
      expect(handleStopSection).toContain('streamCardsRef.current = []');
    });
  });

  describe('P3-3: Server-side deduplication structural verification', () => {
    it('routes.ts uses emittedCardTypes Set for deduplication', async () => {
      const fs = await import('fs');
      const routesPath = new URL(
        '../../../../apps/api/src/modules/chat/routes.ts',
        import.meta.url,
      ).pathname.replace(/^\/([A-Z]:)/, '$1');
      const source = fs.readFileSync(routesPath, 'utf-8');

      // Verify deduplication set exists
      expect(source).toContain('emittedCardTypes');
      expect(source).toContain('new Set<string>()');

      // Verify all card emission paths check the set
      const cardEmitBlocks = source.match(/emittedCardTypes\.has\(/g);
      expect(cardEmitBlocks).not.toBeNull();
      expect(cardEmitBlocks!.length).toBeGreaterThanOrEqual(3); // Strategy 1, Strategy 2, Fallback
    });
  });

  describe('P3-4: Frontend multi-card merge verification', () => {
    it('ChatPanel merges done card_data into allCards', async () => {
      const fs = await import('fs');
      const chatPanelPath = new URL(
        '../../../../apps/web/src/islands/ChatPanel.tsx',
        import.meta.url,
      ).pathname.replace(/^\/([A-Z]:)/, '$1');
      const source = fs.readFileSync(chatPanelPath, 'utf-8');

      // P3-4: Verify merge logic exists
      expect(source).toContain('doneCard.card_type');
      expect(source).toContain('alreadyHas');

      // Verify deduplication in stream.card handler
      expect(source).toContain('findIndex');
      expect(source).toContain('existingIdx');
    });
  });
});

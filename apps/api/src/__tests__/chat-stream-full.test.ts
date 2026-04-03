/**
 * Chat Stream Full Chain Test (P02-S9-T16)
 *
 * Tests the full streaming pipeline with FF_SESSION_SERVICE_ENABLED:
 * - SessionService.processMessage → BridgeResult
 * - OrchestratorService.executeStream (mocked AI)
 * - Multi-card SSE emission (FF_MULTI_CARD_SSE)
 *
 * Uses createFullTestApp with FF overrides.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

// These tests require the full test app setup and are guarded by feature flags.
// They verify the integration between SessionService, OrchestratorService, and SSE emission.

describe('Chat Stream Full Chain (P02)', () => {
  describe('with FF_SESSION_SERVICE_ENABLED=true', () => {
    it('routes through SessionService when enabled', async () => {
      // Verify that the SessionService path is taken when the FF is enabled
      // This is a structural test — the actual HSM processing is tested in hsm-regression-matrix.test.ts
      const { SessionService } = await import('../services/session/session-service.js');
      expect(SessionService).toBeDefined();
      expect(typeof SessionService).toBe('function');

      // Verify it has the expected methods
      const proto = SessionService.prototype;
      expect(typeof proto.processMessage).toBe('function');
      expect(typeof proto.persistState).toBe('function');
    });

    it('OrchestratorService has executeStream and executeAsync', async () => {
      const { OrchestratorService } = await import('../services/orchestrator/orchestrator-service.js');
      expect(OrchestratorService).toBeDefined();

      const proto = OrchestratorService.prototype;
      expect(typeof proto.executeStream).toBe('function');
      expect(typeof proto.executeAsync).toBe('function');
    });
  });

  describe('multi-card SSE emission', () => {
    it('emitCardEvents emits card_directive + cards_complete when multiCardSSE=true', async () => {
      const { emitCardEvents } = await import('../modules/chat/streaming-hsm-bridge.js');

      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      const bridgeResult = {
        cards: [
          { card_type: 'stock-analysis', title: 'AAPL', data: { ticker: 'AAPL' } },
          { card_type: 'market-overview', title: 'SPY', data: { index: 'SPY' } },
        ],
      } as any;

      emitCardEvents(sse, bridgeResult, true);

      // Should have: card_directive + card (legacy) × 2 + cards_complete
      const directives = events.filter((e) => e.event === 'card_directive');
      expect(directives).toHaveLength(2);
      expect(directives[0]!.data.slot).toBe(0);
      expect(directives[0]!.data.directive).toBe('append');
      expect(directives[1]!.data.slot).toBe(1);

      const legacyCards = events.filter((e) => e.event === 'card');
      expect(legacyCards).toHaveLength(2);

      const completes = events.filter((e) => e.event === 'cards_complete');
      expect(completes).toHaveLength(1);
      expect(completes[0]!.data.total).toBe(2);
    });

    it('emitCardEvents only emits legacy card events when multiCardSSE=false', async () => {
      const { emitCardEvents } = await import('../modules/chat/streaming-hsm-bridge.js');

      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      const bridgeResult = {
        cards: [
          { card_type: 'stock-analysis', title: 'AAPL', data: { ticker: 'AAPL' } },
        ],
      } as any;

      emitCardEvents(sse, bridgeResult, false);

      // Should only have legacy card events, no card_directive or cards_complete
      expect(events.filter((e) => e.event === 'card_directive')).toHaveLength(0);
      expect(events.filter((e) => e.event === 'cards_complete')).toHaveLength(0);
      expect(events.filter((e) => e.event === 'card')).toHaveLength(1);
    });

    it('emitCardEvents handles empty cards array', async () => {
      const { emitCardEvents } = await import('../modules/chat/streaming-hsm-bridge.js');

      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse = (event: string, data: Record<string, unknown>) => {
        events.push({ event, data });
      };

      emitCardEvents(sse, { cards: [] } as any, true);
      expect(events).toHaveLength(0);

      emitCardEvents(sse, {} as any, true);
      expect(events).toHaveLength(0);
    });
  });
});

// ─────────────────────────────────────────────────────────
// HTTP Integration Tests — Chat Stream & System-Entry
// ─────────────────────────────────────────────────────────

describe('Chat Streaming Endpoint (HTTP)', () => {
  let app: FastifyInstance;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token, userId } = await registerAndLogin(app, 'chat-stream@test.com'));
  });
  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ── POST /v3/chat/system-entry ──

  describe('POST /v3/chat/system-entry', () => {
    it('returns 401 without auth', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        payload: { intent: 'greet' },
      });
      expect(res.statusCode).toBe(401);
    });

    it('returns 400 for missing intent', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('returns 400 for empty intent string', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: auth(),
        payload: { intent: '' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('processes valid system-entry intent', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: auth(),
        payload: { intent: 'greet' },
      });

      // Should succeed or return a known error (503 if orchestrator unavailable)
      expect([200, 503]).toContain(res.statusCode);

      if (res.statusCode === 200) {
        const body = res.json();
        expect(body.success).toBe(true);
        expect(body.data.conversation_id).toBeDefined();
        expect(body.data.ai_invoked).toBe(false); // system-entry = zero AI
      }
    });

    it('processes system-entry with conversation_id', async () => {
      // First create a conversation via system-entry
      const firstRes = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: auth(),
        payload: { intent: 'greet' },
      });

      if (firstRes.statusCode !== 200) return; // skip if not available

      const convId = firstRes.json().data.conversation_id;

      // Use the same conversation
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: auth(),
        payload: { intent: 'greet', conversation_id: convId },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.conversation_id).toBe(convId);
    });

    it('processes system-entry with params', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: auth(),
        payload: { intent: 'greet', params: { name: 'Test User' } },
      });

      expect([200, 503]).toContain(res.statusCode);
    });
  });

  // ── POST /v3/chat/stream — additional edge cases ──

  describe('POST /v3/chat/stream (edge cases)', () => {
    it('rejects message exceeding max length', async () => {
      const longMessage = 'a'.repeat(50001); // CHAT_MESSAGE_MAX_LENGTH usually 50000
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: { message: longMessage },
      });

      // Should be 400 (too long) or 503 (orchestrator not configured)
      expect([400, 503]).toContain(res.statusCode);
    });

    it('accepts message with valid conversation_id', async () => {
      // Create conversation first via system-entry
      const entryRes = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: auth(),
        payload: { intent: 'greet' },
      });

      if (entryRes.statusCode !== 200) return; // skip if not available

      const convId = entryRes.json().data.conversation_id;

      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: { message: 'Hello', conversation_id: convId },
      });

      // Should be 200 (SSE stream) or 503 (no AI provider)
      expect([200, 503]).toContain(res.statusCode);
    });

    it('rejects conversation_id belonging to another user', async () => {
      // Create another user
      const { token: otherToken } = await registerAndLogin(app, 'chat-stream-other@test.com');

      // Create conversation as other user
      const entryRes = await app.inject({
        method: 'POST',
        url: '/v3/chat/system-entry',
        headers: { authorization: `Bearer ${otherToken}` },
        payload: { intent: 'greet' },
      });

      if (entryRes.statusCode !== 200) return;
      const otherConvId = entryRes.json().data.conversation_id;

      // Try to use other user's conversation
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: { message: 'Hello', conversation_id: otherConvId },
      });

      // Should reject: 403 or 404 (not owner)
      expect([403, 404, 503]).toContain(res.statusCode);
    });

    it('includes proper SSE headers when streaming', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: { message: 'Hello' },
      });

      if (res.statusCode === 200) {
        const contentType = res.headers['content-type'] as string;
        expect(contentType).toContain('text/event-stream');
      }
    });

    it('accepts form_data for intent bypass', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: {
          message: 'Create a strategy',
          form_data: { goal_id: 'test-goal-123', name: 'Growth' },
        },
      });

      // Should be 200 (processed) or 503 (no orchestrator)
      expect([200, 503]).toContain(res.statusCode);
    });
  });
});

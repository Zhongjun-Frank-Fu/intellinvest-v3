/**
 * SessionService — Integration Tests (P02-S9-T14)
 *
 * Tests the SessionService wrapper around processStreamMessage():
 * - processMessage() returns correct BridgeResult shape
 * - Semantic events emitted to StreamBus
 * - State changes emitted to StreamBus
 * - persistState() delegates correctly
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// vi.hoisted ensures these are available when vi.mock factory runs (hoisted above imports)
const { mockProcessStreamMessage, mockPersistStreamState } = vi.hoisted(() => ({
  mockProcessStreamMessage: vi.fn(),
  mockPersistStreamState: vi.fn(),
}));

vi.mock('../modules/chat/streaming-hsm-bridge.js', () => ({
  processStreamMessage: mockProcessStreamMessage,
  persistStreamState: mockPersistStreamState,
}));

import { SessionService } from '../services/session/session-service.js';
import type { Container } from '../container.js';

// ─── Mock Container ─────────────────────────────────────────────────────────

function createMockContainer(): Container {
  return {
    env: {} as any,
    db: {} as any,
    eventBus: {} as any,
    sessionStore: {} as any,
    tokenBudget: {} as any,
    streamBus: {} as any,
    telemetry: {} as any,
    userRepo: {} as any,
    goalRepo: {} as any,
    strategyRepo: {} as any,
    dailyTaskRepo: {} as any,
    portfolioRepo: {} as any,
    tacticRepo: {} as any,
    executionRepo: {} as any,
    marketRepo: {} as any,
    notificationRepo: {} as any,
    reportRepo: {} as any,
    connectorRepo: {} as any,
    settingsRepo: {} as any,
    communityRepo: {} as any,
    memoryRepo: {} as any,
    conversationRepo: {} as any,
    ohlcvRepo: {} as any,
    financialsRepo: {} as any,
    companyProfileRepo: {} as any,
    analystRatingRepo: {} as any,
    earningsCalendarRepo: {} as any,
    economicIndicatorRepo: {} as any,
    eventRepo: {} as any,
    portfolioSnapshotRepo: {} as any,
    promptRepo: {} as any,
    featureFlagRepo: {} as any,
    auditRepo: {} as any,
    aiTaskRunRepo: {} as any,
    evalRepo: {} as any,
    semanticContextRepo: {} as any,
    aiTaskQueue: {} as any,
    broker: {} as any,
    marketAdapters: {} as any,
    aiRateLimiter: {} as any,
  } as unknown as Container;
}

// ─── Mock BridgeResult ──────────────────────────────────────────────────────

function createMockBridgeResult(overrides?: Record<string, unknown>) {
  return {
    handled: true,
    needs_ai_stream: false,
    response_text: 'Hello!',
    detected_intent: 'greeting',
    state: {
      core_state: 'ready',
      active_flow: null,
      active_page: null,
      turn_id: 1,
    },
    cards: [],
    ...overrides,
  };
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('SessionService', () => {
  let container: Container;
  let publishSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    container = createMockContainer();
    publishSpy = vi.fn().mockResolvedValue(undefined);
  });

  describe('processMessage()', () => {
    it('returns bridgeResult from processStreamMessage', async () => {
      const bridgeResult = createMockBridgeResult();
      mockProcessStreamMessage.mockResolvedValue(bridgeResult);

      const service = new SessionService({ container });
      const result = await service.processMessage({
        message: 'hello',
        conversationId: 'conv-1',
        userId: 'user-1',
        traceId: 'trace-1',
      });

      expect(result.bridgeResult).toBe(bridgeResult);
      expect(result.conversationId).toBe('conv-1');
    });

    it('passes correct arguments to processStreamMessage', async () => {
      mockProcessStreamMessage.mockResolvedValue(createMockBridgeResult());

      const service = new SessionService({ container });
      await service.processMessage({
        message: 'analyze AAPL',
        conversationId: 'conv-2',
        userId: 'user-2',
        traceId: 'trace-2',
        formData: { ticker: 'AAPL' },
      });

      expect(mockProcessStreamMessage).toHaveBeenCalledWith(
        'analyze AAPL',
        'conv-2',
        container,
        expect.objectContaining({
          user: { sub: 'user-2' },
          traceId: 'trace-2',
        }),
        { ticker: 'AAPL' },
      );
    });

    it('creates shim request with correct user.sub', async () => {
      mockProcessStreamMessage.mockResolvedValue(createMockBridgeResult());

      const service = new SessionService({ container });
      await service.processMessage({
        message: 'test',
        conversationId: 'c1',
        userId: 'user-42',
        traceId: 't1',
      });

      const shimRequest = mockProcessStreamMessage.mock.calls[0]![3];
      expect(shimRequest.user.sub).toBe('user-42');
      expect(shimRequest.traceId).toBe('t1');
    });
  });

  describe('semantic event emission', () => {
    it('emits semantic event when intent is detected and streamBus is provided', async () => {
      const bridgeResult = createMockBridgeResult({ detected_intent: 'market-analysis' });
      mockProcessStreamMessage.mockResolvedValue(bridgeResult);

      const service = new SessionService({
        container,
        streamBus: { publish: publishSpy },
      });

      await service.processMessage({
        message: 'analyze market',
        conversationId: 'conv-1',
        userId: 'user-1',
        traceId: 'trace-1',
      });

      // Wait for fire-and-forget promises
      await new Promise((r) => setTimeout(r, 50));

      const semanticCall = publishSpy.mock.calls.find(
        (c: unknown[]) => c[0] === 'chat.semantic',
      );
      expect(semanticCall).toBeDefined();
      expect(semanticCall![2]).toMatchObject({
        event_type: 'IntentDetected',
        payload: { intent: 'market-analysis' },
      });
    });

    it('does not emit semantic event when no intent detected', async () => {
      const bridgeResult = createMockBridgeResult({ detected_intent: undefined });
      mockProcessStreamMessage.mockResolvedValue(bridgeResult);

      const service = new SessionService({
        container,
        streamBus: { publish: publishSpy },
      });

      await service.processMessage({
        message: 'hmm',
        conversationId: 'conv-1',
        userId: 'user-1',
        traceId: 'trace-1',
      });

      await new Promise((r) => setTimeout(r, 50));

      const semanticCall = publishSpy.mock.calls.find(
        (c: unknown[]) => c[0] === 'chat.semantic',
      );
      expect(semanticCall).toBeUndefined();
    });
  });

  describe('state change emission', () => {
    it('emits state change event to StreamBus', async () => {
      const bridgeResult = createMockBridgeResult();
      mockProcessStreamMessage.mockResolvedValue(bridgeResult);

      const service = new SessionService({
        container,
        streamBus: { publish: publishSpy },
      });

      await service.processMessage({
        message: 'hello',
        conversationId: 'conv-1',
        userId: 'user-1',
        traceId: 'trace-1',
      });

      await new Promise((r) => setTimeout(r, 50));

      const stateCall = publishSpy.mock.calls.find(
        (c: unknown[]) => c[0] === 'chat.state-changes',
      );
      expect(stateCall).toBeDefined();
      expect(stateCall![2]).toMatchObject({
        to_state: 'ready',
        handled: true,
        needs_ai_stream: false,
      });
    });
  });

  describe('persistState()', () => {
    it('delegates to persistStreamState with correct args', async () => {
      mockPersistStreamState.mockResolvedValue(undefined);

      const service = new SessionService({ container });
      const state = { core_state: 'ready', active_flow: null };

      await service.persistState('conv-1', createMockBridgeResult() as any, 'user-1', 'trace-1');

      expect(mockPersistStreamState).toHaveBeenCalledWith(
        'conv-1',
        expect.objectContaining({ core_state: 'ready' }),
        container,
        expect.objectContaining({
          user: { sub: 'user-1' },
          traceId: 'trace-1',
        }),
      );
    });
  });

  describe('without streamBus', () => {
    it('does not throw when no streamBus configured', async () => {
      mockProcessStreamMessage.mockResolvedValue(createMockBridgeResult());

      const service = new SessionService({ container });
      const result = await service.processMessage({
        message: 'hello',
        conversationId: 'conv-1',
        userId: 'user-1',
        traceId: 'trace-1',
      });

      expect(result.bridgeResult.handled).toBe(true);
    });
  });
});

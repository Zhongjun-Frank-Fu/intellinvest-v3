/**
 * T13-02: E2E Session Store round-trip tests.
 *
 * Verifies session persistence through the full lifecycle:
 * - set → get → update → get (state evolution)
 * - TTL expiry → returns null (fresh state creation)
 * - Concurrent sessions → no cross-contamination
 * - WriteThroughSessionStore → DB persist callback fires
 * - Container-level session store integration
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InMemorySessionStore } from '@intellinvest/domain/session';
import { WriteThroughSessionStore } from '@intellinvest/domain/session';
import { createContainer } from '../container.js';

// Simulated session state (mirrors SessionState shape from HSM)
interface MockSessionState {
  turn_id: number;
  active_flow: string | null;
  current_page: string;
  hsm_state: string;
  focus_stack: string[];
  collected_params: Record<string, unknown>;
}

function createMockState(overrides: Partial<MockSessionState> = {}): MockSessionState {
  return {
    turn_id: 0,
    active_flow: null,
    current_page: 'dashboard',
    hsm_state: 'S_IDLE',
    focus_stack: [],
    collected_params: {},
    ...overrides,
  };
}

const BASE_ENV: Record<string, string> = {
  DB_DRIVER: 'sqlite',
  SQLITE_PATH: ':memory:',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long-for-tests',
  NODE_ENV: 'test',
};

// ─── InMemorySessionStore — Full Round-Trip ─────────────────────────────────

describe('Session Store Round-Trip', () => {
  let store: InMemorySessionStore;

  beforeEach(() => {
    store = new InMemorySessionStore();
  });

  it('chat stream → session saved → reload → session restored', async () => {
    const convId = 'conv-stream-001';

    // Simulate first message: create initial state
    const state1 = createMockState({ turn_id: 1, hsm_state: 'S_IDLE' });
    await store.set(convId, state1);

    // Simulate second message: load, evolve, save
    const loaded = (await store.get(convId)) as MockSessionState;
    expect(loaded).toEqual(state1);

    const state2: MockSessionState = {
      ...loaded,
      turn_id: 2,
      active_flow: 'strategy-generation',
      hsm_state: 'S_IN_FLOW',
      collected_params: { risk_tolerance: 'moderate' },
    };
    await store.set(convId, state2);

    // Simulate reload: state should be fully restored
    const restored = (await store.get(convId)) as MockSessionState;
    expect(restored.turn_id).toBe(2);
    expect(restored.active_flow).toBe('strategy-generation');
    expect(restored.hsm_state).toBe('S_IN_FLOW');
    expect(restored.collected_params).toEqual({ risk_tolerance: 'moderate' });
  });

  it('multi-turn state evolution preserves full history', async () => {
    const convId = 'conv-multi-turn';

    // Turn 1: idle
    await store.set(convId, createMockState({ turn_id: 1 }));

    // Turn 2: enter flow
    const s2 = createMockState({
      turn_id: 2,
      active_flow: 'goal-management',
      hsm_state: 'S_IN_FLOW',
      focus_stack: ['goal-management'],
    });
    await store.set(convId, s2);

    // Turn 3: collect params
    const s3: MockSessionState = {
      ...s2,
      turn_id: 3,
      collected_params: { goal_title: 'Retirement', target_amount: 1_000_000 },
    };
    await store.set(convId, s3);

    // Turn 4: complete flow, return to idle
    const s4 = createMockState({
      turn_id: 4,
      active_flow: null,
      hsm_state: 'S_IDLE',
      focus_stack: [],
      collected_params: {},
    });
    await store.set(convId, s4);

    // Final state should reflect turn 4
    const final = (await store.get(convId)) as MockSessionState;
    expect(final.turn_id).toBe(4);
    expect(final.active_flow).toBeNull();
    expect(final.hsm_state).toBe('S_IDLE');
  });

  it('TTL expired → returns null (creates fresh state on next load)', async () => {
    const convId = 'conv-ttl-expire';

    await store.set(convId, createMockState({ turn_id: 5 }), 1); // 1ms TTL
    await new Promise((r) => setTimeout(r, 15));

    const expired = await store.get(convId);
    expect(expired).toBeNull();

    // Simulates loadSessionState fallback: create fresh state
    const fresh = createMockState({ turn_id: 0 });
    await store.set(convId, fresh);
    const result = (await store.get(convId)) as MockSessionState;
    expect(result.turn_id).toBe(0);
  });

  it('concurrent sessions → no cross-contamination', async () => {
    const userA = 'conv-user-a-001';
    const userB = 'conv-user-b-001';
    const userC = 'conv-user-c-001';

    // Set different states for different users
    await store.set(userA, createMockState({ turn_id: 3, active_flow: 'strategy-generation' }));
    await store.set(userB, createMockState({ turn_id: 7, active_flow: 'goal-management' }));
    await store.set(userC, createMockState({ turn_id: 1, active_flow: null }));

    // Verify isolation
    const a = (await store.get(userA)) as MockSessionState;
    const b = (await store.get(userB)) as MockSessionState;
    const c = (await store.get(userC)) as MockSessionState;

    expect(a.turn_id).toBe(3);
    expect(a.active_flow).toBe('strategy-generation');

    expect(b.turn_id).toBe(7);
    expect(b.active_flow).toBe('goal-management');

    expect(c.turn_id).toBe(1);
    expect(c.active_flow).toBeNull();
  });

  it('updating one session does not affect others', async () => {
    const conv1 = 'conv-isolate-1';
    const conv2 = 'conv-isolate-2';

    const state1 = createMockState({ turn_id: 1, current_page: 'goals' });
    const state2 = createMockState({ turn_id: 1, current_page: 'portfolio' });

    await store.set(conv1, state1);
    await store.set(conv2, state2);

    // Update conv1 heavily
    await store.set(conv1, createMockState({
      turn_id: 10,
      current_page: 'strategies',
      active_flow: 'report-generation',
      focus_stack: ['report-generation', 'strategy-generation'],
    }));

    // conv2 should be completely unaffected
    const unchanged = (await store.get(conv2)) as MockSessionState;
    expect(unchanged.turn_id).toBe(1);
    expect(unchanged.current_page).toBe('portfolio');
    expect(unchanged.active_flow).toBeNull();
  });

  it('delete one session preserves others', async () => {
    await store.set('keep-me', createMockState({ turn_id: 5 }));
    await store.set('delete-me', createMockState({ turn_id: 3 }));

    await store.delete('delete-me');

    expect(await store.get('delete-me')).toBeNull();
    const kept = (await store.get('keep-me')) as MockSessionState;
    expect(kept.turn_id).toBe(5);
  });
});

// ─── WriteThroughSessionStore — DB Persist Verification ─────────────────────

describe('WriteThroughSessionStore Round-Trip', () => {
  it('DB persist callback fires on every set', async () => {
    const primary = new InMemorySessionStore();
    const fallback = new InMemorySessionStore();
    const dbPersist = vi.fn().mockResolvedValue(undefined);
    const logger = { warn: vi.fn(), error: vi.fn() };
    const store = new WriteThroughSessionStore(primary, fallback, dbPersist, logger);

    const convId = 'conv-wt-001';

    // Turn 1
    await store.set(convId, createMockState({ turn_id: 1 }));
    await new Promise((r) => setTimeout(r, 10));
    expect(dbPersist).toHaveBeenCalledTimes(1);

    // Turn 2
    await store.set(convId, createMockState({ turn_id: 2, active_flow: 'strategy-generation' }));
    await new Promise((r) => setTimeout(r, 10));
    expect(dbPersist).toHaveBeenCalledTimes(2);

    // Verify the DB received the latest state
    const lastCall = dbPersist.mock.calls[1]!;
    expect(lastCall[0]).toBe(convId);
    expect((lastCall[1] as MockSessionState).turn_id).toBe(2);
  });

  it('primary failure degrades to fallback, both reads succeed', async () => {
    const primary = new InMemorySessionStore();
    const fallback = new InMemorySessionStore();
    const dbPersist = vi.fn().mockResolvedValue(undefined);
    const logger = { warn: vi.fn(), error: vi.fn() };
    const store = new WriteThroughSessionStore(primary, fallback, dbPersist, logger);

    const convId = 'conv-wt-degrade';
    const state = createMockState({ turn_id: 3 });

    // Write succeeds to primary
    await store.set(convId, state);
    expect(await store.get(convId)).toEqual(state);

    // Primary fails on next set → falls back
    vi.spyOn(primary, 'set').mockRejectedValueOnce(new Error('Redis timeout'));
    const state2 = createMockState({ turn_id: 4 });
    await store.set(convId, state2);

    // Primary still has old state, but fallback has new
    expect(await fallback.get(convId)).toEqual(state2);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('concurrent sessions through write-through maintain isolation', async () => {
    const primary = new InMemorySessionStore();
    const fallback = new InMemorySessionStore();
    const persistedData = new Map<string, unknown>();
    const dbPersist = vi.fn(async (id: string, state: unknown) => {
      persistedData.set(id, state);
    });
    const logger = { warn: vi.fn(), error: vi.fn() };
    const store = new WriteThroughSessionStore(primary, fallback, dbPersist, logger);

    // Simulate concurrent users
    await Promise.all([
      store.set('user-x', createMockState({ turn_id: 1, current_page: 'goals' })),
      store.set('user-y', createMockState({ turn_id: 5, current_page: 'chat' })),
      store.set('user-z', createMockState({ turn_id: 2, current_page: 'market' })),
    ]);

    await new Promise((r) => setTimeout(r, 20));

    // All 3 should be persisted to DB
    expect(dbPersist).toHaveBeenCalledTimes(3);

    // Read back — isolation check
    const x = (await store.get('user-x')) as MockSessionState;
    const y = (await store.get('user-y')) as MockSessionState;
    const z = (await store.get('user-z')) as MockSessionState;

    expect(x.current_page).toBe('goals');
    expect(y.current_page).toBe('chat');
    expect(z.current_page).toBe('market');

    // DB also has correct data
    expect((persistedData.get('user-x') as MockSessionState).current_page).toBe('goals');
    expect((persistedData.get('user-y') as MockSessionState).current_page).toBe('chat');
  });
});

// ─── Container Integration ──────────────────────────────────────────────────

describe('Container SessionStore Integration', () => {
  it('container sessionStore supports full round-trip', async () => {
    const c = await createContainer(BASE_ENV);
    const convId = 'container-rt-001';
    const state = createMockState({ turn_id: 1, hsm_state: 'S_IDLE' });

    await c.sessionStore.set(convId, state);
    const result = await c.sessionStore.get(convId);
    expect(result).toEqual(state);
  });

  it('container sessionStore handles overwrite correctly', async () => {
    const c = await createContainer(BASE_ENV);
    const convId = 'container-ow-001';

    await c.sessionStore.set(convId, createMockState({ turn_id: 1 }));
    await c.sessionStore.set(convId, createMockState({ turn_id: 5, active_flow: 'goal-management' }));

    const result = (await c.sessionStore.get(convId)) as MockSessionState;
    expect(result.turn_id).toBe(5);
    expect(result.active_flow).toBe('goal-management');
  });

  it('container sessionStore delete works', async () => {
    const c = await createContainer(BASE_ENV);
    const convId = 'container-del-001';

    await c.sessionStore.set(convId, createMockState({ turn_id: 1 }));
    await c.sessionStore.delete(convId);
    expect(await c.sessionStore.get(convId)).toBeNull();
  });
});

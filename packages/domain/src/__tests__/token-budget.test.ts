/**
 * P01-S4-T02: TokenBudget unit tests
 *
 * Covers InMemoryTokenBudget, RedisTokenBudget (mock).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  InMemoryTokenBudget,
  RedisTokenBudget,
  type BudgetRedisLike,
} from '../budget/token-budget.js';

// ─── InMemoryTokenBudget ──────────────────────────────────────────────────

describe('InMemoryTokenBudget', () => {
  let budget: InMemoryTokenBudget;

  beforeEach(() => {
    budget = new InMemoryTokenBudget(1000, 5000);
  });

  it('allows consumption within daily limit', async () => {
    const result = await budget.consume('user-1', 500);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(500);
  });

  it('allows consumption up to exact daily limit', async () => {
    await budget.consume('user-1', 500);
    const result = await budget.consume('user-1', 500);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(0);
  });

  it('rejects consumption exceeding daily limit', async () => {
    await budget.consume('user-1', 800);
    const result = await budget.consume('user-1', 300);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(200);
  });

  it('rejects consumption exceeding monthly limit', async () => {
    // daily=1000, monthly=5000 — use a budget with lower monthly to test
    const smallMonthly = new InMemoryTokenBudget(10000, 500);
    await smallMonthly.consume('user-1', 400);
    const result = await smallMonthly.consume('user-1', 200);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(100);
  });

  it('tracks users independently', async () => {
    await budget.consume('user-1', 900);
    const result = await budget.consume('user-2', 900);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(100);
  });

  it('returns remaining as min(daily, monthly)', async () => {
    // daily=1000, monthly=5000 → after 800, daily remaining=200, monthly remaining=4200 → min=200
    const result = await budget.consume('user-1', 800);
    expect(result.remaining).toBe(200);
  });

  it('rejects single request exceeding daily limit', async () => {
    const result = await budget.consume('user-1', 1500);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(1000);
  });
});

// ─── RedisTokenBudget (mock) ──────────────────────────────────────────────

describe('RedisTokenBudget', () => {
  let mockRedis: BudgetRedisLike;
  let budget: RedisTokenBudget;

  beforeEach(() => {
    // Simulate Redis eval returning Lua script results
    mockRedis = {
      eval: vi.fn(),
    };
    budget = new RedisTokenBudget(mockRedis, 1000, 5000);
  });

  it('returns allowed=true when Lua returns [1, ...]', async () => {
    (mockRedis.eval as ReturnType<typeof vi.fn>).mockResolvedValue([1, 500, 4500]);
    const result = await budget.consume('user-1', 500);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(500); // min(500, 4500)
  });

  it('returns allowed=false when Lua returns [0, ...]', async () => {
    (mockRedis.eval as ReturnType<typeof vi.fn>).mockResolvedValue([0, 200, 100]);
    const result = await budget.consume('user-1', 900);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(100); // min(200, 100)
  });

  it('passes correct keys and args to eval', async () => {
    (mockRedis.eval as ReturnType<typeof vi.fn>).mockResolvedValue([1, 900, 4900]);

    await budget.consume('user-1', 100);

    const evalCall = (mockRedis.eval as ReturnType<typeof vi.fn>).mock.calls[0]!;
    // arg 0: Lua script (string)
    expect(typeof evalCall[0]).toBe('string');
    // arg 1: numkeys = 2
    expect(evalCall[1]).toBe(2);
    // arg 2: daily key pattern
    expect(evalCall[2]).toMatch(/^budget:daily:user-1:\d{4}-\d{2}-\d{2}$/);
    // arg 3: monthly key pattern
    expect(evalCall[3]).toMatch(/^budget:monthly:user-1:\d{4}-\d{2}$/);
    // arg 4: tokens
    expect(evalCall[4]).toBe(100);
    // arg 5: daily limit
    expect(evalCall[5]).toBe(1000);
    // arg 6: monthly limit
    expect(evalCall[6]).toBe(5000);
  });

  it('propagates Redis errors', async () => {
    (mockRedis.eval as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('NOSCRIPT'));
    await expect(budget.consume('user-1', 100)).rejects.toThrow('NOSCRIPT');
  });
});

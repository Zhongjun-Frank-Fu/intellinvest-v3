/**
 * UserProfileEnricher Tests — P04-S11-T05
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UserProfileEnricher } from '../services/orchestrator/context-builder.js';

function createMockRedis() {
  return {
    hgetall: vi.fn(),
  };
}

describe('UserProfileEnricher', () => {
  let redis: ReturnType<typeof createMockRedis>;

  beforeEach(() => {
    redis = createMockRedis();
  });

  it('returns empty string when Redis is null', async () => {
    const enricher = new UserProfileEnricher(null);
    const result = await enricher.buildUserProfileContext('user-123');
    expect(result).toBe('');
  });

  it('returns empty string when profile is empty', async () => {
    redis.hgetall.mockResolvedValueOnce({});
    const enricher = new UserProfileEnricher(redis);
    const result = await enricher.buildUserProfileContext('user-123');
    expect(result).toBe('');
  });

  it('returns empty string when total_messages is missing', async () => {
    redis.hgetall.mockResolvedValueOnce({ top_intent: 'quote' });
    const enricher = new UserProfileEnricher(redis);
    const result = await enricher.buildUserProfileContext('user-123');
    expect(result).toBe('');
  });

  it('builds context for beginner user', async () => {
    redis.hgetall.mockResolvedValueOnce({
      total_messages: '10',
      top_intent: 'quote_check',
      preferred_language: 'zh',
      avg_confidence: '0.5',
      last_active: '2026-03-28T10:00:00Z',
    });

    const enricher = new UserProfileEnricher(redis);
    const result = await enricher.buildUserProfileContext('user-123');

    expect(result).toContain('Top interest: quote_check');
    expect(result).toContain('Preferred language: zh');
    expect(result).toContain('Experience level: beginner');
    expect(result).toContain('Total interactions: 10');
    expect(result).toContain('beginner');
    expect(result).toContain('simple explanations');
  });

  it('builds context for advanced user', async () => {
    redis.hgetall.mockResolvedValueOnce({
      total_messages: '500',
      top_intent: 'portfolio_analysis',
      preferred_language: 'en',
      avg_confidence: '0.85',
      last_active: '2026-03-28T10:00:00Z',
    });

    const enricher = new UserProfileEnricher(redis);
    const result = await enricher.buildUserProfileContext('user-123');

    expect(result).toContain('Experience level: advanced');
    expect(result).toContain('concise');
  });

  it('builds context for intermediate user', async () => {
    redis.hgetall.mockResolvedValueOnce({
      total_messages: '100',
      top_intent: 'strategy',
      preferred_language: 'en',
      avg_confidence: '0.6',
      last_active: '2026-03-28T10:00:00Z',
    });

    const enricher = new UserProfileEnricher(redis);
    const result = await enricher.buildUserProfileContext('user-123');

    expect(result).toContain('Experience level: intermediate');
    // intermediate has no special note
    expect(result).not.toContain('simple explanations');
    expect(result).not.toContain('concise');
  });

  it('uses correct Redis key prefix', async () => {
    redis.hgetall.mockResolvedValueOnce({});
    const enricher = new UserProfileEnricher(redis);
    await enricher.buildUserProfileContext('user-xyz');
    expect(redis.hgetall).toHaveBeenCalledWith('user-profile:user-xyz');
  });

  it('handles Redis errors silently', async () => {
    redis.hgetall.mockRejectedValueOnce(new Error('connection lost'));
    const enricher = new UserProfileEnricher(redis);
    const result = await enricher.buildUserProfileContext('user-123');
    expect(result).toBe('');
  });

  it('defaults to en language when missing', async () => {
    redis.hgetall.mockResolvedValueOnce({
      total_messages: '50',
      top_intent: 'test',
      avg_confidence: '0.5',
    });

    const enricher = new UserProfileEnricher(redis);
    const result = await enricher.buildUserProfileContext('user-123');
    expect(result).toContain('Preferred language: en');
  });
});

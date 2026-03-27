/**
 * Tests for data freshness SLA computation (P2).
 */

import { describe, it, expect } from 'vitest';
import { computeDataFreshness } from '../services/sensors/market-sensor.js';

const NOW = new Date('2026-03-25T15:00:00Z');

function minutesAgo(min: number): string {
  return new Date(NOW.getTime() - min * 60_000).toISOString();
}

describe('computeDataFreshness', () => {
  it('returns "fresh" when all data is recent', () => {
    const result = computeDataFreshness(
      minutesAgo(5),   // snapshot 5 min ago
      minutesAgo(10),  // sentiment 10 min ago
      minutesAgo(30),  // news 30 min ago
      NOW,
    );

    expect(result.status).toBe('fresh');
    expect(result.snapshot_age_minutes).toBe(5);
    expect(result.sentiment_age_minutes).toBe(10);
    expect(result.news_age_minutes).toBe(30);
  });

  it('returns "acceptable" when some data is moderately old', () => {
    const result = computeDataFreshness(
      minutesAgo(20),  // snapshot 20 min ago (> 10 fresh, <= 30 acceptable)
      minutesAgo(15),  // sentiment 15 min ago (fresh)
      minutesAgo(50),  // news 50 min ago (fresh)
      NOW,
    );

    expect(result.status).toBe('acceptable');
    expect(result.snapshot_age_minutes).toBe(20);
  });

  it('returns "stale" when snapshot is old', () => {
    const result = computeDataFreshness(
      minutesAgo(60),   // snapshot 60 min ago (> 30 acceptable, <= 120 stale)
      minutesAgo(10),   // sentiment fresh
      minutesAgo(30),   // news fresh
      NOW,
    );

    expect(result.status).toBe('stale');
  });

  it('returns "expired" when snapshot is very old', () => {
    const result = computeDataFreshness(
      minutesAgo(150),  // snapshot 150 min ago (> 120 stale → expired)
      minutesAgo(10),
      minutesAgo(30),
      NOW,
    );

    expect(result.status).toBe('expired');
  });

  it('returns "expired" when no data exists (null timestamps)', () => {
    const result = computeDataFreshness(null, null, null, NOW);

    expect(result.status).toBe('expired');
    expect(result.snapshot_age_minutes).toBe(-1);
    expect(result.sentiment_age_minutes).toBe(-1);
    expect(result.news_age_minutes).toBe(-1);
    expect(result.summary).toContain('EXPIRED');
  });

  it('uses worst status across all data sources', () => {
    // Snapshot is fresh, but sentiment is stale
    const result = computeDataFreshness(
      minutesAgo(5),    // snapshot fresh
      minutesAgo(100),  // sentiment 100 min (> 60 acceptable → stale)
      minutesAgo(30),   // news fresh
      NOW,
    );

    expect(result.status).toBe('stale');
  });

  it('handles mixed null and valid timestamps', () => {
    const result = computeDataFreshness(
      minutesAgo(5),   // snapshot fresh
      null,             // no sentiment → expired
      minutesAgo(30),  // news fresh
      NOW,
    );

    expect(result.status).toBe('expired');
    expect(result.sentiment_age_minutes).toBe(-1);
    expect(result.snapshot_age_minutes).toBe(5);
  });

  it('includes human-readable summary', () => {
    const result = computeDataFreshness(
      minutesAgo(5),
      minutesAgo(10),
      minutesAgo(30),
      NOW,
    );

    expect(result.summary).toContain('FRESH');
    expect(result.summary).toContain('snapshot: 5min');
    expect(result.summary).toContain('sentiment: 10min');
    expect(result.summary).toContain('news: 30min');
  });

  it('handles invalid date strings gracefully', () => {
    const result = computeDataFreshness(
      'not-a-date',
      minutesAgo(10),
      minutesAgo(30),
      NOW,
    );

    expect(result.snapshot_age_minutes).toBe(-1);
    expect(result.status).toBe('expired');
  });

  // Sentiment-specific thresholds
  it('classifies sentiment as acceptable at 30min (> 20 fresh threshold)', () => {
    // Sentiment: fresh=20, acceptable=60, stale=240
    // 30min > 20 → acceptable, worst of all sources → overall acceptable
    const result = computeDataFreshness(
      minutesAgo(5),    // snapshot fresh
      minutesAgo(30),   // sentiment > 20 → acceptable
      minutesAgo(30),   // news < 60 → fresh
      NOW,
    );
    expect(result.status).toBe('acceptable');
  });

  // News-specific thresholds
  it('classifies news as stale beyond 120min', () => {
    const result = computeDataFreshness(
      minutesAgo(5),    // fresh
      minutesAgo(10),   // fresh
      minutesAgo(200),  // > 120 acceptable, <= 480 stale
      NOW,
    );

    expect(result.status).toBe('stale');
  });

  it('classifies news as expired beyond 480min', () => {
    const result = computeDataFreshness(
      minutesAgo(5),
      minutesAgo(10),
      minutesAgo(500),
      NOW,
    );

    expect(result.status).toBe('expired');
  });
});

/**
 * buildQueryIntentCard Branch Coverage Tests
 *
 * The function lives in `streaming-hsm-bridge.ts` (the exported one — there's also a
 * dead-code copy in chat-handler-v2.ts that we don't test). It returns a card payload
 * for the Card Pipeline based on a detected query intent, fetching from repos directly
 * (zero AI tokens for these "I just need a list" intents).
 *
 * Coverage strategy: build a minimal mock `container` with stubbed repos per branch,
 * call buildQueryIntentCard, and assert on the card_type + structural shape.
 *
 * Branches under test:
 * - 'today-tasks'    → task_today  (DB: dailyTaskRepo.findByDateAndUser)
 * - 'goal-progress'  → goal_progress  (DB: goalRepo.findByUserId)
 * - 'report-list'    → report_list  (DB: reportRepo.findByUserId)
 * - 'market-news'    → market_news  (DB: marketRepo.findNews; falls back to adapter)
 * - 'news-analysis'  → news_analysis  (DB+adapter; computes sentiment score)
 * - 'analyze-news'   → news_impact   (DB+adapter; computes sentiment score)
 * - default          → null
 *
 * Plus error-resilience: thrown errors return null instead of crashing the request.
 */

import { describe, it, expect, vi } from 'vitest';
import type { Container } from '../container.js';
import { buildQueryIntentCard } from '../modules/chat/streaming-hsm-bridge.js';

const USER_ID = 'user-test-123';

// ─── Minimal Mock Builders ─────────────────────────────────────────────────

interface MockContainer {
  dailyTaskRepo?: { findByDateAndUser: ReturnType<typeof vi.fn> };
  goalRepo?: { findByUserId: ReturnType<typeof vi.fn> };
  reportRepo?: { findByUserId: ReturnType<typeof vi.fn> };
  marketRepo?: {
    findNews: ReturnType<typeof vi.fn>;
    insertNews: ReturnType<typeof vi.fn>;
  };
  marketAdapters?: { fetchNews: ReturnType<typeof vi.fn> };
  orchestrator?: { execute: ReturnType<typeof vi.fn> };
}

/** Cast helper: tests use minimal stubs, the real Container has many other fields. */
function mock(container: MockContainer): Container {
  return container as unknown as Container;
}

// ─── 'today-tasks' branch ──────────────────────────────────────────────────

describe('buildQueryIntentCard — today-tasks branch', () => {
  it('returns task_today card with empty stats when no tasks exist', async () => {
    const container = mock({
      dailyTaskRepo: { findByDateAndUser: vi.fn().mockResolvedValue([]) },
    });
    const card = await buildQueryIntentCard('today-tasks', USER_ID, container);

    expect(card).not.toBeNull();
    expect(card!.card_type).toBe('task_today');
    expect(card!.title).toBe('今日任务');
    const data = card!.data as Record<string, unknown>;
    expect(data.tasks).toEqual([]);
    const stats = data.stats as Record<string, number>;
    expect(stats.total).toBe(0);
    expect(stats.completion_pct).toBe(0);
  });

  it('aggregates status counts: 2 completed, 1 skipped, 1 pending → 50% completion', async () => {
    const rows = [
      { dailyTask: { id: 'd1', category: 'must', status: 'completed' }, task: { title: 'A', actionType: 'buy', targetAsset: 'AAPL', targetQuantity: '10', description: null } },
      { dailyTask: { id: 'd2', category: 'should', status: 'completed' }, task: { title: 'B', actionType: 'sell', targetAsset: 'MSFT', targetQuantity: '5', description: null } },
      { dailyTask: { id: 'd3', category: 'should', status: 'skipped' }, task: { title: 'C', actionType: 'monitor', targetAsset: null, targetQuantity: null, description: null } },
      { dailyTask: { id: 'd4', category: 'could', status: 'pending' }, task: { title: 'D', actionType: 'research', targetAsset: 'GOOG', targetQuantity: null, description: 'why' } },
    ];
    const container = mock({
      dailyTaskRepo: { findByDateAndUser: vi.fn().mockResolvedValue(rows) },
    });
    const card = await buildQueryIntentCard('today-tasks', USER_ID, container);

    const stats = (card!.data as Record<string, unknown>).stats as Record<string, number>;
    expect(stats.total).toBe(4);
    expect(stats.completed).toBe(2);
    expect(stats.skipped).toBe(1);
    expect(stats.pending).toBe(1);
    expect(stats.completion_pct).toBe(50);
  });

  it('preserves all task fields including null/optional ones', async () => {
    const rows = [
      { dailyTask: { id: 'd1', category: 'must', status: 'pending' }, task: { title: 'Buy AAPL', actionType: 'buy', targetAsset: 'AAPL', targetQuantity: '10', description: 'rationale here' } },
    ];
    const container = mock({
      dailyTaskRepo: { findByDateAndUser: vi.fn().mockResolvedValue(rows) },
    });
    const card = await buildQueryIntentCard('today-tasks', USER_ID, container);

    const tasks = ((card!.data as Record<string, unknown>).tasks) as Array<Record<string, unknown>>;
    expect(tasks[0]!.daily_task_id).toBe('d1');
    expect(tasks[0]!.title).toBe('Buy AAPL');
    expect(tasks[0]!.target_asset).toBe('AAPL');
    expect(tasks[0]!.rationale).toBe('rationale here');
    // strategy_name is intentionally null in this builder (not joined)
    expect(tasks[0]!.strategy_name).toBeNull();
  });

  it('returns null when repo throws', async () => {
    const container = mock({
      dailyTaskRepo: { findByDateAndUser: vi.fn().mockRejectedValue(new Error('db down')) },
    });
    const card = await buildQueryIntentCard('today-tasks', USER_ID, container);
    expect(card).toBeNull();
  });
});

// ─── 'goal-progress' branch ────────────────────────────────────────────────

describe('buildQueryIntentCard — goal-progress branch', () => {
  it('returns null when user has no goals', async () => {
    const container = mock({
      goalRepo: { findByUserId: vi.fn().mockResolvedValue([]) },
    });
    const card = await buildQueryIntentCard('goal-progress', USER_ID, container);
    expect(card).toBeNull();
  });

  it('computes progress_pct from currentAmount / targetAmount', async () => {
    const goals = [{
      id: 'g1', title: '退休', targetAmount: '100000', currentAmount: '25000',
      targetDate: null, status: 'active',
    }];
    const container = mock({
      goalRepo: { findByUserId: vi.fn().mockResolvedValue(goals) },
    });
    const card = await buildQueryIntentCard('goal-progress', USER_ID, container);

    expect(card!.card_type).toBe('goal_progress');
    const data = card!.data as Record<string, unknown>;
    expect(data.target_amount).toBe(100000);
    expect(data.current_amount).toBe(25000);
    expect(data.progress_pct).toBe(25);
    expect(data.needs_progress_update).toBe(false);
  });

  it('sets needs_progress_update=true and progress_pct=null when currentAmount missing', async () => {
    const goals = [{
      id: 'g1', title: '退休', targetAmount: '100000', currentAmount: null,
      targetDate: null, status: 'active',
    }];
    const container = mock({
      goalRepo: { findByUserId: vi.fn().mockResolvedValue(goals) },
    });
    const card = await buildQueryIntentCard('goal-progress', USER_ID, container);

    const data = card!.data as Record<string, unknown>;
    expect(data.current_amount).toBeNull();
    expect(data.progress_pct).toBeNull();
    expect(data.needs_progress_update).toBe(true);
  });

  it('computes days_remaining when targetDate is set', async () => {
    const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const goals = [{
      id: 'g1', title: 'Goal', targetAmount: '1000', currentAmount: '100',
      targetDate: future, status: 'active',
    }];
    const container = mock({
      goalRepo: { findByUserId: vi.fn().mockResolvedValue(goals) },
    });
    const card = await buildQueryIntentCard('goal-progress', USER_ID, container);
    const data = card!.data as Record<string, unknown>;
    expect(data.target_date).toBe(future);
    // Allow ±1 day for timezone/midnight rounding
    expect(data.days_remaining as number).toBeGreaterThanOrEqual(29);
    expect(data.days_remaining as number).toBeLessThanOrEqual(31);
  });

  it('sets days_remaining=null when targetDate is missing', async () => {
    const goals = [{
      id: 'g1', title: 'Goal', targetAmount: '1000', currentAmount: '100',
      targetDate: null, status: 'active',
    }];
    const container = mock({
      goalRepo: { findByUserId: vi.fn().mockResolvedValue(goals) },
    });
    const card = await buildQueryIntentCard('goal-progress', USER_ID, container);
    const data = card!.data as Record<string, unknown>;
    expect(data.days_remaining).toBeNull();
  });
});

// ─── 'report-list' branch ──────────────────────────────────────────────────

describe('buildQueryIntentCard — report-list branch', () => {
  it('returns null when no reports exist', async () => {
    const container = mock({
      reportRepo: { findByUserId: vi.fn().mockResolvedValue([]) },
    });
    const card = await buildQueryIntentCard('report-list', USER_ID, container);
    expect(card).toBeNull();
  });

  it('extracts overall_score from JSON content metrics', async () => {
    const reports = [{
      id: 'r1', reportType: 'weekly', periodStart: '2026-04-01', periodEnd: '2026-04-07',
      status: 'completed', createdAt: '2026-04-08T00:00:00Z',
      content: JSON.stringify({ metrics: { overall_score: 87 } }),
    }];
    const container = mock({
      reportRepo: { findByUserId: vi.fn().mockResolvedValue(reports) },
    });
    const card = await buildQueryIntentCard('report-list', USER_ID, container);

    expect(card!.card_type).toBe('report_list');
    const items = ((card!.data as Record<string, unknown>).reports) as Array<Record<string, unknown>>;
    expect(items[0]!.overall_score).toBe(87);
    expect(items[0]!.type_label).toBe('周报');
  });

  it('handles malformed JSON in content gracefully (overall_score=null)', async () => {
    const reports = [{
      id: 'r1', reportType: 'daily', periodStart: '2026-04-08', periodEnd: '2026-04-08',
      status: 'completed', createdAt: '2026-04-08T00:00:00Z',
      content: '{not valid json',
    }];
    const container = mock({
      reportRepo: { findByUserId: vi.fn().mockResolvedValue(reports) },
    });
    const card = await buildQueryIntentCard('report-list', USER_ID, container);
    const items = ((card!.data as Record<string, unknown>).reports) as Array<Record<string, unknown>>;
    expect(items[0]!.overall_score).toBeNull();
    // Other fields still populated correctly
    expect(items[0]!.type_label).toBe('日报');
  });

  it('falls back to raw reportType when type label not in dictionary', async () => {
    const reports = [{
      id: 'r1', reportType: 'custom_quarterly_review', periodStart: '2026-01-01', periodEnd: '2026-03-31',
      status: 'completed', createdAt: '2026-04-01T00:00:00Z', content: null,
    }];
    const container = mock({
      reportRepo: { findByUserId: vi.fn().mockResolvedValue(reports) },
    });
    const card = await buildQueryIntentCard('report-list', USER_ID, container);
    const items = ((card!.data as Record<string, unknown>).reports) as Array<Record<string, unknown>>;
    expect(items[0]!.type_label).toBe('custom_quarterly_review');
  });
});

// ─── 'market-news' branch ──────────────────────────────────────────────────

describe('buildQueryIntentCard — market-news branch', () => {
  it('returns market_news card from DB when articles exist', async () => {
    const articles = [
      { title: 'Fed Holds Rates', summary: 'No change', sourceName: 'Reuters', sourceUrl: 'https://r.com/1', publishedAt: '2026-04-17T12:00:00Z', sentiment: 'neutral', symbols: ['SPY'] },
      { title: 'AAPL Beats Earnings', summary: 'Strong Q1', sourceName: 'CNBC', sourceUrl: 'https://c.com/2', publishedAt: '2026-04-17T11:00:00Z', sentiment: 'positive', symbols: ['AAPL'] },
    ];
    const container = mock({
      marketRepo: {
        findNews: vi.fn().mockResolvedValue(articles),
        insertNews: vi.fn(),
      },
      marketAdapters: { fetchNews: vi.fn() },
    });
    const card = await buildQueryIntentCard('market-news', USER_ID, container);

    expect(card!.card_type).toBe('market_news');
    const data = card!.data as Record<string, unknown>;
    expect(data.symbol).toBeNull();
    const list = data.articles as Array<Record<string, unknown>>;
    expect(list).toHaveLength(2);
    expect(list[0]!.title).toBe('Fed Holds Rates');
    expect(list[1]!.sentiment).toBe('positive');
  });

  it('falls back to adapter when DB has insufficient articles, then re-queries DB', async () => {
    const fresh = [
      { title: 'Breaking', summary: 'News', sourceName: 'AP', sourceUrl: 'https://ap.com/1', publishedAt: '2026-04-17', sentiment: 'neutral', symbols: ['SPY'], relevanceScore: 0.8 },
      { title: 'More', summary: 'Update', sourceName: 'AP', sourceUrl: 'https://ap.com/2', publishedAt: '2026-04-17', sentiment: 'positive', symbols: ['QQQ'], relevanceScore: 0.7 },
      { title: 'Third', summary: 'Item', sourceName: 'AP', sourceUrl: 'https://ap.com/3', publishedAt: '2026-04-17', sentiment: 'negative', symbols: [], relevanceScore: 0.6 },
    ];
    const container = mock({
      marketRepo: {
        findNews: vi.fn().mockResolvedValue([]), // empty initially, doesn't matter — fallback returns rawItems directly
        insertNews: vi.fn().mockResolvedValue(undefined),
      },
      marketAdapters: { fetchNews: vi.fn().mockResolvedValue(fresh) },
    });
    const card = await buildQueryIntentCard('market-news', USER_ID, container);

    expect(container.marketAdapters!.fetchNews).toHaveBeenCalled();
    expect(container.marketRepo!.insertNews).toHaveBeenCalled();
    expect(card!.card_type).toBe('market_news');
    const list = (card!.data as Record<string, unknown>).articles as unknown[];
    expect(list).toHaveLength(3);
  });

  it('returns null when DB has nothing AND adapter returns empty', async () => {
    const container = mock({
      marketRepo: {
        findNews: vi.fn().mockResolvedValue([]),
        insertNews: vi.fn(),
      },
      marketAdapters: { fetchNews: vi.fn().mockResolvedValue([]) },
    });
    const card = await buildQueryIntentCard('market-news', USER_ID, container);
    expect(card).toBeNull();
  });

  it('passes through ticker filter to subtitle and symbol field', async () => {
    // Need >= 2 articles for symbol-filtered DB path (fetchNewsWithFallback line 1245)
    const articles = [
      { title: 'AAPL Q1 Beat', summary: null, sourceName: 'X', sourceUrl: 'https://x.com/1', publishedAt: '2026-04-17', sentiment: 'positive', symbols: ['AAPL'] },
      { title: 'AAPL Stock Up', summary: null, sourceName: 'Y', sourceUrl: 'https://y.com/2', publishedAt: '2026-04-17', sentiment: 'positive', symbols: ['AAPL'] },
    ];
    const container = mock({
      marketRepo: {
        findNews: vi.fn().mockResolvedValue(articles),
        insertNews: vi.fn(),
      },
      marketAdapters: { fetchNews: vi.fn() },
    });
    const card = await buildQueryIntentCard('market-news', USER_ID, container, ['AAPL']);

    expect(card).not.toBeNull();
    expect(card!.title).toBe('AAPL News');
    expect((card!.data as Record<string, unknown>).symbol).toBe('AAPL');
  });
});

// ─── 'news-analysis' branch ────────────────────────────────────────────────

describe('buildQueryIntentCard — news-analysis branch', () => {
  it('computes bullish overall sentiment when positive articles dominate', async () => {
    const articles = Array.from({ length: 10 }, (_, i) => ({
      title: `Article ${i}`,
      summary: 's', sourceName: 'X', sourceUrl: `https://x.com/${i}`, publishedAt: '2026-04-17',
      // 8 positive, 1 negative, 1 neutral → score = (8*100 + 1*50)/10 = 85 → bullish
      sentiment: i < 8 ? 'positive' : (i === 8 ? 'negative' : 'neutral'),
      symbols: [],
    }));
    const container = mock({
      marketRepo: {
        findNews: vi.fn().mockResolvedValue(articles),
        insertNews: vi.fn(),
      },
      marketAdapters: { fetchNews: vi.fn() },
    });
    const card = await buildQueryIntentCard('news-analysis', USER_ID, container);

    expect(card!.card_type).toBe('news_analysis');
    const data = card!.data as Record<string, unknown>;
    expect(data.overall_sentiment).toBe('bullish');
    expect(data.sentiment_score).toBeGreaterThan(65);
  });

  it('computes bearish overall sentiment when negative articles dominate', async () => {
    const articles = Array.from({ length: 10 }, (_, i) => ({
      title: `A${i}`, summary: null, sourceName: 'X', sourceUrl: `https://x.com/${i}`, publishedAt: '2026-04-17',
      sentiment: i < 9 ? 'negative' : 'positive',
      symbols: [],
    }));
    const container = mock({
      marketRepo: { findNews: vi.fn().mockResolvedValue(articles), insertNews: vi.fn() },
      marketAdapters: { fetchNews: vi.fn() },
    });
    const card = await buildQueryIntentCard('news-analysis', USER_ID, container);
    const data = card!.data as Record<string, unknown>;
    expect(data.overall_sentiment).toBe('bearish');
    expect(data.sentiment_score).toBeLessThan(35);
  });

  it('returns mixed sentiment for balanced distribution', async () => {
    const articles = Array.from({ length: 6 }, (_, i) => ({
      title: `A${i}`, summary: null, sourceName: 'X', sourceUrl: `https://x.com/${i}`, publishedAt: '2026-04-17',
      // 2 positive, 2 negative, 2 neutral → score = (2*100 + 2*50)/6 = 50 → mixed
      sentiment: i < 2 ? 'positive' : i < 4 ? 'negative' : 'neutral',
      symbols: [],
    }));
    const container = mock({
      marketRepo: { findNews: vi.fn().mockResolvedValue(articles), insertNews: vi.fn() },
      marketAdapters: { fetchNews: vi.fn() },
    });
    const card = await buildQueryIntentCard('news-analysis', USER_ID, container);
    const data = card!.data as Record<string, unknown>;
    expect(data.overall_sentiment).toBe('mixed');
  });

  it('limits insights to first 5 articles', async () => {
    const articles = Array.from({ length: 10 }, (_, i) => ({
      title: `Headline ${i}`, summary: 'sum', sourceName: 'X', sourceUrl: `https://x.com/${i}`, publishedAt: '2026-04-17',
      sentiment: 'neutral', symbols: [],
    }));
    const container = mock({
      marketRepo: { findNews: vi.fn().mockResolvedValue(articles), insertNews: vi.fn() },
      marketAdapters: { fetchNews: vi.fn() },
    });
    const card = await buildQueryIntentCard('news-analysis', USER_ID, container);
    const insights = (card!.data as Record<string, unknown>).insights as unknown[];
    expect(insights).toHaveLength(5);
  });
});

// ─── 'analyze-news' branch (alias for news_impact card) ────────────────────

describe('buildQueryIntentCard — analyze-news branch', () => {
  it('returns news_impact card with mapped news items', async () => {
    const articles = [
      { title: 'Fed Pause', summary: 's', sourceName: 'Reuters', sourceUrl: 'https://r.com/1', publishedAt: '2026-04-17', sentiment: 'neutral', symbols: ['SPY'] },
      { title: 'AAPL Down', summary: 's', sourceName: 'CNBC', sourceUrl: 'https://c.com/2', publishedAt: '2026-04-17', sentiment: 'negative', symbols: ['AAPL'] },
    ];
    const container = mock({
      marketRepo: { findNews: vi.fn().mockResolvedValue(articles), insertNews: vi.fn() },
      marketAdapters: { fetchNews: vi.fn() },
    });
    const card = await buildQueryIntentCard('analyze-news', USER_ID, container);

    expect(card!.card_type).toBe('news_impact');
    const data = card!.data as Record<string, unknown>;
    const news = data.news as Array<Record<string, unknown>>;
    expect(news).toHaveLength(2);
    expect(news[0]!.headline).toBe('Fed Pause');
    expect(news[1]!.sentiment).toBe('bearish'); // 'negative' → 'bearish'
    expect(typeof data.sentiment_score).toBe('number');
  });
});

// ─── default + error paths ─────────────────────────────────────────────────

describe('buildQueryIntentCard — fallthrough paths', () => {
  it('returns null for unknown intent', async () => {
    const card = await buildQueryIntentCard('unknown-intent-xyz', USER_ID, mock({}));
    expect(card).toBeNull();
  });

  it('returns null when goalRepo throws (top-level catch)', async () => {
    const container = mock({
      goalRepo: { findByUserId: vi.fn().mockRejectedValue(new Error('connection lost')) },
    });
    const card = await buildQueryIntentCard('goal-progress', USER_ID, container);
    expect(card).toBeNull();
  });

  it('returns null when reportRepo throws (top-level catch)', async () => {
    const container = mock({
      reportRepo: { findByUserId: vi.fn().mockRejectedValue(new Error('schema drift')) },
    });
    const card = await buildQueryIntentCard('report-list', USER_ID, container);
    expect(card).toBeNull();
  });
});

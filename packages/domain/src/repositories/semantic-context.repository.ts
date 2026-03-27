import { eq, desc, and, gte, sql } from 'drizzle-orm';
import { semanticContextSnapshots, semanticFeedbackSignals } from '../schema/semantic-context.js';
import type { DatabaseClient } from '../db.js';

/**
 * DTO for creating a semantic context snapshot.
 * Matches the EnrichedContext interface from message-decomposer.ts.
 */
export interface CreateSemanticContextDTO {
  userId: string;
  conversationId?: string | null;
  tickers: Array<{ ticker: string; confidence: number; source: string }>;
  sectors: Array<{ code: string; name_en: string; name_zh: string; confidence: number; etf?: string; top_tickers: string[] }>;
  styleHints: Array<{ code: string; name_en: string; name_zh: string; confidence: number; implied_risk?: string }>;
  riskPreference: string | null;
  timeHorizon: string | null;
  dialogAct: string;
  isComplex: boolean;
}

/**
 * Aggregated user preferences derived from recent EC snapshots.
 * Used to augment sparse current-message EC with cross-session signals.
 */
export interface AggregatedPreferences {
  /** Tickers mentioned across recent sessions, ordered by frequency */
  topTickers: string[];
  /** Sectors mentioned across recent sessions, ordered by frequency */
  topSectors: Array<{ code: string; name_en: string; name_zh: string }>;
  /** Most recently expressed style hints */
  recentStyles: Array<{ code: string; name_en: string; name_zh: string }>;
  /** Most recently expressed risk preference */
  riskPreference: string | null;
  /** Most recently expressed time horizon */
  timeHorizon: string | null;
  /** Number of snapshots aggregated */
  snapshotCount: number;
}

export class SemanticContextRepository {
  constructor(private db: DatabaseClient) {}

  /** Persist an EC snapshot. Only stores if it has meaningful signals. */
  async create(dto: CreateSemanticContextDTO) {
    // Skip persisting empty/noise snapshots (no tickers, no sectors, no risk, no horizon)
    const hasSignals =
      dto.tickers.length > 0 ||
      dto.sectors.length > 0 ||
      dto.styleHints.length > 0 ||
      dto.riskPreference != null ||
      dto.timeHorizon != null;

    if (!hasSignals) return null;

    const [row] = await this.db
      .insert(semanticContextSnapshots)
      .values({
        userId: dto.userId,
        conversationId: dto.conversationId ?? null,
        tickers: dto.tickers as unknown as Array<{ ticker: string; confidence: number; source: string }>,
        sectors: dto.sectors as unknown as Array<{ code: string; name_en: string; name_zh: string; confidence: number; etf?: string; top_tickers: string[] }>,
        styleHints: dto.styleHints as unknown as Array<{ code: string; name_en: string; name_zh: string; confidence: number; implied_risk?: string }>,
        riskPreference: dto.riskPreference,
        timeHorizon: dto.timeHorizon,
        dialogAct: dto.dialogAct,
        isComplex: dto.isComplex,
      })
      .returning();
    return row!;
  }

  /** Find the most recent snapshots for a user. */
  async findRecent(userId: string, limit = 10) {
    return this.db
      .select()
      .from(semanticContextSnapshots)
      .where(eq(semanticContextSnapshots.userId, userId))
      .orderBy(desc(semanticContextSnapshots.createdAt))
      .limit(limit);
  }

  /** Find snapshots for a specific conversation. */
  async findByConversation(conversationId: string) {
    return this.db
      .select()
      .from(semanticContextSnapshots)
      .where(eq(semanticContextSnapshots.conversationId, conversationId))
      .orderBy(desc(semanticContextSnapshots.createdAt));
  }

  /**
   * Aggregate recent EC snapshots into a single preference profile.
   *
   * Reads the last N snapshots (default 20, within the last 30 days),
   * counts ticker/sector frequency, and picks the most recent risk/horizon.
   */
  async aggregatePreferences(userId: string, limit = 20): Promise<AggregatedPreferences> {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const rows = await this.db
      .select()
      .from(semanticContextSnapshots)
      .where(
        and(
          eq(semanticContextSnapshots.userId, userId),
          gte(semanticContextSnapshots.createdAt, thirtyDaysAgo),
        ),
      )
      .orderBy(desc(semanticContextSnapshots.createdAt))
      .limit(limit);

    if (rows.length === 0) {
      return {
        topTickers: [],
        topSectors: [],
        recentStyles: [],
        riskPreference: null,
        timeHorizon: null,
        snapshotCount: 0,
      };
    }

    // Aggregate tickers by frequency
    const tickerCounts = new Map<string, number>();
    for (const row of rows) {
      const tickers = row.tickers as Array<{ ticker: string }> | null;
      if (tickers) {
        for (const t of tickers) {
          tickerCounts.set(t.ticker, (tickerCounts.get(t.ticker) ?? 0) + 1);
        }
      }
    }
    const topTickers = [...tickerCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([ticker]) => ticker);

    // Aggregate sectors by frequency
    const sectorCounts = new Map<string, { code: string; name_en: string; name_zh: string; count: number }>();
    for (const row of rows) {
      const sectors = row.sectors as Array<{ code: string; name_en: string; name_zh: string }> | null;
      if (sectors) {
        for (const s of sectors) {
          const existing = sectorCounts.get(s.code);
          if (existing) {
            existing.count++;
          } else {
            sectorCounts.set(s.code, { code: s.code, name_en: s.name_en, name_zh: s.name_zh, count: 1 });
          }
        }
      }
    }
    const topSectors = [...sectorCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map(({ code, name_en, name_zh }) => ({ code, name_en, name_zh }));

    // Most recent style hints (from most recent snapshot that has them)
    const recentStyles: Array<{ code: string; name_en: string; name_zh: string }> = [];
    for (const row of rows) {
      const styles = row.styleHints as Array<{ code: string; name_en: string; name_zh: string }> | null;
      if (styles && styles.length > 0) {
        recentStyles.push(...styles.map(s => ({ code: s.code, name_en: s.name_en, name_zh: s.name_zh })));
        break; // Only take from most recent
      }
    }

    // Most recent non-null risk preference
    let riskPreference: string | null = null;
    for (const row of rows) {
      if (row.riskPreference) {
        riskPreference = row.riskPreference;
        break;
      }
    }

    // Most recent non-null time horizon
    let timeHorizon: string | null = null;
    for (const row of rows) {
      if (row.timeHorizon) {
        timeHorizon = row.timeHorizon;
        break;
      }
    }

    return {
      topTickers,
      topSectors,
      recentStyles,
      riskPreference,
      timeHorizon,
      snapshotCount: rows.length,
    };
  }

  /** Delete all snapshots for a user (GDPR). */
  async deleteByUserId(userId: string) {
    await this.db
      .delete(semanticContextSnapshots)
      .where(eq(semanticContextSnapshots.userId, userId));
    await this.db
      .delete(semanticFeedbackSignals)
      .where(eq(semanticFeedbackSignals.userId, userId));
  }

  // ── Feedback Signals (Phase 5) ──────────────────────────

  /** Record a feedback signal from a user action (task completed, strategy accepted, etc.). */
  async recordFeedback(dto: CreateFeedbackSignalDTO) {
    // Skip if no tickers or sectors — can't derive quality signal
    if (dto.tickers.length === 0 && dto.sectors.length === 0) return null;

    const [row] = await this.db
      .insert(semanticFeedbackSignals)
      .values({
        userId: dto.userId,
        signalType: dto.signalType,
        outcome: dto.outcome,
        tickers: dto.tickers,
        sectors: dto.sectors,
        sourceEntityId: dto.sourceEntityId ?? null,
        traceId: dto.traceId ?? null,
      })
      .returning();
    return row!;
  }

  /**
   * Compute feedback quality scores for a user's tickers and sectors.
   *
   * Returns a map of ticker → success_rate and sector → success_rate.
   * Success rate = positive_count / total_count.
   * Only considers signals from the last 30 days.
   */
  async computeFeedbackScores(userId: string): Promise<FeedbackScores> {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const rows = await this.db
      .select()
      .from(semanticFeedbackSignals)
      .where(
        and(
          eq(semanticFeedbackSignals.userId, userId),
          gte(semanticFeedbackSignals.createdAt, thirtyDaysAgo),
        ),
      )
      .orderBy(desc(semanticFeedbackSignals.createdAt))
      .limit(100);

    const tickerStats = new Map<string, { positive: number; total: number }>();
    const sectorStats = new Map<string, { positive: number; total: number }>();

    for (const row of rows) {
      const isPositive = row.outcome === 'positive';
      const tickers = row.tickers as string[] | null;
      const sectors = row.sectors as string[] | null;

      if (tickers) {
        for (const ticker of tickers) {
          const stat = tickerStats.get(ticker) ?? { positive: 0, total: 0 };
          stat.total++;
          if (isPositive) stat.positive++;
          tickerStats.set(ticker, stat);
        }
      }

      if (sectors) {
        for (const sector of sectors) {
          const stat = sectorStats.get(sector) ?? { positive: 0, total: 0 };
          stat.total++;
          if (isPositive) stat.positive++;
          sectorStats.set(sector, stat);
        }
      }
    }

    const tickerScores: Record<string, number> = {};
    for (const [ticker, stat] of tickerStats) {
      tickerScores[ticker] = stat.total >= 2 ? stat.positive / stat.total : 0.5; // Default 0.5 if insufficient data
    }

    const sectorScores: Record<string, number> = {};
    for (const [sector, stat] of sectorStats) {
      sectorScores[sector] = stat.total >= 2 ? stat.positive / stat.total : 0.5;
    }

    return { tickerScores, sectorScores, signalCount: rows.length };
  }
}

/** DTO for recording a feedback signal. */
export interface CreateFeedbackSignalDTO {
  userId: string;
  signalType: 'task_completed' | 'task_skipped' | 'strategy_activated' | 'execution_approved' | 'execution_rejected';
  outcome: 'positive' | 'negative';
  tickers: string[];
  sectors: string[];
  sourceEntityId?: string;
  traceId?: string;
}

/** Feedback quality scores for tickers and sectors. */
export interface FeedbackScores {
  /** ticker → success_rate (0.0 to 1.0) */
  tickerScores: Record<string, number>;
  /** sector → success_rate (0.0 to 1.0) */
  sectorScores: Record<string, number>;
  /** Total feedback signals analyzed */
  signalCount: number;
}

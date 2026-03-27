import { eq, desc, and, avg, min, max, count, sql } from 'drizzle-orm';
import { evalRuns, evalResults } from '../schema/eval.js';
import type { DatabaseClient } from '../db.js';

export class EvalRepository {
  constructor(private db: DatabaseClient) {}

  /** List evaluation runs, newest first. Optionally filter by mode. */
  async findRuns(limit = 20, offset = 0, mode?: string) {
    const query = this.db
      .select()
      .from(evalRuns)
      .orderBy(desc(evalRuns.createdAt))
      .limit(limit)
      .offset(offset);

    if (mode) {
      return this.db
        .select()
        .from(evalRuns)
        .where(eq(evalRuns.mode, mode))
        .orderBy(desc(evalRuns.createdAt))
        .limit(limit)
        .offset(offset);
    }

    return query;
  }

  /** Get a single evaluation run by id. */
  async findRunById(runId: string) {
    const result = await this.db
      .select()
      .from(evalRuns)
      .where(eq(evalRuns.id, runId))
      .limit(1);
    return result[0] ?? null;
  }

  /** Get all results for a run. Optionally filter by dimension. */
  async findResultsByRunId(runId: string, dimension?: string) {
    if (dimension) {
      return this.db
        .select()
        .from(evalResults)
        .where(and(eq(evalResults.runId, runId), eq(evalResults.dimension, dimension)))
        .orderBy(evalResults.testCaseId);
    }

    return this.db
      .select()
      .from(evalResults)
      .where(eq(evalResults.runId, runId))
      .orderBy(evalResults.dimension, evalResults.testCaseId);
  }

  /** Get the latest 10 runs across all modes (for dashboard header). */
  async findLatestRuns(limit = 10) {
    return this.db
      .select()
      .from(evalRuns)
      .orderBy(desc(evalRuns.createdAt))
      .limit(limit);
  }

  /** Get the most recent run for a given mode. */
  async findLatestRunByMode(mode: string) {
    const result = await this.db
      .select()
      .from(evalRuns)
      .where(eq(evalRuns.mode, mode))
      .orderBy(desc(evalRuns.createdAt))
      .limit(1);
    return result[0] ?? null;
  }

  /** Aggregate dimension scores for a specific run (for dashboard). */
  async getDimensionScoresByRunId(runId: string) {
    return this.db
      .select({
        dimension: evalResults.dimension,
        metricName: evalResults.metricName,
        avgScore: avg(evalResults.score),
        minScore: min(evalResults.score),
        maxScore: max(evalResults.score),
        passedCount: sql<number>`SUM(CASE WHEN ${evalResults.passed} = 1 THEN 1 ELSE 0 END)`,
        failedCount: sql<number>`SUM(CASE WHEN ${evalResults.passed} = 0 THEN 1 ELSE 0 END)`,
        total: count(),
      })
      .from(evalResults)
      .where(eq(evalResults.runId, runId))
      .groupBy(evalResults.dimension, evalResults.metricName)
      .orderBy(evalResults.dimension, evalResults.metricName);
  }

  /** Get the last N nightly runs for trend data. */
  async findNightlyTrend(limit = 7) {
    return this.db
      .select({
        id: evalRuns.id,
        createdAt: evalRuns.createdAt,
        totalCases: evalRuns.totalCases,
        passedCases: evalRuns.passedCases,
        failedCases: evalRuns.failedCases,
      })
      .from(evalRuns)
      .where(eq(evalRuns.mode, 'nightly'))
      .orderBy(desc(evalRuns.createdAt))
      .limit(limit);
  }

  /** Get per-metric average scores for a run, for comparison. */
  async getMetricScoresByRunId(runId: string) {
    return this.db
      .select({
        dimension: evalResults.dimension,
        metricName: evalResults.metricName,
        avgScore: avg(evalResults.score),
      })
      .from(evalResults)
      .where(eq(evalResults.runId, runId))
      .groupBy(evalResults.dimension, evalResults.metricName);
  }
}

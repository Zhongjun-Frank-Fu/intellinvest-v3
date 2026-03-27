/**
 * Eval Module — REST API for AI evaluation results.
 *
 * Queries eval_runs and eval_results tables populated by the Python evaluation runner.
 * Uses EvalRepository (Drizzle ORM) instead of raw SQL.
 */
import type { FastifyInstance } from 'fastify';
import type { ModuleDefinition } from '../index.js';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';

export const evalModule: ModuleDefinition = {
  name: 'eval',
  prefix: 'eval',
  register: async (app: FastifyInstance, container: Container) => {
    const evalRepo = container.evalRepo;

    // GET /v3/eval/runs — List evaluation runs
    app.get('/runs', async (request) => {
      const query = request.query as { limit?: string; offset?: string; mode?: string };
      const limit = Math.min(parseInt(query.limit ?? '20', 10), 100);
      const offset = parseInt(query.offset ?? '0', 10);

      const rows = await evalRepo.findRuns(limit, offset, query.mode);

      // Parse summary JSON blobs
      const parsed = rows.map((row) => {
        if (typeof row.summary === 'string') {
          try {
            return { ...row, summary: JSON.parse(row.summary) };
          } catch {
            return row;
          }
        }
        return row;
      });

      return ok(request, parsed);
    });

    // GET /v3/eval/runs/:runId — Get a specific run
    app.get('/runs/:runId', async (request) => {
      const { runId } = request.params as { runId: string };
      const run = await evalRepo.findRunById(runId);

      if (!run) return fail(request, 'NOT_FOUND', 'Evaluation run not found');

      let parsedRun: typeof run & { summary?: unknown } = run;
      if (typeof run.summary === 'string') {
        try {
          parsedRun = { ...run, summary: JSON.parse(run.summary) };
        } catch {
          // keep string as-is
        }
      }

      return ok(request, parsedRun);
    });

    // GET /v3/eval/runs/:runId/results — Detailed results for a run
    app.get('/runs/:runId/results', async (request) => {
      const { runId } = request.params as { runId: string };
      const query = request.query as { dimension?: string; passed?: string };

      let rows = await evalRepo.findResultsByRunId(runId, query.dimension);

      if (query.passed !== undefined) {
        const wantPassed = query.passed === 'true';
        rows = rows.filter((r) => r.passed === wantPassed);
      }

      return ok(request, rows);
    });

    // GET /v3/eval/dashboard — Aggregated dashboard data
    app.get('/dashboard', async (request) => {
      // Latest 10 runs across all modes
      const latestRuns = await evalRepo.findLatestRuns(10);

      // Parse summary blobs on latest runs
      const latestRunsParsed = latestRuns.map((row) => {
        if (typeof row.summary === 'string') {
          try {
            return { ...row, summary: JSON.parse(row.summary) };
          } catch {
            return row;
          }
        }
        return row;
      });

      // Latest nightly run for dimension scores
      const latestNightly = await evalRepo.findLatestRunByMode('nightly');

      let dimensionScores: Awaited<ReturnType<typeof evalRepo.getDimensionScoresByRunId>> = [];
      if (latestNightly) {
        dimensionScores = await evalRepo.getDimensionScoresByRunId(latestNightly.id);
      }

      // Trend: last 7 nightly runs
      const trend = await evalRepo.findNightlyTrend(7);

      return ok(request, { latest_runs: latestRunsParsed, dimension_scores: dimensionScores, trend });
    });

    // GET /v3/eval/compare/:runA/:runB — Compare two runs
    app.get('/compare/:runA/:runB', async (request) => {
      const { runA, runB } = request.params as { runA: string; runB: string };

      const [scoresA, scoresB] = await Promise.all([
        evalRepo.getMetricScoresByRunId(runA),
        evalRepo.getMetricScoresByRunId(runB),
      ]);

      const mapA = new Map(
        scoresA.map((r) => [`${r.dimension}.${r.metricName}`, Number(r.avgScore ?? 0)]),
      );

      const comparison = scoresB.map((row) => {
        const key = `${row.dimension}.${row.metricName}`;
        const avgB = Number(row.avgScore ?? 0);
        const scoreA = mapA.has(key) ? mapA.get(key)! : null;
        const delta = scoreA !== null ? avgB - scoreA : null;
        return {
          dimension: row.dimension,
          metric: row.metricName,
          run_a: scoreA,
          run_b: avgB,
          delta,
          regression: delta !== null && delta < -0.05,
        };
      });

      return ok(request, { run_a: runA, run_b: runB, comparison });
    });
  },
};

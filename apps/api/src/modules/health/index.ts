import type { ModuleDefinition } from '../index.js';
import type { Container } from '../../container.js';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ok } from '../../utils/envelope.js';
import { gte } from 'drizzle-orm';
import { aiRuns } from '@intellinvest/domain/schema';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(resolve(__dirname, '../../../package.json'), 'utf-8'),
) as { version: string };

export const healthModule: ModuleDefinition = {
  name: 'health',
  prefix: 'health',
  register: async (app, container) => {
    // GET /v3/health/openapi.json — Serve the generated OpenAPI 3.1 spec
    app.get('/openapi.json', async () => {
      return app.swagger();
    });

    app.get('/', async (request) => {
      const startMs = Date.now();
      const checks: Record<string, 'ok' | 'degraded' | 'unavailable'> = {};

      // DB check (critical)
      if (container.db) {
        try {
          await container.db.select({ id: aiRuns.id }).from(aiRuns).limit(1);
          checks.db = 'ok';
        } catch {
          checks.db = 'unavailable';
        }
      }

      // Session store check (non-critical)
      if (container.sessionStore) {
        try {
          const sessionOk = await container.sessionStore.isHealthy();
          checks.session_store = sessionOk ? 'ok' : 'degraded';
        } catch {
          checks.session_store = 'degraded';
        }
      }

      // Redis check (non-critical but important for multi-instance)
      if ((container as Record<string, unknown>).redisClient) {
        try {
          const redis = (container as Record<string, unknown>).redisClient as { ping: () => Promise<string> };
          await redis.ping();
          checks.redis = 'ok';
        } catch {
          checks.redis = 'unavailable';
        }
      }

      // AI orchestrator — verify provider is configured
      if (container.orchestrator) {
        try {
          const providers = (container.orchestrator as Record<string, unknown>).providers;
          checks.ai = providers ? 'ok' : 'degraded';
        } catch {
          checks.ai = 'degraded';
        }
      } else {
        checks.ai = 'unavailable';
      }

      // Overall status: only DB is critical; session degradation is warning; AI is optional
      const criticalDown = checks.db === 'unavailable';
      const nonCriticalDegraded = checks.session_store === 'degraded';
      const overallStatus = criticalDown
        ? 'unhealthy'
        : nonCriticalDegraded
          ? 'degraded'
          : 'ok';

      return ok(request, {
        status: overallStatus,
        timestamp: new Date().toISOString(),
        version: pkg.version,
        uptime_s: Math.floor(process.uptime()),
        checks,
        response_ms: Date.now() - startMs,
      });
    });

    // GET /v3/health/budget — Token budget status (admin diagnostic)
    app.get('/budget', async (request) => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const db = container.db;

        // Use Drizzle query builder (same pattern as TokenTracker)
        const allRuns = await db
          .select({
            useCase: aiRuns.useCase,
            tokenInput: aiRuns.tokenInput,
            tokenOutput: aiRuns.tokenOutput,
          })
          .from(aiRuns)
          .where(gte(aiRuns.createdAt, today));

        // Aggregate in JS (simpler than GROUP BY with Drizzle)
        const usageMap = new Map<string, { calls: number; tokens: number }>();
        for (const r of allRuns) {
          const entry = usageMap.get(r.useCase) ?? { calls: 0, tokens: 0 };
          entry.calls++;
          entry.tokens += (r.tokenInput ?? 0) + (r.tokenOutput ?? 0);
          usageMap.set(r.useCase, entry);
        }
        const usageByCase = Array.from(usageMap.entries())
          .map(([uc, data]) => ({ use_case: uc, ...data }))
          .sort((a, b) => b.tokens - a.tokens);

        const dailyTotal = usageByCase.reduce((s, r) => s + r.tokens, 0);

        // Budget limits (from BudgetChecker defaults)
        const limits: Record<string, number> = {
          'chat.respond': 500_000,
          'chat.detect_emotion': 100_000,
          'strategy.generate': 50_000,
          'goal.setup': 30_000,
          'memory.extract': 20_000,
        };

        const useCaseStatus = usageByCase.map(r => {
          const limit = limits[r.use_case] ?? 50_000;
          const pct = r.tokens / limit;
          return {
            use_case: r.use_case,
            calls: r.calls,
            tokens: r.tokens,
            limit,
            usage_pct: Math.round(pct * 100),
            status: pct >= 1.0 ? 'exceeded' : pct >= 0.8 ? 'warning' : 'ok',
          };
        });

        const globalLimit = container.env?.AI_BUDGET_DAILY_TOKENS ?? 500_000;
        const globalPct = dailyTotal / globalLimit;

        return ok(request, {
          date: today,
          global: {
            tokens: dailyTotal,
            limit: globalLimit,
            usage_pct: Math.round(globalPct * 100),
            status: globalPct >= 1.0 ? 'exceeded' : globalPct >= 0.8 ? 'warning' : 'ok',
          },
          use_cases: useCaseStatus,
        });
      } catch {
        return ok(request, { date: new Date().toISOString().slice(0, 10), global: { tokens: 0, limit: 0, status: 'unknown' }, use_cases: [] });
      }
    });

    // GET /v3/health/intent-misses — Intent detection miss report
    app.get('/intent-misses', async (request) => {
      try {
        const { IntentLogger } = await import('../chat/hsm/intent-logger.js');
        const logger = new IntentLogger(container.db);
        const query = request.query as { days?: string };
        const days = Math.min(parseInt(query.days ?? '7', 10), 90);
        const report = await logger.getMissReport(days);
        return ok(request, report);
      } catch {
        return ok(request, {
          period: '7d',
          total_logged: 0,
          total_misses: 0,
          total_low_confidence: 0,
          total_feedback: 0,
          miss_rate_pct: 0,
          top_patterns: [],
          language_breakdown: {},
        });
      }
    });
  },
};

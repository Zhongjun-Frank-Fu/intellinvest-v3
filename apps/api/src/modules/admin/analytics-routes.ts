/**
 * Admin Analytics Routes — P04-S15-T02
 *
 * 7 analytics endpoints backed by TimescaleDB materialized views:
 *   1. GET /analytics/intent-distribution — intent frequency + confidence
 *   2. GET /analytics/session-quality — quality scores over time
 *   3. GET /analytics/card-usage — card type usage ranking
 *   4. GET /analytics/ai-cost — command volume (cost proxy)
 *   5. GET /analytics/alerts — real-time alert feed
 *   6. GET /analytics/user-activity — active user metrics
 *   7. GET /analytics/system-health — system health snapshot
 *
 * All endpoints require admin role. Responses are cached via AnalyticsCache.
 * Only available when FF_ADMIN_ANALYTICS=true.
 */
import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { requireRole } from '../../utils/permissions.js';
import { AnalyticsCache } from '../../utils/analytics-cache.js';

/** Valid period values for time-range queries */
const VALID_PERIODS: Record<string, string> = {
  '24h': "INTERVAL '24 hours'",
  '7d': "INTERVAL '7 days'",
  '30d': "INTERVAL '30 days'",
  '90d': "INTERVAL '90 days'",
};

/**
 * Typed raw SQL executor for OLAP queries.
 * These routes only run in production (TimescaleDB) behind FF_ADMIN_ANALYTICS,
 * never in development SQLite. The cast is safe because PostgreSQL Drizzle
 * instances expose .execute() for raw SQL.
 */
interface OlapExecutor {
  execute(query: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export async function analyticsRoutes(app: FastifyInstance, container: Container) {
  const adminHooks = {
    onRequest: [app.authenticate],
    preHandler: [requireRole('admin')],
  };

  // Cast db for raw OLAP SQL — only used when FF_ADMIN_ANALYTICS=true (production PG)
  const olapDb = container.db as unknown as OlapExecutor;

  // Create cache instance — uses container.redis if available
  const cache = new AnalyticsCache((container as any).redis ?? null);

  // Helper: validate period param
  function parsePeriod(period: string | undefined, allowed: string[], defaultPeriod: string): string {
    const p = period ?? defaultPeriod;
    if (!allowed.includes(p)) return defaultPeriod;
    return p;
  }

  // ══════════════════════════════════════════════════════════
  // 1. GET /analytics/intent-distribution
  // ══════════════════════════════════════════════════════════
  app.get<{ Querystring: { period?: string } }>(
    '/analytics/intent-distribution',
    adminHooks,
    async (request) => {
      if (!container.env.FF_ADMIN_ANALYTICS) {
        return fail(request, 'FEATURE_DISABLED', 'Admin analytics is not enabled');
      }

      const period = parsePeriod(request.query.period, ['7d', '30d'], '7d');

      // Check cache
      const cached = await cache.get<unknown>('intent-distribution', period);
      if (cached) {
        return ok(request, cached, undefined, { data_source: 'cache' });
      }

      try {
        const interval = VALID_PERIODS[period]!;
        const result = await olapDb.execute(
          `SELECT intent, SUM(cnt) AS total_count, AVG(avg_confidence) AS avg_confidence
           FROM analytics.mv_intent_hourly
           WHERE bucket >= NOW() - ${interval}
           GROUP BY intent
           ORDER BY total_count DESC
           LIMIT 50`,
        );

        const data = {
          period,
          intents: result.rows,
          total_intents: result.rows.length,
        };

        await cache.set('intent-distribution', data, period);
        return ok(request, data, undefined, { data_source: 'live' });
      } catch (err) {
        request.log.error({ err }, 'Intent distribution query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve intent distribution');
      }
    },
  );

  // ══════════════════════════════════════════════════════════
  // 2. GET /analytics/session-quality
  // ══════════════════════════════════════════════════════════
  app.get<{ Querystring: { period?: string } }>(
    '/analytics/session-quality',
    adminHooks,
    async (request) => {
      if (!container.env.FF_ADMIN_ANALYTICS) {
        return fail(request, 'FEATURE_DISABLED', 'Admin analytics is not enabled');
      }

      const period = parsePeriod(request.query.period, ['24h', '7d'], '24h');

      const cached = await cache.get<unknown>('session-quality', period);
      if (cached) {
        return ok(request, cached, undefined, { data_source: 'cache' });
      }

      try {
        const interval = VALID_PERIODS[period]!;
        const result = await olapDb.execute(
          `SELECT bucket, avg_quality, min_quality, max_quality, avg_latency, session_count
           FROM analytics.mv_quality_hourly
           WHERE bucket >= NOW() - ${interval}
           ORDER BY bucket ASC`,
        );

        const data = {
          period,
          buckets: result.rows,
          summary: result.rows.length > 0
            ? {
                avg_quality: average(result.rows, 'avg_quality'),
                avg_latency: average(result.rows, 'avg_latency'),
                total_sessions: sum(result.rows, 'session_count'),
              }
            : null,
        };

        await cache.set('session-quality', data, period);
        return ok(request, data, undefined, { data_source: 'live' });
      } catch (err) {
        request.log.error({ err }, 'Session quality query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve session quality');
      }
    },
  );

  // ══════════════════════════════════════════════════════════
  // 3. GET /analytics/card-usage
  // ══════════════════════════════════════════════════════════
  app.get<{ Querystring: { period?: string } }>(
    '/analytics/card-usage',
    adminHooks,
    async (request) => {
      if (!container.env.FF_ADMIN_ANALYTICS) {
        return fail(request, 'FEATURE_DISABLED', 'Admin analytics is not enabled');
      }

      const period = parsePeriod(request.query.period, ['7d', '30d'], '7d');

      const cached = await cache.get<unknown>('card-usage', period);
      if (cached) {
        return ok(request, cached, undefined, { data_source: 'cache' });
      }

      try {
        const interval = VALID_PERIODS[period]!;
        const result = await olapDb.execute(
          `SELECT card_type,
                  SUM(total_usage) AS total_usage,
                  SUM(total_react) AS total_react,
                  SUM(total_html_bridge) AS total_html_bridge
           FROM analytics.mv_card_daily
           WHERE bucket >= NOW() - ${interval}
           GROUP BY card_type
           ORDER BY total_usage DESC`,
        );

        const data = {
          period,
          cards: result.rows,
          total_card_types: result.rows.length,
        };

        await cache.set('card-usage', data, period);
        return ok(request, data, undefined, { data_source: 'live' });
      } catch (err) {
        request.log.error({ err }, 'Card usage query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve card usage');
      }
    },
  );

  // ══════════════════════════════════════════════════════════
  // 4. GET /analytics/ai-cost
  // ══════════════════════════════════════════════════════════
  app.get<{ Querystring: { period?: string } }>(
    '/analytics/ai-cost',
    adminHooks,
    async (request) => {
      if (!container.env.FF_ADMIN_ANALYTICS) {
        return fail(request, 'FEATURE_DISABLED', 'Admin analytics is not enabled');
      }

      const period = parsePeriod(request.query.period, ['30d', '90d'], '30d');

      const cached = await cache.get<unknown>('ai-cost', period);
      if (cached) {
        return ok(request, cached, undefined, { data_source: 'cache' });
      }

      try {
        const interval = VALID_PERIODS[period]!;
        const result = await olapDb.execute(
          `SELECT bucket, command, cmd_count
           FROM analytics.mv_commands_daily
           WHERE bucket >= NOW() - ${interval}
           ORDER BY bucket ASC, cmd_count DESC`,
        );

        // Aggregate by day for cost estimation
        const dailyTotals = new Map<string, number>();
        const commandBreakdown = new Map<string, number>();
        for (const row of result.rows as Array<{ bucket: string; command: string; cmd_count: number }>) {
          const day = String(row.bucket).slice(0, 10);
          dailyTotals.set(day, (dailyTotals.get(day) ?? 0) + Number(row.cmd_count));
          commandBreakdown.set(
            String(row.command),
            (commandBreakdown.get(String(row.command)) ?? 0) + Number(row.cmd_count),
          );
        }

        const data = {
          period,
          daily_volume: Array.from(dailyTotals.entries()).map(([date, count]) => ({ date, count })),
          command_breakdown: Array.from(commandBreakdown.entries())
            .map(([command, count]) => ({ command, count }))
            .sort((a, b) => b.count - a.count),
          total_commands: result.rows.length > 0
            ? Array.from(dailyTotals.values()).reduce((a, b) => a + b, 0)
            : 0,
        };

        await cache.set('ai-cost', data, period);
        return ok(request, data, undefined, { data_source: 'live' });
      } catch (err) {
        request.log.error({ err }, 'AI cost query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve AI cost data');
      }
    },
  );

  // ══════════════════════════════════════════════════════════
  // 5. GET /analytics/alerts
  // ══════════════════════════════════════════════════════════
  app.get<{ Querystring: { severity?: string; limit?: string } }>(
    '/analytics/alerts',
    adminHooks,
    async (request) => {
      if (!container.env.FF_ADMIN_ANALYTICS) {
        return fail(request, 'FEATURE_DISABLED', 'Admin analytics is not enabled');
      }

      const severity = request.query.severity;
      const limit = Math.min(parseInt(request.query.limit ?? '100', 10), 500);

      try {
        // Alerts are stored in the notifications table by AlertConsumer
        const severityFilter = severity ? `AND n.metadata->>'severity' = $2` : '';
        const params: unknown[] = [limit];
        if (severity) params.push(severity);

        const result = await olapDb.execute(
          `SELECT n.id, n.type, n.title, n.message, n.metadata, n.created_at,
                  n.read_at IS NOT NULL AS is_read
           FROM notifications n
           WHERE n.type LIKE 'alert.%'
           ${severityFilter}
           ORDER BY n.created_at DESC
           LIMIT $1`,
          params,
        );

        return ok(request, {
          alerts: result.rows,
          count: result.rows.length,
          filter: { severity: severity ?? 'all', limit },
        });
      } catch (err) {
        request.log.error({ err }, 'Alerts query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve alerts');
      }
    },
  );

  // ══════════════════════════════════════════════════════════
  // 6. GET /analytics/user-activity
  // ══════════════════════════════════════════════════════════
  app.get<{ Querystring: { period?: string } }>(
    '/analytics/user-activity',
    adminHooks,
    async (request) => {
      if (!container.env.FF_ADMIN_ANALYTICS) {
        return fail(request, 'FEATURE_DISABLED', 'Admin analytics is not enabled');
      }

      const period = parsePeriod(request.query.period, ['7d', '30d'], '7d');

      const cached = await cache.get<unknown>('user-activity', period);
      if (cached) {
        return ok(request, cached, undefined, { data_source: 'cache' });
      }

      try {
        const interval = VALID_PERIODS[period]!;

        // Active users by day from semantic events
        const result = await olapDb.execute(
          `SELECT time_bucket('1 day', time) AS day,
                  COUNT(DISTINCT user_id) AS active_users,
                  COUNT(*) AS total_events
           FROM analytics.chat_semantic
           WHERE time >= NOW() - ${interval}
           GROUP BY day
           ORDER BY day ASC`,
        );

        // Top users by event count
        const topUsers = await olapDb.execute(
          `SELECT user_id, COUNT(*) AS event_count
           FROM analytics.chat_semantic
           WHERE time >= NOW() - ${interval}
           GROUP BY user_id
           ORDER BY event_count DESC
           LIMIT 20`,
        );

        const data = {
          period,
          daily_activity: result.rows,
          top_users: topUsers.rows,
          summary: {
            total_active_users: new Set(
              (topUsers.rows as Array<{ user_id: string }>).map((r) => r.user_id),
            ).size,
            total_events: sum(result.rows, 'total_events'),
          },
        };

        await cache.set('user-activity', data, period);
        return ok(request, data, undefined, { data_source: 'live' });
      } catch (err) {
        request.log.error({ err }, 'User activity query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve user activity');
      }
    },
  );

  // ══════════════════════════════════════════════════════════
  // 7. GET /analytics/system-health
  // ══════════════════════════════════════════════════════════
  app.get(
    '/analytics/system-health',
    adminHooks,
    async (request) => {
      if (!container.env.FF_ADMIN_ANALYTICS) {
        return fail(request, 'FEATURE_DISABLED', 'Admin analytics is not enabled');
      }

      const cached = await cache.get<unknown>('system-health');
      if (cached) {
        return ok(request, cached, undefined, { data_source: 'cache' });
      }

      try {
        // Recent quality score (last hour)
        const qualityResult = await olapDb.execute(
          `SELECT avg_quality, avg_latency, session_count
           FROM analytics.mv_quality_hourly
           WHERE bucket >= NOW() - INTERVAL '1 hour'
           ORDER BY bucket DESC
           LIMIT 1`,
        );

        // Error rate from recent sessions
        const errorResult = await olapDb.execute(
          `SELECT AVG(error_rate) AS avg_error_rate
           FROM analytics.session_quality
           WHERE time >= NOW() - INTERVAL '1 hour'`,
        );

        // Event throughput (last 5 minutes)
        const throughputResult = await olapDb.execute(
          `SELECT COUNT(*) AS event_count
           FROM analytics.chat_semantic
           WHERE time >= NOW() - INTERVAL '5 minutes'`,
        );

        // Active alerts count
        const alertCount = await olapDb.execute(
          `SELECT COUNT(*) AS unread_alerts
           FROM notifications
           WHERE type LIKE 'alert.%' AND read_at IS NULL`,
        );

        const qualityRow = (qualityResult.rows[0] ?? {}) as Record<string, unknown>;
        const errorRow = (errorResult.rows[0] ?? {}) as Record<string, unknown>;
        const throughputRow = (throughputResult.rows[0] ?? {}) as Record<string, unknown>;
        const alertRow = (alertCount.rows[0] ?? {}) as Record<string, unknown>;

        const data = {
          timestamp: new Date().toISOString(),
          quality: {
            avg_quality: Number(qualityRow.avg_quality ?? 0),
            avg_latency_ms: Number(qualityRow.avg_latency ?? 0),
            session_count: Number(qualityRow.session_count ?? 0),
          },
          errors: {
            avg_error_rate: Number(errorRow.avg_error_rate ?? 0),
          },
          throughput: {
            events_last_5min: Number(throughputRow.event_count ?? 0),
            events_per_minute: Math.round(Number(throughputRow.event_count ?? 0) / 5),
          },
          alerts: {
            unread_count: Number(alertRow.unread_alerts ?? 0),
          },
          status: determineHealthStatus(
            Number(qualityRow.avg_quality ?? 0),
            Number(errorRow.avg_error_rate ?? 0),
            Number(alertRow.unread_alerts ?? 0),
          ),
        };

        await cache.set('system-health', data);
        return ok(request, data, undefined, { data_source: 'live' });
      } catch (err) {
        request.log.error({ err }, 'System health query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve system health');
      }
    },
  );
}

// ══════════════════════════════════════════════════════════
// Helpers
// ══════════════════════════════════════════════════════════

function average(rows: unknown[], field: string): number {
  if (rows.length === 0) return 0;
  const total = rows.reduce<number>((acc, row) => acc + Number((row as Record<string, unknown>)[field] ?? 0), 0);
  return total / rows.length;
}

function sum(rows: unknown[], field: string): number {
  return rows.reduce<number>((acc, row) => acc + Number((row as Record<string, unknown>)[field] ?? 0), 0);
}

function determineHealthStatus(
  quality: number,
  errorRate: number,
  unreadAlerts: number,
): 'healthy' | 'degraded' | 'critical' {
  if (errorRate > 0.1 || unreadAlerts > 10) return 'critical';
  if (errorRate > 0.05 || quality < 60 || unreadAlerts > 5) return 'degraded';
  return 'healthy';
}

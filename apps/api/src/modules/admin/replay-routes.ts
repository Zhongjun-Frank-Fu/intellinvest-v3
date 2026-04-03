/**
 * Event Replay Routes — P04-S15-T01
 *
 * Provides conversation state replay from OLAP analytics data:
 *   GET /:id/replay — Full state transition sequence (JSON)
 *   GET /:id/replay/stream — SSE real-time replay with speed control
 *
 * Requires admin role. Only available when FF_EVENT_REPLAY=true.
 */
import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { requireRole } from '../../utils/permissions.js';
import { sseCorsHeaders } from '../../utils/sse-cors.js';

/** Raw SQL executor for OLAP queries (TimescaleDB, production only) */
interface OlapExecutor {
  execute(query: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export async function replayRoutes(app: FastifyInstance, container: Container) {
  const adminHooks = {
    onRequest: [app.authenticate],
    preHandler: [requireRole('admin')],
  };

  const olapDb = container.db as unknown as OlapExecutor;

  // GET /v3/admin/conversations/:id/replay — full state transition sequence
  app.get<{ Params: { id: string }; Querystring: { limit?: string } }>(
    '/conversations/:id/replay',
    adminHooks,
    async (request) => {
      if (!container.env.FF_EVENT_REPLAY) {
        return fail(request, 'FEATURE_DISABLED', 'Event replay is not enabled');
      }

      const { id: conversationId } = request.params;
      const limit = Math.min(parseInt(request.query.limit ?? '500', 10), 2000);

      try {
        const result = await olapDb.execute(
          `SELECT time, from_state, to_state, trigger_intent, active_flow, turn_id, trace_id
           FROM analytics.chat_state_changes
           WHERE conversation_id = $1
           ORDER BY time ASC
           LIMIT $2`,
          [conversationId, limit],
        );

        return ok(request, {
          conversation_id: conversationId,
          events: result.rows,
          total_turns: result.rows.length,
        });
      } catch (err) {
        request.log.error({ err, conversationId }, 'Event replay query failed');
        return fail(request, 'QUERY_ERROR', 'Failed to retrieve replay data');
      }
    },
  );

  // GET /v3/admin/conversations/:id/replay/stream — SSE real-time replay
  app.get<{ Params: { id: string }; Querystring: { speed?: string } }>(
    '/conversations/:id/replay/stream',
    adminHooks,
    async (request, reply) => {
      if (!container.env.FF_EVENT_REPLAY) {
        return fail(request, 'FEATURE_DISABLED', 'Event replay is not enabled');
      }

      const { id: conversationId } = request.params;
      const speed = parseFloat(request.query.speed ?? '1.0');
      const delayMs = Math.max(100, Math.min(2000, 500 / speed));

      // CORS via sseCorsHeaders — reply.raw bypasses @fastify/cors
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Replay-Speed': String(speed),
        ...sseCorsHeaders(request.headers.origin as string | undefined),
      });

      try {
        const events = await olapDb.execute(
          `SELECT time, from_state, to_state, trigger_intent, active_flow, turn_id, trace_id
           FROM analytics.chat_state_changes
           WHERE conversation_id = $1
           ORDER BY time ASC`,
          [conversationId],
        );

        let eventId = 0;
        for (const event of events.rows) {
          if (request.raw.destroyed) break;
          eventId++;
          reply.raw.write(
            `id: ${eventId}\nevent: state_change\ndata: ${JSON.stringify(event)}\n\n`,
          );
          await new Promise((r) => setTimeout(r, delayMs));
        }

        reply.raw.write(`event: replay_end\ndata: {"total": ${eventId}}\n\n`);
      } catch (err) {
        reply.raw.write(
          `event: error\ndata: ${JSON.stringify({ message: 'Replay stream error' })}\n\n`,
        );
      }

      reply.raw.end();
    },
  );
}

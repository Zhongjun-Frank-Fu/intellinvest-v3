import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { parseBodyWithSchema } from '../../utils/validate.js';
import { verifyOwnership } from '../../utils/ownership.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../../utils/events.js';

const generateReportSchema = z.object({
  report_type: z.enum(['daily', 'weekly', 'monthly', 'strategy_review']),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'period_start must be YYYY-MM-DD'),
  period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'period_end must be YYYY-MM-DD'),
});

export async function reportRoutes(app: FastifyInstance, container: Container) {
  const { reportRepo, eventBus } = container;

  // GET /v3/reports — list user reports (paginated)
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);

    const [items, total] = await Promise.all([
      reportRepo.findByUserId(request.user.sub, pageSize, paginationOffset({ page, pageSize })),
      reportRepo.countByUserId(request.user.sub),
    ]);

    return ok(request, { reports: items }, { total, page, page_size: pageSize });
  });

  // GET /v3/reports/:id — report detail
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const ownership = await verifyOwnership(
      (rid) => reportRepo.findById(rid),
      id,
      request.user.sub,
      request,
      reply,
      'Report',
    );
    if (!ownership.ok) return ownership.response;
    const result = ownership.data;
    return ok(request, { report: result });
  });

  // POST /v3/reports/generate — request report generation
  // Supports ?async=true → returns 202 with task_id for polling via GET /v3/ai-tasks/:id
  app.post('/generate', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, generateReportSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // T-005: Async mode — enqueue and return 202
    const query = request.query as Record<string, string | undefined>;
    if (query.async === 'true') {
      const taskId = await container.aiTaskQueue.enqueue({
        userId: request.user.sub,
        useCase: 'report.generate',
        input: {
          report_type: parsed.data.report_type,
          period_start: parsed.data.period_start,
          period_end: parsed.data.period_end,
        },
        traceId: request.traceId,
      });
      reply.status(202);
      return ok(request, { task_id: taskId, status: 'pending', poll_url: `/v3/ai-tasks/${taskId}` });
    }

    const report = await reportRepo.create({
      userId: request.user.sub,
      reportType: parsed.data.report_type,
      periodStart: parsed.data.period_start,
      periodEnd: parsed.data.period_end,
    });

    // Synchronous path — instant generation
    const ready = await reportRepo.markReady(report.id);

    safePublish(eventBus, createDomainEvent({
      event_type: 'report.generated',
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'reporting',
      payload: { report_id: report.id, report_type: parsed.data.report_type },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { report: ready ?? report });
  });
}

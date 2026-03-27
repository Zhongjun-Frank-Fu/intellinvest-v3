import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { parseBodyWithSchema } from '../../utils/validate.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { stripHtml } from '../../utils/sanitize.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../../utils/events.js';

const publishSchema = z.object({
  strategy_id: z.string().min(1),
  title: z.string().trim().min(1).max(200).transform(stripHtml),
  description: z.string().max(2000).optional().transform((v) => v ? stripHtml(v) : v),
  tags: z.array(z.string().transform(stripHtml)).max(10).optional(),
  risk_level: z.enum(['conservative', 'moderate', 'aggressive']),
  expected_return: z.string().optional(),
});

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional().transform((v) => v ? stripHtml(v) : v),
});

export async function communityRoutes(app: FastifyInstance, container: Container) {
  const { communityRepo, eventBus } = container;

  // GET /v3/community — list published strategies (paginated)
  app.get('/', async (request) => {
    const { page, pageSize } = parsePagination(request);
    const { sort = 'recent' } = request.query as Record<string, string>;

    let items;
    if (sort === 'trending') {
      items = await communityRepo.findTrending(pageSize);
    } else if (sort === 'top') {
      items = await communityRepo.findTopRated(pageSize);
    } else {
      items = await communityRepo.findPublished(pageSize, paginationOffset({ page, pageSize }));
    }

    const total = await communityRepo.countPublished();
    return ok(request, { strategies: items }, { total, page, page_size: pageSize });
  });

  // GET /v3/community/:id — published strategy detail
  app.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const strategy = await communityRepo.findById(id);
    if (!strategy) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Published strategy not found');
    }
    return ok(request, { strategy });
  });

  // POST /v3/community/publish — publish a strategy
  app.post('/publish', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, publishSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const published = await communityRepo.publish({
      strategyId: parsed.data.strategy_id,
      authorId: request.user.sub,
      title: parsed.data.title,
      description: parsed.data.description,
      tags: parsed.data.tags,
      riskLevel: parsed.data.risk_level,
      expectedReturn: parsed.data.expected_return,
    });

    safePublish(eventBus, createDomainEvent({
      event_type: 'community.strategy_published',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'community',
      payload: { published_strategy_id: published.id, strategy_id: parsed.data.strategy_id },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { strategy: published });
  });

  // DELETE /v3/community/:id — unlist (author only)
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await communityRepo.findById(id);
    if (!existing) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Published strategy not found');
    }
    if (existing.authorId !== request.user.sub) {
      reply.status(403);
      return fail(request, 'FORBIDDEN', 'Only the author can unlist a strategy');
    }
    const unlisted = await communityRepo.unlist(id);

    safePublish(eventBus, createDomainEvent({
      event_type: 'community.strategy_unlisted',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'community',
      payload: { published_strategy_id: id },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { strategy: unlisted });
  });

  // GET /v3/community/:id/reviews — list reviews
  app.get('/:id/reviews', async (request) => {
    const { id } = request.params as { id: string };
    const { page, pageSize } = parsePagination(request);

    const [items, total] = await Promise.all([
      communityRepo.findReviews(id, pageSize, paginationOffset({ page, pageSize })),
      communityRepo.countReviews(id),
    ]);
    return ok(request, { reviews: items }, { total, page, page_size: pageSize });
  });

  // POST /v3/community/:id/reviews — add a review
  app.post('/:id/reviews', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = parseBodyWithSchema(request.body, reviewSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const existing = await communityRepo.findById(id);
    if (!existing) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Published strategy not found');
    }

    const review = await communityRepo.addReview(
      id,
      request.user.sub,
      parsed.data.rating,
      parsed.data.comment,
    );

    safePublish(eventBus, createDomainEvent({
      event_type: 'community.review_added',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'community',
      payload: { published_strategy_id: id, review_id: review.id, rating: parsed.data.rating },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { review });
  });

  // POST /v3/community/:id/clone — clone a strategy
  app.post('/:id/clone', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await communityRepo.findById(id);
    if (!existing) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Published strategy not found');
    }

    const alreadyCloned = await communityRepo.hasCloned(id, request.user.sub);
    if (alreadyCloned) {
      reply.status(409);
      return fail(request, 'ALREADY_CLONED', 'You have already cloned this strategy');
    }

    // Look up the original strategy to get its goalId
    const originalStrategy = await container.strategyRepo.findById(existing.strategyId);
    const goalId = originalStrategy?.goalId ?? existing.strategyId;

    // Create a clone of the strategy for the user
    const clonedStrategy = await container.strategyRepo.create({
      userId: request.user.sub,
      goalId,
      name: `${existing.title} (Clone)`,
    });

    const clone = await communityRepo.recordClone(id, request.user.sub, clonedStrategy.id);

    safePublish(eventBus, createDomainEvent({
      event_type: 'community.strategy_cloned',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'community',
      payload: { published_strategy_id: id, cloned_strategy_id: clonedStrategy.id },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { clone, strategy: clonedStrategy });
  });
}

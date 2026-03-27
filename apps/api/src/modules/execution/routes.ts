import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { verifyOwnership } from '../../utils/ownership.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../../utils/events.js';
import { parseBodyWithSchema, parseParams } from '../../utils/validate.js';

const createIntentSchema = z.object({
  portfolio_id: z.string().min(1, 'portfolio_id is required'),
  daily_task_id: z.string().optional(),
  intent_type: z.enum(['buy', 'sell', 'rebalance']),
  symbol: z.string().min(1, 'symbol is required'),
  quantity: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) > 0,
    { message: 'quantity must be a positive number' },
  ),
  rationale: z.string().optional(),
  risk_level: z.enum(['low', 'medium', 'high']),
  risk_warnings: z.array(z.string()).optional(),
  proposed_by: z.enum(['ai', 'user', 'system']).default('user'),
});

const approveSchema = z.object({
  order_type: z.enum(['market', 'limit', 'stop']).default('market'),
  time_in_force: z.enum(['day', 'gtc', 'ioc']).default('day'),
  limit_price: z.string().optional(),
});

export async function executionRoutes(app: FastifyInstance, container: Container) {
  const { executionRepo, portfolioRepo, eventBus, broker } = container;
  const findIntent = executionRepo.findIntentById.bind(executionRepo);

  // POST / — create execution intent (propose a trade)
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, createIntentSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // Verify user owns the portfolio
    const portfolioOwnership = await verifyOwnership(
      portfolioRepo.findById.bind(portfolioRepo),
      parsed.data.portfolio_id,
      request.user.sub,
      request,
      reply,
      'Portfolio',
    );
    if (!portfolioOwnership.ok) return portfolioOwnership.response;
    const portfolio = portfolioOwnership.data;

    const intent = await executionRepo.createIntent({
      userId: request.user.sub,
      portfolioId: parsed.data.portfolio_id,
      dailyTaskId: parsed.data.daily_task_id,
      intentType: parsed.data.intent_type,
      symbol: parsed.data.symbol,
      quantity: parsed.data.quantity,
      rationale: parsed.data.rationale,
      riskLevel: parsed.data.risk_level,
      riskWarnings: parsed.data.risk_warnings,
      proposedBy: parsed.data.proposed_by ?? 'user',
    });

    await safePublish(eventBus, createDomainEvent({
      event_type: 'execution.proposed',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'execution',
      payload: { intent_id: intent.id, symbol: intent.symbol, intent_type: intent.intentType },
    }), request.log);

    reply.status(201);
    return ok(request, { intent });
  });

  // GET /pending — list pending (proposed) intents
  app.get('/pending', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);
    const userId = request.user.sub;

    const [items, total] = await Promise.all([
      executionRepo.findPendingByUserId(userId, pageSize, paginationOffset({ page, pageSize })),
      executionRepo.countPendingByUserId(userId),
    ]);

    return ok(request, { intents: items }, { total, page, page_size: pageSize });
  });

  // GET /history — execution history (all statuses)
  app.get('/history', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);
    const userId = request.user.sub;

    const [items, total] = await Promise.all([
      executionRepo.findHistoryByUserId(userId, pageSize, paginationOffset({ page, pageSize })),
      executionRepo.countByUserId(userId),
    ]);

    return ok(request, { intents: items }, { total, page, page_size: pageSize });
  });

  // GET /:id — single intent detail with orders
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const intentOwnership = await verifyOwnership(findIntent, id, request.user.sub, request, reply, 'ExecutionIntent');
    if (!intentOwnership.ok) return intentOwnership.response;
    const intent = intentOwnership.data;

    const orders = await executionRepo.findOrdersByIntentId(id);
    return ok(request, { intent, orders });
  });

  // POST /:id/approve — approve an intent and create an order request
  app.post('/:id/approve', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const parsed = parseBodyWithSchema(request.body ?? {}, approveSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const intentOwnership = await verifyOwnership(findIntent, id, request.user.sub, request, reply, 'ExecutionIntent');
    if (!intentOwnership.ok) return intentOwnership.response;
    const intent = intentOwnership.data;

    if ((intent as Record<string, unknown>).status !== 'proposed') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Only proposed intents can be approved');
    }

    // Approve the intent
    const approved = await executionRepo.approveIntent(id, request.user.sub);
    if (!approved) {
      reply.status(409);
      return fail(request, 'CONFLICT', 'Intent was already processed');
    }

    // Create the corresponding order request
    const intentData = approved as Record<string, unknown>;
    const order = await executionRepo.createOrderRequest({
      executionIntentId: id,
      portfolioId: intentData.portfolioId as string,
      orderType: parsed.data.order_type ?? 'market',
      side: intentData.intentType === 'sell' ? 'sell' : 'buy',
      symbol: intentData.symbol as string,
      quantity: intentData.quantity as string,
      limitPrice: parsed.data.limit_price,
      timeInForce: parsed.data.time_in_force ?? 'day',
      approvedBy: request.user.sub,
    });

    await safePublish(eventBus, createDomainEvent({
      event_type: 'execution.approved',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'execution',
      payload: { intent_id: id, order_id: order.id, symbol: intentData.symbol },
    }), request.log);

    // ── Submit to broker ──────────────────────────────────────
    await executionRepo.updateOrderRequestStatus(order.id, 'submitted');

    let orderResult;
    try {
      const brokerResult = await broker.submitOrder({
        symbol: intentData.symbol as string,
        side: intentData.intentType === 'sell' ? 'sell' : 'buy',
        quantity: intentData.quantity as string,
        orderType: (parsed.data.order_type ?? 'market') as 'market' | 'limit' | 'stop',
        limitPrice: parsed.data.limit_price,
        timeInForce: (parsed.data.time_in_force ?? 'day') as 'day' | 'gtc' | 'ioc',
      });

      const resultStatus = brokerResult.status === 'cancelled' ? 'cancelled' : brokerResult.status === 'partial' ? 'partial' : brokerResult.status === 'filled' ? 'filled' : 'rejected';
      orderResult = await executionRepo.createOrderResult({
        orderRequestId: order.id,
        externalOrderId: brokerResult.externalOrderId,
        filledQuantity: brokerResult.filledQuantity,
        filledPrice: brokerResult.filledPrice,
        commission: brokerResult.commission,
        status: resultStatus,
        rawResponse: brokerResult.rawResponse,
      });

      const orderStatus = brokerResult.status === 'filled' ? 'filled' : brokerResult.status === 'partial' ? 'partial_filled' : 'failed';
      await executionRepo.updateOrderRequestStatus(order.id, orderStatus);

      await safePublish(eventBus, createDomainEvent({
        event_type: 'execution.filled',
        trace_id: request.traceId,
        actor_id: request.user.sub,
        actor_type: 'system',
        source_module: 'execution',
        payload: {
          intent_id: id,
          order_id: order.id,
          external_order_id: brokerResult.externalOrderId,
          filled_qty: brokerResult.filledQuantity,
          filled_price: brokerResult.filledPrice,
          broker: broker.providerId,
        },
      }), request.log);
    } catch (err) {
      await executionRepo.updateOrderRequestStatus(order.id, 'failed');
      request.log.error({ err, orderId: order.id }, 'Broker submission failed');
    }

    return ok(request, { intent: approved, order, result: orderResult ?? null });
  });

  // POST /:id/reject — reject an intent
  app.post('/:id/reject', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);

    const intentOwnership = await verifyOwnership(findIntent, id, request.user.sub, request, reply, 'ExecutionIntent');
    if (!intentOwnership.ok) return intentOwnership.response;
    const intent = intentOwnership.data;

    if ((intent as Record<string, unknown>).status !== 'proposed') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Only proposed intents can be rejected');
    }

    const rejected = await executionRepo.rejectIntent(id, request.user.sub);
    if (!rejected) {
      reply.status(409);
      return fail(request, 'CONFLICT', 'Intent was already processed');
    }

    await safePublish(eventBus, createDomainEvent({
      event_type: 'execution.rejected',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'execution',
      payload: { intent_id: id },
    }), request.log);

    return ok(request, { intent: rejected });
  });

  // POST /v3/execution/:id/risk-check — AI risk evaluation (AI-4)
  app.post('/:id/risk-check', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const intentOwnership = await verifyOwnership(findIntent, id, request.user.sub, request, reply, 'ExecutionIntent');
    if (!intentOwnership.ok) return intentOwnership.response;
    const intent = intentOwnership.data;

    const { orchestrator, aiRateLimiter: limiter } = container;
    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }

    const { checkAiRateLimit } = await import('../../utils/rate-limit-headers.js');
    if (!(await checkAiRateLimit(limiter, request, reply))) return;

    try {
      const result = await orchestrator.execute({
        use_case: 'risk.evaluate',
        input: {
          intent: JSON.stringify(intent),
          portfolio: '{}', // Would be enriched with actual portfolio data
          market_context: 'current market conditions',
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      return ok(request, {
        risk_report: result.output,
        ai_run_id: result.ai_run_id,
      });
    } catch {
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Risk evaluation failed');
    }
  });
}

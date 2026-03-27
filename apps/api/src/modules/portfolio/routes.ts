import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { ownershipPreHandler } from '../../utils/ownership.js';
import { verifyOwnership } from '../../utils/ownership.js';
import { parseBodyWithSchema, parseParams } from '../../utils/validate.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../../utils/events.js';
import {
  MAX_PORTFOLIOS_PER_USER,
  PORTFOLIO_DEFAULT_CASH,
  PORTFOLIO_MIN_CASH,
  PORTFOLIO_MAX_CASH,
  PORTFOLIO_CASH_SYMBOL,
  PORTFOLIO_TYPES,
  ASSET_TYPES,
} from '@intellinvest/config';

const createPortfolioSchema = z.object({
  name: z.string().min(1, 'name is required').max(100),
  initial_cash: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) >= Number(PORTFOLIO_MIN_CASH) && Number(v) <= Number(PORTFOLIO_MAX_CASH),
    { message: `initial_cash must be between ${PORTFOLIO_MIN_CASH} and ${PORTFOLIO_MAX_CASH}` },
  ).optional(),
  base_currency: z.enum(['USD', 'CNY', 'EUR']).optional(),
  portfolio_type: z.enum(PORTFOLIO_TYPES).optional(),
});

const updatePortfolioSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  base_currency: z.enum(['USD', 'CNY', 'EUR']).optional(),
}).refine(
  (data) => Object.values(data).some((v) => v !== undefined),
  { message: 'At least one field must be provided for update' },
);

const createPositionSchema = z.object({
  symbol: z.string().min(1, 'symbol is required').max(20).transform((s) => s.toUpperCase()),
  asset_type: z.enum(ASSET_TYPES),
  quantity: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) > 0,
    { message: 'quantity must be a positive number' },
  ),
  cost_basis: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) >= 0,
    { message: 'cost_basis must be a non-negative number' },
  ),
});

const updatePositionSchema = z.object({
  quantity: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) >= 0,
    { message: 'quantity must be a non-negative number' },
  ).optional(),
  cost_basis: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) >= 0,
    { message: 'cost_basis must be a non-negative number' },
  ).optional(),
}).refine(
  (data) => Object.values(data).some((v) => v !== undefined),
  { message: 'At least one field must be provided for update' },
);

const linkStrategySchema = z.object({
  strategy_id: z.string().min(1, 'strategy_id is required'),
});

export async function portfolioRoutes(app: FastifyInstance, container: Container) {
  const { portfolioRepo, strategyRepo, eventBus, portfolioSnapshotRepo } = container;
  const findPortfolio = portfolioRepo.findById.bind(portfolioRepo);
  const checkPortfolioOwnership = ownershipPreHandler(findPortfolio, 'Portfolio');

  // ─── Portfolio CRUD ─────────────────────────────────────

  // GET / — list user portfolios
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);
    const userId = request.user.sub;

    const [items, total] = await Promise.all([
      portfolioRepo.findByUserId(userId, pageSize, paginationOffset({ page, pageSize })),
      portfolioRepo.countByUserId(userId),
    ]);

    return ok(request, { portfolios: items }, { total, page, page_size: pageSize });
  });

  // POST / — create paper portfolio
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, createPortfolioSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const userId = request.user.sub;

    // Check portfolio limit
    const count = await portfolioRepo.countByUserId(userId);
    if (count >= MAX_PORTFOLIOS_PER_USER) {
      reply.status(400);
      return fail(request, 'LIMIT_REACHED', `Maximum ${MAX_PORTFOLIOS_PER_USER} portfolios allowed`);
    }

    const initialCash = parsed.data.initial_cash ?? PORTFOLIO_DEFAULT_CASH;
    const portfolio = await portfolioRepo.create({
      userId,
      name: parsed.data.name,
      portfolioType: parsed.data.portfolio_type ?? 'paper',
      baseCurrency: parsed.data.base_currency ?? 'USD',
      initialCash,
    });

    // Auto-create CASH position with initial amount
    const cashPosition = await portfolioRepo.createPosition({
      portfolioId: portfolio.id,
      symbol: PORTFOLIO_CASH_SYMBOL,
      assetType: 'cash',
      quantity: initialCash,
      costBasis: '1',
      marketValue: initialCash,
    });

    safePublish(eventBus, createDomainEvent({
      event_type: 'portfolio.created',
      trace_id: request.traceId,
      actor_id: userId,
      actor_type: 'user',
      source_module: 'portfolio',
      payload: { portfolio_id: portfolio.id, name: portfolio.name, initial_cash: initialCash },
    }), request.log);

    reply.status(201);
    return ok(request, { portfolio, positions: [cashPosition] });
  });

  // GET /:id — portfolio details
  app.get('/:id', {
    onRequest: [app.authenticate],
    preHandler: [checkPortfolioOwnership],
  }, async (request) => {
    return ok(request, { portfolio: request.resource });
  });

  // PATCH /:id — update portfolio metadata
  app.patch('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownership = await verifyOwnership(findPortfolio, id, request.user.sub, request, reply, 'Portfolio');
    if (!ownership.ok) return ownership.response;
    const current = ownership.data;

    if ((current as Record<string, unknown>).status === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot update an archived portfolio');
    }

    const parsed = parseBodyWithSchema(request.body, updatePortfolioSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const portfolio = await portfolioRepo.update(id, request.user.sub, {
      name: parsed.data.name,
      baseCurrency: parsed.data.base_currency,
    });

    return ok(request, { portfolio });
  });

  // DELETE /:id — delete portfolio + cascade positions + unlink
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownership = await verifyOwnership(findPortfolio, id, request.user.sub, request, reply, 'Portfolio');
    if (!ownership.ok) return ownership.response;
    const current = ownership.data;

    // Cascade: delete all positions first
    await portfolioRepo.deletePositionsByPortfolioId(id);

    // Then delete the portfolio itself (links are columns on this row — deleted with it)
    const deleted = await portfolioRepo.delete(id, request.user.sub);
    if (!deleted) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Portfolio not found');
    }

    safePublish(eventBus, createDomainEvent({
      event_type: 'portfolio.deleted',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'portfolio',
      payload: { portfolio_id: id, name: (current as Record<string, unknown>).name },
    }), request.log);

    return ok(request, { message: 'Portfolio deleted' });
  });

  // ─── Position Management ────────────────────────────────

  // GET /:id/positions — position list
  app.get('/:id/positions', {
    onRequest: [app.authenticate],
    preHandler: [checkPortfolioOwnership],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { page, pageSize } = parsePagination(request);
    const [items, total] = await Promise.all([
      portfolioRepo.findPositions(id, pageSize, paginationOffset({ page, pageSize })),
      portfolioRepo.countPositions(id),
    ]);
    return ok(request, { positions: items }, { total, page, page_size: pageSize });
  });

  // POST /:id/positions — add a position (auto-deducts cash)
  app.post('/:id/positions', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownership = await verifyOwnership(findPortfolio, id, request.user.sub, request, reply, 'Portfolio');
    if (!ownership.ok) return ownership.response;
    const current = ownership.data;

    if ((current as Record<string, unknown>).status === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot add positions to an archived portfolio');
    }

    const parsed = parseBodyWithSchema(request.body, createPositionSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // Reject directly adding CASH
    if (parsed.data.symbol === PORTFOLIO_CASH_SYMBOL) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'CASH position is managed by the system. Use portfolio create/update to adjust cash.');
    }

    const qty = Number(parsed.data.quantity);
    const cost = Number(parsed.data.cost_basis);
    const totalCost = qty * cost;

    // Check sufficient cash
    const cashPosition = await portfolioRepo.findPositionBySymbol(id, PORTFOLIO_CASH_SYMBOL);
    const availableCash = cashPosition ? Number(cashPosition.quantity) : 0;

    if (totalCost > availableCash) {
      reply.status(400);
      return fail(request, 'INSUFFICIENT_CASH', `Insufficient cash: need $${totalCost.toFixed(2)} but only $${availableCash.toFixed(2)} available`);
    }

    // Check if same symbol already exists → merge
    const existing = await portfolioRepo.findPositionBySymbol(id, parsed.data.symbol);
    let position;

    if (existing) {
      // Weighted average cost basis
      const oldQty = Number(existing.quantity);
      const oldCost = Number(existing.costBasis);
      const newTotalQty = oldQty + qty;
      const weightedCost = ((oldQty * oldCost) + (qty * cost)) / newTotalQty;

      position = await portfolioRepo.updatePosition(existing.id, {
        quantity: String(newTotalQty),
        costBasis: String(Math.round(weightedCost * 100) / 100),
        marketValue: String(Math.round(newTotalQty * weightedCost * 100) / 100),
      });
    } else {
      position = await portfolioRepo.createPosition({
        portfolioId: id,
        symbol: parsed.data.symbol,
        assetType: parsed.data.asset_type,
        quantity: parsed.data.quantity,
        costBasis: parsed.data.cost_basis,
        marketValue: String(Math.round(totalCost * 100) / 100),
      });
    }

    // Deduct from CASH
    if (cashPosition) {
      const newCash = availableCash - totalCost;
      await portfolioRepo.updatePosition(cashPosition.id, {
        quantity: String(Math.round(newCash * 100) / 100),
        marketValue: String(Math.round(newCash * 100) / 100),
      });
    }

    safePublish(eventBus, createDomainEvent({
      event_type: 'portfolio.position_added',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'portfolio',
      payload: { portfolio_id: id, symbol: parsed.data.symbol, quantity: parsed.data.quantity },
    }), request.log);

    reply.status(201);
    return ok(request, { position });
  });

  // PATCH /:id/positions/:pid — update position quantity/cost_basis
  app.patch('/:id/positions/:pid', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id, pid } = parseParams<{ id: string; pid: string }>(request.params);
    const ownership = await verifyOwnership(findPortfolio, id, request.user.sub, request, reply, 'Portfolio');
    if (!ownership.ok) return ownership.response;
    const portfolio = ownership.data;

    if ((portfolio as Record<string, unknown>).status === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot modify positions of an archived portfolio');
    }

    const parsed = parseBodyWithSchema(request.body, updatePositionSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // Verify position belongs to this portfolio
    const existing = await portfolioRepo.findPositionById(pid);
    if (!existing || existing.portfolioId !== id) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Position not found');
    }

    // Block editing CASH directly
    if (existing.symbol === PORTFOLIO_CASH_SYMBOL) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'CASH position is managed by the system');
    }

    const oldQty = Number(existing.quantity);
    const oldCost = Number(existing.costBasis);
    const newQty = parsed.data.quantity !== undefined ? Number(parsed.data.quantity) : oldQty;
    const newCost = parsed.data.cost_basis !== undefined ? Number(parsed.data.cost_basis) : oldCost;

    // If quantity becomes 0 → auto-delete and return cash
    if (newQty === 0) {
      const refund = oldQty * oldCost;
      await portfolioRepo.deletePosition(pid);

      // Return cash
      const cashPosition = await portfolioRepo.findPositionBySymbol(id, PORTFOLIO_CASH_SYMBOL);
      if (cashPosition) {
        const currentCash = Number(cashPosition.quantity);
        await portfolioRepo.updatePosition(cashPosition.id, {
          quantity: String(Math.round((currentCash + refund) * 100) / 100),
          marketValue: String(Math.round((currentCash + refund) * 100) / 100),
        });
      }

      return ok(request, { deleted: true, cash_refunded: String(Math.round(refund * 100) / 100) });
    }

    // Adjust cash for quantity delta
    const qtyDelta = newQty - oldQty;
    if (qtyDelta !== 0) {
      const costDelta = qtyDelta * newCost;
      const cashPosition = await portfolioRepo.findPositionBySymbol(id, PORTFOLIO_CASH_SYMBOL);
      const availableCash = cashPosition ? Number(cashPosition.quantity) : 0;

      // If increasing quantity, check sufficient cash
      if (costDelta > 0 && costDelta > availableCash) {
        reply.status(400);
        return fail(request, 'INSUFFICIENT_CASH', `Insufficient cash: need $${costDelta.toFixed(2)} but only $${availableCash.toFixed(2)} available`);
      }

      if (cashPosition) {
        const newCash = availableCash - costDelta;
        await portfolioRepo.updatePosition(cashPosition.id, {
          quantity: String(Math.round(newCash * 100) / 100),
          marketValue: String(Math.round(newCash * 100) / 100),
        });
      }
    }

    const position = await portfolioRepo.updatePosition(pid, {
      quantity: String(newQty),
      costBasis: String(newCost),
      marketValue: String(Math.round(newQty * newCost * 100) / 100),
    });

    return ok(request, { position });
  });

  // DELETE /:id/positions/:pid — remove position (return cash)
  app.delete('/:id/positions/:pid', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id, pid } = parseParams<{ id: string; pid: string }>(request.params);
    const ownership = await verifyOwnership(findPortfolio, id, request.user.sub, request, reply, 'Portfolio');
    if (!ownership.ok) return ownership.response;
    const portfolio = ownership.data;

    if ((portfolio as Record<string, unknown>).status === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot remove positions from an archived portfolio');
    }

    // Verify position belongs to this portfolio
    const existing = await portfolioRepo.findPositionById(pid);
    if (!existing || existing.portfolioId !== id) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Position not found');
    }

    // Block deleting CASH
    if (existing.symbol === PORTFOLIO_CASH_SYMBOL) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot delete CASH position. Delete the portfolio instead.');
    }

    // Return cost basis to CASH
    const refund = Number(existing.quantity) * Number(existing.costBasis);
    const cashPosition = await portfolioRepo.findPositionBySymbol(id, PORTFOLIO_CASH_SYMBOL);
    if (cashPosition) {
      const currentCash = Number(cashPosition.quantity);
      await portfolioRepo.updatePosition(cashPosition.id, {
        quantity: String(Math.round((currentCash + refund) * 100) / 100),
        marketValue: String(Math.round((currentCash + refund) * 100) / 100),
      });
    }

    await portfolioRepo.deletePosition(pid);

    safePublish(eventBus, createDomainEvent({
      event_type: 'portfolio.position_removed',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'portfolio',
      payload: { portfolio_id: id, symbol: existing.symbol },
    }), request.log);

    return ok(request, { deleted: true, cash_refunded: String(Math.round(refund * 100) / 100) });
  });

  // ─── Strategy Linking ───────────────────────────────────

  // POST /:id/link-strategy — link portfolio to a strategy
  app.post('/:id/link-strategy', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownership = await verifyOwnership(findPortfolio, id, request.user.sub, request, reply, 'Portfolio');
    if (!ownership.ok) return ownership.response;
    const portfolio = ownership.data;

    if ((portfolio as Record<string, unknown>).status === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot link an archived portfolio');
    }

    const parsed = parseBodyWithSchema(request.body, linkStrategySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // Verify strategy exists and belongs to user
    const strategy = await strategyRepo.findById(parsed.data.strategy_id);
    if (!strategy || (strategy as Record<string, unknown>).userId !== request.user.sub) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Strategy not found');
    }

    if ((strategy as Record<string, unknown>).status === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot link to an archived strategy');
    }

    const goalId = (strategy as Record<string, unknown>).goalId as string | null;
    const updated = await portfolioRepo.linkStrategy(id, request.user.sub, parsed.data.strategy_id, goalId ?? null);

    safePublish(eventBus, createDomainEvent({
      event_type: 'portfolio.linked',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'portfolio',
      payload: { portfolio_id: id, strategy_id: parsed.data.strategy_id },
    }), request.log);

    return ok(request, { portfolio: updated });
  });

  // DELETE /:id/link-strategy — unlink portfolio from strategy
  app.delete('/:id/link-strategy', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownership = await verifyOwnership(findPortfolio, id, request.user.sub, request, reply, 'Portfolio');
    if (!ownership.ok) return ownership.response;
    const portfolio = ownership.data;

    const updated = await portfolioRepo.unlinkStrategy(id, request.user.sub);

    safePublish(eventBus, createDomainEvent({
      event_type: 'portfolio.unlinked',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'portfolio',
      payload: { portfolio_id: id },
    }), request.log);

    return ok(request, { portfolio: updated });
  });

  // ─── Sync ───────────────────────────────────────────────

  // POST /:id/sync — trigger position sync
  app.post('/:id/sync', {
    onRequest: [app.authenticate],
    preHandler: [checkPortfolioOwnership],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const updated = await portfolioRepo.updateSyncTime(id);

    await safePublish(eventBus, createDomainEvent({
      event_type: 'portfolio.sync_requested',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'portfolio',
      payload: { portfolio_id: id },
    }), request.log);

    reply.status(201);
    return ok(request, { portfolio: updated, sync_status: 'queued' });
  });

  // ─── Portfolio Snapshots (Layer C — Derived) ────────────

  // GET /:id/snapshots — list portfolio snapshots for charting
  app.get(
    '/:id/snapshots',
    { onRequest: [app.authenticate], preHandler: [checkPortfolioOwnership] },
    async (request) => {
      const { id } = request.params as { id: string };
      const query = request.query as { from?: string; to?: string };
      const snapshots = await portfolioSnapshotRepo.findSnapshots(id, query.from, query.to);
      return ok(request, { snapshots });
    },
  );

  // GET /:id/snapshots/latest — get latest snapshot
  app.get(
    '/:id/snapshots/latest',
    { onRequest: [app.authenticate], preHandler: [checkPortfolioOwnership] },
    async (request) => {
      const { id } = request.params as { id: string };
      const snapshot = await portfolioSnapshotRepo.getLatestSnapshot(id);
      if (!snapshot) return fail(request, 'NOT_FOUND', 'No snapshots found for this portfolio');
      return ok(request, { snapshot });
    },
  );
}

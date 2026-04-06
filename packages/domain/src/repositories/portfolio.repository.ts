import { eq, and, sql } from 'drizzle-orm';
import { portfolios, positions } from '../schema/portfolios.js';
import type { DatabaseClient } from '../db.js';

export class PortfolioRepository {
  constructor(private db: DatabaseClient) {}

  // ─── Portfolio queries ──────────────────────────────────

  async findById(id: string) {
    const result = await this.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  async findByUserId(userId: string, limit: number, offset: number) {
    return this.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.userId, userId))
      .limit(limit)
      .offset(offset);
  }

  async countByUserId(userId: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(portfolios)
      .where(eq(portfolios.userId, userId));
    return Number(result[0]?.count ?? 0);
  }

  /** Find non-archived portfolios for a user (for Chat context). */
  async findActiveByUserId(userId: string) {
    return this.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.userId, userId), eq(portfolios.status, 'active')));
  }

  // ─── Portfolio mutations ────────────────────────────────

  async create(data: {
    userId: string;
    name: string;
    portfolioType: 'live' | 'paper' | 'mock';
    baseCurrency?: string;
    initialCash?: string;
  }) {
    const [row] = await this.db
      .insert(portfolios)
      .values({
        userId: data.userId,
        name: data.name,
        portfolioType: data.portfolioType,
        baseCurrency: data.baseCurrency ?? 'USD',
        initialCash: data.initialCash ?? '100000',
      })
      .returning();
    return row!;
  }

  async update(id: string, userId: string, data: {
    name?: string;
    baseCurrency?: string;
  }) {
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (data.name !== undefined) updates.name = data.name;
    if (data.baseCurrency !== undefined) updates.baseCurrency = data.baseCurrency;

    const [row] = await this.db
      .update(portfolios)
      .set(updates)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, userId)))
      .returning();
    return row ?? null;
  }

  async delete(id: string, userId: string) {
    const [deleted] = await this.db
      .delete(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, userId)))
      .returning();
    return deleted ?? null;
  }

  // ─── Strategy/Goal linking ──────────────────────────────

  async linkStrategy(id: string, userId: string, strategyId: string, goalId: string | null) {
    const [row] = await this.db
      .update(portfolios)
      .set({
        linkedStrategyId: strategyId,
        linkedGoalId: goalId,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, userId)))
      .returning();
    return row ?? null;
  }

  /** Find all portfolios linked to a specific strategy. */
  async findByLinkedStrategyId(strategyId: string) {
    return this.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.linkedStrategyId, strategyId));
  }

  async unlinkStrategy(id: string, userId: string) {
    const [row] = await this.db
      .update(portfolios)
      .set({
        linkedStrategyId: null,
        linkedGoalId: null,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, userId)))
      .returning();
    return row ?? null;
  }

  // ─── Position queries ───────────────────────────────────

  async findPositions(portfolioId: string, limit: number, offset: number) {
    return this.db
      .select()
      .from(positions)
      .where(eq(positions.portfolioId, portfolioId))
      .limit(limit)
      .offset(offset);
  }

  /** Find all positions for a portfolio (no pagination — for summaries). */
  async findAllPositions(portfolioId: string) {
    return this.db
      .select()
      .from(positions)
      .where(eq(positions.portfolioId, portfolioId));
  }

  async countPositions(portfolioId: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(positions)
      .where(eq(positions.portfolioId, portfolioId));
    return Number(result[0]?.count ?? 0);
  }

  async findPositionById(id: string) {
    const result = await this.db
      .select()
      .from(positions)
      .where(eq(positions.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  async findPositionBySymbol(portfolioId: string, symbol: string) {
    const result = await this.db
      .select()
      .from(positions)
      .where(and(eq(positions.portfolioId, portfolioId), eq(positions.symbol, symbol)))
      .limit(1);
    return result[0] ?? null;
  }

  // ─── Position mutations ─────────────────────────────────

  async createPosition(data: {
    portfolioId: string;
    symbol: string;
    assetType: 'stock' | 'etf' | 'bond' | 'crypto' | 'cash';
    quantity: string;
    costBasis: string;
    currentPrice?: string;
    marketValue?: string;
  }) {
    const [row] = await this.db
      .insert(positions)
      .values(data)
      .returning();
    return row!;
  }

  async updatePosition(id: string, data: {
    quantity?: string;
    costBasis?: string;
    currentPrice?: string;
    marketValue?: string;
    unrealizedPnl?: string;
  }) {
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (data.quantity !== undefined) updates.quantity = data.quantity;
    if (data.costBasis !== undefined) updates.costBasis = data.costBasis;
    if (data.currentPrice !== undefined) updates.currentPrice = data.currentPrice;
    if (data.marketValue !== undefined) updates.marketValue = data.marketValue;
    if (data.unrealizedPnl !== undefined) updates.unrealizedPnl = data.unrealizedPnl;

    const [row] = await this.db
      .update(positions)
      .set(updates)
      .where(eq(positions.id, id))
      .returning();
    return row ?? null;
  }

  async deletePosition(id: string) {
    const [deleted] = await this.db
      .delete(positions)
      .where(eq(positions.id, id))
      .returning();
    return deleted ?? null;
  }

  /** Delete all positions for a portfolio (cascade helper). */
  async deletePositionsByPortfolioId(portfolioId: string) {
    await this.db
      .delete(positions)
      .where(eq(positions.portfolioId, portfolioId));
  }

  // ─── Sync ───────────────────────────────────────────────

  async updateSyncTime(portfolioId: string) {
    const now = new Date().toISOString();
    const [portfolio] = await this.db
      .update(portfolios)
      .set({ updatedAt: now })
      .where(eq(portfolios.id, portfolioId))
      .returning();
    return portfolio ?? null;
  }
}

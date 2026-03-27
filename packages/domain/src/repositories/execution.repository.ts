import { eq, and, desc, sql } from 'drizzle-orm';
import { executionIntents, orderRequests, orderResults } from '../schema/executions.js';
import type { DatabaseClient } from '../db.js';

// ── DTOs ─────────────────────────────────────────────────

export interface CreateExecutionIntentDTO {
  userId: string;
  portfolioId: string;
  dailyTaskId?: string;
  intentType: 'buy' | 'sell' | 'rebalance';
  symbol: string;
  quantity: string;
  rationale?: string;
  riskLevel: 'low' | 'medium' | 'high';
  riskWarnings?: string[];
  proposedBy: 'ai' | 'user' | 'system';
  aiRunId?: string;
  expiresAt?: string;
}

export interface CreateOrderRequestDTO {
  executionIntentId: string;
  portfolioId: string;
  orderType: 'market' | 'limit' | 'stop';
  side: 'buy' | 'sell';
  symbol: string;
  quantity: string;
  limitPrice?: string;
  timeInForce: 'day' | 'gtc' | 'ioc';
  approvedBy: string;
}

// ── Repository ───────────────────────────────────────────

export class ExecutionRepository {
  constructor(private db: DatabaseClient) {}

  // ── Execution Intents ──

  /** Find a single intent by ID. */
  async findIntentById(id: string) {
    const result = await this.db
      .select()
      .from(executionIntents)
      .where(eq(executionIntents.id, id));
    return result[0] ?? null;
  }

  /** List pending intents for a user, newest first. */
  async findPendingByUserId(userId: string, limit = 20, offset = 0) {
    return this.db
      .select()
      .from(executionIntents)
      .where(
        and(
          eq(executionIntents.userId, userId),
          eq(executionIntents.status, 'proposed'),
        ),
      )
      .orderBy(desc(executionIntents.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count pending intents for a user. */
  async countPendingByUserId(userId: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(executionIntents)
      .where(
        and(
          eq(executionIntents.userId, userId),
          eq(executionIntents.status, 'proposed'),
        ),
      );
    return result[0]?.count ?? 0;
  }

  /** List execution history (non-proposed) for a user. */
  async findHistoryByUserId(userId: string, limit = 20, offset = 0) {
    return this.db
      .select()
      .from(executionIntents)
      .where(eq(executionIntents.userId, userId))
      .orderBy(desc(executionIntents.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count all intents for a user. */
  async countByUserId(userId: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(executionIntents)
      .where(eq(executionIntents.userId, userId));
    return result[0]?.count ?? 0;
  }

  /** Create a new execution intent. */
  async createIntent(data: CreateExecutionIntentDTO) {
    const result = await this.db
      .insert(executionIntents)
      .values({
        userId: data.userId,
        portfolioId: data.portfolioId,
        dailyTaskId: data.dailyTaskId,
        intentType: data.intentType,
        symbol: data.symbol,
        quantity: data.quantity,
        rationale: data.rationale,
        riskLevel: data.riskLevel,
        riskWarnings: data.riskWarnings ?? [],
        proposedBy: data.proposedBy,
        aiRunId: data.aiRunId,
        expiresAt: data.expiresAt,
      })
      .returning();
    return result[0]!;
  }

  /** Approve an intent: update status + create order request. */
  async approveIntent(id: string, userId: string) {
    const updated = await this.db
      .update(executionIntents)
      .set({
        status: 'approved',
        updatedAt: sql`(datetime('now'))`,
      })
      .where(
        and(
          eq(executionIntents.id, id),
          eq(executionIntents.userId, userId),
          eq(executionIntents.status, 'proposed'),
        ),
      )
      .returning();
    return updated[0] ?? null;
  }

  /** Reject an intent. */
  async rejectIntent(id: string, userId: string) {
    const updated = await this.db
      .update(executionIntents)
      .set({
        status: 'rejected',
        updatedAt: sql`(datetime('now'))`,
      })
      .where(
        and(
          eq(executionIntents.id, id),
          eq(executionIntents.userId, userId),
          eq(executionIntents.status, 'proposed'),
        ),
      )
      .returning();
    return updated[0] ?? null;
  }

  // ── Order Requests ──

  /** Create an order request after approval. */
  async createOrderRequest(data: CreateOrderRequestDTO) {
    const idempotencyKey = `approve-${data.executionIntentId}`;
    const result = await this.db
      .insert(orderRequests)
      .values({
        executionIntentId: data.executionIntentId,
        portfolioId: data.portfolioId,
        orderType: data.orderType,
        side: data.side,
        symbol: data.symbol,
        quantity: data.quantity,
        limitPrice: data.limitPrice,
        timeInForce: data.timeInForce,
        idempotencyKey,
        approvedBy: data.approvedBy,
        approvedAt: new Date().toISOString(),
      })
      .returning();
    return result[0]!;
  }

  /** Find order requests for an intent. */
  async findOrdersByIntentId(intentId: string) {
    return this.db
      .select()
      .from(orderRequests)
      .where(eq(orderRequests.executionIntentId, intentId));
  }

  // ── Order Results ──

  /** Find results for an order. */
  async findResultsByOrderId(orderId: string) {
    return this.db
      .select()
      .from(orderResults)
      .where(eq(orderResults.orderRequestId, orderId));
  }

  /** Create an order result (broker execution outcome). */
  async createOrderResult(data: {
    orderRequestId: string;
    externalOrderId: string;
    filledQuantity: string;
    filledPrice: string;
    commission: string;
    status: 'filled' | 'partial' | 'cancelled' | 'rejected';
    rawResponse?: string;
  }) {
    const result = await this.db
      .insert(orderResults)
      .values({
        orderRequestId: data.orderRequestId,
        externalOrderId: data.externalOrderId,
        filledQuantity: data.filledQuantity,
        filledPrice: data.filledPrice,
        commission: data.commission,
        status: data.status,
        rawResponse: data.rawResponse ? JSON.parse(data.rawResponse) : null,
        completedAt: new Date().toISOString(),
      })
      .returning();
    return result[0]!;
  }

  /** Update order request status after broker submission. */
  async updateOrderRequestStatus(
    orderId: string,
    status: 'pending' | 'submitted' | 'filled' | 'partial_filled' | 'cancelled' | 'failed',
  ) {
    await this.db
      .update(orderRequests)
      .set({
        status,
        updatedAt: sql`(datetime('now'))`,
      })
      .where(eq(orderRequests.id, orderId));
  }
}

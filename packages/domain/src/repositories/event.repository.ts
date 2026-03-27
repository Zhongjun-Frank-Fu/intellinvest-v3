import { eq, and, gte, lte, desc } from 'drizzle-orm';
import { domainEvents } from '../schema/domain-events.js';
import type { DatabaseClient } from '../db.js';

export class EventRepository {
  constructor(private db: DatabaseClient) {}

  /** Insert a domain event (append-only). */
  async insertEvent(data: {
    id: string;
    eventType: string;
    traceId: string;
    actorId: string;
    actorType: 'user' | 'system' | 'ai';
    sourceModule: string;
    payload: Record<string, unknown>;
    schemaVersion: string;
    occurredAt: string;
    recordedAt: string;
  }) {
    await this.db.insert(domainEvents).values(data);
  }

  /** Update processed_at timestamp after handlers complete. */
  async markProcessed(eventId: string) {
    await this.db
      .update(domainEvents)
      .set({ processedAt: new Date().toISOString() })
      .where(eq(domainEvents.id, eventId));
  }

  /** Find events by type within a date range. */
  async findByType(type: string, from?: string, to?: string, limit = 100) {
    const conditions = [eq(domainEvents.eventType, type)];
    if (from) conditions.push(gte(domainEvents.occurredAt, from));
    if (to) conditions.push(lte(domainEvents.occurredAt, to));
    return this.db
      .select()
      .from(domainEvents)
      .where(and(...conditions))
      .orderBy(desc(domainEvents.occurredAt))
      .limit(limit);
  }

  /** Find events by trace ID (for audit trail). */
  async findByTrace(traceId: string) {
    return this.db
      .select()
      .from(domainEvents)
      .where(eq(domainEvents.traceId, traceId))
      .orderBy(domainEvents.occurredAt);
  }

  /** Find events by actor. */
  async findByActor(actorId: string, limit = 100) {
    return this.db
      .select()
      .from(domainEvents)
      .where(eq(domainEvents.actorId, actorId))
      .orderBy(desc(domainEvents.occurredAt))
      .limit(limit);
  }
}

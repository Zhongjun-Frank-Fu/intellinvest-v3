import { eq, desc, and, sql } from 'drizzle-orm';
import { reports } from '../schema/reports.js';
import type { DatabaseClient } from '../db.js';

export interface CreateReportDTO {
  userId: string;
  reportType: 'daily' | 'weekly' | 'monthly' | 'strategy_review';
  periodStart: string;
  periodEnd: string;
}

export class ReportRepository {
  constructor(private db: DatabaseClient) {}

  /** List reports for a user, newest first. */
  async findByUserId(userId: string, limit = 20, offset = 0) {
    return this.db
      .select()
      .from(reports)
      .where(eq(reports.userId, userId))
      .orderBy(desc(reports.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count reports for a user. */
  async countByUserId(userId: string): Promise<number> {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(reports)
      .where(eq(reports.userId, userId));
    return result[0]?.count ?? 0;
  }

  /** Find a single report by id. */
  async findById(id: string) {
    const result = await this.db
      .select()
      .from(reports)
      .where(eq(reports.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  /** Create a new report (initially in 'generating' status). */
  async create(dto: CreateReportDTO) {
    const [row] = await this.db
      .insert(reports)
      .values({
        userId: dto.userId,
        reportType: dto.reportType,
        periodStart: dto.periodStart,
        periodEnd: dto.periodEnd,
        status: 'generating',
      })
      .returning();
    return row!;
  }

  /** Mark a report as ready. */
  async markReady(id: string) {
    const [row] = await this.db
      .update(reports)
      .set({ status: 'ready', updatedAt: new Date().toISOString() })
      .where(eq(reports.id, id))
      .returning();
    return row ?? null;
  }

  /** Mark a report as failed. */
  async markFailed(id: string) {
    const [row] = await this.db
      .update(reports)
      .set({ status: 'failed', updatedAt: new Date().toISOString() })
      .where(eq(reports.id, id))
      .returning();
    return row ?? null;
  }

  /** Store AI-generated content JSON on a report. */
  async updateContent(id: string, content: string) {
    const [row] = await this.db
      .update(reports)
      .set({ content, status: 'ready', updatedAt: new Date().toISOString() })
      .where(eq(reports.id, id))
      .returning();
    return row ?? null;
  }

  /** Find reports by type for a user, newest first. */
  async findByTypeAndUser(
    userId: string,
    reportType: 'daily' | 'weekly' | 'monthly' | 'strategy_review',
    limit = 5,
    offset = 0,
  ) {
    return this.db
      .select()
      .from(reports)
      .where(and(eq(reports.userId, userId), eq(reports.reportType, reportType)))
      .orderBy(desc(reports.createdAt))
      .limit(limit)
      .offset(offset);
  }
}

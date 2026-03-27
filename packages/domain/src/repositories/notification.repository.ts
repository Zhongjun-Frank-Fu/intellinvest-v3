import { eq, desc, and, sql } from 'drizzle-orm';
import { notifications } from '../schema/notifications.js';
import type { DatabaseClient } from '../db.js';

export interface CreateNotificationDTO {
  userId: string;
  type: 'info' | 'warning' | 'success' | 'error' | 'action';
  title: string;
  description?: string;
  icon?: string;
  href?: string;
}

export class NotificationRepository {
  constructor(private db: DatabaseClient) {}

  /** List notifications for a user, newest first. */
  async findByUserId(userId: string, limit = 20, offset = 0) {
    return this.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count unread notifications for a user. */
  async countUnread(userId: string): Promise<number> {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
    return result[0]?.count ?? 0;
  }

  /** Count all notifications for a user. */
  async countByUserId(userId: string): Promise<number> {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(notifications)
      .where(eq(notifications.userId, userId));
    return result[0]?.count ?? 0;
  }

  /** Create a new notification. */
  async create(dto: CreateNotificationDTO) {
    const [row] = await this.db
      .insert(notifications)
      .values({
        userId: dto.userId,
        type: dto.type,
        title: dto.title,
        description: dto.description,
        icon: dto.icon ?? 'info',
        href: dto.href,
      })
      .returning();
    return row!;
  }

  /** Mark a single notification as read. */
  async markRead(id: string, userId: string) {
    const [row] = await this.db
      .update(notifications)
      .set({ read: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .returning();
    return row ?? null;
  }

  /** Mark all notifications as read for a user. */
  async markAllRead(userId: string) {
    await this.db
      .update(notifications)
      .set({ read: true })
      .where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
  }
}

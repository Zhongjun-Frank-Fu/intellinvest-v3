import { eq, and, desc, asc } from 'drizzle-orm';
import { conversations, conversationMessages } from '../schema/conversations.js';
import type { DatabaseClient } from '../db.js';

export interface CreateConversationDTO {
  userId: string;
  title?: string;
  context?: string | null;
}

export interface AddMessageDTO {
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  cardData?: string | null;
  emotion?: string | null;
  setupState?: string | null;
  sessionState?: string | null;
}

export class ConversationRepository {
  constructor(private db: DatabaseClient) {}

  /** Create a new conversation. */
  async create(dto: CreateConversationDTO) {
    const now = new Date().toISOString();
    const [row] = await this.db
      .insert(conversations)
      .values({
        userId: dto.userId,
        title: dto.title ?? 'New Conversation',
        context: dto.context ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return row!;
  }

  /** Find conversations for a user, newest first. */
  async findByUser(userId: string, limit = 20, offset = 0) {
    return this.db
      .select()
      .from(conversations)
      .where(and(eq(conversations.userId, userId), eq(conversations.status, 'active')))
      .orderBy(desc(conversations.updatedAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count active conversations for a user. */
  async countByUser(userId: string) {
    const rows = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.userId, userId), eq(conversations.status, 'active')));
    return rows.length;
  }

  /** Find a single conversation by ID. */
  async findById(id: string) {
    const [row] = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Update conversation title. */
  async updateTitle(id: string, title: string) {
    const [row] = await this.db
      .update(conversations)
      .set({ title, updatedAt: new Date().toISOString() })
      .where(eq(conversations.id, id))
      .returning();
    return row ?? null;
  }

  /** Archive a conversation. */
  async archive(id: string) {
    const [row] = await this.db
      .update(conversations)
      .set({ status: 'archived' as const, updatedAt: new Date().toISOString() })
      .where(eq(conversations.id, id))
      .returning();
    return row ?? null;
  }

  /** Touch conversation updatedAt (e.g., on new message). */
  async touch(id: string) {
    await this.db
      .update(conversations)
      .set({ updatedAt: new Date().toISOString() })
      .where(eq(conversations.id, id));
  }

  /** Persist session state on the conversation (server-side state). */
  async updateSessionState(id: string, state: string) {
    await this.db
      .update(conversations)
      .set({ sessionState: state, updatedAt: new Date().toISOString() })
      .where(eq(conversations.id, id));
  }

  /** Load session state from the conversation. */
  async getSessionState(id: string): Promise<string | null> {
    const [row] = await this.db
      .select({ sessionState: conversations.sessionState })
      .from(conversations)
      .where(eq(conversations.id, id))
      .limit(1);
    return row?.sessionState ?? null;
  }

  /** Add a message to a conversation. */
  async addMessage(dto: AddMessageDTO) {
    const [row] = await this.db
      .insert(conversationMessages)
      .values({
        conversationId: dto.conversationId,
        role: dto.role,
        content: dto.content,
        cardData: dto.cardData ?? null,
        emotion: dto.emotion ?? null,
        setupState: dto.setupState ?? null,
        sessionState: dto.sessionState ?? null,
      })
      .returning();

    // Touch the conversation's updatedAt
    await this.touch(dto.conversationId);

    return row!;
  }

  /** Get messages for a conversation, oldest first. */
  async getMessages(conversationId: string, limit = 50, offset = 0) {
    return this.db
      .select()
      .from(conversationMessages)
      .where(eq(conversationMessages.conversationId, conversationId))
      .orderBy(asc(conversationMessages.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count messages in a conversation. */
  async countMessages(conversationId: string) {
    const rows = await this.db
      .select({ id: conversationMessages.id })
      .from(conversationMessages)
      .where(eq(conversationMessages.conversationId, conversationId));
    return rows.length;
  }

  /** Delete a conversation and all its messages. */
  async deleteWithMessages(conversationId: string) {
    await this.db
      .delete(conversationMessages)
      .where(eq(conversationMessages.conversationId, conversationId));
    await this.db
      .delete(conversations)
      .where(eq(conversations.id, conversationId));
  }
}

import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { parseBodyWithSchema } from '../../utils/validate.js';

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  context: z.string().trim().max(50).optional(),
});

const updateConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  status: z.enum(['active', 'archived']).optional(),
});

/**
 * Normalize a Drizzle camelCase conversation row to the snake_case API contract.
 * Drizzle returns { userId, createdAt, updatedAt }, but our API contract is snake_case.
 */
function toSnakeCaseConversation(c: Record<string, unknown>) {
  return {
    id: c.id,
    user_id: c.userId,
    title: c.title,
    context: c.context ?? null,
    status: c.status,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
  };
}

export async function conversationRoutes(app: FastifyInstance, container: Container) {
  const { conversationRepo } = container;

  // POST /v3/conversations — create a new conversation
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, createConversationSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const conversation = await conversationRepo.create({
      userId: request.user.sub,
      title: parsed.data.title,
      context: parsed.data.context,
    });

    return ok(request, toSnakeCaseConversation(conversation as Record<string, unknown>));
  });

  // GET /v3/conversations — list user's conversations (paginated)
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const query = request.query as { page?: string; page_size?: string };
    const page = Math.max(1, parseInt(query.page ?? '1', 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(query.page_size ?? '20', 10) || 20));
    const offset = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      conversationRepo.findByUser(request.user.sub, pageSize, offset),
      conversationRepo.countByUser(request.user.sub),
    ]);

    return ok(request, { conversations: items.map((c) => toSnakeCaseConversation(c as Record<string, unknown>)) }, { total, page, page_size: pageSize });
  });

  // GET /v3/conversations/:id — get a single conversation
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const conversation = await conversationRepo.findById(id);
    if (!conversation) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }
    if (conversation.userId !== request.user.sub) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }

    return ok(request, toSnakeCaseConversation(conversation as Record<string, unknown>));
  });

  // GET /v3/conversations/:id/messages — get messages (paginated)
  app.get('/:id/messages', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = request.query as { page?: string; page_size?: string };
    const page = Math.max(1, parseInt(query.page ?? '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(query.page_size ?? '50', 10) || 50));
    const offset = (page - 1) * pageSize;

    const conversation = await conversationRepo.findById(id);
    if (!conversation) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }
    if (conversation.userId !== request.user.sub) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }

    const [messages, total] = await Promise.all([
      conversationRepo.getMessages(id, pageSize, offset),
      conversationRepo.countMessages(id),
    ]);

    // Normalize messages to a fixed snake_case response shape.
    // Drizzle returns camelCase (cardData, setupState, createdAt),
    // but our API contract is snake_case — parse JSON fields and remap explicitly.
    const enrichedMessages = messages.map((m: typeof messages[number]) => {
      let card_data: unknown = null;
      let setup_state: unknown = null;
      try { if (m.cardData) card_data = JSON.parse(m.cardData); }
      catch (e) { request.log.warn({ messageId: m.id, err: e }, 'Failed to parse card_data JSON'); }
      try { if (m.setupState) setup_state = JSON.parse(m.setupState); }
      catch (e) { request.log.warn({ messageId: m.id, err: e }, 'Failed to parse setup_state JSON'); }
      return {
        id: m.id,
        conversation_id: m.conversationId,
        role: m.role,
        content: m.content,
        card_data,
        emotion: m.emotion ?? null,
        setup_state,
        created_at: m.createdAt,
      };
    });

    return ok(request, enrichedMessages, { total, page, page_size: pageSize });
  });

  // PATCH /v3/conversations/:id — update title or archive
  app.patch('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = parseBodyWithSchema(request.body, updateConversationSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const conversation = await conversationRepo.findById(id);
    if (!conversation) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }
    if (conversation.userId !== request.user.sub) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }

    let updated = conversation;
    if (parsed.data.title) {
      updated = (await conversationRepo.updateTitle(id, parsed.data.title)) ?? conversation;
    }
    if (parsed.data.status === 'archived') {
      updated = (await conversationRepo.archive(id)) ?? updated;
    }

    return ok(request, toSnakeCaseConversation(updated as Record<string, unknown>));
  });

  // DELETE /v3/conversations/:id — delete conversation and all messages
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const conversation = await conversationRepo.findById(id);
    if (!conversation) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }
    if (conversation.userId !== request.user.sub) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Conversation not found');
    }

    await conversationRepo.deleteWithMessages(id);
    return ok(request, { deleted: true });
  });
}

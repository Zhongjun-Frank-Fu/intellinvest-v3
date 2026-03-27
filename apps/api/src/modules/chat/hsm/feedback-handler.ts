/**
 * Feedback Handler — Processes user feedback on AI responses.
 *
 * Handles "Not what I meant" feedback:
 *   1. Records feedback in intent_misses table
 *   2. Can auto-generate eval test cases from feedback
 *   3. Feeds the continuous improvement loop
 */
import type { FastifyInstance } from 'fastify';
import type { Container } from '../../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../../utils/envelope.js';
import { parseBodyWithSchema } from '../../../utils/validate.js';
import { IntentLogger } from './intent-logger.js';

const feedbackSchema = z.object({
  message_id: z.string().optional(),
  conversation_id: z.string(),
  original_message: z.string().min(1).max(500),
  detected_intent: z.string().nullable().optional(),
  feedback: z.enum(['helpful', 'wrong_intent', 'irrelevant', 'incomplete', 'other']),
  correct_intent: z.string().optional(),
  comment: z.string().max(500).optional(),
});

export function registerFeedbackRoutes(app: FastifyInstance, container: Container): void {
  // POST /v3/chat/feedback — Submit user feedback on AI response
  app.post('/feedback', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, feedbackSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const { conversation_id, original_message, feedback, correct_intent, comment } = parsed.data;

    try {
      const logger = new IntentLogger(container.db);
      await logger.recordFeedback(
        conversation_id,
        original_message,
        feedback as 'helpful' | 'wrong_intent' | 'irrelevant',
        correct_intent,
        comment,
      );

      return ok(request, {
        recorded: true,
        feedback_type: feedback,
        message: 'Thank you for your feedback! This helps us improve.',
      });
    } catch (err) {
      return fail(request, 'FEEDBACK_ERROR', 'Failed to record feedback');
    }
  });

  // GET /v3/chat/feedback/stats — Feedback statistics (admin)
  app.get('/feedback/stats', async (request) => {
    try {
      const logger = new IntentLogger(container.db);
      const report = await logger.getMissReport(30); // 30 days
      return ok(request, {
        total_feedback: report.total_feedback,
        total_misses: report.total_misses,
        miss_rate: report.miss_rate_pct,
        top_patterns: report.top_patterns.slice(0, 5),
      });
    } catch {
      return ok(request, { total_feedback: 0, total_misses: 0, miss_rate: 0, top_patterns: [] });
    }
  });
}

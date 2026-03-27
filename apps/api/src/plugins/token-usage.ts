import type { FastifyInstance } from 'fastify';

/**
 * ADR-008 §5: X-Token-Usage response header
 *
 * Attaches token usage metadata to responses that involved AI calls.
 * Routes set request.tokenUsage when AI is invoked; this plugin
 * serializes it into the response header.
 */
export async function tokenUsagePlugin(app: FastifyInstance) {
  app.addHook('onSend', async (request, reply) => {
    if (reply.raw.headersSent) return;
    const usage = (request as any).tokenUsage as
      | { prompt_tokens: number; completion_tokens: number; total_tokens: number }
      | undefined;

    if (usage) {
      reply.header(
        'X-Token-Usage',
        `prompt=${usage.prompt_tokens},completion=${usage.completion_tokens},total=${usage.total_tokens}`,
      );
    }
  });
}

declare module 'fastify' {
  interface FastifyRequest {
    tokenUsage?: {
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
    };
  }
}

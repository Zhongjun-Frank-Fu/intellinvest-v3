import type { ZodType, ZodError } from 'zod';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { fail } from './envelope.js';

/**
 * Runtime-safe body/params/query parsers.
 * Replace unsafe `as` type assertions with runtime-validated accessors.
 */

/** Parse request body as a plain object. Returns empty object for null/undefined/non-object. */
export function parseBody<T extends Record<string, unknown>>(body: unknown): T {
  if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body)) {
    return {} as T;
  }
  return body as T;
}

/**
 * Parse and validate request body against a Zod schema.
 * On success returns `{ ok: true, data }`. On failure sets reply status 400
 * and returns `{ ok: false, response }` — caller should `return result.response`.
 */
export function parseBodyWithSchema<T>(
  body: unknown,
  schema: ZodType<T>,
  request: FastifyRequest,
  reply: FastifyReply,
): { ok: true; data: T } | { ok: false; response: unknown } {
  const raw = (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body))
    ? {}
    : body;
  const result = schema.safeParse(raw);
  if (!result.success) {
    const message = formatZodError(result.error);
    reply.status(400);
    return { ok: false, response: fail(request, 'VALIDATION_ERROR', message) };
  }
  return { ok: true, data: result.data };
}

function formatZodError(error: ZodError): string {
  return error.issues
    .map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message))
    .join('; ');
}

/** Parse request params as a typed object. */
export function parseParams<T extends Record<string, string>>(params: unknown): T {
  if (params === null || params === undefined || typeof params !== 'object') {
    return {} as T;
  }
  return params as T;
}

/** Parse request query as a typed object. */
export function parseQuery<T extends Record<string, string | undefined>>(query: unknown): T {
  if (query === null || query === undefined || typeof query !== 'object') {
    return {} as T;
  }
  return query as T;
}

/** Stricter email regex — rejects user@.com, user@domain. etc. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

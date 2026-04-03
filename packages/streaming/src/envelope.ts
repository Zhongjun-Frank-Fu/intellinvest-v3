/**
 * KafkaMessageEnvelope — Standard wrapper for all streaming messages.
 *
 * P02-S6-T01: Provides trace correlation, schema versioning, and metadata
 * for all messages flowing through the streaming pipeline.
 */

export interface KafkaMessageEnvelope<T> {
  /** Schema version for forward/backward compat */
  schema_version: number;
  /** Unique message ID (UUID v4) */
  message_id: string;
  /** Trace ID for distributed tracing correlation */
  trace_id: string;
  /** User ID who initiated the action */
  user_id: string;
  /** Conversation ID (null for non-chat messages) */
  conversation_id: string | null;
  /** Topic this message was published to */
  topic: string;
  /** ISO 8601 timestamp */
  produced_at: string;
  /** The actual payload */
  payload: T;
}

/** Current envelope schema version */
export const ENVELOPE_SCHEMA_VERSION = 1;

/**
 * Create a new KafkaMessageEnvelope wrapping the given payload.
 */
export function createEnvelope<T>(
  topic: string,
  payload: T,
  opts: {
    trace_id: string;
    user_id: string;
    conversation_id?: string | null;
    message_id?: string;
  },
): KafkaMessageEnvelope<T> {
  return {
    schema_version: ENVELOPE_SCHEMA_VERSION,
    message_id: opts.message_id ?? crypto.randomUUID(),
    trace_id: opts.trace_id,
    user_id: opts.user_id,
    conversation_id: opts.conversation_id ?? null,
    topic,
    produced_at: new Date().toISOString(),
    payload,
  };
}

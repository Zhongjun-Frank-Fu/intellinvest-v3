/**
 * chat.responses Topic — AI response chunks for SSE delivery.
 */

export const TOPIC_CHAT_RESPONSES = 'chat.responses';

export interface ChatResponseMessage {
  conversationId: string;
  traceId: string;
  type: 'text' | 'emotion' | 'card_partial' | 'card_done' | 'state' | 'done' | 'error';
  data: Record<string, unknown>;
  timestamp: number;
}

export const TOPIC_CHAT_EVENTS = 'chat.events';

export interface ChatEventMessage {
  conversationId: string;
  traceId: string;
  eventType: string;  // SemanticEvent type
  payload: Record<string, unknown>;
  confidence: number;
  timestamp: number;
}

export const TOPIC_CHAT_METRICS = 'chat.metrics';

export interface ChatMetricsMessage {
  conversationId: string;
  traceId: string;
  userId: string;
  intent: string | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  provider: string;
  model: string;
  timestamp: number;
}

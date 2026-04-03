/**
 * @intellinvest/streaming — Message streaming package.
 *
 * Provides a StreamBus abstraction with two adapters:
 *   - KafkaStreamBus (production: real Kafka cluster)
 *   - InMemoryStreamBus (development: EventEmitter)
 *
 * Usage:
 *   const bus = createStreamBus({ driver: 'memory' });
 *   await bus.publish('chat.input', userId, message);
 */

// Types
export type { StreamBus, StreamMessage, StreamHandler, StreamBusConfig, CreateStreamBus } from './adapters/types.js';

// Adapters
export { InMemoryStreamBus } from './adapters/memory.js';
export { KafkaStreamBus } from './adapters/kafka.js';

// Topics
export { TOPIC_CHAT_INPUT, type ChatInputMessage } from './topics/chat-input.js';
export {
  TOPIC_CHAT_RESPONSES, type ChatResponseMessage,
  TOPIC_CHAT_EVENTS, type ChatEventMessage,
  TOPIC_CHAT_METRICS, type ChatMetricsMessage,
} from './topics/chat-responses.js';

// P02-S6-T01: Envelope + 4 new topic types
export { type KafkaMessageEnvelope, createEnvelope, ENVELOPE_SCHEMA_VERSION } from './envelope.js';
export { TOPIC_CHAT_SEMANTIC, type SemanticEventMessage } from './topics/chat-semantic.js';
export { TOPIC_CHAT_STATE_CHANGES, type StateChangeMessage } from './topics/chat-state-changes.js';
export { TOPIC_CHAT_CARDS, type CardEventMessage, type CardEventType } from './topics/chat-cards.js';
export { TOPIC_CHAT_COMMANDS, type CommandEventMessage, type CommandType } from './topics/chat-commands.js';

// Factory
import type { StreamBus, StreamBusConfig } from './adapters/types.js';
import { InMemoryStreamBus } from './adapters/memory.js';
import { KafkaStreamBus } from './adapters/kafka.js';

export function createStreamBus(config: StreamBusConfig): StreamBus {
  switch (config.driver) {
    case 'kafka':
      return new KafkaStreamBus(config);
    case 'memory':
    default:
      return new InMemoryStreamBus(config);
  }
}

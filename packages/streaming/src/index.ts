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

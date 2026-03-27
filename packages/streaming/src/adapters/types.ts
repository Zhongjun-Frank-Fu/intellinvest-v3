/**
 * StreamBus Interface — Abstraction for message streaming (Kafka / InMemory).
 *
 * Enables dev/prod switching:
 *   - Production: KafkaStreamBus (real Kafka cluster)
 *   - Development: InMemoryStreamBus (EventEmitter, zero dependencies)
 *
 * All messages are serialized as JSON buffers.
 */

export interface StreamBus {
  /** Publish a message to a topic */
  publish(topic: string, key: string, value: unknown): Promise<void>;

  /** Subscribe to a topic with a handler */
  subscribe(topic: string, groupId: string, handler: StreamHandler): Promise<void>;

  /** Create an async iterable stream from a topic */
  createStream(topic: string, groupId: string): AsyncIterable<StreamMessage>;

  /** Graceful shutdown */
  disconnect(): Promise<void>;

  /** Health check */
  isHealthy(): Promise<boolean>;
}

export interface StreamMessage {
  topic: string;
  key: string;
  value: unknown;
  timestamp: number;
  offset?: string;
  partition?: number;
}

export type StreamHandler = (message: StreamMessage) => Promise<void> | void;

/** Factory function type */
export type CreateStreamBus = (config: StreamBusConfig) => StreamBus;

export interface StreamBusConfig {
  /** 'kafka' | 'memory' */
  driver: 'kafka' | 'memory';
  /** Kafka bootstrap servers (when driver='kafka') */
  brokers?: string[];
  /** Client ID for Kafka */
  clientId?: string;
}

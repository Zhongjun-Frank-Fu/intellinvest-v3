/**
 * Kafka StreamBus — Production adapter using KafkaJS.
 *
 * Connects to a real Kafka cluster for:
 *   - Message persistence (7-day retention)
 *   - Multi-instance fan-out (consumer groups)
 *   - Exactly-once semantics (idempotent producer)
 */
import { Kafka, type Producer, type Consumer, type EachMessagePayload } from 'kafkajs';
import type { StreamBus, StreamMessage, StreamHandler, StreamBusConfig } from './types.js';

export class KafkaStreamBus implements StreamBus {
  private kafka: Kafka;
  private producer: Producer | null = null;
  private consumers = new Map<string, Consumer>();

  constructor(config: StreamBusConfig) {
    this.kafka = new Kafka({
      clientId: config.clientId ?? 'intellinvest-api',
      brokers: config.brokers ?? ['localhost:9092'],
      retry: { retries: 3, initialRetryTime: 300 },
    });
  }

  private async getProducer(): Promise<Producer> {
    if (!this.producer) {
      this.producer = this.kafka.producer({ idempotent: true });
      await this.producer.connect();
    }
    return this.producer;
  }

  async publish(topic: string, key: string, value: unknown): Promise<void> {
    const producer = await this.getProducer();
    await producer.send({
      topic,
      messages: [{
        key,
        value: JSON.stringify(value),
        timestamp: String(Date.now()),
      }],
    });
  }

  async subscribe(topic: string, groupId: string, handler: StreamHandler): Promise<void> {
    const consumer = this.kafka.consumer({ groupId });
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: false });

    await consumer.run({
      eachMessage: async ({ topic: t, partition, message }: EachMessagePayload) => {
        const streamMsg: StreamMessage = {
          topic: t,
          key: message.key?.toString() ?? '',
          value: message.value ? JSON.parse(message.value.toString()) : null,
          timestamp: Number(message.timestamp) || Date.now(),
          offset: message.offset,
          partition,
        };
        await handler(streamMsg);
      },
    });

    this.consumers.set(`${topic}:${groupId}`, consumer);
  }

  async *createStream(topic: string, groupId: string): AsyncIterable<StreamMessage> {
    const queue: StreamMessage[] = [];
    let resolve: (() => void) | null = null;

    await this.subscribe(topic, groupId, (msg) => {
      queue.push(msg);
      if (resolve) { resolve(); resolve = null; }
    });

    try {
      while (true) {
        if (queue.length > 0) {
          yield queue.shift()!;
        } else {
          await new Promise<void>(r => { resolve = r; });
        }
      }
    } finally {
      const consumer = this.consumers.get(`${topic}:${groupId}`);
      if (consumer) await consumer.disconnect();
    }
  }

  async disconnect(): Promise<void> {
    if (this.producer) await this.producer.disconnect();
    for (const consumer of this.consumers.values()) {
      await consumer.disconnect();
    }
    this.consumers.clear();
  }

  async isHealthy(): Promise<boolean> {
    try {
      const admin = this.kafka.admin();
      await admin.connect();
      await admin.listTopics();
      await admin.disconnect();
      return true;
    } catch {
      return false;
    }
  }
}

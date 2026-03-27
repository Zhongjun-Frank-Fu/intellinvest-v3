/**
 * InMemory StreamBus — Development adapter using EventEmitter.
 *
 * Zero external dependencies. Simulates Kafka topic semantics:
 *   - Multiple subscribers per topic (fan-out)
 *   - Message ordering within a topic
 *   - Async iterable stream support
 */
import { EventEmitter } from 'node:events';
import type { StreamBus, StreamMessage, StreamHandler, StreamBusConfig } from './types.js';

export class InMemoryStreamBus implements StreamBus {
  private emitter = new EventEmitter();
  private messageLog = new Map<string, StreamMessage[]>();
  private offsetCounters = new Map<string, number>();

  constructor(_config?: StreamBusConfig) {
    this.emitter.setMaxListeners(100);
  }

  async publish(topic: string, key: string, value: unknown): Promise<void> {
    const offset = (this.offsetCounters.get(topic) ?? 0) + 1;
    this.offsetCounters.set(topic, offset);

    const message: StreamMessage = {
      topic,
      key,
      value,
      timestamp: Date.now(),
      offset: String(offset),
      partition: 0,
    };

    // Persist in memory log
    if (!this.messageLog.has(topic)) this.messageLog.set(topic, []);
    this.messageLog.get(topic)!.push(message);

    // Trim log (keep last 1000 per topic)
    const log = this.messageLog.get(topic)!;
    if (log.length > 1000) log.splice(0, log.length - 1000);

    // Emit to subscribers
    this.emitter.emit(topic, message);
  }

  async subscribe(topic: string, _groupId: string, handler: StreamHandler): Promise<void> {
    this.emitter.on(topic, handler);
  }

  async *createStream(topic: string, _groupId: string): AsyncIterable<StreamMessage> {
    const queue: StreamMessage[] = [];
    let resolve: (() => void) | null = null;

    const listener = (msg: StreamMessage) => {
      queue.push(msg);
      if (resolve) {
        resolve();
        resolve = null;
      }
    };

    this.emitter.on(topic, listener);

    try {
      while (true) {
        if (queue.length > 0) {
          yield queue.shift()!;
        } else {
          await new Promise<void>(r => { resolve = r; });
        }
      }
    } finally {
      this.emitter.off(topic, listener);
    }
  }

  async disconnect(): Promise<void> {
    this.emitter.removeAllListeners();
    this.messageLog.clear();
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }

  /** Dev helper: get all messages for a topic */
  getLog(topic: string): StreamMessage[] {
    return this.messageLog.get(topic) ?? [];
  }
}

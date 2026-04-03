/**
 * UserProfileConsumer — P04-S11-T01 (Redis bridge)
 *
 * Consumes user profile updates from Kafka (chat.user-profiles)
 * and writes them to Redis as HSET user-profile:{userId}.
 *
 * This bridges the gap when direct Flink → Redis sink is unavailable
 * (e.g., Upstash Redis TLS incompatibility with Flink Redis connector).
 *
 * When FF_USER_PROFILE_ENRICHMENT is false, this consumer is not started.
 */

import type { FastifyBaseLogger } from 'fastify';

/** Minimal StreamBus subscribe interface */
interface StreamSubscriber {
  subscribe(
    topic: string,
    groupId: string,
    handler: (msg: { key: string; value: unknown; timestamp: number }) => Promise<void>,
  ): Promise<void>;
}

/** Minimal Redis-like interface for HSET */
interface RedisWriter {
  hset(key: string, ...fieldValues: string[]): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
}

interface ProfileUpdate {
  userId: string;
  top_intent: string;
  intent_count: number;
  preferred_language: string;
  total_messages: number;
  avg_confidence: number;
  window_start: string;
  window_end: string;
}

const TOPIC = 'chat.user-profiles';
const REDIS_KEY_PREFIX = 'user-profile:';
const PROFILE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export class UserProfileConsumer {
  private started = false;

  constructor(
    private readonly streamBus: StreamSubscriber,
    private readonly redis: RedisWriter,
    private readonly logger: FastifyBaseLogger,
  ) {}

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    await this.streamBus.subscribe(TOPIC, 'user-profile-bridge', async (msg) => {
      try {
        const update = msg.value as ProfileUpdate;
        const key = `${REDIS_KEY_PREFIX}${update.userId}`;

        await this.redis.hset(
          key,
          'top_intent', update.top_intent ?? '',
          'intent_count', String(update.intent_count ?? 0),
          'preferred_language', update.preferred_language ?? 'en',
          'total_messages', String(update.total_messages ?? 0),
          'avg_confidence', String(update.avg_confidence ?? 0),
          'last_window', update.window_end ?? new Date().toISOString(),
          'last_active', new Date().toISOString(),
        );

        // Refresh TTL on each update
        await this.redis.expire(key, PROFILE_TTL_SECONDS);

        this.logger.debug(
          { userId: update.userId, intent: update.top_intent },
          'User profile updated in Redis',
        );
      } catch (err) {
        this.logger.error(
          { error: err instanceof Error ? err.message : String(err) },
          'UserProfileConsumer write error',
        );
      }
    });

    this.logger.info('UserProfileConsumer started');
  }

  async stop(): Promise<void> {
    this.started = false;
    this.logger.info('UserProfileConsumer stopped');
  }

  isActive(): boolean {
    return this.started;
  }
}

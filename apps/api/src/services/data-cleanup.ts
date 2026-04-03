/**
 * DataCleanupService — P04-S16-T02
 *
 * Multi-layer GDPR data deletion for a user:
 *   1. Redis — delete user profile hash + any cached data
 *   2. OLAP — soft-delete (anonymize) analytics records
 *   3. App DB — cascade delete user account + related data
 *
 * Kafka TTL handles message expiry automatically (7-day retention).
 * S3 lifecycle rules handle cold storage cleanup (730-day deletion).
 *
 * Usage:
 *   const cleanup = new DataCleanupService(db, redis, logger);
 *   const result = await cleanup.deleteUserData(userId);
 */

/** Minimal Redis interface for DELETE + key scan */
interface RedisClient {
  del(...keys: string[]): Promise<number>;
}

/** Minimal DB interface for execute */
interface DbClient {
  execute(query: string, params?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number }>;
}

/** Minimal logger */
interface Logger {
  info(obj: Record<string, unknown>, msg: string): void;
  error(obj: Record<string, unknown>, msg: string): void;
}

export interface CleanupResult {
  user_id: string;
  layers: {
    redis: { deleted_keys: number; success: boolean };
    olap: { anonymized_tables: string[]; success: boolean };
    app_db: { deleted: boolean; success: boolean };
  };
  completed_at: string;
  fully_successful: boolean;
}

export class DataCleanupService {
  constructor(
    private readonly db: DbClient,
    private readonly redis: RedisClient | null,
    private readonly log: Logger,
  ) {}

  /**
   * Delete all user data across all storage layers.
   * Each layer is independent — partial failures don't block other layers.
   */
  async deleteUserData(userId: string): Promise<CleanupResult> {
    this.log.info({ userId }, 'Starting GDPR data cleanup');

    const [redisResult, olapResult, appResult] = await Promise.allSettled([
      this.cleanRedis(userId),
      this.cleanOlap(userId),
      this.cleanAppDb(userId),
    ]);

    const redis = redisResult.status === 'fulfilled'
      ? redisResult.value
      : { deleted_keys: 0, success: false };

    const olap = olapResult.status === 'fulfilled'
      ? olapResult.value
      : { anonymized_tables: [] as string[], success: false };

    const appDb = appResult.status === 'fulfilled'
      ? appResult.value
      : { deleted: false, success: false };

    if (redisResult.status === 'rejected') {
      this.log.error({ userId, err: redisResult.reason }, 'Redis cleanup failed');
    }
    if (olapResult.status === 'rejected') {
      this.log.error({ userId, err: olapResult.reason }, 'OLAP cleanup failed');
    }
    if (appResult.status === 'rejected') {
      this.log.error({ userId, err: appResult.reason }, 'App DB cleanup failed');
    }

    const result: CleanupResult = {
      user_id: userId,
      layers: { redis, olap, app_db: appDb },
      completed_at: new Date().toISOString(),
      fully_successful: redis.success && olap.success && appDb.success,
    };

    this.log.info(
      { userId, fully_successful: result.fully_successful },
      'GDPR data cleanup completed',
    );

    return result;
  }

  /**
   * Layer 1: Redis — delete user profile and cached data
   */
  private async cleanRedis(userId: string): Promise<{ deleted_keys: number; success: boolean }> {
    if (!this.redis) {
      return { deleted_keys: 0, success: true }; // No Redis = nothing to clean
    }

    const keys = [
      `user-profile:${userId}`,
      `cache:admin:analytics:user-activity:${userId}`,
    ];

    const deleted = await this.redis.del(...keys);
    return { deleted_keys: deleted, success: true };
  }

  /**
   * Layer 2: OLAP — anonymize user data in TimescaleDB analytics tables
   * We anonymize rather than delete to preserve aggregate statistics.
   */
  private async cleanOlap(userId: string): Promise<{ anonymized_tables: string[]; success: boolean }> {
    const anonymizedUserId = `anon_${hashUserId(userId)}`;
    const tables: string[] = [];

    // Anonymize chat_semantic
    await this.db.execute(
      `UPDATE analytics.chat_semantic SET user_id = $1 WHERE user_id = $2`,
      [anonymizedUserId, userId],
    );
    tables.push('chat_semantic');

    // Anonymize chat_commands
    await this.db.execute(
      `UPDATE analytics.chat_commands SET user_id = $1 WHERE user_id = $2`,
      [anonymizedUserId, userId],
    );
    tables.push('chat_commands');

    // Delete conversation-level data (state changes tied to user's conversations)
    await this.db.execute(
      `DELETE FROM analytics.chat_state_changes
       WHERE conversation_id IN (
         SELECT DISTINCT conversation_id FROM analytics.chat_semantic WHERE user_id = $1
       )`,
      [anonymizedUserId],
    );
    tables.push('chat_state_changes');

    return { anonymized_tables: tables, success: true };
  }

  /**
   * Layer 3: App DB — delete user account and cascade related data
   * Relies on CASCADE constraints in the schema.
   */
  private async cleanAppDb(userId: string): Promise<{ deleted: boolean; success: boolean }> {
    // Delete in order of dependencies (most dependent first)
    const deleteQueries = [
      'DELETE FROM notifications WHERE user_id = $1',
      'DELETE FROM ai_task_queue WHERE user_id = $1',
      'DELETE FROM conversation_summaries WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id = $1)',
      'DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id = $1)',
      'DELETE FROM conversations WHERE user_id = $1',
      'DELETE FROM task_executions WHERE task_id IN (SELECT id FROM tasks WHERE goal_id IN (SELECT id FROM goals WHERE user_id = $1))',
      'DELETE FROM tasks WHERE goal_id IN (SELECT id FROM goals WHERE user_id = $1)',
      'DELETE FROM goals WHERE user_id = $1',
      'DELETE FROM portfolio_holdings WHERE portfolio_id IN (SELECT id FROM portfolios WHERE user_id = $1)',
      'DELETE FROM portfolios WHERE user_id = $1',
      'DELETE FROM strategy_versions WHERE strategy_id IN (SELECT id FROM strategies WHERE user_id = $1)',
      'DELETE FROM strategies WHERE user_id = $1',
      'DELETE FROM reports WHERE user_id = $1',
      'DELETE FROM user_preferences WHERE user_id = $1',
      'DELETE FROM refresh_tokens WHERE user_id = $1',
      'DELETE FROM users WHERE id = $1',
    ];

    for (const query of deleteQueries) {
      await this.db.execute(query, [userId]);
    }

    return { deleted: true, success: true };
  }
}

/**
 * Simple hash for anonymization — not cryptographic, just consistent.
 * Ensures the same userId always maps to the same anonymous ID.
 */
function hashUserId(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    const char = userId.charCodeAt(i);
    hash = ((hash << 5) - hash + char) | 0;
  }
  return Math.abs(hash).toString(36).padStart(8, '0');
}

/**
 * Token revocation store (T-004).
 * Tracks revoked JWT tokens until their natural expiry.
 * Implementations: InMemoryRevocationStore (single instance), RedisRevocationStore (multi-instance).
 */

export interface ITokenRevocationStore {
  /** Revoke a token. ttlMs = remaining time until token expires. */
  revoke(jti: string, ttlMs: number): Promise<void>;
  /** Check if a token has been revoked. */
  isRevoked(jti: string): Promise<boolean>;
  /** Revoke all tokens for a user (e.g., after password change). */
  revokeAllForUser(userId: string, ttlMs: number): Promise<void>;
  /** Check if all tokens for a user have been revoked. */
  isUserRevoked(userId: string): Promise<boolean>;
}

/**
 * In-memory revocation store with automatic TTL cleanup.
 * Suitable for single-instance deployments.
 */
export class InMemoryRevocationStore implements ITokenRevocationStore {
  /** Map of token ID → expiry timestamp */
  private revokedTokens = new Map<string, number>();
  /** Map of user ID → revocation timestamp (all tokens issued before this time are invalid) */
  private revokedUsers = new Map<string, number>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(cleanupIntervalMs = 60_000) {
    // Periodically clean up expired entries to prevent memory leak
    this.cleanupTimer = setInterval(() => this.cleanup(), cleanupIntervalMs);
    // Allow the timer to not prevent process exit
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  async revoke(jti: string, ttlMs: number): Promise<void> {
    this.revokedTokens.set(jti, Date.now() + ttlMs);
  }

  async isRevoked(jti: string): Promise<boolean> {
    const expiresAt = this.revokedTokens.get(jti);
    if (!expiresAt) return false;
    if (Date.now() > expiresAt) {
      this.revokedTokens.delete(jti);
      return false;
    }
    return true;
  }

  async revokeAllForUser(userId: string, ttlMs: number): Promise<void> {
    // Store the current time — any token issued before this is invalid
    this.revokedUsers.set(userId, Date.now());
    // Auto-expire the user revocation after ttlMs
    setTimeout(() => {
      this.revokedUsers.delete(userId);
    }, ttlMs).unref?.();
  }

  async isUserRevoked(userId: string): Promise<boolean> {
    return this.revokedUsers.has(userId);
  }

  /** Get the timestamp when user tokens were revoked (for iat comparison). */
  getUserRevokedAt(userId: string): number | undefined {
    return this.revokedUsers.get(userId);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [jti, expiresAt] of this.revokedTokens) {
      if (now > expiresAt) {
        this.revokedTokens.delete(jti);
      }
    }
  }

  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}

/**
 * Redis-backed revocation store.
 * Uses Redis SET with TTL for automatic expiry. Works across multiple instances.
 */
export class RedisRevocationStore implements ITokenRevocationStore {
  private prefix: string;

  constructor(
    private redis: { set(key: string, value: string, px: 'PX', ttl: number): Promise<unknown>; get(key: string): Promise<string | null> },
    prefix = 'revoke:',
  ) {
    this.prefix = prefix;
  }

  async revoke(jti: string, ttlMs: number): Promise<void> {
    await this.redis.set(this.prefix + 'token:' + jti, '1', 'PX', ttlMs);
  }

  async isRevoked(jti: string): Promise<boolean> {
    const val = await this.redis.get(this.prefix + 'token:' + jti);
    return val !== null;
  }

  async revokeAllForUser(userId: string, ttlMs: number): Promise<void> {
    // Store the revocation timestamp — tokens issued before this are invalid
    await this.redis.set(
      this.prefix + 'user:' + userId,
      Date.now().toString(),
      'PX',
      ttlMs,
    );
  }

  async isUserRevoked(userId: string): Promise<boolean> {
    const val = await this.redis.get(this.prefix + 'user:' + userId);
    return val !== null;
  }
}

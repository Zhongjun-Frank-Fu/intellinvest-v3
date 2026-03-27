/**
 * ISessionStore — Interface for conversation session state persistence.
 *
 * Follows the Interface-First Pattern (ADR-009):
 *   Interface → InMemory (dev) → Redis (prod)
 *
 * Stores JSON-serializable session state keyed by conversation ID.
 * The actual SessionState type is defined in the API layer (hsm/types.ts);
 * this interface operates on opaque JSON to avoid circular dependencies.
 *
 * See ADR-010 for the L0 online state layer design.
 */

export interface ISessionStore {
  /** Read session state. Returns null if not found or expired. */
  get(conversationId: string): Promise<unknown | null>;

  /** Write session state with optional TTL in milliseconds. */
  set(conversationId: string, state: unknown, ttl?: number): Promise<void>;

  /** Delete session state. */
  delete(conversationId: string): Promise<void>;

  /** Health check — returns true if the store is operational. */
  isHealthy(): Promise<boolean>;
}

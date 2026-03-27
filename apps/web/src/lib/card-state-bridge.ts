/**
 * Card State Bridge — Cross-turn card state management.
 *
 * Phase S3-4: Enables cards to update across conversation turns.
 * When a new turn produces a card with the same entity key (e.g., same goal_id),
 * the old card data is replaced with the new data, triggering a re-render.
 *
 * Architecture:
 *   1. Cards register themselves with an entity key (e.g., `goal:abc123`)
 *   2. When new card data arrives (via stream.card or stream.done), the bridge
 *      checks if an existing card with the same entity key exists
 *   3. If found, the old card data is updated in-place via the subscriber callback
 *   4. If not found, the card is treated as new (normal flow)
 *
 * Entity key format: `{card_type}:{entity_id}` (e.g., `goal_progress:goal_abc123`)
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export interface CardStateEntry {
  /** Unique card render ID (from card-data-store) */
  cardId: string;
  /** Entity key for cross-turn matching */
  entityKey: string;
  /** The card_type */
  cardType: string;
  /** Current card data */
  data: Record<string, unknown>;
  /** Timestamp of last update */
  updatedAt: number;
  /** Number of times this card has been updated */
  updateCount: number;
}

export type CardStateSubscriber = (entry: CardStateEntry) => void;

// ─── Entity Key Extraction ──────────────────────────────────────────────────

/**
 * Extracts a stable entity key from card data.
 * Used to match cards across conversation turns.
 */
export function extractEntityKey(cardType: string, data: Record<string, unknown>): string | null {
  // Try common ID patterns
  const idFields = [
    'goal_id', 'strategy_id', 'portfolio_id', 'task_id', 'report_id',
    'id', 'entity_id',
  ];
  for (const field of idFields) {
    if (typeof data[field] === 'string' && data[field]) {
      return `${cardType}:${data[field]}`;
    }
  }

  // For list cards, use a composite key
  if (cardType.endsWith('_list') || cardType === 'task_today' || cardType === 'task_summary') {
    return `${cardType}:singleton`;
  }

  return null;
}

// ─── Card State Bridge (Singleton) ──────────────────────────────────────────

class CardStateBridge {
  /** Entity key → state entry */
  private entries = new Map<string, CardStateEntry>();
  /** Entity key → subscriber set */
  private subscribers = new Map<string, Set<CardStateSubscriber>>();
  /** Max tracked entries (LRU eviction) */
  private maxEntries = 50;

  /**
   * Register a card for cross-turn updates.
   * Returns a cleanup function to unregister.
   */
  register(
    cardId: string,
    cardType: string,
    data: Record<string, unknown>,
    onUpdate: CardStateSubscriber,
  ): (() => void) | null {
    const entityKey = extractEntityKey(cardType, data);
    if (!entityKey) return null;

    // Store or update entry
    const existing = this.entries.get(entityKey);
    const entry: CardStateEntry = {
      cardId,
      entityKey,
      cardType,
      data,
      updatedAt: Date.now(),
      updateCount: existing ? existing.updateCount : 0,
    };
    this.entries.set(entityKey, entry);

    // Add subscriber
    if (!this.subscribers.has(entityKey)) {
      this.subscribers.set(entityKey, new Set());
    }
    this.subscribers.get(entityKey)!.add(onUpdate);

    // LRU eviction
    if (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) {
        this.entries.delete(oldestKey);
        this.subscribers.delete(oldestKey);
      }
    }

    // Cleanup function
    return () => {
      this.subscribers.get(entityKey)?.delete(onUpdate);
      if (this.subscribers.get(entityKey)?.size === 0) {
        this.subscribers.delete(entityKey);
      }
    };
  }

  /**
   * Push new card data. If an entity key match is found,
   * updates the entry and notifies subscribers.
   * Returns true if an existing card was updated (cross-turn update).
   */
  pushUpdate(cardType: string, data: Record<string, unknown>): boolean {
    const entityKey = extractEntityKey(cardType, data);
    if (!entityKey) return false;

    const existing = this.entries.get(entityKey);
    if (!existing) return false;

    // Update entry
    const updated: CardStateEntry = {
      ...existing,
      data,
      updatedAt: Date.now(),
      updateCount: existing.updateCount + 1,
    };
    this.entries.set(entityKey, updated);

    // Notify subscribers
    const subs = this.subscribers.get(entityKey);
    if (subs) {
      for (const cb of subs) {
        try {
          cb(updated);
        } catch (e) {
          console.warn('[CardStateBridge] Subscriber error:', e);
        }
      }
    }

    return true;
  }

  /**
   * Check if an entity key already has a registered card.
   * Used to decide whether to render a new card or update existing.
   */
  hasEntity(cardType: string, data: Record<string, unknown>): boolean {
    const entityKey = extractEntityKey(cardType, data);
    return entityKey ? this.entries.has(entityKey) : false;
  }

  /** Get current data for an entity key */
  getEntry(entityKey: string): CardStateEntry | undefined {
    return this.entries.get(entityKey);
  }

  /** Clear all state (e.g., on conversation switch) */
  clear(): void {
    this.entries.clear();
    this.subscribers.clear();
  }

  /** Get count of tracked entities (for debugging) */
  get size(): number {
    return this.entries.size;
  }
}

/** Global singleton */
export const cardStateBridge = new CardStateBridge();

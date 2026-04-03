/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CARD DATA STORE — IntelliInvest AI Chat
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * In-memory cache that preserves the full card_data JSON from AI responses.
 * Without this, renderCardData() converts structured data to HTML and the
 * original payload is lost — action buttons can only access simple data-*
 * string attributes, not complex objects (gaps, trades, recommendations).
 *
 * Lifecycle: per chat session (cleared on page reload).
 * Capacity: 20 entries with LRU eviction.
 *
 * Usage:
 *   // After rendering a card:
 *   const cardId = generateCardId();
 *   cardDataStore.put(cardId, { card_type, title, data, timestamp: Date.now() });
 *   cardContainer.setAttribute('data-card-id', cardId);
 *
 *   // In action handler:
 *   const cardId = btn.closest('[data-card-id]')?.getAttribute('data-card-id');
 *   const payload = cardDataStore.get(cardId);
 *   const gaps = payload?.data.gaps; // full structured data available
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export interface CardPayload {
  card_type: string;
  title: string;
  subtitle?: string;
  data: Record<string, unknown>;
  suggested_actions?: Array<Record<string, unknown>>;
  timestamp: number;
}

// ─── Store ──────────────────────────────────────────────────────────────────

class CardDataStore {
  private store = new Map<string, CardPayload>();
  private maxEntries = 20;

  /** Store a card payload. Evicts oldest entry if at capacity. */
  put(cardId: string, payload: CardPayload): void {
    if (this.store.size >= this.maxEntries && !this.store.has(cardId)) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }
    this.store.set(cardId, payload);
  }

  /** Retrieve a card payload by ID. Returns null if not found. */
  get(cardId: string): CardPayload | null {
    return this.store.get(cardId) ?? null;
  }

  /** Check if a card ID exists in the store. */
  has(cardId: string): boolean {
    return this.store.has(cardId);
  }

  /** Clear all stored card data. */
  clear(): void {
    this.store.clear();
  }

  /** Number of stored card payloads. */
  get size(): number {
    return this.store.size;
  }
}

// ─── Singleton + Utilities ──────────────────────────────────────────────────

/** Module-level singleton. Imported by chat.astro and action-handlers.ts. */
export const cardDataStore = new CardDataStore();

/**
 * Generate a unique card instance ID.
 * When a server-generated card_id is available (two-phase cards), prefer it.
 * Falls back to client-generated ID for legacy cards.
 */
export function generateCardId(serverCardId?: string): string {
  if (serverCardId) return serverCardId;
  return 'card-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}

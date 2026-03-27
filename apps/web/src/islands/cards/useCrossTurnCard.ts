/**
 * useCrossTurnCard — React hook for cross-turn card updates.
 *
 * Phase S3-4: Registers a card component with the CardStateBridge,
 * enabling automatic data updates when a new conversation turn
 * produces updated data for the same entity.
 *
 * Usage:
 * ```tsx
 * function GoalProgressCard({ data, title }: Props) {
 *   const { currentData, updateCount, isUpdated } = useCrossTurnCard({
 *     cardId: 'card-123',
 *     cardType: 'goal_progress',
 *     data,
 *   });
 *   // Use currentData instead of data — it auto-updates on cross-turn changes
 * }
 * ```
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { cardStateBridge, extractEntityKey } from '../../lib/card-state-bridge.js';
import type { CardStateEntry } from '../../lib/card-state-bridge.js';

interface UseCrossTurnCardOptions {
  /** Unique card render ID */
  cardId?: string;
  /** The card_type */
  cardType: string;
  /** Initial data from the server */
  data: Record<string, unknown>;
}

interface UseCrossTurnCardReturn {
  /** Current data (auto-updated on cross-turn changes) */
  currentData: Record<string, unknown>;
  /** Number of times data has been updated via cross-turn */
  updateCount: number;
  /** Whether the card has received at least one cross-turn update */
  isUpdated: boolean;
  /** The entity key (null if card can't be tracked) */
  entityKey: string | null;
}

export function useCrossTurnCard({
  cardId,
  cardType,
  data,
}: UseCrossTurnCardOptions): UseCrossTurnCardReturn {
  const [currentData, setCurrentData] = useState(data);
  const [updateCount, setUpdateCount] = useState(0);
  const dataRef = useRef(data);

  // Keep dataRef in sync
  dataRef.current = data;

  const entityKey = extractEntityKey(cardType, data);

  const handleUpdate = useCallback((entry: CardStateEntry) => {
    setCurrentData(entry.data);
    setUpdateCount(entry.updateCount);
  }, []);

  useEffect(() => {
    if (!cardId) return;

    const cleanup = cardStateBridge.register(cardId, cardType, data, handleUpdate);
    return () => {
      cleanup?.();
    };
  }, [cardId, cardType, handleUpdate]); // Don't depend on data to avoid re-registration

  // If data prop changes (new render from parent), reset
  useEffect(() => {
    setCurrentData(data);
  }, [data]);

  return {
    currentData,
    updateCount,
    isUpdated: updateCount > 0,
    entityKey,
  };
}

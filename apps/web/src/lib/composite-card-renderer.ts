/**
 * useCompositeCard — Hook for managing composite card state from SSE events.
 *
 * Receives composite_shell, slot_loading, slot_partial, slot_ready, and card_error
 * events and maintains a CompositeCardState that drives CompositeLayout rendering.
 *
 * FEAT-15 · CP-16
 */

import { useState, useCallback, useRef } from 'react';
import type { CompositeCardState, CompositeLayoutType } from '../islands/cards/CompositeLayout.js';
import type { CompositeSlotData, SlotStatus } from '../islands/cards/CompositeSlot.js';
import type {
  NormalizedEvent,
  StreamCompositeShellEvent,
  StreamSlotLoadingEvent,
  StreamSlotPartialEvent,
  StreamSlotReadyEvent,
  StreamCardErrorEvent,
  StreamCardDataEvent,
} from './stream-normalizer.js';

// ─── Hook ───────────────────────────────────────────────────────────────────

export function useCompositeCard() {
  const [compositeState, setCompositeState] = useState<CompositeCardState | null>(null);
  const stateRef = useRef<CompositeCardState | null>(null);

  /** Handle composite_shell — initialize layout skeleton */
  const handleCompositeShell = useCallback((event: StreamCompositeShellEvent) => {
    const slots: CompositeSlotData[] = event.slots.map(s => ({
      slot_id: s.slot_id,
      card_type: s.card_type,
      status: 'loading' as SlotStatus,
      data: undefined,
    }));

    const state: CompositeCardState = {
      card_id: event.card_id,
      layout: event.layout as CompositeLayoutType,
      title: event.title,
      slots,
      status: 'loading',
    };

    stateRef.current = state;
    setCompositeState(state);
  }, []);

  /** Handle slot_loading — mark a specific slot as loading */
  const handleSlotLoading = useCallback((event: StreamSlotLoadingEvent) => {
    if (!stateRef.current || stateRef.current.card_id !== event.card_id) return;

    const state = { ...stateRef.current };
    state.slots = state.slots.map(s =>
      s.slot_id === event.slot_id
        ? { ...s, status: 'loading' as SlotStatus }
        : s
    );

    stateRef.current = state;
    setCompositeState(state);
  }, []);

  /** Handle slot_partial — update slot with intermediate data */
  const handleSlotPartial = useCallback((event: StreamSlotPartialEvent) => {
    if (!stateRef.current || stateRef.current.card_id !== event.card_id) return;

    const state = { ...stateRef.current };
    state.status = 'partial';
    state.slots = state.slots.map(s =>
      s.slot_id === event.slot_id
        ? {
            ...s,
            status: 'partial' as SlotStatus,
            data: { ...(s.data ?? {}), ...event.data },
            progress: event.progress,
          }
        : s
    );

    stateRef.current = state;
    setCompositeState(state);
  }, []);

  /** Handle slot_ready — mark slot as complete with final data */
  const handleSlotReady = useCallback((event: StreamSlotReadyEvent) => {
    if (!stateRef.current || stateRef.current.card_id !== event.card_id) return;

    const state = { ...stateRef.current };
    state.slots = state.slots.map(s =>
      s.slot_id === event.slot_id
        ? { ...s, status: 'ready' as SlotStatus, data: event.data, progress: 1 }
        : s
    );

    // Check if all slots are ready or errored → mark composite as ready
    const allDone = state.slots.every(s => s.status === 'ready' || s.status === 'error');
    const anyError = state.slots.some(s => s.status === 'error');
    state.status = allDone ? (anyError ? 'error' : 'ready') : 'partial';

    stateRef.current = state;
    setCompositeState(state);
  }, []);

  /** Handle card_error — mark entire card or specific slot as errored */
  const handleCardError = useCallback((event: StreamCardErrorEvent) => {
    if (!stateRef.current || stateRef.current.card_id !== event.card_id) return;

    const state = { ...stateRef.current };
    state.status = 'error';
    // If no specific slot, error the first non-ready slot
    const targetSlot = state.slots.find(s => s.status === 'loading' || s.status === 'partial');
    if (targetSlot) {
      state.slots = state.slots.map(s =>
        s.slot_id === targetSlot.slot_id
          ? { ...s, status: 'error' as SlotStatus, error: event.error }
          : s
      );
    }

    stateRef.current = state;
    setCompositeState(state);
  }, []);

  /** Handle card_data (card_ready) — marks the overall card as ready */
  const handleCardReady = useCallback((event: StreamCardDataEvent) => {
    if (!stateRef.current || stateRef.current.card_id !== event.card_id) return;

    const state = { ...stateRef.current };
    state.status = 'ready';

    stateRef.current = state;
    setCompositeState(state);
  }, []);

  /** Reset composite state for a new card */
  const reset = useCallback(() => {
    stateRef.current = null;
    setCompositeState(null);
  }, []);

  /**
   * Unified event handler — route NormalizedEvents to appropriate handler.
   * Returns true if the event was consumed (is a composite event), false otherwise.
   */
  const handleEvent = useCallback((event: NormalizedEvent): boolean => {
    switch (event.type) {
      case 'stream.composite_shell':
        handleCompositeShell(event);
        return true;
      case 'stream.slot_loading':
        handleSlotLoading(event);
        return true;
      case 'stream.slot_partial':
        handleSlotPartial(event);
        return true;
      case 'stream.slot_ready':
        handleSlotReady(event);
        return true;
      case 'stream.card_error':
        handleCardError(event);
        return true;
      case 'stream.card_data':
        // Only handle if this is for our composite card
        if (stateRef.current && stateRef.current.card_id === event.card_id) {
          handleCardReady(event);
          return true;
        }
        return false;
      default:
        return false;
    }
  }, [handleCompositeShell, handleSlotLoading, handleSlotPartial, handleSlotReady, handleCardError, handleCardReady]);

  return {
    compositeState,
    isComposite: compositeState !== null,
    handleEvent,
    reset,
    // Individual handlers (for direct usage)
    handleCompositeShell,
    handleSlotLoading,
    handleSlotPartial,
    handleSlotReady,
    handleCardError,
    handleCardReady,
  };
}

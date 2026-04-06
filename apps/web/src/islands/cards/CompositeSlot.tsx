/**
 * CompositeSlot — Individual slot renderer within a composite card.
 *
 * Manages slot state lifecycle: loading → partial → ready | error.
 * Each slot renders its own card component via CardRenderer when ready.
 *
 * FEAT-15 · CP-15
 */

import React from 'react';
import { CardRenderer } from './CardRenderer.js';
import { CardSkeleton } from './CardSkeleton.js';
import type { CardData } from '@intellinvest/contracts';

// ─── i18n labels ───────────────────────────────────────────────────────────

const I18N = {
  slotError: '插槽出错',
  failedToLoad: '加载此部分失败',
  retry: '重试',
} as const;

/** Safely construct a CardData from slot state — single conversion point. */
function slotToCardData(slot: CompositeSlotData): CardData {
  return {
    card_type: slot.card_type!,
    title: (slot.data?.title as string) ?? '',
    subtitle: (slot.data?.subtitle as string) ?? undefined,
    data: slot.data ?? {},
  } as CardData;
}

// ─── Types ──────────────────────────────────────────────────────────────────

export type SlotStatus = 'loading' | 'partial' | 'ready' | 'error';

export interface CompositeSlotData {
  slot_id: string;
  card_type?: string;
  status: SlotStatus;
  data?: Record<string, unknown>;
  progress?: number;
  error?: string;
}

interface CompositeSlotProps {
  slot: CompositeSlotData;
  onRetry?: (slot_id: string) => void;
}

// ─── Component ──────────────────────────────────────────────────────────────

export function CompositeSlot({ slot, onRetry }: CompositeSlotProps) {
  // Loading state — skeleton
  if (slot.status === 'loading') {
    return (
      <div className="relative rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4 animate-pulse min-h-[120px]">
        <CardSkeleton />
        {slot.progress !== undefined && slot.progress > 0 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-[var(--color-surface-inset)] rounded-b-lg overflow-hidden">
            <div
              className="h-full bg-[var(--color-primary)] transition-all duration-300 ease-out"
              style={{ width: `${Math.round(slot.progress * 100)}%` }}
            />
          </div>
        )}
      </div>
    );
  }

  // Partial state — show partial data with shimmer overlay
  if (slot.status === 'partial') {
    return (
      <div className="relative rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
        {slot.card_type && slot.data ? (
          <div className="opacity-75">
            <CardRenderer cardData={slotToCardData(slot)} />
          </div>
        ) : (
          <div className="p-4">
            <CardSkeleton />
          </div>
        )}
        {/* Shimmer overlay for partial state */}
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-r from-transparent via-[var(--color-surface)]/20 to-transparent animate-shimmer" />
        {slot.progress !== undefined && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-[var(--color-surface-inset)] rounded-b-lg overflow-hidden">
            <div
              className="h-full bg-[var(--color-primary)] transition-all duration-300 ease-out"
              style={{ width: `${Math.round(slot.progress * 100)}%` }}
            />
          </div>
        )}
      </div>
    );
  }

  // Error state — show error + retry button
  if (slot.status === 'error') {
    return (
      <div className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-4">
        <div className="flex items-center gap-2 text-[var(--color-danger)]">
          <span className="material-symbols-outlined text-base" aria-hidden="true">error</span>
          <span className="text-sm font-medium">{I18N.slotError}</span>
        </div>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          {slot.error ?? I18N.failedToLoad}
        </p>
        {onRetry && (
          <button
            onClick={() => onRetry(slot.slot_id)}
            aria-label={`${I18N.retry} ${slot.slot_id}`}
            className="mt-2 rounded-md bg-[var(--color-danger)]/10 px-3 py-1 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger)]/20 transition-colors"
          >
            {I18N.retry}
          </button>
        )}
      </div>
    );
  }

  // Ready state — render full card
  if (slot.status === 'ready' && slot.card_type && slot.data) {
    return (
      <div className="transition-opacity duration-300 opacity-100">
        <CardRenderer cardData={slotToCardData(slot)} />
      </div>
    );
  }

  return null;
}

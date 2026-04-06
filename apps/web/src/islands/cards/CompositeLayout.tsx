/**
 * CompositeLayout — Multi-slot composite card layout renderer.
 *
 * Supports 4 layout modes:
 *   - comparison: 2-column equal-width grid
 *   - dashboard: N-cell grid with configurable span
 *   - drill_down: Primary card + expandable sub-cards
 *   - timeline: Vertical timeline with ordered cards
 *
 * Each slot renders independently via CompositeSlot, managing its
 * own loading → partial → ready lifecycle.
 *
 * FEAT-15 · CP-15
 */

import React, { useState } from 'react';
import { CompositeSlot, type CompositeSlotData } from './CompositeSlot.js';

// ─── i18n labels ───────────────────────────────────────────────────────────

const I18N = {
  loading: '加载中...',
  updating: '更新中...',
  error: '出错',
  compositeAnalysis: '综合分析',
  step: (n: number) => `步骤 ${n}`,
  drillDownLoading: '(加载中...)',
} as const;

// ─── Types ──────────────────────────────────────────────────────────────────

export type CompositeLayoutType = 'comparison' | 'dashboard' | 'drill_down' | 'timeline';

export interface CompositeCardState {
  card_id: string;
  layout: CompositeLayoutType;
  title?: string;
  subtitle?: string;
  slots: CompositeSlotData[];
  status: 'loading' | 'partial' | 'ready' | 'error';
}

interface CompositeLayoutProps {
  state: CompositeCardState;
  onRetrySlot?: (slot_id: string) => void;
}

// ─── Layout Components ──────────────────────────────────────────────────────

/** Comparison: 2-column equal-width grid */
function ComparisonLayout({ slots, onRetrySlot }: { slots: CompositeSlotData[]; onRetrySlot?: (id: string) => void }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {slots.map(slot => (
        <div key={slot.slot_id}>
          <CompositeSlot slot={slot} onRetry={onRetrySlot} />
        </div>
      ))}
    </div>
  );
}

/** Dashboard: Flexible grid with span support */
function DashboardLayout({ slots, onRetrySlot }: { slots: CompositeSlotData[]; onRetrySlot?: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {slots.map(slot => {
        // Slots with span=2 take full width
        const span = (slot.data as Record<string, unknown> | undefined)?._span;
        const colSpan = span === 2 ? 'col-span-2' : 'col-span-1';
        return (
          <div key={slot.slot_id} className={colSpan}>
            <CompositeSlot slot={slot} onRetry={onRetrySlot} />
          </div>
        );
      })}
    </div>
  );
}

/** DrillDown: Primary card + collapsible sub-cards */
function DrillDownLayout({ slots, onRetrySlot }: { slots: CompositeSlotData[]; onRetrySlot?: (id: string) => void }) {
  const [expandedSlots, setExpandedSlots] = useState<Set<string>>(new Set());
  const [primary, ...secondary] = slots;

  if (!primary) return null;

  return (
    <div className="space-y-3">
      {/* Primary card — always visible */}
      <CompositeSlot slot={primary} onRetry={onRetrySlot} />

      {/* Sub-cards — collapsible */}
      {secondary.length > 0 && (
        <div className="space-y-2 pl-3 border-l-2 border-[var(--color-border)]">
          {secondary.map(slot => {
            const isExpanded = expandedSlots.has(slot.slot_id) || slot.status === 'loading';
            return (
              <div key={slot.slot_id}>
                <button
                  onClick={() => {
                    const next = new Set(expandedSlots);
                    if (next.has(slot.slot_id)) next.delete(slot.slot_id);
                    else next.add(slot.slot_id);
                    setExpandedSlots(next);
                  }}
                  className="flex items-center gap-1.5 w-full text-left text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors py-1"
                >
                  <span className={`material-symbols-outlined text-sm transition-transform ${isExpanded ? 'rotate-90' : ''}`}>
                    chevron_right
                  </span>
                  {slot.card_type?.replace(/_/g, ' ') ?? slot.slot_id}
                  {slot.status === 'loading' && (
                    <span className="ml-1 text-[var(--color-primary)] text-[10px]">{I18N.drillDownLoading}</span>
                  )}
                </button>
                {isExpanded && (
                  <div className="mt-1 animate-fadeIn">
                    <CompositeSlot slot={slot} onRetry={onRetrySlot} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Timeline: Vertical timeline with ordered cards */
function TimelineLayout({ slots, onRetrySlot }: { slots: CompositeSlotData[]; onRetrySlot?: (id: string) => void }) {
  return (
    <div className="relative pl-6">
      {/* Timeline line */}
      <div className="absolute left-2 top-0 bottom-0 w-px bg-[var(--color-border)]" />

      {slots.map((slot, idx) => (
        <div key={slot.slot_id} className="relative mb-4 last:mb-0">
          {/* Timeline dot */}
          <div className={`absolute -left-[22px] top-4 w-3 h-3 rounded-full border-2 ${
            slot.status === 'ready'
              ? 'bg-[var(--color-accent)] border-[var(--color-accent)]'
              : slot.status === 'error'
              ? 'bg-[var(--color-danger)] border-[var(--color-danger)]'
              : 'bg-[var(--color-surface)] border-[var(--color-border)] animate-pulse'
          }`} />

          {/* Step label */}
          <div className="text-[10px] text-[var(--color-text-muted)] font-medium mb-1">
            {I18N.step(idx + 1)}
          </div>

          <CompositeSlot slot={slot} onRetry={onRetrySlot} />
        </div>
      ))}
    </div>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function CompositeLayout({ state, onRetrySlot }: CompositeLayoutProps) {
  const { layout, title, subtitle, slots, status } = state;

  // Overall status badge
  const statusLabel = status === 'loading' ? I18N.loading
    : status === 'partial' ? I18N.updating
    : status === 'error' ? I18N.error
    : null;

  return (
    <div className="card-hover-unified card-reveal bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden">
      {/* Accent line */}
      <div className="card-accent-line" />

      {/* Header */}
      <div className="flex items-center gap-2.5 px-5 pt-4 pb-3">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">dashboard</span>
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-bold text-[var(--color-heading)] truncate">
            {title ?? I18N.compositeAnalysis}
          </h4>
          {subtitle && (
            <p className="text-[10px] text-[var(--color-text-muted)] truncate">{subtitle}</p>
          )}
        </div>
        {statusLabel && (
          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
            status === 'error'
              ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]'
              : 'bg-[var(--color-primary)]/10 text-[var(--color-primary)]'
          }`}>
            {statusLabel}
          </span>
        )}
      </div>

      {/* Content — layout-specific */}
      <div className="px-5 pb-5">
        {layout === 'comparison' && <ComparisonLayout slots={slots} onRetrySlot={onRetrySlot} />}
        {layout === 'dashboard' && <DashboardLayout slots={slots} onRetrySlot={onRetrySlot} />}
        {layout === 'drill_down' && <DrillDownLayout slots={slots} onRetrySlot={onRetrySlot} />}
        {layout === 'timeline' && <TimelineLayout slots={slots} onRetrySlot={onRetrySlot} />}
      </div>
    </div>
  );
}

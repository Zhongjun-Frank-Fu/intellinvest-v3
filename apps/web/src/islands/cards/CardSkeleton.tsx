/**
 * CardSkeleton — Two-phase card loading skeleton.
 *
 * Renders a card shell with real title + shimmer placeholders for expected fields.
 * CFC Phase 1 values (from user text) are shown as real data immediately.
 * Transitions to full card when card_data event arrives.
 *
 * Part of FF_TWO_PHASE_CARDS feature.
 */

import React from 'react';
import { CARD_REGISTRY } from '../../lib/chat-cards';

// ─── i18n labels ───────────────────────────────────────────────────────────

const I18N = {
  loading: '加载中',
  enriching: '数据丰富中...',
  loadingData: '加载数据中...',
  moreFields: (n: number) => `还有 ${n} 个字段加载中...`,
} as const;

interface CardSkeletonProps {
  card_id: string;
  card_type: string;
  title: string;
  subtitle?: string | null;
  /** CFC Phase 1 extracted values + null placeholders */
  shell_data: Record<string, unknown>;
  /** Expected field names (from CardExpectation) */
  expected_fields: string[];
}

/** Lookup icon from CARD_REGISTRY */
function getIcon(cardType: string): string {
  const def = CARD_REGISTRY.find(d => d.type === cardType);
  return def?.icon ?? 'auto_awesome';
}

/** Human-readable field label from snake_case key */
function formatFieldLabel(field: string): string {
  return field
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

/** Format a shell_data value for display */
function formatValue(value: unknown): string {
  if (typeof value === 'number') {
    // Format percentage-like values
    if (Math.abs(value) < 100 && String(value).includes('.')) {
      return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
    }
    return value.toLocaleString();
  }
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

/** Varying shimmer widths for visual diversity */
const SHIMMER_WIDTHS = ['w-16', 'w-20', 'w-24', 'w-14', 'w-28', 'w-18'];

export function CardSkeleton({
  card_type,
  title,
  subtitle,
  shell_data,
  expected_fields,
}: CardSkeletonProps) {
  const icon = getIcon(card_type);
  const filledCount = expected_fields.filter(f => shell_data[f] != null).length;
  const totalFields = expected_fields.length;

  return (
    <div className="card-reveal bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden">
      {/* Accent line */}
      <div className="card-accent-line" />

      {/* Header — real title from CTIE/CFC */}
      <div className="flex items-center gap-2.5 px-5 pt-4 pb-3">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">{icon}</span>
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-bold text-[var(--color-heading)] truncate">{title}</h4>
          {subtitle && <p className="text-[10px] text-[var(--color-text-muted)] truncate">{subtitle}</p>}
        </div>
        {/* Loading badge */}
        <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-primary)]/5 border border-[var(--color-primary)]/20">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-primary)] animate-pulse" />
          <span className="text-[10px] font-medium text-[var(--color-primary)]">
            {filledCount > 0 ? `${filledCount}/${totalFields}` : I18N.loading}
          </span>
        </div>
      </div>

      {/* Field rows: real data or shimmer placeholders */}
      <div className="px-5 pb-4 space-y-2">
        {expected_fields.slice(0, 8).map((field, idx) => {
          const value = shell_data[field];
          const shimmerWidth = SHIMMER_WIDTHS[idx % SHIMMER_WIDTHS.length];

          return (
            <div key={field} className="flex items-center justify-between py-1">
              <span className="text-xs text-[var(--color-text-muted)]">
                {formatFieldLabel(field)}
              </span>
              {value != null ? (
                <span className="text-sm font-medium text-[var(--color-text)]">
                  {formatValue(value)}
                </span>
              ) : (
                <div className={`h-3.5 ${shimmerWidth} rounded bg-[var(--color-border)] animate-pulse`} />
              )}
            </div>
          );
        })}

        {/* Overflow indicator for many fields */}
        {expected_fields.length > 8 && (
          <div className="text-[10px] text-[var(--color-text-muted)] text-center pt-1">
            {I18N.moreFields(expected_fields.length - 8)}
          </div>
        )}
      </div>

      {/* Bottom loading bar */}
      <div className="px-5 pb-4">
        <div className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
          <div className="flex-1 h-0.5 rounded-full bg-[var(--color-border)] overflow-hidden">
            <div
              className="h-full bg-[var(--color-primary)] rounded-full transition-all duration-500"
              style={{ width: totalFields > 0 ? `${(filledCount / totalFields) * 100}%` : '0%' }}
            />
          </div>
          <span className="text-[10px] whitespace-nowrap shrink-0">
            {filledCount > 0 ? I18N.enriching : I18N.loadingData}
          </span>
        </div>
      </div>
    </div>
  );
}

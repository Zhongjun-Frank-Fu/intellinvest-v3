/**
 * Incremental Card Renderer — v0.13 StructStream integration.
 *
 * Receives partial card_data from streamObject() and renders
 * fields progressively as they arrive:
 *   1. card_type arrives → render card frame + skeleton fields
 *   2. title arrives → render title, keep other fields as skeleton
 *   3. data.price arrives → render price, other fields still skeleton
 *   4. data.indicators arrive → render each indicator as it completes
 *   5. card_done event → remove all skeletons, final render
 *
 * Uses CSS transitions for smooth field appearance.
 */
import { useState, useCallback, useRef } from 'react';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PartialCardData {
  card_type?: string;
  title?: string;
  subtitle?: string;
  data?: Record<string, unknown>;
}

export interface IncrementalCardState {
  /** Current partial card data (grows over time) */
  partial: PartialCardData;
  /** Whether the card is still being streamed */
  isStreaming: boolean;
  /** Set of field paths that have been received */
  receivedFields: Set<string>;
  /** Number of updates received */
  updateCount: number;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useIncrementalCard() {
  const [state, setState] = useState<IncrementalCardState>({
    partial: {},
    isStreaming: false,
    receivedFields: new Set(),
    updateCount: 0,
  });
  const mergeRef = useRef<PartialCardData>({});

  /** Called when a card_partial SSE event arrives */
  const handlePartial = useCallback((partial: PartialCardData) => {
    mergeRef.current = deepMerge(mergeRef.current, partial);
    const fields = extractFieldPaths(mergeRef.current);

    setState(prev => ({
      partial: { ...mergeRef.current },
      isStreaming: true,
      receivedFields: new Set(fields),
      updateCount: prev.updateCount + 1,
    }));
  }, []);

  /** Called when card_done SSE event arrives */
  const handleComplete = useCallback((complete: PartialCardData) => {
    mergeRef.current = complete;
    const fields = extractFieldPaths(complete);

    setState({
      partial: { ...complete },
      isStreaming: false,
      receivedFields: new Set(fields),
      updateCount: 0,
    });
  }, []);

  /** Reset for a new card */
  const reset = useCallback(() => {
    mergeRef.current = {};
    setState({
      partial: {},
      isStreaming: false,
      receivedFields: new Set(),
      updateCount: 0,
    });
  }, []);

  /** Check if a specific field has been received */
  const hasField = useCallback((path: string) => {
    return state.receivedFields.has(path);
  }, [state.receivedFields]);

  return {
    card: state.partial,
    isStreaming: state.isStreaming,
    updateCount: state.updateCount,
    handlePartial,
    handleComplete,
    reset,
    hasField,
  };
}

// ─── Render Helpers ──────────────────────────────────────────────────────────

/**
 * Generate HTML for a card field with skeleton fallback.
 * If the field hasn't been received yet, renders a skeleton placeholder.
 */
export function renderField(
  value: unknown,
  received: boolean,
  options?: { type?: 'text' | 'number' | 'currency' | 'percent'; width?: string },
): string {
  if (!received || value === undefined || value === null) {
    const w = options?.width ?? '60%';
    return `<span class="inline-block animate-pulse bg-[var(--color-surface-inset)] rounded h-4" style="width:${w}"></span>`;
  }

  const formatted = formatValue(value, options?.type);
  return `<span class="transition-opacity duration-300 opacity-100">${formatted}</span>`;
}

function formatValue(value: unknown, type?: string): string {
  if (type === 'currency' && typeof value === 'number') {
    return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  }
  if (type === 'percent' && typeof value === 'number') {
    return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;
  }
  return String(value);
}

// ─── Utilities ───────────────────────────────────────────────────────────────

/** Deep merge two objects (partial B into A) */
function deepMerge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const result = { ...a };
  for (const [key, val] of Object.entries(b)) {
    if (val && typeof val === 'object' && !Array.isArray(val) && typeof result[key] === 'object' && result[key] !== null) {
      result[key] = deepMerge(result[key] as Record<string, unknown>, val as Record<string, unknown>);
    } else {
      result[key] = val;
    }
  }
  return result;
}

/** Extract all field paths from a nested object (e.g., "data.price", "data.indicators.0.name") */
function extractFieldPaths(obj: Record<string, unknown>, prefix = ''): string[] {
  const paths: string[] = [];
  for (const [key, val] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    paths.push(path);
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      paths.push(...extractFieldPaths(val as Record<string, unknown>, path));
    }
  }
  return paths;
}

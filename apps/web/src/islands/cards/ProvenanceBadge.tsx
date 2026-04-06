import React, { useState } from 'react';

interface ProvenanceEntry {
  metric_id: string;
  metric_name: string;
  formula: string;
  inputs_used: Record<string, { value: unknown; source: string; timestamp: string }>;
  computed_at: string;
  data_source: 'live' | 'cache' | 'computed' | 'unavailable';
  data_age_ms: number;
  confidence: number;
}

interface ProvenanceBadgeProps {
  provenance: ProvenanceEntry[];
}

const SOURCE_ICONS: Record<string, { icon: string; label: string; color: string }> = {
  live: { icon: 'check_circle', label: 'Live', color: 'text-[var(--color-accent)]' },
  cache: { icon: 'schedule', label: 'Cached', color: 'text-[var(--color-warning)]' },
  computed: { icon: 'calculate', label: 'Computed', color: 'text-[var(--color-primary)]' },
  unavailable: { icon: 'warning', label: 'Unavailable', color: 'text-[var(--color-danger)]' },
};

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? 'bg-[var(--color-accent)]' : pct >= 50 ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-danger)]';
  return (
    <div className="flex items-center gap-1.5">
      <div className="h-1 w-12 rounded-full bg-[var(--color-border)]">
        <div className={`h-1 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[9px] text-[var(--color-text-muted)]">{pct}%</span>
    </div>
  );
}

export function ProvenanceBadge({ provenance }: ProvenanceBadgeProps) {
  const [expanded, setExpanded] = useState(false);

  if (!provenance || provenance.length === 0) return null;

  // Aggregate confidence and determine overall source
  const avgConfidence = provenance.reduce((s, p) => s + p.confidence, 0) / provenance.length;
  const sources = new Set(provenance.map(p => p.data_source));
  const overallSource = sources.has('unavailable')
    ? 'unavailable'
    : sources.has('live')
      ? 'live'
      : sources.has('cache')
        ? 'cache'
        : 'computed';

  const { icon, label, color } = SOURCE_ICONS[overallSource] ?? SOURCE_ICONS.computed!;

  return (
    <div className="relative">
      {/* Badge button */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--color-surface-alt)] border border-[var(--color-border)] hover:border-[var(--color-border-hover)] transition-colors cursor-pointer"
        title={`Data source: ${label} | Confidence: ${Math.round(avgConfidence * 100)}%`}
      >
        <span className={`material-symbols-outlined text-xs ${color}`}>{icon}</span>
        <span className="text-[var(--color-text-muted)]">{label}</span>
      </button>

      {/* Expanded panel */}
      {expanded && (
        <div className="absolute right-0 top-full mt-1 z-50 w-80 max-h-64 overflow-y-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] shadow-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-[var(--color-heading)]">Data Provenance</span>
            <ConfidenceBar value={avgConfidence} />
          </div>

          <div className="space-y-2">
            {provenance.map((p, i) => {
              const src = SOURCE_ICONS[p.data_source] ?? SOURCE_ICONS.computed!;
              return (
                <div key={`${p.metric_id}-${i}`} className="text-[10px] border-t border-[var(--color-border)] pt-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[var(--color-text)]">{p.metric_name}</span>
                    <span className={`material-symbols-outlined text-[10px] ${src.color}`}>{src.icon}</span>
                  </div>
                  <p className="text-[var(--color-text-muted)] mt-0.5 font-mono">{p.formula}</p>
                  {Object.entries(p.inputs_used).length > 0 && (
                    <div className="mt-1 space-y-0.5">
                      {Object.entries(p.inputs_used).map(([key, inp]) => (
                        <div key={key} className="flex justify-between text-[var(--color-text-muted)]">
                          <span>{key}</span>
                          <span className="text-[var(--color-text)]">
                            {typeof inp.value === 'number'
                              ? inp.value.toLocaleString(undefined, { maximumFractionDigits: 2 })
                              : String(inp.value ?? '—')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-between mt-0.5 text-[var(--color-text-muted)]">
                    <span>Source: {p.data_source}</span>
                    <span>{new Date(p.computed_at).toLocaleTimeString()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

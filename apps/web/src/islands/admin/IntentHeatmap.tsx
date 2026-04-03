/**
 * IntentHeatmap — P04-S15 Admin Dashboard
 *
 * Displays intent distribution as a horizontal bar chart with confidence overlay.
 * Fetches from GET /v3/admin/analytics/intent-distribution
 */
import { useState, useEffect } from 'react';
import { adminApi, type IntentDistributionData } from '../../lib/admin-api.js';

export default function IntentHeatmap() {
  const [data, setData] = useState<IntentDistributionData | null>(null);
  const [period, setPeriod] = useState('7d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    adminApi.intentDistribution(period)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period]);

  if (loading) return <LoadingCard title="Intent Distribution" />;
  if (error) return <ErrorCard title="Intent Distribution" message={error} />;
  if (!data || data.intents.length === 0) return <EmptyCard title="Intent Distribution" />;

  const maxCount = Math.max(...data.intents.map((i) => i.total_count));

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text">Intent Distribution</h3>
        <PeriodSelector value={period} options={['7d', '30d']} onChange={setPeriod} />
      </div>
      <div className="space-y-2">
        {data.intents.slice(0, 15).map((intent) => (
          <div key={intent.intent} className="flex items-center gap-3">
            <span className="w-28 truncate text-xs text-text-secondary" title={intent.intent}>
              {intent.intent}
            </span>
            <div className="relative flex-1 h-5 rounded bg-surface-alt overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 rounded bg-primary/70 transition-all duration-500"
                style={{ width: `${(intent.total_count / maxCount) * 100}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 rounded bg-accent/40"
                style={{ width: `${intent.avg_confidence * 100}%` }}
              />
            </div>
            <span className="w-12 text-right text-xs tabular-nums text-text-secondary">
              {intent.total_count}
            </span>
            <span className="w-10 text-right text-xs tabular-nums text-text-secondary">
              {(intent.avg_confidence * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-text-secondary">
        {data.total_intents} intents total · {period} window
      </p>
    </div>
  );
}

// ── Shared sub-components ──────────────────────────────

function PeriodSelector({
  value, options, onChange,
}: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1">
      {options.map((opt) => (
        <button
          key={opt}
          onClick={() => onChange(opt)}
          className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
            value === opt
              ? 'bg-primary text-white'
              : 'bg-surface-alt text-text-secondary hover:text-text'
          }`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

function LoadingCard({ title }: { title: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <h3 className="mb-4 text-sm font-semibold text-text">{title}</h3>
      <div className="flex h-32 items-center justify-center">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    </div>
  );
}

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-xl border border-red-500/30 bg-surface p-5">
      <h3 className="mb-2 text-sm font-semibold text-text">{title}</h3>
      <p className="text-xs text-red-400">{message}</p>
    </div>
  );
}

function EmptyCard({ title }: { title: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <h3 className="mb-2 text-sm font-semibold text-text">{title}</h3>
      <p className="text-xs text-text-secondary">No data available</p>
    </div>
  );
}

export { PeriodSelector, LoadingCard, ErrorCard, EmptyCard };

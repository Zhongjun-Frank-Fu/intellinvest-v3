/**
 * QualityTrend — P04-S15 Admin Dashboard
 *
 * Line chart showing session quality scores over time.
 * Uses CSS-based mini chart (no chart library dependency).
 */
import { useState, useEffect } from 'react';
import { adminApi, type SessionQualityData } from '../../lib/admin-api.js';
import { PeriodSelector, LoadingCard, ErrorCard, EmptyCard } from './IntentHeatmap.js';

export default function QualityTrend() {
  const [data, setData] = useState<SessionQualityData | null>(null);
  const [period, setPeriod] = useState('24h');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    adminApi.sessionQuality(period)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period]);

  if (loading) return <LoadingCard title="Session Quality" />;
  if (error) return <ErrorCard title="Session Quality" message={error} />;
  if (!data || data.buckets.length === 0) return <EmptyCard title="Session Quality" />;

  const maxQuality = Math.max(...data.buckets.map((b) => b.avg_quality), 100);

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text">Session Quality</h3>
        <PeriodSelector value={period} options={['24h', '7d']} onChange={setPeriod} />
      </div>

      {/* Summary stats */}
      {data.summary && (
        <div className="mb-4 grid grid-cols-3 gap-3">
          <StatBox label="Avg Quality" value={data.summary.avg_quality.toFixed(1)} suffix="/100" />
          <StatBox label="Avg Latency" value={data.summary.avg_latency.toFixed(0)} suffix="ms" />
          <StatBox label="Sessions" value={String(data.summary.total_sessions)} />
        </div>
      )}

      {/* Mini bar chart */}
      <div className="flex items-end gap-px h-24">
        {data.buckets.map((bucket, i) => (
          <div
            key={i}
            className="flex-1 rounded-t bg-primary/60 hover:bg-primary transition-colors cursor-default"
            style={{ height: `${(bucket.avg_quality / maxQuality) * 100}%` }}
            title={`${new Date(bucket.bucket).toLocaleString()}: ${bucket.avg_quality.toFixed(1)}`}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-text-secondary">
        <span>{formatTime(data.buckets[0]?.bucket)}</span>
        <span>{formatTime(data.buckets[data.buckets.length - 1]?.bucket)}</span>
      </div>
    </div>
  );
}

function StatBox({ label, value, suffix }: { label: string; value: string; suffix?: string }) {
  return (
    <div className="rounded-lg bg-surface-alt p-2 text-center">
      <p className="text-xs text-text-secondary">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-text">
        {value}
        {suffix && <span className="text-xs text-text-secondary">{suffix}</span>}
      </p>
    </div>
  );
}

function formatTime(ts?: string): string {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:00`;
}

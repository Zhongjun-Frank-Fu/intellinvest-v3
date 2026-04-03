/**
 * SystemHealth — P04-S15 Admin Dashboard
 *
 * Real-time system health snapshot with status indicator.
 * Auto-refreshes every 30s (matches 30s cache TTL).
 */
import { useState, useEffect, useCallback } from 'react';
import { adminApi, type SystemHealthData } from '../../lib/admin-api.js';
import { LoadingCard, ErrorCard } from './IntentHeatmap.js';

const STATUS_CONFIG = {
  healthy: { color: 'text-emerald-400', bg: 'bg-emerald-500/20', dot: 'bg-emerald-500', label: 'Healthy' },
  degraded: { color: 'text-amber-400', bg: 'bg-amber-500/20', dot: 'bg-amber-500', label: 'Degraded' },
  critical: { color: 'text-red-400', bg: 'bg-red-500/20', dot: 'bg-red-500', label: 'Critical' },
} as const;

export default function SystemHealth() {
  const [data, setData] = useState<SystemHealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealth = useCallback(() => {
    setLoading(true);
    setError(null);
    adminApi.systemHealth()
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchHealth(); }, [fetchHealth]);

  // Auto-refresh every 30s
  useEffect(() => {
    const id = setInterval(fetchHealth, 30_000);
    return () => clearInterval(id);
  }, [fetchHealth]);

  if (loading && !data) return <LoadingCard title="System Health" />;
  if (error && !data) return <ErrorCard title="System Health" message={error} />;
  if (!data) return <LoadingCard title="System Health" />;

  const status = STATUS_CONFIG[data.status];

  return (
    <div className={`rounded-xl border border-border bg-surface p-5 ${loading ? 'opacity-80' : ''}`}>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text">System Health</h3>
        <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${status.bg}`}>
          <span className={`inline-block h-2 w-2 rounded-full ${status.dot} animate-pulse`} />
          <span className={`text-xs font-medium ${status.color}`}>{status.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <MetricCard
          label="Quality Score"
          value={data.quality.avg_quality.toFixed(1)}
          suffix="/100"
          warn={data.quality.avg_quality < 60}
        />
        <MetricCard
          label="Avg Latency"
          value={data.quality.avg_latency_ms.toFixed(0)}
          suffix="ms"
          warn={data.quality.avg_latency_ms > 2000}
        />
        <MetricCard
          label="Error Rate"
          value={(data.errors.avg_error_rate * 100).toFixed(1)}
          suffix="%"
          warn={data.errors.avg_error_rate > 0.05}
        />
        <MetricCard
          label="Events/min"
          value={String(data.throughput.events_per_minute)}
        />
        <MetricCard
          label="Sessions (1h)"
          value={String(data.quality.session_count)}
        />
        <MetricCard
          label="Unread Alerts"
          value={String(data.alerts.unread_count)}
          warn={data.alerts.unread_count > 5}
        />
      </div>

      <p className="mt-3 text-[10px] text-text-secondary text-right">
        Updated {new Date(data.timestamp).toLocaleTimeString()} · auto-refreshing
      </p>
    </div>
  );
}

function MetricCard({
  label, value, suffix, warn,
}: { label: string; value: string; suffix?: string; warn?: boolean }) {
  return (
    <div className={`rounded-lg p-2.5 ${warn ? 'bg-red-500/10' : 'bg-surface-alt'}`}>
      <p className="text-[10px] text-text-secondary">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${warn ? 'text-red-400' : 'text-text'}`}>
        {value}
        {suffix && <span className="text-xs text-text-secondary">{suffix}</span>}
      </p>
    </div>
  );
}

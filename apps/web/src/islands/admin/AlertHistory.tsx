/**
 * AlertHistory — P04-S15 Admin Dashboard
 *
 * Real-time alert feed with severity filtering.
 * No caching — always fetches fresh data.
 */
import { useState, useEffect, useCallback } from 'react';
import { adminApi, type AlertData } from '../../lib/admin-api.js';
import { LoadingCard, ErrorCard, EmptyCard } from './IntentHeatmap.js';

const SEVERITY_COLORS: Record<string, string> = {
  critical: 'bg-red-500/20 text-red-400 border-red-500/30',
  warning: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  info: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
};

const SEVERITY_DOTS: Record<string, string> = {
  critical: 'bg-red-500',
  warning: 'bg-amber-500',
  info: 'bg-blue-500',
};

export default function AlertHistory() {
  const [data, setData] = useState<AlertData | null>(null);
  const [severity, setSeverity] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAlerts = useCallback(() => {
    setLoading(true);
    setError(null);
    adminApi.alerts(severity, 50)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [severity]);

  useEffect(() => { fetchAlerts(); }, [fetchAlerts]);

  // Auto-refresh every 30s
  useEffect(() => {
    const id = setInterval(fetchAlerts, 30_000);
    return () => clearInterval(id);
  }, [fetchAlerts]);

  if (loading && !data) return <LoadingCard title="Alerts" />;
  if (error && !data) return <ErrorCard title="Alerts" message={error} />;
  if (!data || data.alerts.length === 0) return <EmptyCard title="Alerts" />;

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-text">Alerts</h3>
          {loading && (
            <div className="h-3 w-3 animate-spin rounded-full border border-primary border-t-transparent" />
          )}
        </div>
        <div className="flex gap-1">
          {['all', 'critical', 'warning', 'info'].map((s) => (
            <button
              key={s}
              onClick={() => setSeverity(s === 'all' ? undefined : s)}
              className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                (severity ?? 'all') === s
                  ? 'bg-primary text-white'
                  : 'bg-surface-alt text-text-secondary hover:text-text'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-80 space-y-2 overflow-y-auto">
        {data.alerts.map((alert) => {
          const sev = (alert.metadata?.severity as string) ?? 'info';
          return (
            <div
              key={alert.id}
              className={`rounded-lg border p-3 ${SEVERITY_COLORS[sev] ?? SEVERITY_COLORS.info} ${
                alert.is_read ? 'opacity-60' : ''
              }`}
            >
              <div className="mb-1 flex items-center gap-2">
                <span className={`inline-block h-2 w-2 rounded-full ${SEVERITY_DOTS[sev] ?? SEVERITY_DOTS.info}`} />
                <span className="text-xs font-medium">{alert.title}</span>
                <span className="ml-auto text-[10px] opacity-70">
                  {formatRelativeTime(alert.created_at)}
                </span>
              </div>
              <p className="text-xs opacity-80">{alert.message}</p>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-[10px] text-text-secondary text-right">
        {data.count} alerts · auto-refreshing
      </p>
    </div>
  );
}

function formatRelativeTime(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

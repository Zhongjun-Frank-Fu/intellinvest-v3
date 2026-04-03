/**
 * AiCostChart — P04-S15 Admin Dashboard
 *
 * Daily command volume chart + command type breakdown.
 * Serves as a cost proxy (more commands = more AI token spend).
 */
import { useState, useEffect } from 'react';
import { adminApi, type AiCostData } from '../../lib/admin-api.js';
import { PeriodSelector, LoadingCard, ErrorCard, EmptyCard } from './IntentHeatmap.js';

export default function AiCostChart() {
  const [data, setData] = useState<AiCostData | null>(null);
  const [period, setPeriod] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    adminApi.aiCost(period)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period]);

  if (loading) return <LoadingCard title="AI Cost (Command Volume)" />;
  if (error) return <ErrorCard title="AI Cost" message={error} />;
  if (!data || data.daily_volume.length === 0) return <EmptyCard title="AI Cost" />;

  const maxDaily = Math.max(...data.daily_volume.map((d) => d.count));

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-text">AI Cost Proxy</h3>
          <p className="text-xs text-text-secondary">
            {data.total_commands.toLocaleString()} total commands
          </p>
        </div>
        <PeriodSelector value={period} options={['30d', '90d']} onChange={setPeriod} />
      </div>

      {/* Daily volume bars */}
      <div className="flex items-end gap-px h-20 mb-4">
        {data.daily_volume.map((day, i) => (
          <div
            key={i}
            className="flex-1 rounded-t bg-amber-500/60 hover:bg-amber-500 transition-colors cursor-default"
            style={{ height: `${(day.count / maxDaily) * 100}%`, minHeight: day.count > 0 ? '2px' : 0 }}
            title={`${day.date}: ${day.count} commands`}
          />
        ))}
      </div>

      {/* Command breakdown */}
      <h4 className="mb-2 text-xs font-medium text-text-secondary">Top Commands</h4>
      <div className="space-y-1">
        {data.command_breakdown.slice(0, 8).map((cmd) => (
          <div key={cmd.command} className="flex items-center justify-between">
            <span className="text-xs text-text">{cmd.command}</span>
            <span className="text-xs tabular-nums text-text-secondary">{cmd.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

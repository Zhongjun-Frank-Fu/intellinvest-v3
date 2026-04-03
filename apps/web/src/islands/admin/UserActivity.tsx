/**
 * UserActivity — P04-S15 Admin Dashboard
 *
 * Daily active users chart + top users leaderboard.
 */
import { useState, useEffect } from 'react';
import { adminApi, type UserActivityData } from '../../lib/admin-api.js';
import { PeriodSelector, LoadingCard, ErrorCard, EmptyCard } from './IntentHeatmap.js';

export default function UserActivity() {
  const [data, setData] = useState<UserActivityData | null>(null);
  const [period, setPeriod] = useState('7d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    adminApi.userActivity(period)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period]);

  if (loading) return <LoadingCard title="User Activity" />;
  if (error) return <ErrorCard title="User Activity" message={error} />;
  if (!data) return <EmptyCard title="User Activity" />;

  const maxUsers = Math.max(...data.daily_activity.map((d) => d.active_users), 1);

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-text">User Activity</h3>
          <p className="text-xs text-text-secondary">
            {data.summary.total_active_users} active users · {data.summary.total_events.toLocaleString()} events
          </p>
        </div>
        <PeriodSelector value={period} options={['7d', '30d']} onChange={setPeriod} />
      </div>

      {/* DAU bars */}
      <div className="flex items-end gap-1 h-16 mb-4">
        {data.daily_activity.map((day, i) => (
          <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
            <div
              className="w-full rounded-t bg-emerald-500/60 hover:bg-emerald-500 transition-colors cursor-default"
              style={{ height: `${(day.active_users / maxUsers) * 100}%`, minHeight: day.active_users > 0 ? '2px' : 0 }}
              title={`${new Date(day.day).toLocaleDateString()}: ${day.active_users} users, ${day.total_events} events`}
            />
          </div>
        ))}
      </div>

      {/* Top users */}
      {data.top_users.length > 0 && (
        <>
          <h4 className="mb-2 text-xs font-medium text-text-secondary">Top Active Users</h4>
          <div className="space-y-1">
            {data.top_users.slice(0, 10).map((user, i) => (
              <div key={user.user_id} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-4 text-right text-[10px] text-text-secondary">{i + 1}</span>
                  <span className="text-xs text-text truncate max-w-[140px]" title={user.user_id}>
                    {user.user_id.slice(0, 8)}...
                  </span>
                </div>
                <span className="text-xs tabular-nums text-text-secondary">
                  {user.event_count} events
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

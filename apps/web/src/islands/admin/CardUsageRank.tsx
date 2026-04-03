/**
 * CardUsageRank — P04-S15 Admin Dashboard
 *
 * Ranked list of card types by usage, showing React vs HTML bridge breakdown.
 */
import { useState, useEffect } from 'react';
import { adminApi, type CardUsageData } from '../../lib/admin-api.js';
import { PeriodSelector, LoadingCard, ErrorCard, EmptyCard } from './IntentHeatmap.js';

export default function CardUsageRank() {
  const [data, setData] = useState<CardUsageData | null>(null);
  const [period, setPeriod] = useState('7d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    adminApi.cardUsage(period)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period]);

  if (loading) return <LoadingCard title="Card Usage" />;
  if (error) return <ErrorCard title="Card Usage" message={error} />;
  if (!data || data.cards.length === 0) return <EmptyCard title="Card Usage" />;

  const maxUsage = Math.max(...data.cards.map((c) => c.total_usage));

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text">Card Usage</h3>
        <PeriodSelector value={period} options={['7d', '30d']} onChange={setPeriod} />
      </div>

      <div className="space-y-3">
        {data.cards.map((card, i) => (
          <div key={card.card_type}>
            <div className="mb-1 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded bg-primary/20 text-[10px] font-bold text-primary">
                  {i + 1}
                </span>
                <span className="text-xs font-medium text-text">{card.card_type}</span>
              </div>
              <span className="text-xs tabular-nums text-text-secondary">{card.total_usage}</span>
            </div>
            <div className="flex h-2 gap-px overflow-hidden rounded-full bg-surface-alt">
              <div
                className="rounded-l bg-primary/70 transition-all duration-500"
                style={{ width: `${(card.total_react / Math.max(card.total_usage, 1)) * 100}%` }}
                title={`React: ${card.total_react}`}
              />
              <div
                className="bg-accent/60 transition-all duration-500"
                style={{ width: `${(card.total_html_bridge / Math.max(card.total_usage, 1)) * 100}%` }}
                title={`HTML Bridge: ${card.total_html_bridge}`}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex gap-4 text-[10px] text-text-secondary">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-primary/70" /> React
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-accent/60" /> HTML Bridge
        </span>
      </div>
    </div>
  );
}

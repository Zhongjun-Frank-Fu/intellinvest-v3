import { useState, useEffect, useMemo } from 'react';
import { api, ApiError } from '../lib/api-client';
import type { Portfolio, Position } from '@intellinvest/contracts';

const COLORS = [
  'var(--color-primary)',
  'var(--color-accent)',
  'var(--color-warning)',
  'var(--color-danger)',
  'var(--color-purple)',
  'var(--color-secondary)',
  '#ec4899',
  '#f97316',
];

interface PortfolioChartProps {
  demo?: boolean;
}

/** @deprecated demo prop removed — all data from API */
export default function PortfolioChart(_props: PortfolioChartProps) {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const result = await api.portfolio.list(1, 10);
      setPortfolios(result.items);
      if (result.items.length > 0) {
        const posResult = await api.portfolio.positions(result.items[0]!.id);
        setPositions(posResult.positions);
      }
    } catch (err) {
      // Gracefully handle auth/server errors — show empty chart instead of error
      const msg = err instanceof ApiError ? err.message : String(err);
      if (msg.includes('401') || msg.includes('500')) {
        setPortfolios([]);
        setPositions([]);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  // Hooks must be called before any early returns (Rules of Hooks)
  const totalValue = useMemo(
    () => positions.reduce((sum, p) => sum + parseFloat(p.market_value ?? '0'), 0),
    [positions],
  );

  const chartData = useMemo(
    () => positions.map((pos, i) => {
      const value = parseFloat(pos.market_value ?? '0');
      const pct = totalValue > 0 ? (value / totalValue) * 100 : 0;
      const pnl = parseFloat(pos.unrealized_pnl ?? '0');
      return { pos, value, pct, pnl, color: COLORS[i % COLORS.length] };
    }),
    [positions, totalValue],
  );

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-32 w-32 rounded-full skeleton" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-4 text-sm text-[var(--color-danger)]">
        {error}
        <button onClick={loadData} className="ml-2 underline">Retry</button>
      </div>
    );
  }

  if (portfolios.length === 0 || positions.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-[var(--color-text-muted)]">
        No portfolio data. Connect a broker or create a paper portfolio.
      </div>
    );
  }

  return (
    <div className="space-y-4" aria-label="Portfolio allocation chart" role="img">
      <div className="space-y-2">
        {chartData.map(({ pos, pct, pnl, color }) => (
            <div key={pos.id} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{pos.symbol}</span>
                  <span className="text-xs text-[var(--color-text-muted)]">{pos.asset_type}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`text-xs ${pnl >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                    {pnl >= 0 ? '+' : ''}{pnl.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
                  </span>
                  <span className="text-[var(--color-text-muted)]">
                    {pct.toFixed(1)}%
                  </span>
                </div>
              </div>
              <div className="h-3 rounded-full bg-[var(--color-surface-alt)] overflow-hidden">
                <div
                  className="h-3 rounded-full progress-bar"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
            </div>
          ))}
      </div>

      <div className="border-t border-[var(--color-border)] pt-3 text-right">
        <span className="text-sm text-[var(--color-text-muted)]">Total: </span>
        <span className="font-semibold">
          ${totalValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
        </span>
      </div>
    </div>
  );
}

import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface Stock {
  ticker?: string;
  symbol?: string;
  price?: number;
  change_pct?: number;
  pe_ratio?: number;
  ps_ratio?: number;
  market_cap?: string;
  revenue_growth?: number;
  dividend_yield?: number;
  rsi?: number;
  signal?: string;
  [key: string]: unknown;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const METRIC_LABELS: Record<string, string> = {
  price: 'Price', change_pct: 'Change', pe_ratio: 'P/E', ps_ratio: 'P/S',
  market_cap: 'Mkt Cap', revenue_growth: 'Rev Growth', dividend_yield: 'Div Yield', rsi: 'RSI', signal: 'Signal',
};

const METRIC_ORDER = ['price', 'change_pct', 'pe_ratio', 'ps_ratio', 'market_cap', 'revenue_growth', 'dividend_yield', 'rsi', 'signal'];

// Metrics where lower is better (for winner highlighting)
const LOWER_IS_BETTER = new Set(['pe_ratio', 'ps_ratio']);
// Metrics where higher is better
const HIGHER_IS_BETTER = new Set(['price', 'change_pct', 'revenue_growth', 'dividend_yield']);

function findWinnerIdx(stocks: Stock[], metric: string): number | null {
  const values = stocks.map(s => {
    const v = s[metric];
    return v != null ? Number(v) : null;
  });
  const validValues = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (validValues.length < 2) return null;

  if (LOWER_IS_BETTER.has(metric)) {
    const min = Math.min(...validValues);
    return values.indexOf(min);
  }
  if (HIGHER_IS_BETTER.has(metric)) {
    const max = Math.max(...validValues);
    return values.indexOf(max);
  }
  return null;
}

export function ComparisonTableCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();

  let stocks: Stock[] = [];
  const summary = (data.summary ?? data.analysis ?? data.conclusion) as string | null;

  // Format 1: stocks[] array
  if (Array.isArray(data.stocks) && data.stocks.length > 0 && typeof data.stocks[0] === 'object') {
    stocks = (data.stocks as Array<Record<string, unknown>>).map(s => ({
      ...s,
      ticker: (s.ticker ?? s.symbol ?? s.name) as string | undefined,
      symbol: (s.symbol ?? s.ticker) as string | undefined,
    })) as Stock[];
  }
  // Format 2: rows[]
  else if (Array.isArray(data.rows) && data.rows.length > 0) {
    const mktData = data._market_data as Record<string, Record<string, unknown>> | undefined;
    stocks = (data.rows as Array<Record<string, unknown>>).map(row => {
      const ticker = (row.Ticker ?? row.ticker ?? row.Symbol ?? row.symbol ?? '') as string;
      const live = mktData?.[ticker];
      const rawPrice = parseFloat(String(row.Price ?? '').replace(/[$,]/g, ''));
      const rawPe = parseFloat(String(row['P/E Ratio'] ?? row.pe_ratio ?? '').replace(/[^0-9.]/g, ''));
      return {
        ticker, symbol: ticker,
        price: safeNum(live?.price) ?? safeNum(rawPrice),
        change_pct: safeNum(live?.change_1d_pct),
        pe_ratio: safeNum(live?.pe_ratio) ?? safeNum(rawPe),
        market_cap: (live?.market_cap ?? row['Market Cap'] ?? row.market_cap) as string | undefined,
      } as Stock;
    });
  }
  // Format 3: symbols[]
  else if (Array.isArray(data.symbols) && data.symbols.length > 0 && typeof data.symbols[0] === 'string') {
    const mktData = data._market_data as Record<string, Record<string, unknown>> | undefined;
    stocks = (data.symbols as string[]).map(ticker => {
      const live = mktData?.[ticker];
      return {
        ticker, symbol: ticker,
        price: safeNum(live?.price) ?? undefined,
        change_pct: safeNum(live?.change_1d_pct) ?? undefined,
        pe_ratio: safeNum(live?.pe_ratio) ?? undefined,
        market_cap: live?.market_cap as string | undefined,
      } as Stock;
    });
  }

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  const fmtUsd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const activeMetrics = METRIC_ORDER.filter(m => stocks.some(s => s[m] != null));

  const actions = (
    <CardAction icon="add" label="Add stock" onClick={() => sendMessage('Compare another stock')} />
  );

  if (stocks.length === 0) {
    return (
      <CardShell icon="compare_arrows" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
        <p className="text-xs text-[var(--color-text-muted)]">{summary ?? 'No comparison data available.'}</p>
      </CardShell>
    );
  }

  const formatCell = (metric: string, value: unknown) => {
    if (value == null) return { text: '—', className: 'text-[var(--color-text-faint)]' };
    if (metric === 'price') return { text: fmtUsd(Number(value)), className: 'font-semibold text-[var(--color-heading)]' };
    if (metric === 'change_pct') {
      const v = Number(value);
      return { text: fmtPct(v), className: `font-semibold ${v >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}` };
    }
    if (metric === 'signal') {
      const s = String(value).toLowerCase();
      const cls = s === 'buy' || s === 'strong buy' ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
        : s === 'sell' || s === 'strong sell' ? 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'
        : 'bg-[var(--color-warning)]/15 text-[var(--color-warning)]';
      return { text: String(value), className: cls, isTag: true };
    }
    if (metric === 'revenue_growth' || metric === 'dividend_yield') {
      const v = Number(value);
      return { text: fmtPct(v), className: `font-medium ${v >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}` };
    }
    if (typeof value === 'number') return { text: value.toFixed(2), className: 'text-[var(--color-heading)]' };
    return { text: String(value), className: 'text-[var(--color-heading)]' };
  };

  return (
    <CardShell icon="compare_arrows" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">{summary}</p>}

      {/* Stock ticker headers with price highlight */}
      <div className={`grid gap-2 mb-4`} style={{ gridTemplateColumns: `repeat(${stocks.length}, 1fr)` }}>
        {stocks.map((s, i) => (
          <div key={i} className="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]/50">
            <p className="text-xs font-bold text-[var(--color-primary)]">{s.ticker ?? s.symbol ?? ''}</p>
            {s.price != null && <p className="text-sm font-bold text-[var(--color-heading)] mt-0.5 tabular-nums">{fmtUsd(s.price)}</p>}
            {s.change_pct != null && (
              <p className={`text-[10px] font-semibold mt-0.5 ${s.change_pct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                {fmtPct(s.change_pct)}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Comparison table */}
      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[9px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
              <th className="px-2 py-2 text-left font-bold">Metric</th>
              {stocks.map((s, i) => (
                <th key={i} className="px-2 py-2 text-right font-bold text-[var(--color-heading)]">
                  {s.ticker ?? s.symbol ?? ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeMetrics.filter(m => m !== 'price' && m !== 'change_pct').map((metric) => {
              const winnerIdx = findWinnerIdx(stocks, metric);
              return (
                <tr key={metric} className="border-b border-[var(--color-border)]/30 hover:bg-[var(--color-surface-inset)]/30 transition-colors">
                  <td className="px-2 py-2 text-[10px] uppercase font-bold text-[var(--color-text-faint)]">
                    {METRIC_LABELS[metric] ?? metric}
                  </td>
                  {stocks.map((s, i) => {
                    const cell = formatCell(metric, s[metric]);
                    const isWinner = winnerIdx === i;
                    return (
                      <td key={i} className="px-2 py-2 text-right">
                        {cell.isTag ? (
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${cell.className}`}>{cell.text}</span>
                        ) : (
                          <span className={`${cell.className} ${isWinner ? 'relative' : ''}`}>
                            {cell.text}
                            {isWinner && <span className="ml-1 text-[var(--color-accent)]">●</span>}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Visual comparison bars for key numeric metrics */}
      {stocks.length >= 2 && (() => {
        const barMetrics = activeMetrics.filter(m =>
          !['signal', 'market_cap', 'price', 'change_pct'].includes(m) &&
          stocks.every(s => s[m] != null && Number.isFinite(Number(s[m])))
        ).slice(0, 3);

        if (barMetrics.length === 0) return null;

        return (
          <div className="mt-4 space-y-3">
            <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider">Visual Comparison</p>
            {barMetrics.map(metric => {
              const values = stocks.map(s => safeNum(s[metric]) ?? 0);
              const maxVal = Math.max(...values.map(Math.abs), 0.01);
              return (
                <div key={metric}>
                  <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-1">{METRIC_LABELS[metric] ?? metric}</p>
                  <div className="space-y-1">
                    {stocks.map((s, i) => {
                      const v = values[i] ?? 0;
                      const pct = (Math.abs(v) / maxVal) * 100;
                      const color = metric === 'change_pct' || metric === 'revenue_growth' || metric === 'dividend_yield'
                        ? (v >= 0 ? 'var(--color-accent)' : 'var(--color-danger)')
                        : 'var(--color-primary)';
                      return (
                        <div key={i} className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-[var(--color-text-faint)] w-10 shrink-0">{s.ticker ?? ''}</span>
                          <div className="flex-1 h-2 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: color, opacity: 0.6 }} />
                          </div>
                          <span className="text-[10px] font-bold tabular-nums w-12 text-right" style={{ color }}>{v.toFixed(1)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}
    </CardShell>
  );
}

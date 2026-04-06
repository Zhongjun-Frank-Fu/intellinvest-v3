import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface HistoryItem {
  date?: string;
  year?: string;
  amount: number;
}

interface StockDividend {
  ticker: string;
  price?: number | null;
  dividend_yield?: number | null;
  payout_ratio?: number | null;
  history?: HistoryItem[];
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

/** Yield gauge — semicircle visualization */
function YieldGauge({ value }: { value: number }) {
  const r = 35, cx = 40, cy = 38, stroke = 7;
  const circ = Math.PI * r;
  const clamped = Math.min(value, 10); // cap at 10% for visual
  const fill = (clamped / 10) * circ;
  const color = value >= 4 ? 'var(--color-accent)' : value >= 2 ? 'var(--color-primary)' : 'var(--color-warning)';

  return (
    <svg width="80" height="48" viewBox="0 0 80 48">
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} strokeLinecap="round" />
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${fill} ${circ}`}
        style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
      <text x={cx} y={cy - 8} textAnchor="middle" fontSize="14" fontWeight="800" fill="var(--color-heading)">
        {value.toFixed(1)}%
      </text>
      <text x={cx} y={cy + 3} textAnchor="middle" fontSize="7" fontWeight="600" fill={color}>
        YIELD
      </text>
    </svg>
  );
}

/** Simple bar chart for dividend history */
function DividendHistoryChart({ history }: { history: HistoryItem[] }) {
  if (history.length === 0) return null;
  const maxAmount = Math.max(...history.map(h => h.amount), 0.01);
  const barWidth = Math.min(32, 200 / history.length);

  return (
    <div className="mt-3">
      <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Dividend History</p>
      <div className="flex items-end justify-center gap-1" style={{ height: 64 }}>
        {history.map((h, i) => {
          const pct = (h.amount / maxAmount) * 100;
          const isLatest = i === 0;
          return (
            <div key={i} className="flex flex-col items-center gap-1" style={{ width: barWidth }}>
              <span className="text-[8px] font-bold tabular-nums text-[var(--color-text-faint)]">${h.amount.toFixed(2)}</span>
              <div className="w-full rounded-t-sm transition-all duration-300" style={{
                height: `${Math.max(pct * 0.5, 4)}px`,
                backgroundColor: isLatest ? 'var(--color-accent)' : 'var(--color-primary)',
                opacity: isLatest ? 0.8 : 0.4,
              }} />
              <span className="text-[7px] text-[var(--color-text-faint)] font-bold">{h.year ?? h.date ?? ''}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DividendAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();

  // Support both flat and stocks[] format from builder
  const rawStocks = (Array.isArray(data.stocks) ? data.stocks : []) as Array<Record<string, unknown>>;
  const stocks: StockDividend[] = rawStocks.map(s => ({
    ticker: String(s.ticker ?? ''),
    price: safeNum(s.price),
    dividend_yield: safeNum(s.dividend_yield),
    payout_ratio: safeNum(s.payout_ratio),
    history: Array.isArray(s.history) ? s.history as HistoryItem[] : [],
  }));
  const primary = stocks[0] ?? null;

  const yieldVal = safeNum(primary?.dividend_yield) ?? safeNum(data.yield);
  const payoutRatio = safeNum(primary?.payout_ratio) ?? safeNum(data.payout_ratio);
  const growth5y = safeNum(data.dividend_growth_5y) ?? safeNum(data.growth_5y);
  const exDate = data.ex_date as string | null;
  const rawHist = primary?.history ?? data.history;
  const history = Array.isArray(rawHist) ? rawHist as HistoryItem[] : [];
  const summary = data.summary as string | null;

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

  return (
    <CardShell icon="payments" title={title} subtitle={subtitle} accentColor="accent" actions={
      <>
        <CardAction icon="compare_arrows" label="Compare dividends" onClick={() => sendMessage('Compare dividend stocks')} />
        <CardAction icon="calculate" label="Income calculator" onClick={() => sendMessage('Calculate my dividend income')} />
      </>
    }>
      {/* Yield Gauge + Key Metrics */}
      <div className="flex items-center gap-4 mb-4">
        {yieldVal != null && <YieldGauge value={yieldVal} />}
        <div className="flex-1 grid grid-cols-2 gap-2">
          {payoutRatio != null && (
            <div className={`rounded-lg p-2.5 text-center border ${payoutRatio > 80 ? 'bg-[var(--color-warning)]/10 border-[var(--color-warning)]/20' : 'bg-[var(--color-surface-inset)] border-[var(--color-border)]/50'}`}>
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Payout</p>
              <p className={`text-sm font-bold mt-0.5 tabular-nums ${payoutRatio > 80 ? 'text-[var(--color-warning)]' : 'text-[var(--color-heading)]'}`}>{payoutRatio.toFixed(1)}%</p>
            </div>
          )}
          {growth5y != null && (
            <div className={`rounded-lg p-2.5 text-center border ${growth5y > 0 ? 'bg-[var(--color-accent)]/8 border-[var(--color-accent)]/15' : 'bg-[var(--color-danger)]/8 border-[var(--color-danger)]/15'}`}>
              <p className={`text-[9px] uppercase font-bold ${growth5y > 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>5Y Growth</p>
              <p className={`text-sm font-bold mt-0.5 tabular-nums ${growth5y > 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>{fmtPct(growth5y)}</p>
            </div>
          )}
        </div>
      </div>

      {exDate && (
        <div className="flex items-center gap-2 mb-3 bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]/50">
          <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">event</span>
          <span className="text-xs text-[var(--color-text-muted)]">Ex-Dividend: <strong className="text-[var(--color-heading)]">{exDate}</strong></span>
        </div>
      )}

      {/* Multi-stock comparison */}
      {stocks.length > 1 && (
        <div className="mb-4">
          <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Comparison</p>
          <div className="space-y-1.5">
            {stocks.map((s, i) => (
              <div key={i} className="flex items-center gap-3 bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]/30">
                <span className="text-xs font-bold text-[var(--color-primary)] w-12">{s.ticker}</span>
                {s.price != null && <span className="text-xs text-[var(--color-heading)] tabular-nums">${s.price.toFixed(2)}</span>}
                <div className="flex-1" />
                {s.dividend_yield != null && (
                  <span className="text-[10px] font-bold text-[var(--color-accent)] tabular-nums">{s.dividend_yield.toFixed(2)}%</span>
                )}
                {s.payout_ratio != null && (
                  <span className="text-[10px] text-[var(--color-text-faint)] tabular-nums">{s.payout_ratio.toFixed(0)}% payout</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* History Bar Chart */}
      <DividendHistoryChart history={history} />

      {summary && <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>}
    </CardShell>
  );
}

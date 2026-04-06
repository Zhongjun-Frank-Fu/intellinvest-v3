import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface Indicator {
  name: string;
  value: string | number;
  trend?: string;
  change?: number;
  unit?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const INDICATOR_ICONS: Record<string, string> = {
  gdp: 'show_chart', 'gdp growth': 'show_chart',
  cpi: 'price_change', inflation: 'price_change',
  'fed rate': 'account_balance', 'fed funds': 'account_balance', 'interest rate': 'account_balance',
  unemployment: 'group_off', 'unemployment rate': 'group_off',
  'consumer confidence': 'sentiment_satisfied', confidence: 'sentiment_satisfied',
  pmi: 'factory', manufacturing: 'factory',
  'housing starts': 'home', housing: 'home',
  'retail sales': 'shopping_cart', retail: 'shopping_cart',
};

function getIndicatorIcon(name: string): string {
  const lower = name.toLowerCase();
  for (const [key, icon] of Object.entries(INDICATOR_ICONS)) {
    if (lower.includes(key)) return icon;
  }
  return 'query_stats';
}

export function MacroDashboardCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const rawIndicators = (Array.isArray(data.indicators) ? data.indicators : []) as Array<Record<string, unknown>>;
  const indicators: Indicator[] = rawIndicators.map(i => ({
    name: String(i.name ?? ''),
    value: i.value as string | number ?? '',
    trend: i.trend as string | undefined,
    change: safeNum(i.change) ?? undefined,
    unit: i.unit as string | undefined,
  }));
  const summary = data.summary as string | null;
  const fearGreed = safeNum(data.fear_greed_index);

  const getTrendStyle = (trend?: string) => {
    const t = (trend ?? '').toLowerCase();
    if (t === 'up' || t === 'positive' || t === 'rising') return { color: 'var(--color-accent)', icon: 'trending_up', bg: 'bg-[var(--color-accent)]/8' };
    if (t === 'down' || t === 'negative' || t === 'falling') return { color: 'var(--color-danger)', icon: 'trending_down', bg: 'bg-[var(--color-danger)]/8' };
    return { color: 'var(--color-warning)', icon: 'trending_flat', bg: 'bg-[var(--color-surface-inset)]' };
  };

  return (
    <CardShell icon="public" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        <CardAction icon="analytics" label="Deep analysis" variant="primary" onClick={() => sendMessage('Give me a detailed macro analysis')} />
        <CardAction icon="compare_arrows" label="Historical trend" onClick={() => sendMessage('Show historical macro trends')} />
      </>
    }>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">{summary}</p>}

      {/* Fear & Greed mini bar */}
      {fearGreed != null && (
        <div className="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">mood</span>
              <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Fear & Greed</p>
            </div>
            <p className="text-sm font-bold text-[var(--color-heading)] tabular-nums">{fearGreed}</p>
          </div>
          <div className="h-2 bg-[var(--color-surface)] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-warning)] to-[var(--color-accent)] transition-all duration-500" style={{ width: `${fearGreed}%` }} />
          </div>
          <div className="flex justify-between text-[8px] text-[var(--color-text-faint)] mt-0.5">
            <span>Fear</span>
            <span>Greed</span>
          </div>
        </div>
      )}

      {/* Indicator Cards */}
      <div className="grid grid-cols-2 gap-2">
        {indicators.map((ind, i) => {
          const ts = getTrendStyle(ind.trend);
          const icon = getIndicatorIcon(ind.name);
          return (
            <div key={i} className={`${ts.bg} rounded-lg p-3 border border-[var(--color-border)]/30`}>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-xs" style={{ color: ts.color }}>{icon}</span>
                  <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold truncate">{ind.name}</p>
                </div>
                <span className="material-symbols-outlined text-sm" style={{ color: ts.color }}>{ts.icon}</span>
              </div>
              <p className="text-base font-bold text-[var(--color-heading)] tabular-nums">{String(ind.value)}{ind.unit ? ` ${ind.unit}` : ''}</p>
              {ind.change != null && (
                <div className="flex items-center gap-1 mt-1">
                  <div className="flex-1 h-1 bg-[var(--color-surface)] rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300" style={{
                      width: `${Math.min(Math.abs(ind.change) * 10, 100)}%`,
                      backgroundColor: ts.color,
                      opacity: 0.5,
                    }} />
                  </div>
                  <span className="text-[10px] font-bold tabular-nums" style={{ color: ts.color }}>
                    {ind.change >= 0 ? '+' : ''}{ind.change.toFixed(2)}%
                  </span>
                </div>
              )}
            </div>
          );
        })}
        {indicators.length === 0 && (
          <p className="col-span-2 text-xs text-[var(--color-text-muted)] text-center py-4">No macro data available.</p>
        )}
      </div>
    </CardShell>
  );
}

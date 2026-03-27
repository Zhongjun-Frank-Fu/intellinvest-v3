import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface SectorItem {
  name: string;
  ticker?: string;
  change_pct: number;
  volume?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function SectorHeatmap({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const sectors = (data.sectors ?? []) as SectorItem[];

  const actions = (
    <>
      <CardAction icon="star" label="Best stocks" variant="primary" onClick={() => sendMessage('Show the best stocks in the top performing sector')} />
      <CardAction icon="category" label="Sector ETFs" onClick={() => sendMessage('Compare sector ETFs for the best performing sectors')} />
      <CardAction icon="autorenew" label="Rotation strategy" onClick={() => sendMessage('Build a sector rotation strategy')} />
    </>
  );

  return (
    <CardShell icon="grid_view" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {sectors.map((s) => {
          const intensity = Math.min(Math.abs(s.change_pct) * 30, 100);
          const bg = s.change_pct >= 0
            ? `rgba(16, 185, 129, ${intensity / 100 * 0.3})`
            : `rgba(239, 68, 68, ${intensity / 100 * 0.3})`;
          const textColor = s.change_pct >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

          return (
            <div
              key={s.name}
              className="card-stat rounded-lg p-3 border border-[var(--color-border)] text-center"
              style={{ backgroundColor: bg }}
            >
              <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">{s.name}</p>
              {s.ticker && <p className="text-[9px] text-[var(--color-text-faint)]">{s.ticker}</p>}
              <p className="text-sm font-bold mt-1" style={{ color: textColor }}>
                {s.change_pct >= 0 ? '+' : ''}{s.change_pct.toFixed(1)}%
              </p>
              {s.volume && <p className="text-[9px] text-[var(--color-text-faint)] mt-0.5">Vol: {s.volume}</p>}
            </div>
          );
        })}
      </div>
    </CardShell>
  );
}

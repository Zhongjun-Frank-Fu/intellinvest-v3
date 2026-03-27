interface FootprintLevel {
  price: number;
  bid_volume: number;
  ask_volume: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function FootprintChart({ data, title, subtitle }: Props) {
  const levels = (data.levels ?? []) as FootprintLevel[];
  const pocPrice = data.poc_price as number | undefined;
  const ticker = data.ticker as string | undefined;

  if (levels.length === 0) return null;

  const maxVolume = Math.max(...levels.flatMap(l => [l.bid_volume, l.ask_volume]));
  const barMaxW = 120;

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--color-heading)]">{title}</h3>
          {subtitle && <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{subtitle}</p>}
        </div>
        {ticker && <span className="text-xs font-bold text-[var(--color-primary)]">{ticker}</span>}
      </div>

      <div className="space-y-0.5">
        {levels.map((l) => {
          const bidW = (l.bid_volume / (maxVolume || 1)) * barMaxW;
          const askW = (l.ask_volume / (maxVolume || 1)) * barMaxW;
          const delta = l.ask_volume - l.bid_volume;
          const isPOC = pocPrice != null && l.price === pocPrice;

          return (
            <div key={l.price} className={`flex items-center gap-1 text-xs ${isPOC ? 'bg-[var(--color-primary)]/10 rounded' : ''}`}>
              {/* Bid side (right-aligned bar) */}
              <div className="w-28 flex justify-end">
                <div className="h-4 bg-[var(--color-danger)] rounded-sm" style={{ width: `${bidW}px`, opacity: 0.6 }} />
              </div>
              <span className="text-[10px] text-[var(--color-text-faint)] w-8 text-right tabular-nums">{l.bid_volume}</span>

              {/* Price */}
              <span className={`text-[10px] font-bold w-16 text-center tabular-nums ${isPOC ? 'text-[var(--color-primary)]' : 'text-[var(--color-heading)]'}`}>
                {l.price.toFixed(2)}{isPOC ? ' ◄' : ''}
              </span>

              {/* Ask side (left-aligned bar) */}
              <span className="text-[10px] text-[var(--color-text-faint)] w-8 tabular-nums">{l.ask_volume}</span>
              <div className="w-28">
                <div className="h-4 bg-[var(--color-accent)] rounded-sm" style={{ width: `${askW}px`, opacity: 0.6 }} />
              </div>

              {/* Delta */}
              <span className={`text-[10px] font-bold w-10 text-right tabular-nums ${delta >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                {delta >= 0 ? '+' : ''}{delta}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex justify-between text-[9px] text-[var(--color-text-faint)] mt-2 px-1">
        <span>Bids</span>
        <span>Price</span>
        <span>Asks</span>
        <span>Delta</span>
      </div>
    </div>
  );
}

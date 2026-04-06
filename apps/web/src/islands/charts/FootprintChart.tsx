import { CardShell } from '../cards/CardShell.js';
import { CardAction } from '../cards/CardAction.js';
import { useCardActions } from '../cards/useCardActions.js';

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

const fmtVol = (v: number) => v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(v);

export function FootprintChart({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const levels = (data.levels ?? []) as FootprintLevel[];
  const pocPrice = data.poc_price as number | undefined;
  const ticker = data.ticker as string | undefined;
  const valueAreaHigh = data.value_area_high as number | undefined;
  const valueAreaLow = data.value_area_low as number | undefined;
  const summary = data.summary as string | undefined;
  const analysis = data.analysis as string | undefined;
  const signal = data.signal as string | undefined;
  const signalType = data.signal_type as 'bullish' | 'bearish' | 'neutral' | undefined;

  if (levels.length === 0) return null;

  const maxVolume = Math.max(...levels.flatMap(l => [l.bid_volume, l.ask_volume]));
  const totalBids = levels.reduce((s, l) => s + l.bid_volume, 0);
  const totalAsks = levels.reduce((s, l) => s + l.ask_volume, 0);
  const totalDelta = totalAsks - totalBids;
  const totalVol = totalBids + totalAsks;
  const barMaxW = 100;

  // Imbalance threshold: 3:1 ratio
  const IMBALANCE_RATIO = 3;

  // Imbalance analysis
  const bidImbalances = levels.filter(l => l.bid_volume > l.ask_volume * IMBALANCE_RATIO).length;
  const askImbalances = levels.filter(l => l.ask_volume > l.bid_volume * IMBALANCE_RATIO).length;
  const maxDeltaLevel = levels.reduce((max, l) => Math.abs(l.ask_volume - l.bid_volume) > Math.abs(max.ask_volume - max.bid_volume) ? l : max, levels[0]!);
  const maxDelta = maxDeltaLevel.ask_volume - maxDeltaLevel.bid_volume;
  const buyPressure = totalAsks > totalBids ? 'Strong' : totalAsks > totalBids * 0.9 ? 'Moderate' : 'Weak';

  const headerRight = ticker ? (
    <span className="text-xs font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-2 py-0.5 rounded">{ticker}</span>
  ) : undefined;

  return (
    <CardShell icon="equalizer" title={title} subtitle={subtitle} accentColor="primary" headerRight={headerRight} actions={
      <>
        <CardAction icon="candlestick_chart" label="Switch to candlestick" onClick={() => sendMessage(`Show candlestick chart for ${ticker ?? 'this stock'}`)} />
        <CardAction icon="analytics" label="Order flow analysis" onClick={() => sendMessage(`Analyze order flow for ${ticker ?? 'this stock'}`)} />
      </>
    }>
      {/* Summary Stats */}
      <div className="grid grid-cols-4 gap-2 mb-4">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Total Vol</p>
          <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{fmtVol(totalVol)}</p>
        </div>
        <div className="bg-[var(--color-danger)]/8 rounded-lg p-2 text-center border border-[var(--color-danger)]/15">
          <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Bids</p>
          <p className="text-xs font-bold text-[var(--color-danger)] tabular-nums">{fmtVol(totalBids)}</p>
        </div>
        <div className="bg-[var(--color-accent)]/8 rounded-lg p-2 text-center border border-[var(--color-accent)]/15">
          <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Asks</p>
          <p className="text-xs font-bold text-[var(--color-accent)] tabular-nums">{fmtVol(totalAsks)}</p>
        </div>
        <div className={`rounded-lg p-2 text-center border ${totalDelta >= 0 ? 'bg-[var(--color-accent)]/8 border-[var(--color-accent)]/15' : 'bg-[var(--color-danger)]/8 border-[var(--color-danger)]/15'}`}>
          <p className="text-[8px] uppercase font-bold" style={{ color: totalDelta >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>Delta</p>
          <p className="text-xs font-bold tabular-nums" style={{ color: totalDelta >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
            {totalDelta >= 0 ? '+' : ''}{fmtVol(totalDelta)}
          </p>
        </div>
      </div>

      {/* Bid/Ask Distribution Bar */}
      <div className="mb-4">
        <div className="flex h-2.5 rounded-full overflow-hidden">
          <div className="h-full bg-[var(--color-danger)]" style={{ width: `${(totalBids / totalVol) * 100}%`, opacity: 0.6 }} />
          <div className="h-full bg-[var(--color-accent)]" style={{ width: `${(totalAsks / totalVol) * 100}%`, opacity: 0.6 }} />
        </div>
        <div className="flex justify-between text-[8px] mt-0.5">
          <span className="text-[var(--color-danger)] font-bold">Bids {((totalBids / totalVol) * 100).toFixed(0)}%</span>
          <span className="text-[var(--color-accent)] font-bold">Asks {((totalAsks / totalVol) * 100).toFixed(0)}%</span>
        </div>
      </div>

      {/* Footprint Table */}
      <div className="space-y-0.5">
        {/* Header */}
        <div className="flex items-center gap-1 text-[8px] text-[var(--color-text-faint)] uppercase font-bold px-1 mb-1">
          <span className="w-[100px] text-right">Bids</span>
          <span className="w-8 text-right">Vol</span>
          <span className="w-16 text-center">Price</span>
          <span className="w-8">Vol</span>
          <span className="w-[100px]">Asks</span>
          <span className="w-12 text-right">Delta</span>
        </div>

        {levels.map((l) => {
          const bidW = (l.bid_volume / (maxVolume || 1)) * barMaxW;
          const askW = (l.ask_volume / (maxVolume || 1)) * barMaxW;
          const delta = l.ask_volume - l.bid_volume;
          const isPOC = pocPrice != null && l.price === pocPrice;
          const inValueArea = valueAreaHigh != null && valueAreaLow != null &&
            l.price >= valueAreaLow && l.price <= valueAreaHigh;
          const bidImbalance = l.bid_volume > l.ask_volume * IMBALANCE_RATIO;
          const askImbalance = l.ask_volume > l.bid_volume * IMBALANCE_RATIO;

          return (
            <div key={l.price} className={`flex items-center gap-1 text-xs py-0.5 px-1 rounded ${
              isPOC ? 'bg-[var(--color-primary)]/12 border border-[var(--color-primary)]/20' :
              inValueArea ? 'bg-[var(--color-surface-inset)]' : ''
            }`}>
              {/* Bid bar (right-aligned) */}
              <div className="w-[100px] flex justify-end">
                <div className="h-4 rounded-sm relative" style={{
                  width: `${bidW}px`,
                  backgroundColor: bidImbalance ? 'var(--color-danger)' : 'var(--color-danger)',
                  opacity: bidImbalance ? 0.8 : 0.45,
                }}>
                  {bidImbalance && (
                    <span className="absolute right-0.5 top-0 text-[7px] text-white font-bold">!</span>
                  )}
                </div>
              </div>
              <span className="text-[9px] text-[var(--color-text-faint)] w-8 text-right tabular-nums">{l.bid_volume}</span>

              {/* Price */}
              <span className={`text-[10px] font-bold w-16 text-center tabular-nums ${
                isPOC ? 'text-[var(--color-primary)]' : 'text-[var(--color-heading)]'
              }`}>
                {l.price.toFixed(2)}{isPOC ? ' ◄' : ''}
              </span>

              {/* Ask bar (left-aligned) */}
              <span className="text-[9px] text-[var(--color-text-faint)] w-8 tabular-nums">{l.ask_volume}</span>
              <div className="w-[100px]">
                <div className="h-4 rounded-sm relative" style={{
                  width: `${askW}px`,
                  backgroundColor: askImbalance ? 'var(--color-accent)' : 'var(--color-accent)',
                  opacity: askImbalance ? 0.8 : 0.45,
                }}>
                  {askImbalance && (
                    <span className="absolute left-0.5 top-0 text-[7px] text-white font-bold">!</span>
                  )}
                </div>
              </div>

              {/* Delta */}
              <span className={`text-[9px] font-bold w-12 text-right tabular-nums ${delta >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                {delta >= 0 ? '+' : ''}{delta}
              </span>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-3 mt-3 text-[9px] text-[var(--color-text-faint)]">
        {pocPrice != null && (
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm bg-[var(--color-primary)]" />
            <span>POC (Point of Control)</span>
          </div>
        )}
        {valueAreaHigh != null && (
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm bg-[var(--color-surface-inset)]" />
            <span>Value Area</span>
          </div>
        )}
        <div className="flex items-center gap-1">
          <span className="font-bold text-[var(--color-warning)]">!</span>
          <span>Imbalance (3:1)</span>
        </div>
      </div>

      {/* Imbalance Stats */}
      <div className="grid grid-cols-4 gap-2 mt-3">
        <div className="bg-[var(--color-danger)]/8 rounded-lg p-2 text-center border border-[var(--color-danger)]/15">
          <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Bid Imbal.</p>
          <p className="text-xs font-bold text-[var(--color-danger)]">{bidImbalances}</p>
        </div>
        <div className="bg-[var(--color-accent)]/8 rounded-lg p-2 text-center border border-[var(--color-accent)]/15">
          <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Ask Imbal.</p>
          <p className="text-xs font-bold text-[var(--color-accent)]">{askImbalances}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Max Delta</p>
          <p className={`text-xs font-bold tabular-nums ${maxDelta >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
            {maxDelta >= 0 ? '+' : ''}{fmtVol(maxDelta)}
          </p>
        </div>
        <div className="rounded-lg p-2 text-center border" style={{
          backgroundColor: `color-mix(in srgb, ${totalDelta >= 0 ? 'var(--color-accent)' : 'var(--color-danger)'} 8%, transparent)`,
          borderColor: `color-mix(in srgb, ${totalDelta >= 0 ? 'var(--color-accent)' : 'var(--color-danger)'} 15%, transparent)`,
        }}>
          <p className="text-[8px] uppercase font-bold" style={{ color: totalDelta >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>Buy Press.</p>
          <p className="text-xs font-bold" style={{ color: totalDelta >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>{buyPressure}</p>
        </div>
      </div>

      {/* Signal Badge */}
      {signal && (
        <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg" style={{
          backgroundColor: `color-mix(in srgb, ${signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)'} 8%, transparent)`,
          border: `1px solid color-mix(in srgb, ${signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)'} 20%, transparent)`,
        }}>
          <span className="material-symbols-outlined text-sm" style={{ color: signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)' }}>
            {signalType === 'bullish' ? 'trending_up' : signalType === 'bearish' ? 'trending_down' : 'swap_vert'}
          </span>
          <span className="text-[11px] font-bold" style={{ color: signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)' }}>
            {signal}
          </span>
        </div>
      )}

      {/* Analysis Text */}
      {(summary || analysis) && (
        <div className="mt-3 pt-3 border-t border-[var(--color-border)]/30 space-y-2">
          {summary && (
            <p className="text-[11px] text-[var(--color-text)] leading-relaxed">{summary}</p>
          )}
          {analysis && (
            <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/30">
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="material-symbols-outlined text-xs text-[var(--color-primary)]">equalizer</span>
                <span className="text-[9px] text-[var(--color-primary)] uppercase font-bold">Order Flow Analysis</span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">{analysis}</p>
            </div>
          )}
        </div>
      )}
    </CardShell>
  );
}

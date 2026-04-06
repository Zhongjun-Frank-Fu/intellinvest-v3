import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface EarningsEvent {
  ticker: string;
  name: string;
  date: string;
  time?: string;
  est_eps?: string;
  est_revenue?: string;
  whisper?: string;
  surprise_pct?: string;
  sentiment?: string;
  options_implied_move?: string;
  relevance?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SENTIMENT_COLORS: Record<string, string> = {
  'very-bullish': 'var(--color-accent)',
  'bullish': 'var(--color-accent)',
  'neutral': 'var(--color-text-muted)',
  'bearish': 'var(--color-danger)',
  'very-bearish': 'var(--color-danger)',
};

const SENTIMENT_ICONS: Record<string, string> = {
  'very-bullish': 'trending_up', 'bullish': 'trending_up',
  'neutral': 'trending_flat',
  'bearish': 'trending_down', 'very-bearish': 'trending_down',
};

const TIME_LABELS: Record<string, { icon: string; label: string }> = {
  'bmo': { icon: 'wb_sunny', label: 'Before Open' },
  'amc': { icon: 'dark_mode', label: 'After Close' },
  'before market open': { icon: 'wb_sunny', label: 'Before Open' },
  'after market close': { icon: 'dark_mode', label: 'After Close' },
};

export function EarningsPreview({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const events = Array.isArray(data.events) ? data.events as EarningsEvent[] : [];
  const summary = data.summary as string | null;

  // Sentiment distribution
  const sentDist = { bullish: 0, neutral: 0, bearish: 0 };
  for (const e of events) {
    const s = (e.sentiment ?? 'neutral').toLowerCase();
    if (s.includes('bullish')) sentDist.bullish++;
    else if (s.includes('bearish')) sentDist.bearish++;
    else sentDist.neutral++;
  }

  const actions = (
    <>
      <CardAction icon="assessment" label="Portfolio impact" variant="primary" onClick={() => sendMessage('How will these earnings affect my portfolio?')} />
      <CardAction icon="flag" label="Price targets" onClick={() => sendMessage('Show price targets after earnings')} />
    </>
  );

  return (
    <CardShell icon="event_note" title={title} subtitle={subtitle} accentColor="warning" actions={actions}>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">{summary}</p>}

      {/* Sentiment Summary */}
      {events.length >= 2 && (
        <div className="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
          <div className="text-center min-w-[48px]">
            <p className="text-xl font-extrabold text-[var(--color-heading)]">{events.length}</p>
            <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Events</p>
          </div>
          <div className="flex-1">
            <div className="flex h-2.5 rounded-full overflow-hidden mb-1.5">
              {sentDist.bullish > 0 && <div className="h-full bg-[var(--color-accent)]" style={{ flex: sentDist.bullish, opacity: 0.7 }} />}
              {sentDist.neutral > 0 && <div className="h-full bg-[var(--color-text-muted)]" style={{ flex: sentDist.neutral, opacity: 0.4 }} />}
              {sentDist.bearish > 0 && <div className="h-full bg-[var(--color-danger)]" style={{ flex: sentDist.bearish, opacity: 0.7 }} />}
            </div>
            <div className="flex justify-between text-[8px]">
              <span className="text-[var(--color-accent)] font-bold">{sentDist.bullish} Bullish</span>
              <span className="text-[var(--color-text-muted)] font-bold">{sentDist.neutral} Neutral</span>
              <span className="text-[var(--color-danger)] font-bold">{sentDist.bearish} Bearish</span>
            </div>
          </div>
        </div>
      )}

      {/* Earnings Timeline */}
      <div className="space-y-0 relative">
        {/* Timeline line */}
        {events.length > 1 && (
          <div className="absolute left-[11px] top-4 bottom-4 w-px bg-[var(--color-border)]" />
        )}
        {events.map((e) => {
          const sentColor = SENTIMENT_COLORS[e.sentiment ?? 'neutral'] ?? 'var(--color-text-muted)';
          const sentIcon = SENTIMENT_ICONS[e.sentiment ?? 'neutral'] ?? 'trending_flat';
          const timeInfo = e.time ? TIME_LABELS[e.time.toLowerCase()] : null;
          const estEps = e.est_eps ? parseFloat(e.est_eps.replace(/[^0-9.\-]/g, '')) : null;
          const whisperEps = e.whisper ? parseFloat(e.whisper.replace(/[^0-9.\-]/g, '')) : null;
          const surprisePct = e.surprise_pct ? parseFloat(e.surprise_pct.replace(/[^0-9.\-]/g, '')) : null;

          return (
            <div key={`${e.ticker}-${e.date}`} className="flex items-start gap-3 py-2 relative">
              {/* Timeline node */}
              <div className="w-[23px] h-[23px] rounded-full border-2 shrink-0 z-10 flex items-center justify-center" style={{
                borderColor: sentColor,
                backgroundColor: 'var(--color-surface)',
              }}>
                <span className="material-symbols-outlined" style={{ fontSize: 12, color: sentColor }}>{sentIcon}</span>
              </div>

              {/* Event card */}
              <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg p-3.5 border border-[var(--color-border)]/30">
                {/* Header */}
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[var(--color-heading)]">{e.ticker}</span>
                    <span className="text-[10px] text-[var(--color-text-muted)] truncate">{e.name}</span>
                  </div>
                  {e.sentiment && (
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded" style={{
                      color: sentColor,
                      backgroundColor: `color-mix(in srgb, ${sentColor} 12%, transparent)`,
                    }}>{e.sentiment.replace('-', ' ')}</span>
                  )}
                </div>

                {/* Date + Time */}
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="material-symbols-outlined text-xs text-[var(--color-primary)]">event</span>
                  <span className="text-[11px] text-[var(--color-heading)] font-medium">{e.date}</span>
                  {timeInfo && (
                    <span className="flex items-center gap-0.5 text-[9px] text-[var(--color-text-faint)] bg-[var(--color-surface)] px-1.5 py-0.5 rounded">
                      <span className="material-symbols-outlined" style={{ fontSize: 10 }}>{timeInfo.icon}</span>
                      {timeInfo.label}
                    </span>
                  )}
                  {!timeInfo && e.time && (
                    <span className="text-[9px] text-[var(--color-text-faint)]">{e.time}</span>
                  )}
                </div>

                {/* EPS Comparison Bar (Est vs Whisper) */}
                {estEps != null && (
                  <div className="mb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Est. EPS</span>
                          <span className="text-[10px] font-bold text-[var(--color-heading)] tabular-nums">{e.est_eps}</span>
                        </div>
                        <div className="h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden relative">
                          <div className="absolute h-full rounded-full bg-[var(--color-primary)] transition-all duration-300" style={{
                            width: `${Math.min((Math.abs(estEps) / Math.max(Math.abs(estEps), Math.abs(whisperEps ?? estEps), 0.01)) * 100, 100)}%`,
                            opacity: 0.6,
                          }} />
                        </div>
                      </div>
                      {whisperEps != null && (
                        <div className="flex-1">
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Whisper</span>
                            <span className="text-[10px] font-bold tabular-nums" style={{
                              color: whisperEps > estEps ? 'var(--color-accent)' : whisperEps < estEps ? 'var(--color-danger)' : 'var(--color-heading)',
                            }}>{e.whisper}</span>
                          </div>
                          <div className="h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden relative">
                            <div className="absolute h-full rounded-full transition-all duration-300" style={{
                              width: `${Math.min((Math.abs(whisperEps) / Math.max(Math.abs(estEps), Math.abs(whisperEps), 0.01)) * 100, 100)}%`,
                              backgroundColor: whisperEps > estEps ? 'var(--color-accent)' : 'var(--color-danger)',
                              opacity: 0.6,
                            }} />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Surprise + Options Implied Move */}
                <div className="flex items-center gap-2 flex-wrap">
                  {surprisePct != null && (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded" style={{
                      color: surprisePct >= 0 ? 'var(--color-accent)' : 'var(--color-danger)',
                      backgroundColor: `color-mix(in srgb, ${surprisePct >= 0 ? 'var(--color-accent)' : 'var(--color-danger)'} 12%, transparent)`,
                    }}>
                      Surprise {surprisePct >= 0 ? '+' : ''}{surprisePct.toFixed(1)}%
                    </span>
                  )}
                  {e.options_implied_move && (
                    <span className="flex items-center gap-0.5 text-[9px] text-[var(--color-warning)] bg-[var(--color-warning)]/10 px-1.5 py-0.5 rounded font-medium">
                      <span className="material-symbols-outlined" style={{ fontSize: 10 }}>swap_vert</span>
                      ±{e.options_implied_move}
                    </span>
                  )}
                  {e.est_revenue && (
                    <span className="text-[9px] text-[var(--color-text-faint)]">Rev Est: {e.est_revenue}</span>
                  )}
                </div>

                {e.relevance && (
                  <p className="text-[10px] text-[var(--color-primary)] mt-2 font-medium">{e.relevance}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {events.length === 0 && (
        <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No upcoming earnings events.</p>
      )}
    </CardShell>
  );
}

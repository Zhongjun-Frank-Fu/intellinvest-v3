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

export function EarningsPreview({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const events = (data.events ?? []) as EarningsEvent[];

  const actions = (
    <>
      <CardAction icon="assessment" label="Portfolio impact" variant="primary" onClick={() => sendMessage('How will these earnings affect my portfolio?')} />
      <CardAction icon="flag" label="Price targets" onClick={() => sendMessage('Show price targets after earnings')} />
    </>
  );

  return (
    <CardShell icon="payments" title={title} subtitle={subtitle} accentColor="warning" actions={actions}>
      <div className="space-y-3">
        {events.map((e) => (
          <div key={`${e.ticker}-${e.date}`} className="card-row bg-[var(--color-surface-inset)] rounded-lg p-4 border border-[var(--color-border)]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-[var(--color-heading)]">{e.ticker}</span>
                <span className="text-xs text-[var(--color-text-muted)]">{e.name}</span>
              </div>
              {e.sentiment && (
                <span
                  className="card-tag text-[10px] font-bold uppercase px-2 py-0.5 rounded-full"
                  style={{
                    color: SENTIMENT_COLORS[e.sentiment] ?? 'var(--color-text-muted)',
                    backgroundColor: `color-mix(in srgb, ${SENTIMENT_COLORS[e.sentiment] ?? 'var(--color-text-muted)'} 15%, transparent)`,
                  }}
                >
                  {e.sentiment.replace('-', ' ')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="card-stat">
                <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Date</p>
                <p className="text-[var(--color-text-muted)]">{e.date} {e.time ?? ''}</p>
              </div>
              {e.est_eps && (
                <div className="card-stat">
                  <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Est. EPS</p>
                  <p className="text-[var(--color-heading)] font-medium">{e.est_eps}</p>
                </div>
              )}
              {e.whisper && (
                <div className="card-stat">
                  <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Whisper</p>
                  <p className="text-[var(--color-heading)] font-medium">{e.whisper}</p>
                </div>
              )}
              {e.options_implied_move && (
                <div className="card-stat">
                  <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Options</p>
                  <p className="text-[var(--color-text-muted)]">{e.options_implied_move}</p>
                </div>
              )}
            </div>
            {e.relevance && (
              <p className="text-[10px] text-[var(--color-primary)] mt-2 font-medium">{e.relevance}</p>
            )}
          </div>
        ))}
      </div>
    </CardShell>
  );
}

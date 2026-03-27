import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface Suggestion {
  area: string;
  current: string;
  recommended: string;
  impact?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function StrategyRefineCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const suggestions = (data.suggestions ?? []) as Suggestion[];
  const overallScore = data.overall_score as number | undefined;
  const summary = data.summary as string | undefined;

  const scoreBadge = overallScore != null ? (
    <div className="card-tag text-center">
      <p className="text-lg font-bold text-[var(--color-primary)]">{overallScore}/100</p>
      <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Score</p>
    </div>
  ) : undefined;

  return (
    <CardShell icon="tune" title={title} subtitle={subtitle} accentColor="primary" headerRight={scoreBadge} actions={
      <>
        <CardAction icon="check_circle" label="Apply changes" variant="primary" onClick={() => sendMessage('Apply the recommended strategy refinements')} />
        <CardAction icon="history" label="Backtest" onClick={() => sendMessage('Run a backtest on the refined strategy')} />
      </>
    }>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">{summary}</p>}

      {suggestions.length > 0 && (
        <div className="space-y-2">
          {suggestions.map((s, i) => (
            <div key={i} className="card-row bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
              <p className="text-xs font-bold text-[var(--color-heading)] mb-2">{s.area}</p>
              <div className="flex items-center gap-2 text-xs">
                <div className="card-stat flex-1 bg-[var(--color-danger)]/10 rounded px-2 py-1 border border-[var(--color-danger)]/20">
                  <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Current</p>
                  <p className="text-[var(--color-text-muted)]">{s.current}</p>
                </div>
                <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">arrow_forward</span>
                <div className="card-stat flex-1 bg-[var(--color-accent)]/10 rounded px-2 py-1 border border-[var(--color-accent)]/20">
                  <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Recommended</p>
                  <p className="text-[var(--color-text-muted)]">{s.recommended}</p>
                </div>
              </div>
              {s.impact && <p className="text-[10px] text-[var(--color-primary)] mt-1 font-medium">{s.impact}</p>}
            </div>
          ))}
        </div>
      )}
    </CardShell>
  );
}

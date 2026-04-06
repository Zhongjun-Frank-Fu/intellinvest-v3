import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface Insight {
  theme: string;
  summary: string;
  sentiment: string;
  confidence?: number;
  affected_tickers?: string[];
  action_suggestion?: string;
  source_url?: string;
  source_name?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SENTIMENT_STYLE: Record<string, { bg: string; text: string; icon: string }> = {
  bullish: { bg: 'var(--color-accent)', text: 'var(--color-accent)', icon: 'trending_up' },
  bearish: { bg: 'var(--color-danger)', text: 'var(--color-danger)', icon: 'trending_down' },
  neutral: { bg: 'var(--color-text-muted)', text: 'var(--color-text-muted)', icon: 'trending_flat' },
};

/** Sentiment gauge — semicircular arc with gradient */
function SentimentGauge({ score, label }: { score: number; label: string }) {
  const r = 40, cx = 48, cy = 44, strokeW = 8;
  const circ = Math.PI * r;
  const fill = (score / 100) * circ;
  const color = score <= 30 ? 'var(--color-danger)' : score <= 60 ? 'var(--color-warning)' : 'var(--color-accent)';
  const moodLabel = score <= 25 ? 'Very Bearish' : score <= 40 ? 'Bearish' : score <= 60 ? 'Mixed' : score <= 75 ? 'Bullish' : 'Very Bullish';

  return (
    <div className="flex flex-col items-center">
      <svg width="96" height="56" viewBox="0 0 96 56">
        <defs>
          <linearGradient id="newsGaugeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--color-danger)" />
            <stop offset="50%" stopColor="var(--color-warning)" />
            <stop offset="100%" stopColor="var(--color-accent)" />
          </linearGradient>
        </defs>
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="var(--color-surface-inset)" strokeWidth={strokeW} strokeLinecap="round" />
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="url(#newsGaugeGrad)" strokeWidth={strokeW} strokeLinecap="round"
          strokeDasharray={`${fill} ${circ}`}
          style={{ transition: 'stroke-dasharray 0.8s ease-out' }} />
        <text x={cx} y={cy - 10} textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--color-heading)">{score}</text>
      </svg>
      <div className="flex justify-between w-full px-1 -mt-0.5">
        <span className="text-[7px] text-[var(--color-danger)] font-bold">Bearish</span>
        <span className="text-[9px] font-bold" style={{ color }}>{label || moodLabel}</span>
        <span className="text-[7px] text-[var(--color-accent)] font-bold">Bullish</span>
      </div>
    </div>
  );
}

export function NewsAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  // Normalize: AI may use variant field names
  const rawInsightsSource = data.insights ?? data.analysis ?? data.themes ?? data.news ?? [];
  const rawInsights = (Array.isArray(rawInsightsSource) ? rawInsightsSource : []) as Array<Record<string, unknown>>;
  const insights: Insight[] = rawInsights.map(i => ({
    theme: (i.theme ?? i.topic ?? i.title ?? i.headline ?? '') as string,
    summary: (i.summary ?? i.description ?? i.detail ?? '') as string,
    sentiment: ((i.sentiment ?? 'neutral') as string),
    confidence: safeNum(i.confidence) ?? undefined,
    affected_tickers: (i.affected_tickers ?? i.tickers ?? i.symbols) as string[] | undefined,
    action_suggestion: (i.action_suggestion ?? i.recommendation ?? i.action) as string | undefined,
    source_url: (i.source_url ?? i.url ?? i.link) as string | undefined,
    source_name: (i.source_name ?? i.source) as string | undefined,
  }));
  const overallSentiment = (data.overall_sentiment ?? data.sentiment ?? data.market_sentiment) as string | undefined;
  const sentimentScore = safeNum(data.sentiment_score ?? data.score ?? data.sentiment_value);
  const rawRisks = data.key_risks ?? data.risks;
  const keyRisks = Array.isArray(rawRisks) ? rawRisks as string[] : [];
  const rawOpps = data.opportunities ?? data.upside;
  const opportunities = Array.isArray(rawOpps) ? rawOpps as string[] : [];

  // Sentiment distribution
  const sentDist = { bullish: 0, neutral: 0, bearish: 0 };
  for (const ins of insights) {
    const s = ins.sentiment.toLowerCase();
    if (s.includes('bull')) sentDist.bullish++;
    else if (s.includes('bear')) sentDist.bearish++;
    else sentDist.neutral++;
  }

  const actions = (
    <>
      <CardAction icon="account_balance" label="Portfolio impact" variant="primary" onClick={() => sendMessage('How does this analysis affect my portfolio?')} />
      <CardAction icon="lightbulb" label="Strategy ideas" onClick={() => sendMessage('Create a strategy based on this news analysis')} />
    </>
  );

  return (
    <CardShell icon="query_stats" title={title} subtitle={subtitle} accentColor="warning" actions={actions}>
      {/* Sentiment Gauge + Breakdown */}
      {sentimentScore != null && (
        <div className="mb-4">
          <SentimentGauge score={sentimentScore} label={(overallSentiment ?? '').replace('-', ' ')} />
        </div>
      )}

      {/* Sentiment distribution bar */}
      {insights.length >= 2 && (
        <div className="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-2.5 border border-[var(--color-border)]/50">
          {([['bullish', sentDist.bullish, 'var(--color-accent)'], ['neutral', sentDist.neutral, 'var(--color-text-muted)'], ['bearish', sentDist.bearish, 'var(--color-danger)']] as const).map(([label, count, color]) => (
            <div key={label} className="flex-1 text-center">
              <p className="text-sm font-bold" style={{ color: color as string }}>{count}</p>
              <p className="text-[8px] uppercase font-bold capitalize" style={{ color: color as string }}>{label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Insight cards */}
      <div className="space-y-2">
        {insights.map((insight, i) => {
          const style = SENTIMENT_STYLE[insight.sentiment] ?? SENTIMENT_STYLE.neutral;
          const confidencePct = insight.confidence != null ? Math.round(insight.confidence * 100) : null;
          return (
            <div key={i} className="bg-[var(--color-surface-inset)] rounded-lg p-3 border-l-3 border border-[var(--color-border)]/30" style={{ borderLeftColor: style.text }}>
              <div className="flex items-start gap-2 mb-2">
                <span className="material-symbols-outlined text-sm mt-0.5" style={{ color: style.text }}>{style.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs text-[var(--color-heading)] font-bold flex-1">{insight.theme}</p>
                    {confidencePct != null && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded tabular-nums" style={{
                        color: confidencePct >= 70 ? 'var(--color-accent)' : 'var(--color-text-faint)',
                        backgroundColor: confidencePct >= 70 ? 'color-mix(in srgb, var(--color-accent) 12%, transparent)' : 'var(--color-surface)',
                      }}>{confidencePct}%</span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--color-text-muted)] mt-1 leading-relaxed">{insight.summary}</p>
                </div>
              </div>
              {/* Confidence bar */}
              {confidencePct != null && (
                <div className="flex items-center gap-2 ml-6 mb-1.5">
                  <span className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold w-14">Confidence</span>
                  <div className="flex-1 h-1 bg-[var(--color-surface)] rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300" style={{
                      width: `${confidencePct}%`,
                      backgroundColor: style.text,
                      opacity: 0.5,
                    }} />
                  </div>
                </div>
              )}
              {(insight.affected_tickers?.length || insight.action_suggestion || insight.source_url) && (
                <div className="ml-6 flex flex-wrap items-center gap-2">
                  {insight.affected_tickers?.map((t, j) => (
                    <span key={j} className="text-[9px] font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-1.5 py-0.5 rounded">{t}</span>
                  ))}
                  {insight.action_suggestion && (
                    <span className="flex items-center gap-0.5 text-[10px] text-[var(--color-accent)] font-medium">
                      <span className="material-symbols-outlined" style={{ fontSize: 11 }}>lightbulb</span>
                      {insight.action_suggestion}
                    </span>
                  )}
                  {insight.source_url && (
                    <a href={insight.source_url} target="_blank" rel="noopener noreferrer"
                      className="ml-auto flex items-center gap-0.5 text-[10px] text-[var(--color-text-faint)] hover:text-[var(--color-primary)] transition-colors font-medium">
                      <span className="material-symbols-outlined" style={{ fontSize: 11 }}>open_in_new</span>
                      {insight.source_name || 'Source'}
                    </a>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Risks & Opportunities */}
      {(keyRisks.length > 0 || opportunities.length > 0) && (
        <div className="grid grid-cols-2 gap-3 mt-4">
          {keyRisks.length > 0 && (
            <div className="bg-[var(--color-danger)]/5 rounded-lg p-3 border border-[var(--color-danger)]/20">
              <p className="text-[10px] uppercase font-bold text-[var(--color-danger)] mb-2 flex items-center gap-1">
                <span className="material-symbols-outlined text-xs">warning</span> Key Risks
              </p>
              <ul className="space-y-1">
                {keyRisks.map((r, i) => (
                  <li key={i} className="text-[10px] text-[var(--color-text-muted)] flex items-start gap-1">
                    <span className="text-[var(--color-danger)] mt-0.5">&bull;</span>{r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {opportunities.length > 0 && (
            <div className="bg-[var(--color-accent)]/5 rounded-lg p-3 border border-[var(--color-accent)]/20">
              <p className="text-[10px] uppercase font-bold text-[var(--color-accent)] mb-2 flex items-center gap-1">
                <span className="material-symbols-outlined text-xs">lightbulb</span> Opportunities
              </p>
              <ul className="space-y-1">
                {opportunities.map((o, i) => (
                  <li key={i} className="text-[10px] text-[var(--color-text-muted)] flex items-start gap-1">
                    <span className="text-[var(--color-accent)] mt-0.5">&bull;</span>{o}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </CardShell>
  );
}

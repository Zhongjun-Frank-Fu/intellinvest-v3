import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface Article {
  title: string;
  summary?: string;
  source_name?: string;
  source_url?: string;
  published_at?: string;
  sentiment: string;
  symbols?: string[];
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SENTIMENT_STYLE: Record<string, { color: string; icon: string; label: string; bg: string }> = {
  positive: { color: 'var(--color-accent)', icon: 'trending_up', label: 'Positive', bg: 'var(--color-accent)' },
  negative: { color: 'var(--color-danger)', icon: 'trending_down', label: 'Negative', bg: 'var(--color-danger)' },
  neutral: { color: 'var(--color-text-muted)', icon: 'trending_flat', label: 'Neutral', bg: 'var(--color-text-muted)' },
};

function timeAgo(dateStr?: string): string {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/** Sentiment donut mini chart */
function SentimentDonut({ counts, total }: { counts: { positive: number; neutral: number; negative: number }; total: number }) {
  const r = 18, cx = 22, cy = 22, stroke = 5;
  const circ = 2 * Math.PI * r;
  const segments = [
    { count: counts.positive, color: 'var(--color-accent)' },
    { count: counts.neutral, color: 'var(--color-text-muted)' },
    { count: counts.negative, color: 'var(--color-danger)' },
  ].filter(s => s.count > 0);

  let offset = 0;
  return (
    <svg width="44" height="44" viewBox="0 0 44 44">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} />
      {segments.map((s, i) => {
        const len = (s.count / total) * circ;
        const el = (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={s.color} strokeWidth={stroke}
            strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-offset} opacity="0.7"
            style={{ transition: 'all 0.4s ease-out' }} />
        );
        offset += len;
        return el;
      })}
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="800" fill="var(--color-heading)">{total}</text>
    </svg>
  );
}

export function MarketNewsCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const rawArticlesSource = data.articles ?? data.news ?? data.items ?? [];
  const rawArticles = (Array.isArray(rawArticlesSource) ? rawArticlesSource : []) as Array<Record<string, unknown>>;
  const articles: Article[] = rawArticles.map(a => ({
    title: (a.title ?? a.headline ?? '') as string,
    summary: (a.summary ?? a.description ?? a.snippet) as string | undefined,
    source_name: (a.source_name ?? a.source ?? a.publisher) as string | undefined,
    source_url: (a.source_url ?? a.url ?? a.link) as string | undefined,
    published_at: (a.published_at ?? a.date ?? a.publishedAt ?? a.timestamp) as string | undefined,
    sentiment: ((a.sentiment ?? 'neutral') as string),
    symbols: (a.symbols ?? a.tickers ?? (a.symbol ? [a.symbol] : undefined)) as string[] | undefined,
  }));
  const symbol = (data.symbol ?? data.ticker) as string | null;

  const actions = (
    <>
      <CardAction icon="psychology" label="Analyze impact" variant="primary" onClick={() => sendMessage('Analyze the impact of this news on the market')} />
      {symbol && <CardAction icon="candlestick_chart" label={`Chart ${symbol}`} onClick={() => sendMessage(`Show candlestick chart for ${symbol}`)} />}
    </>
  );

  if (articles.length === 0) {
    return (
      <CardShell icon="feed" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
        <p className="text-xs text-[var(--color-text-muted)]">No recent news articles available.</p>
      </CardShell>
    );
  }

  const counts = { positive: 0, neutral: 0, negative: 0 };
  for (const a of articles) {
    const s = a.sentiment as keyof typeof counts;
    if (s in counts) counts[s]++;
  }
  const total = articles.length;
  const featured = articles[0];
  const rest = articles.slice(1);

  return (
    <CardShell icon="feed" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {/* Sentiment Summary */}
      <div className="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
        <SentimentDonut counts={counts} total={total} />
        <div className="flex-1 grid grid-cols-3 gap-2">
          <div className="text-center">
            <p className="text-sm font-bold text-[var(--color-accent)]">{counts.positive}</p>
            <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Bullish</p>
          </div>
          <div className="text-center">
            <p className="text-sm font-bold text-[var(--color-text-muted)]">{counts.neutral}</p>
            <p className="text-[8px] text-[var(--color-text-muted)] uppercase font-bold">Neutral</p>
          </div>
          <div className="text-center">
            <p className="text-sm font-bold text-[var(--color-danger)]">{counts.negative}</p>
            <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Bearish</p>
          </div>
        </div>
      </div>

      {/* Featured Article */}
      {featured && (() => {
        const style = SENTIMENT_STYLE[featured.sentiment] ?? SENTIMENT_STYLE.neutral;
        return (
          <div className="mb-3 rounded-lg p-4 border-l-3 border border-[var(--color-border)]" style={{ borderLeftColor: style.color }}>
            <div className="flex items-start gap-2">
              <span className="material-symbols-outlined text-base mt-0.5" style={{ color: style.color }}>{style.icon}</span>
              <div className="flex-1 min-w-0">
                {featured.source_url ? (
                  <a href={featured.source_url} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-[var(--color-heading)] font-bold leading-relaxed hover:text-[var(--color-primary)] transition-colors inline-flex items-center gap-1 group">
                    {featured.title}
                    <span className="material-symbols-outlined text-[10px] text-[var(--color-text-faint)] group-hover:text-[var(--color-primary)] transition-colors shrink-0" style={{ fontSize: 10 }}>open_in_new</span>
                  </a>
                ) : (
                  <p className="text-xs text-[var(--color-heading)] font-bold leading-relaxed">{featured.title}</p>
                )}
                {featured.summary && <p className="text-[11px] text-[var(--color-text-muted)] mt-1.5 leading-relaxed line-clamp-3">{featured.summary}</p>}
                <div className="flex items-center gap-2 mt-2">
                  {featured.source_name && (
                    <span className="text-[9px] bg-[var(--color-surface-inset)] text-[var(--color-text-faint)] px-1.5 py-0.5 rounded font-medium">{featured.source_name}</span>
                  )}
                  {featured.published_at && (
                    <span className="text-[9px] text-[var(--color-text-faint)]">{timeAgo(featured.published_at)}</span>
                  )}
                  {featured.symbols?.map((s, i) => (
                    <span key={i} className="text-[9px] font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-1.5 py-0.5 rounded">{s}</span>
                  ))}
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded ml-auto" style={{
                    color: style.color,
                    backgroundColor: `color-mix(in srgb, ${style.bg} 12%, transparent)`,
                  }}>{style.label}</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Rest of articles — compact timeline */}
      {rest.length > 0 && (
        <div className="space-y-0 relative">
          {/* Timeline line */}
          <div className="absolute left-[7px] top-2 bottom-2 w-px bg-[var(--color-border)]" />
          {rest.map((a, i) => {
            const style = SENTIMENT_STYLE[a.sentiment] ?? SENTIMENT_STYLE.neutral;
            return (
              <div key={i} className="flex items-start gap-3 py-2 relative">
                {/* Timeline dot */}
                <div className="w-[15px] h-[15px] rounded-full border-2 shrink-0 z-10 mt-0.5" style={{
                  borderColor: style.color,
                  backgroundColor: 'var(--color-surface)',
                }}>
                  <div className="w-[7px] h-[7px] rounded-full m-[2px]" style={{ backgroundColor: style.color, opacity: 0.7 }} />
                </div>
                <div className="flex-1 min-w-0">
                  {a.source_url ? (
                    <a href={a.source_url} target="_blank" rel="noopener noreferrer"
                      className="text-[11px] text-[var(--color-heading)] font-medium leading-relaxed hover:text-[var(--color-primary)] transition-colors inline-flex items-center gap-1 group">
                      {a.title}
                      <span className="material-symbols-outlined text-[var(--color-text-faint)] group-hover:text-[var(--color-primary)] transition-colors shrink-0" style={{ fontSize: 9 }}>open_in_new</span>
                    </a>
                  ) : (
                    <p className="text-[11px] text-[var(--color-heading)] font-medium leading-relaxed">{a.title}</p>
                  )}
                  <div className="flex items-center gap-2 mt-1">
                    {a.source_name && <span className="text-[9px] text-[var(--color-text-faint)]">{a.source_name}</span>}
                    {a.published_at && <span className="text-[9px] text-[var(--color-text-faint)]">{timeAgo(a.published_at)}</span>}
                    {a.symbols?.map((s, j) => (
                      <span key={j} className="text-[8px] font-bold text-[var(--color-primary)]">{s}</span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </CardShell>
  );
}

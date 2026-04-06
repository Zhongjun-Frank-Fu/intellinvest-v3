import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface Suggestion {
  area: string;
  current: string;
  recommended: string;
  impact?: string;
  impact_score?: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const IMPACT_COLORS: Record<string, string> = {
  high: 'var(--color-accent)',
  medium: 'var(--color-primary)',
  low: 'var(--color-text-muted)',
};

/** Score gauge — semicircular arc with color gradient */
function ScoreGauge({ score }: { score: number }) {
  const r = 40, cx = 48, cy = 44, strokeW = 8;
  const circ = Math.PI * r;
  const fill = (score / 100) * circ;
  const color = score >= 80 ? 'var(--color-accent)' : score >= 60 ? 'var(--color-primary)' : score >= 40 ? 'var(--color-warning)' : 'var(--color-danger)';
  const label = score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Needs Work';

  return (
    <div className="flex flex-col items-center mb-4">
      <svg width="96" height="58" viewBox="0 0 96 58">
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="var(--color-surface-inset)" strokeWidth={strokeW} strokeLinecap="round" />
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke={color} strokeWidth={strokeW} strokeLinecap="round"
          strokeDasharray={`${fill} ${circ}`}
          style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
        <text x={cx} y={cy - 10} textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--color-heading)">{score}</text>
        <text x={cx} y={cy + 3} textAnchor="middle" fontSize="7" fontWeight="600" fill={color}>/ 100</text>
      </svg>
      <span className="text-[10px] font-bold -mt-0.5" style={{ color }}>{label}</span>
    </div>
  );
}

export function StrategyRefineCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const suggestions = Array.isArray(data.suggestions) ? data.suggestions as Suggestion[] : [];
  const overallScore = safeNum(data.overall_score);
  const summary = data.summary as string | undefined;
  const improvementPotential = safeNum(data.improvement_potential);
  const isFallback = data._fallback === true;
  const tickers = Array.isArray(data.tickers) ? data.tickers as string[] : [];
  const sectorFocus = Array.isArray(data.sector_focus) ? data.sector_focus as string[] : [];
  const adjustmentType = data.adjustment_type as string | undefined;
  const riskChange = data.risk_change as string | undefined;
  const currentRisk = data.current_risk_level as string | undefined;

  return (
    <CardShell icon="tune" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        {!isFallback && <CardAction icon="check_circle" label="Apply changes" variant="primary" onClick={() => sendMessage('Apply the recommended strategy refinements')} />}
        <CardAction icon="history" label="Backtest" onClick={() => sendMessage('Run a backtest on the refined strategy')} />
        {isFallback && <CardAction icon="refresh" label="Retry" variant="primary" onClick={() => sendMessage('Refine my strategy')} />}
      </>
    }>
      {/* Fallback / degraded notice */}
      {isFallback && (
        <div className="flex items-center gap-2 mb-4 bg-[var(--color-warning)]/8 rounded-lg px-3 py-2 border border-[var(--color-warning)]/15">
          <span className="material-symbols-outlined text-sm text-[var(--color-warning)]">info</span>
          <span className="text-[10px] text-[var(--color-text-muted)]">AI analysis unavailable — showing collected context. Tap Retry for full analysis.</span>
        </div>
      )}

      {/* Context chips — from CFC enrichment (tickers, sectors, risk, adjustment type) */}
      {(tickers.length > 0 || sectorFocus.length > 0 || adjustmentType || currentRisk) && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {adjustmentType && (
            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/15">
              {adjustmentType}
            </span>
          )}
          {currentRisk && (
            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-[var(--color-text-muted)]/10 text-[var(--color-text-muted)] border border-[var(--color-border)]">
              Risk: {currentRisk}
            </span>
          )}
          {riskChange && (
            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)] border border-[var(--color-accent)]/15">
              {riskChange}
            </span>
          )}
          {tickers.map(t => (
            <span key={t} className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-heading)] border border-[var(--color-border)]/30">
              {t}
            </span>
          ))}
          {sectorFocus.map(s => (
            <span key={s} className="text-[9px] font-medium px-2 py-0.5 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-text-muted)] border border-[var(--color-border)]/30">
              {s}
            </span>
          ))}
        </div>
      )}

      {/* Score Gauge */}
      {overallScore != null && <ScoreGauge score={overallScore} />}

      {/* Improvement potential */}
      {improvementPotential != null && (
        <div className="flex items-center gap-2 mb-4 bg-[var(--color-accent)]/8 rounded-lg px-3 py-2 border border-[var(--color-accent)]/15">
          <span className="material-symbols-outlined text-sm text-[var(--color-accent)]">auto_fix_high</span>
          <span className="text-[10px] text-[var(--color-text-muted)]">Potential improvement:</span>
          <span className="text-xs font-bold text-[var(--color-accent)] ml-auto tabular-nums">+{improvementPotential.toFixed(1)}%</span>
        </div>
      )}

      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">{summary}</p>}

      {/* Suggestion Cards */}
      {suggestions.length > 0 && (
        <div className="space-y-3">
          {suggestions.map((s, i) => {
            const impactKey = (s.impact ?? 'medium').toLowerCase();
            const impactColor = IMPACT_COLORS[impactKey] ?? IMPACT_COLORS.medium;
            const impactWidth = s.impact_score ?? (impactKey === 'high' ? 85 : impactKey === 'medium' ? 55 : 25);

            return (
              <div key={i} className="bg-[var(--color-surface-inset)] rounded-lg p-3.5 border border-[var(--color-border)]/30">
                {/* Area header + impact badge */}
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-bold text-[var(--color-heading)]">{s.area}</p>
                  {s.impact && (
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded" style={{
                      color: impactColor,
                      backgroundColor: `color-mix(in srgb, ${impactColor} 12%, transparent)`,
                    }}>{s.impact} impact</span>
                  )}
                </div>

                {/* Current → Recommended comparison */}
                <div className="flex items-stretch gap-2">
                  <div className="flex-1 rounded-lg px-3 py-2 border border-[var(--color-danger)]/20 bg-[var(--color-danger)]/5">
                    <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold mb-1">Current</p>
                    <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">{s.current}</p>
                  </div>
                  <div className="flex items-center shrink-0">
                    <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">arrow_forward</span>
                  </div>
                  <div className="flex-1 rounded-lg px-3 py-2 border border-[var(--color-accent)]/20 bg-[var(--color-accent)]/5">
                    <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold mb-1">Recommended</p>
                    <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">{s.recommended}</p>
                  </div>
                </div>

                {/* Impact bar */}
                <div className="flex items-center gap-2 mt-2.5">
                  <span className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold w-12">Impact</span>
                  <div className="flex-1 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300" style={{
                      width: `${impactWidth}%`,
                      backgroundColor: impactColor,
                      opacity: 0.6,
                    }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Empty state for fallback with no suggestions */}
      {suggestions.length === 0 && !summary && (
        <div className="text-center py-6">
          <span className="material-symbols-outlined text-3xl text-[var(--color-text-faint)] mb-2">auto_fix_high</span>
          <p className="text-xs text-[var(--color-text-muted)]">
            {isFallback ? 'Tap Retry to generate refinement suggestions' : 'No suggestions available'}
          </p>
        </div>
      )}
    </CardShell>
  );
}

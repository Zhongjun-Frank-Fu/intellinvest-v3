import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface StressScenario {
  scenario: string;
  impact_pct: number;
  probability?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

/** Semi-circular risk gauge */
function RiskGauge({ score }: { score: number }) {
  const r = 60, cx = 70, cy = 65, stroke = 10;
  const circ = Math.PI * r; // half circle
  const fill = (score / 100) * circ;
  const color = score < 33 ? 'var(--color-accent)' : score < 66 ? 'var(--color-warning)' : 'var(--color-danger)';
  const label = score < 33 ? 'Low Risk' : score < 66 ? 'Moderate' : 'High Risk';

  return (
    <div className="flex flex-col items-center">
      <svg width="140" height="80" viewBox="0 0 140 80">
        {/* Background arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} strokeLinecap="round"
        />
        {/* Filled arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${fill} ${circ}`}
          style={{ transition: 'stroke-dasharray 0.6s ease-out' }}
        />
        {/* Score text */}
        <text x={cx} y={cy - 12} textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--color-heading)">
          {score}
        </text>
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize="9" fontWeight="600" fill={color}>
          {label}
        </text>
      </svg>
    </div>
  );
}

/** Horizontal metric with colored bar */
function MetricBar({ label, value, suffix, color, max }: { label: string; value: number; suffix: string; color: string; max: number }) {
  const pct = Math.min(Math.abs(value) / max * 100, 100);
  return (
    <div className="flex items-center gap-3">
      <span className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold w-16 shrink-0">{label}</span>
      <div className="flex-1 h-2 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: color, opacity: 0.75 }} />
      </div>
      <span className="text-xs font-bold tabular-nums w-14 text-right" style={{ color }}>{value.toFixed(2)}{suffix}</span>
    </div>
  );
}

export function RiskCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const var95 = safeNum(data.var_95);
  const cvar95 = safeNum(data.cvar_95);
  const beta = safeNum(data.beta);
  const volatility = safeNum(data.volatility);
  const sharpe = safeNum(data.sharpe ?? data.sharpe_ratio);
  const sortino = safeNum(data.sortino ?? data.sortino_ratio);
  const maxDrawdown = safeNum(data.max_drawdown ?? data.maxDrawdown);
  const rawScenarios = Array.isArray(data.stress_scenarios) ? data.stress_scenarios as Array<Record<string, unknown>> : [];
  const stressScenarios: StressScenario[] = rawScenarios
    .map(s => ({ scenario: String(s.scenario ?? ''), impact_pct: safeNum(s.impact_pct), probability: s.probability as string | undefined }))
    .filter((s): s is StressScenario & { impact_pct: number } => s.impact_pct != null);
  const riskScore = safeNum(data.risk_score);
  const summary = data.summary as string | undefined;
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  // Price info for header
  const ticker = data.ticker as string | undefined;
  const price = safeNum(data.price);
  const changePct = safeNum(data.change_pct);

  const priceHeader = ticker && price != null ? (
    <div className="text-right">
      <p className="text-lg font-bold text-[var(--color-heading)] tabular-nums">${price.toFixed(2)}</p>
      {changePct != null && (
        <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
          <span className="material-symbols-outlined" style={{ fontSize: 14 }}>{changePct >= 0 ? 'arrow_drop_up' : 'arrow_drop_down'}</span>
          {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%
        </div>
      )}
    </div>
  ) : undefined;

  return (
    <CardShell icon="shield" title={title} subtitle={subtitle} accentColor="danger" headerRight={priceHeader} actions={
      <>
        <CardAction icon="shield" label="Reduce risk" variant="primary" onClick={() => sendMessage('How can I reduce my portfolio risk?')} />
        <CardAction icon="science" label="Stress test" onClick={() => sendMessage('Run a stress test on my portfolio')} />
        <CardAction icon="security" label="Hedge options" onClick={() => sendMessage('Suggest hedging options for my portfolio')} />
      </>
    }>
      {/* Risk Score Gauge */}
      {riskScore != null && <RiskGauge score={riskScore} />}

      {/* Core Risk Metrics — 2x3 grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-5 mt-1">
        {var95 != null && (
          <div className="bg-[var(--color-danger)]/8 rounded-lg p-3 text-center border border-[var(--color-danger)]/15">
            <p className="text-[9px] text-[var(--color-danger)] uppercase font-bold">VaR (95%)</p>
            <p className="text-sm font-bold text-[var(--color-danger)] mt-0.5 tabular-nums">{var95.toFixed(2)}%</p>
            <p className="text-[8px] text-[var(--color-text-faint)] mt-0.5">Daily max loss</p>
          </div>
        )}
        {cvar95 != null && (
          <div className="bg-[var(--color-danger)]/8 rounded-lg p-3 text-center border border-[var(--color-danger)]/15">
            <p className="text-[9px] text-[var(--color-danger)] uppercase font-bold">CVaR (95%)</p>
            <p className="text-sm font-bold text-[var(--color-danger)] mt-0.5 tabular-nums">{cvar95.toFixed(2)}%</p>
            <p className="text-[8px] text-[var(--color-text-faint)] mt-0.5">Expected tail loss</p>
          </div>
        )}
        {volatility != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]/50">
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Volatility</p>
            <p className="text-sm font-bold text-[var(--color-heading)] mt-0.5 tabular-nums">{volatility.toFixed(1)}%</p>
            <p className="text-[8px] text-[var(--color-text-faint)] mt-0.5">Annualized</p>
          </div>
        )}
        {beta != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]/50">
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Beta</p>
            <p className="text-sm font-bold text-[var(--color-heading)] mt-0.5 tabular-nums">{beta.toFixed(2)}</p>
            <p className="text-[8px] text-[var(--color-text-faint)] mt-0.5">vs S&P 500</p>
          </div>
        )}
        {sharpe != null && (
          <div className={`rounded-lg p-3 text-center border ${sharpe >= 1 ? 'bg-[var(--color-accent)]/8 border-[var(--color-accent)]/15' : 'bg-[var(--color-surface-inset)] border-[var(--color-border)]/50'}`}>
            <p className={`text-[9px] uppercase font-bold ${sharpe >= 1 ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-faint)]'}`}>Sharpe</p>
            <p className={`text-sm font-bold mt-0.5 tabular-nums ${sharpe >= 1 ? 'text-[var(--color-accent)]' : 'text-[var(--color-heading)]'}`}>{sharpe.toFixed(2)}</p>
            <p className="text-[8px] text-[var(--color-text-faint)] mt-0.5">Risk-adj. return</p>
          </div>
        )}
        {sortino != null && (
          <div className={`rounded-lg p-3 text-center border ${sortino >= 1.5 ? 'bg-[var(--color-accent)]/8 border-[var(--color-accent)]/15' : 'bg-[var(--color-surface-inset)] border-[var(--color-border)]/50'}`}>
            <p className={`text-[9px] uppercase font-bold ${sortino >= 1.5 ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-faint)]'}`}>Sortino</p>
            <p className={`text-sm font-bold mt-0.5 tabular-nums ${sortino >= 1.5 ? 'text-[var(--color-accent)]' : 'text-[var(--color-heading)]'}`}>{sortino.toFixed(2)}</p>
            <p className="text-[8px] text-[var(--color-text-faint)] mt-0.5">Downside risk</p>
          </div>
        )}
        {maxDrawdown != null && (
          <div className="bg-[var(--color-danger)]/8 rounded-lg p-3 text-center border border-[var(--color-danger)]/15">
            <p className="text-[9px] text-[var(--color-danger)] uppercase font-bold">Max Drawdown</p>
            <p className="text-sm font-bold text-[var(--color-danger)] mt-0.5 tabular-nums">{maxDrawdown.toFixed(2)}%</p>
            <p className="text-[8px] text-[var(--color-text-faint)] mt-0.5">Peak to trough</p>
          </div>
        )}
      </div>

      {/* Risk Bars — visual summary */}
      {(volatility != null || beta != null) && (
        <div className="space-y-2 mb-5">
          {volatility != null && <MetricBar label="Vol" value={volatility} suffix="%" color={volatility > 30 ? 'var(--color-danger)' : volatility > 20 ? 'var(--color-warning)' : 'var(--color-accent)'} max={60} />}
          {beta != null && <MetricBar label="Beta" value={beta} suffix="" color={beta > 1.3 ? 'var(--color-danger)' : beta > 0.8 ? 'var(--color-warning)' : 'var(--color-accent)'} max={2} />}
          {sharpe != null && <MetricBar label="Sharpe" value={sharpe} suffix="" color={sharpe >= 1 ? 'var(--color-accent)' : sharpe >= 0.5 ? 'var(--color-warning)' : 'var(--color-danger)'} max={3} />}
        </div>
      )}

      {/* Stress Scenarios */}
      {stressScenarios.length > 0 && (
        <div>
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Stress Scenarios</p>
          <div className="space-y-1.5">
            {stressScenarios.map((s) => {
              const isExpanded = expandedRow === s.scenario;
              const impactColor = Math.abs(s.impact_pct) > 15 ? 'var(--color-danger)' : Math.abs(s.impact_pct) > 8 ? 'var(--color-warning)' : 'var(--color-text-muted)';
              return (
                <React.Fragment key={s.scenario}>
                  <div
                    className="card-row flex items-center justify-between bg-[var(--color-surface-inset)] rounded-lg px-3 py-2.5 border border-[var(--color-border)]/50 hover:border-[var(--color-border)] transition-colors cursor-pointer"
                    onClick={() => setExpandedRow(isExpanded ? null : s.scenario)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setExpandedRow(isExpanded ? null : s.scenario)}
                  >
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-xs" style={{ color: impactColor }}>warning</span>
                      <div>
                        <p className="text-xs text-[var(--color-heading)] font-medium">{s.scenario}</p>
                        {s.probability && <p className="text-[9px] text-[var(--color-text-faint)]">{s.probability} probability</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(Math.abs(s.impact_pct) * 3, 100)}%`, backgroundColor: impactColor, opacity: 0.6 }} />
                      </div>
                      <span className="text-sm font-bold tabular-nums" style={{ color: impactColor }}>{s.impact_pct.toFixed(1)}%</span>
                    </div>
                  </div>
                  {isExpanded && (
                    <div className="ml-6 mt-1 px-3 py-2 text-[11px] text-[var(--color-text-muted)] bg-[var(--color-surface-inset)]/50 rounded-lg border-l-2 border-[var(--color-danger)]/30">
                      <p>Estimated portfolio impact: <strong className="text-[var(--color-danger)]">{s.impact_pct.toFixed(2)}%</strong> drawdown{s.probability ? ` with ${s.probability} probability` : ''}</p>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {summary && (
        <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>
      )}
    </CardShell>
  );
}

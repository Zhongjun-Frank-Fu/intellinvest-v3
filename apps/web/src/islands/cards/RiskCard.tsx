import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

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

export function RiskCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const var95 = data.var_95 as number | undefined;
  const cvar95 = data.cvar_95 as number | undefined;
  const beta = data.beta as number | undefined;
  const volatility = data.volatility as number | undefined;
  const stressScenarios = (data.stress_scenarios ?? []) as StressScenario[];
  const riskScore = data.risk_score as number | undefined;
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  return (
    <CardShell icon="shield" title={title} subtitle={subtitle} accentColor="danger" actions={
      <>
        <CardAction icon="shield" label="Reduce risk" variant="primary" onClick={() => sendMessage('How can I reduce my portfolio risk?')} />
        <CardAction icon="science" label="Stress test" onClick={() => sendMessage('Run a stress test on my portfolio')} />
        <CardAction icon="security" label="Hedge options" onClick={() => sendMessage('Suggest hedging options for my portfolio')} />
      </>
    }>
      {/* Risk Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {var95 != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">VaR (95%)</p>
            <p className="text-sm font-bold text-[var(--color-danger)] mt-1">{var95.toFixed(1)}%</p>
          </div>
        )}
        {cvar95 != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">CVaR (95%)</p>
            <p className="text-sm font-bold text-[var(--color-danger)] mt-1">{cvar95.toFixed(1)}%</p>
          </div>
        )}
        {beta != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Beta</p>
            <p className="text-sm font-bold text-[var(--color-heading)] mt-1">{beta.toFixed(2)}</p>
          </div>
        )}
        {volatility != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Volatility</p>
            <p className="text-sm font-bold text-[var(--color-heading)] mt-1">{volatility.toFixed(1)}%</p>
          </div>
        )}
      </div>

      {/* Risk Score Gauge */}
      {riskScore != null && (
        <div className="mb-5">
          <div className="flex items-center justify-between mb-1">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Risk Score</p>
            <p className="text-xs font-bold text-[var(--color-heading)]">{riskScore}/100</p>
          </div>
          <div className="card-gauge h-2 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-600"
              style={{
                width: `${riskScore}%`,
                background: riskScore < 33 ? 'var(--color-accent)' : riskScore < 66 ? 'var(--color-warning)' : 'var(--color-danger)',
              }}
            />
          </div>
        </div>
      )}

      {/* Stress Scenarios */}
      {stressScenarios.length > 0 && (
        <div>
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-3">Stress Scenarios</p>
          <div className="space-y-2">
            {stressScenarios.map((s) => (
              <React.Fragment key={s.scenario}>
                <div
                  className="card-row flex items-center justify-between bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]"
                  onClick={() => setExpandedRow(expandedRow === s.scenario ? null : s.scenario)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setExpandedRow(expandedRow === s.scenario ? null : s.scenario)}
                >
                  <div>
                    <p className="text-xs text-[var(--color-heading)] font-medium">{s.scenario}</p>
                    {s.probability && <p className="text-[10px] text-[var(--color-text-faint)]">Probability: {s.probability}</p>}
                  </div>
                  <span className="text-sm font-bold text-[var(--color-danger)]">{s.impact_pct.toFixed(1)}%</span>
                </div>
                {expandedRow === s.scenario && (
                  <div className="card-row-detail ml-5 mt-1 px-3 py-2 text-[11px] text-[var(--color-text-muted)] bg-[var(--color-surface-inset)] rounded-lg border border-[var(--color-border)]">
                    <p>Impact: {s.impact_pct.toFixed(2)}% portfolio drawdown{s.probability ? ` — ${s.probability} probability` : ''}</p>
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </CardShell>
  );
}

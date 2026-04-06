import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const TREND_CONFIG: Record<string, { icon: string; color: string; bg: string }> = {
  bullish: { icon: 'trending_up', color: 'var(--color-accent)', bg: 'bg-[var(--color-accent)]/10' },
  bearish: { icon: 'trending_down', color: 'var(--color-danger)', bg: 'bg-[var(--color-danger)]/10' },
  neutral: { icon: 'trending_flat', color: 'var(--color-warning)', bg: 'bg-[var(--color-warning)]/10' },
};

const VOL_CONFIG: Record<string, { icon: string; color: string }> = {
  low: { icon: 'water', color: 'var(--color-accent)' },
  normal: { icon: 'waves', color: 'var(--color-text-muted)' },
  high: { icon: 'tsunami', color: 'var(--color-warning)' },
  extreme: { icon: 'thunderstorm', color: 'var(--color-danger)' },
};

const SENT_CONFIG: Record<string, { icon: string; color: string }> = {
  greed: { icon: 'sentiment_very_satisfied', color: 'var(--color-accent)' },
  'extreme greed': { icon: 'mood', color: 'var(--color-accent)' },
  fear: { icon: 'sentiment_very_dissatisfied', color: 'var(--color-danger)' },
  'extreme fear': { icon: 'mood_bad', color: 'var(--color-danger)' },
  neutral: { icon: 'sentiment_neutral', color: 'var(--color-warning)' },
};

/** Semi-circular Fear & Greed gauge */
function FearGreedGauge({ value }: { value: number }) {
  const r = 55, cx = 65, cy = 60, stroke = 10;
  const circ = Math.PI * r;
  const fill = (value / 100) * circ;
  const label = value <= 20 ? 'Extreme Fear' : value <= 40 ? 'Fear' : value <= 60 ? 'Neutral' : value <= 80 ? 'Greed' : 'Extreme Greed';

  // Gradient color based on value
  const color = value <= 25 ? 'var(--color-danger)' : value <= 45 ? '#f59e0b' : value <= 55 ? 'var(--color-warning)' : value <= 75 ? '#84cc16' : 'var(--color-accent)';

  // Needle angle: 0=left (fear), 180=right (greed)
  const angle = (value / 100) * 180 - 180;
  const needleLen = r - 8;
  const rad = (angle * Math.PI) / 180;
  const nx = cx + needleLen * Math.cos(rad);
  const ny = cy + needleLen * Math.sin(rad);

  return (
    <div className="flex flex-col items-center mb-4">
      <svg width="130" height="75" viewBox="0 0 130 75">
        {/* Background arc */}
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} strokeLinecap="round" />
        {/* Gradient segments */}
        <defs>
          <linearGradient id="fgGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--color-danger)" />
            <stop offset="30%" stopColor="#f59e0b" />
            <stop offset="50%" stopColor="var(--color-warning)" />
            <stop offset="70%" stopColor="#84cc16" />
            <stop offset="100%" stopColor="var(--color-accent)" />
          </linearGradient>
        </defs>
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="url(#fgGrad)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${fill} ${circ}`}
          style={{ transition: 'stroke-dasharray 0.8s ease-out' }} />
        {/* Needle */}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth="2" strokeLinecap="round" />
        <circle cx={cx} cy={cy} r="3" fill={color} />
        {/* Score */}
        <text x={cx} y={cy - 18} textAnchor="middle" fontSize="20" fontWeight="800" fill="var(--color-heading)">
          {value}
        </text>
      </svg>
      <div className="flex justify-between w-full px-2 -mt-1">
        <span className="text-[8px] text-[var(--color-danger)] font-bold">Fear</span>
        <span className="text-[9px] font-bold" style={{ color }}>{label}</span>
        <span className="text-[8px] text-[var(--color-accent)] font-bold">Greed</span>
      </div>
    </div>
  );
}

export function MarketAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const trendBias = data.trend_bias as string | undefined;
  const volatilityRegime = data.volatility_regime as string | undefined;
  const sentimentRegime = data.sentiment_regime as string | undefined;
  const keyDrivers = Array.isArray(data.key_drivers) ? data.key_drivers as string[] : [];
  const fearGreedIndex = safeNum(data.fear_greed_index);
  const summary = data.summary as string | undefined;
  const [expandedDriver, setExpandedDriver] = useState<number | null>(null);

  const trend = trendBias ? TREND_CONFIG[trendBias.toLowerCase()] ?? TREND_CONFIG.neutral : null;
  const vol = volatilityRegime ? VOL_CONFIG[volatilityRegime.toLowerCase()] ?? VOL_CONFIG.normal : null;
  const sent = sentimentRegime ? SENT_CONFIG[sentimentRegime.toLowerCase()] ?? SENT_CONFIG.neutral : null;

  return (
    <CardShell icon="analytics" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        <CardAction icon="psychology" label="Create strategy" variant="primary" onClick={() => sendMessage('Create a strategy based on current market conditions')} />
        <CardAction icon="grid_view" label="Sector breakdown" onClick={() => sendMessage('Show me a detailed sector analysis')} />
        <CardAction icon="newspaper" label="Latest news" onClick={() => sendMessage('Show me the latest market news and impact')} />
      </>
    }>
      {/* Fear & Greed Gauge */}
      {fearGreedIndex != null && <FearGreedGauge value={fearGreedIndex} />}

      {/* Market Regime Cards */}
      <div className="grid grid-cols-3 gap-2 mb-5">
        {trend && trendBias && (
          <div className={`${trend.bg} rounded-lg p-3 text-center border border-current/10`}>
            <span className="material-symbols-outlined text-lg" style={{ color: trend.color }}>{trend.icon}</span>
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mt-1">Trend</p>
            <p className="text-xs font-bold capitalize" style={{ color: trend.color }}>{trendBias}</p>
          </div>
        )}
        {vol && volatilityRegime && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]/50">
            <span className="material-symbols-outlined text-lg" style={{ color: vol.color }}>{vol.icon}</span>
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mt-1">Volatility</p>
            <p className="text-xs font-bold text-[var(--color-heading)] capitalize">{volatilityRegime}</p>
          </div>
        )}
        {sent && sentimentRegime && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]/50">
            <span className="material-symbols-outlined text-lg" style={{ color: sent.color }}>{sent.icon}</span>
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mt-1">Sentiment</p>
            <p className="text-xs font-bold capitalize" style={{ color: sent.color }}>{sentimentRegime}</p>
          </div>
        )}
      </div>

      {/* Key Drivers */}
      {keyDrivers.length > 0 && (
        <div className="mb-4">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Key Drivers</p>
          <div className="space-y-1">
            {keyDrivers.map((d, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-lg px-3 py-2 bg-[var(--color-surface-inset)]/50 border border-[var(--color-border)]/30 hover:border-[var(--color-border)]/60 transition-colors cursor-pointer"
                onClick={() => setExpandedDriver(expandedDriver === i ? null : i)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setExpandedDriver(expandedDriver === i ? null : i)}
              >
                <span className="material-symbols-outlined text-xs text-[var(--color-primary)] mt-0.5 shrink-0">
                  {expandedDriver === i ? 'radio_button_checked' : 'radio_button_unchecked'}
                </span>
                <span className="text-xs text-[var(--color-text-muted)] leading-relaxed">{d}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {summary && <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">{summary}</p>}
    </CardShell>
  );
}

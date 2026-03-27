/**
 * Portfolio Dashboard — Pure Utility Functions
 * All calculations for the Portfolio Summary Dashboard.
 * No side effects, no DOM, no React — pure functions + data.
 */

// ─── Types ──────────────────────────────────────────────────

export interface SectorInfo {
  sector: string;
  style: string;
}

export interface SectorWeight {
  sector: string;
  weight: number;
  value: number;
  color: string;
}

export interface AlignmentScore {
  overall: number;
  allocationFit: number;
  riskMatch: number;
  sectorDrift: number;
}

export interface RiskMetrics {
  hhi: number;            // 0–1 range (0.25+ = high concentration)
  hhiLabel: string;       // "Well Diversified" | "Moderate" | "High Concentration"
  hhiColor: string;       // CSS variable name
  maxDrawdown: number;    // e.g. -0.082 for -8.2%
  styleDrift: number;     // 0–100
}

export interface ChartPoint {
  date: string;           // ISO date
  value: number;
}

export interface PerformanceData {
  portfolio: ChartPoint[];
  benchmark: ChartPoint[];
}

export interface AISummaryData {
  headline: string;
  observations: { text: string; sentiment: 'positive' | 'neutral' | 'warning' }[];
  recommendations: { text: string; confidence: number; priority: 'high' | 'medium' | 'low' }[];
  nextActions: string[];
  generatedAt: string;
}

export type TimeRange = '1W' | '1M' | '3M' | 'YTD';

// ─── Sector Mapping ─────────────────────────────────────────

const SECTOR_MAP: Record<string, SectorInfo> = {
  AAPL:  { sector: 'Technology',        style: 'Large Growth' },
  NVDA:  { sector: 'Technology',        style: 'Large Growth' },
  MSFT:  { sector: 'Technology',        style: 'Large Growth' },
  GOOGL: { sector: 'Technology',        style: 'Large Growth' },
  AMZN:  { sector: 'Consumer Cyclical', style: 'Large Growth' },
  TSLA:  { sector: 'Consumer Cyclical', style: 'Large Growth' },
  META:  { sector: 'Technology',        style: 'Large Growth' },
  JPM:   { sector: 'Financial',         style: 'Large Value' },
  BRK:   { sector: 'Financial',         style: 'Large Value' },
  JNJ:   { sector: 'Healthcare',        style: 'Large Value' },
  UNH:   { sector: 'Healthcare',        style: 'Large Growth' },
  BTC:   { sector: 'Crypto',            style: 'Alternative' },
  ETH:   { sector: 'Crypto',            style: 'Alternative' },
  BND:   { sector: 'Fixed Income',      style: 'Bond' },
  AGG:   { sector: 'Fixed Income',      style: 'Bond' },
  TLT:   { sector: 'Fixed Income',      style: 'Bond' },
  VWO:   { sector: 'Emerging Markets',  style: 'International' },
  EEM:   { sector: 'Emerging Markets',  style: 'International' },
  VEA:   { sector: 'International',     style: 'International' },
  SPY:   { sector: 'Broad Market',      style: 'Blend' },
  QQQ:   { sector: 'Technology',        style: 'Large Growth' },
  XLF:   { sector: 'Financial',         style: 'Sector' },
  XLE:   { sector: 'Energy',            style: 'Sector' },
  XLK:   { sector: 'Technology',        style: 'Sector' },
};

const SECTOR_COLORS: Record<string, string> = {
  'Technology':        'var(--color-primary)',
  'Financial':         'var(--color-accent)',
  'Healthcare':        'var(--color-warning)',
  'Consumer Cyclical': '#ec4899',
  'Crypto':            'var(--color-purple)',
  'Fixed Income':      'var(--color-secondary)',
  'Emerging Markets':  '#f97316',
  'International':     '#06b6d4',
  'Energy':            'var(--color-danger)',
  'Broad Market':      'var(--color-text-muted)',
  'Other':             'var(--color-border-muted)',
};

export function getSectorInfo(symbol: string): SectorInfo {
  return SECTOR_MAP[symbol.toUpperCase()] ?? { sector: 'Other', style: 'Unknown' };
}

// ─── Sector Weights ─────────────────────────────────────────

export interface NPos {
  symbol: string;
  assetType: string;
  quantity: string;
  costBasis: string;
  currentPrice: string | null;
  marketValue: string | null;
}

export function computeSectorWeights(positions: NPos[], totalValue: number): SectorWeight[] {
  const sectorTotals: Record<string, number> = {};

  for (const p of positions) {
    if (p.assetType === 'cash') continue;
    const val = Number(p.marketValue ?? 0) || (Number(p.quantity) * Number(p.currentPrice ?? 0));
    if (val <= 0) continue;
    const { sector } = getSectorInfo(p.symbol);
    sectorTotals[sector] = (sectorTotals[sector] ?? 0) + val;
  }

  return Object.entries(sectorTotals)
    .map(([sector, value]) => ({
      sector,
      value,
      weight: totalValue > 0 ? (value / totalValue) * 100 : 0,
      color: SECTOR_COLORS[sector] ?? SECTOR_COLORS['Other'],
    }))
    .sort((a, b) => b.weight - a.weight);
}

// ─── HHI Concentration Score ────────────────────────────────

export function computeRiskMetrics(positions: NPos[], totalValue: number, portfolioId: string): RiskMetrics {
  // HHI = Σ(weight_i²) for non-cash positions
  const nonCash = positions.filter(p => p.assetType !== 'cash');
  let hhi = 0;
  for (const p of nonCash) {
    const val = Number(p.marketValue ?? 0) || (Number(p.quantity) * Number(p.currentPrice ?? 0));
    const weight = totalValue > 0 ? val / totalValue : 0;
    hhi += weight * weight;
  }

  const hhiLabel = hhi > 0.25 ? 'High Concentration' : hhi > 0.15 ? 'Moderate' : 'Well Diversified';
  const hhiColor = hhi > 0.25 ? 'var(--color-danger)' : hhi > 0.15 ? 'var(--color-warning)' : 'var(--color-accent)';

  // Deterministic mock values from portfolio seed
  const seed = hashSeed(portfolioId);
  const maxDrawdown = -(0.03 + (seed % 15) / 100); // -3% to -18%
  const styleDrift = 5 + (seed % 20);               // 5 to 25

  return { hhi, hhiLabel, hhiColor, maxDrawdown, styleDrift };
}

// ─── Strategy Alignment ─────────────────────────────────────

export function computeAlignmentScore(portfolioId: string, positions: NPos[], hasStrategy: boolean): AlignmentScore | null {
  if (!hasStrategy) return null;

  const seed = hashSeed(portfolioId);
  // Generate stable sub-scores that look realistic
  const allocationFit = 60 + (seed % 35);             // 60–94
  const riskMatch = 55 + ((seed * 7) % 40);            // 55–94
  const sectorDrift = 50 + ((seed * 13) % 45);         // 50–94
  const overall = Math.round((allocationFit * 0.4 + riskMatch * 0.35 + sectorDrift * 0.25));

  return { overall, allocationFit, riskMatch, sectorDrift };
}

// ─── Performance Chart Data ─────────────────────────────────

const TIME_RANGE_DAYS: Record<TimeRange, number> = {
  '1W': 7,
  '1M': 30,
  '3M': 90,
  'YTD': Math.ceil((Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86400000),
};

export function generatePerformanceData(portfolioId: string, totalValue: number, timeRange: TimeRange): PerformanceData {
  const days = TIME_RANGE_DAYS[timeRange];
  const seed = hashSeed(portfolioId + timeRange);
  const now = new Date();

  const portfolio: ChartPoint[] = [];
  const benchmark: ChartPoint[] = [];

  // Start values (current total value, normalized benchmark at same scale)
  let pVal = totalValue * (1 - 0.02 * (days / 30)); // start slightly lower than current
  let bVal = pVal * 0.97; // benchmark starts a bit lower

  for (let i = 0; i < days; i++) {
    const date = new Date(now);
    date.setDate(date.getDate() - (days - 1 - i));
    const dateStr = date.toISOString().slice(0, 10);

    // Deterministic daily returns
    const pReturn = seededRandom(seed + i * 3) * 0.03 - 0.012;      // bias slightly positive
    const bReturn = seededRandom(seed + i * 3 + 1000) * 0.025 - 0.01;

    pVal *= (1 + pReturn);
    bVal *= (1 + bReturn);

    portfolio.push({ date: dateStr, value: Math.round(pVal * 100) / 100 });
    benchmark.push({ date: dateStr, value: Math.round(bVal * 100) / 100 });
  }

  // Snap the last portfolio point to actual total value
  if (portfolio.length > 0) {
    portfolio[portfolio.length - 1].value = totalValue;
  }

  return { portfolio, benchmark };
}

// ─── AI Summary ─────────────────────────────────────────────

export function generateAISummary(
  positions: NPos[],
  sectorWeights: SectorWeight[],
  riskMetrics: RiskMetrics,
  totalValue: number,
  strategyName: string | null,
): AISummaryData {
  const nonCash = positions.filter(p => p.assetType !== 'cash');
  const topSector = sectorWeights[0];
  const totalReturn = nonCash.reduce((s, p) => s + Number(p.unrealizedPnl ?? 0), 0);
  const returnPct = totalValue > 0 ? (totalReturn / totalValue * 100).toFixed(1) : '0.0';

  // Find largest single position
  let maxPos = nonCash[0];
  let maxWeight = 0;
  for (const p of nonCash) {
    const val = Number(p.marketValue ?? 0);
    const w = totalValue > 0 ? (val / totalValue) * 100 : 0;
    if (w > maxWeight) { maxWeight = w; maxPos = p; }
  }

  const observations: AISummaryData['observations'] = [];
  const recommendations: AISummaryData['recommendations'] = [];

  // Sector concentration
  if (topSector && topSector.weight > 35) {
    observations.push({
      text: `${topSector.sector} sector accounts for ${topSector.weight.toFixed(0)}% of your portfolio — above the recommended 35% threshold`,
      sentiment: 'warning',
    });
    recommendations.push({
      text: `Consider reducing ${topSector.sector} exposure by trimming positions or adding to other sectors`,
      confidence: 0.88,
      priority: 'high',
    });
  } else if (topSector) {
    observations.push({
      text: `Sector allocation is well-balanced — ${topSector.sector} is your largest at ${topSector.weight.toFixed(0)}%`,
      sentiment: 'positive',
    });
  }

  // Single position concentration
  if (maxPos && maxWeight > 20) {
    observations.push({
      text: `${maxPos.symbol} at ${maxWeight.toFixed(0)}% exceeds the 20% single-position threshold`,
      sentiment: 'warning',
    });
    recommendations.push({
      text: `Trim ${maxPos.symbol} position to bring it under 20% for better risk management`,
      confidence: 0.85,
      priority: 'high',
    });
  }

  // Overall return
  observations.push({
    text: `Overall unrealized P&L is ${Number(returnPct) >= 0 ? '+' : ''}${returnPct}% (${totalReturn >= 0 ? '+' : ''}$${Math.abs(totalReturn).toLocaleString()})`,
    sentiment: Number(returnPct) >= 0 ? 'positive' : 'warning',
  });

  // Diversification
  if (riskMetrics.hhi < 0.15) {
    observations.push({ text: 'Portfolio is well diversified with low concentration risk', sentiment: 'positive' });
  } else if (riskMetrics.hhi > 0.25) {
    observations.push({ text: 'High concentration risk detected — consider broadening holdings', sentiment: 'warning' });
  }

  // Strategy alignment
  if (!strategyName) {
    recommendations.push({
      text: 'Link a strategy to get AI-powered alignment analysis and rebalancing suggestions',
      confidence: 0.92,
      priority: 'medium',
    });
  }

  // Always add a diversification recommendation
  if (sectorWeights.length < 4) {
    recommendations.push({
      text: 'Add exposure to healthcare or fixed income sectors to improve diversification',
      confidence: 0.78,
      priority: 'low',
    });
  }

  const headline = strategyName
    ? `Your portfolio shows ${Number(returnPct) >= 0 ? 'solid growth' : 'some decline'} with ${riskMetrics.hhiLabel.toLowerCase()} concentration, aligned to "${strategyName}"`
    : `Portfolio has ${nonCash.length} positions worth $${totalValue.toLocaleString()} with ${riskMetrics.hhiLabel.toLowerCase()} concentration`;

  return {
    headline,
    observations,
    recommendations,
    nextActions: [
      'Review sector allocation and rebalance if needed',
      strategyName ? 'Check strategy alignment score for drift' : 'Link a strategy for AI optimization',
      'Set up automated alerts for concentration thresholds',
    ],
    generatedAt: new Date().toISOString(),
  };
}

// ─── Helpers ────────────────────────────────────────────────

function hashSeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function seededRandom(seed: number): number {
  // Simple LCG pseudo-random
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function formatUsd(n: number): string {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

export function formatPct(n: number): string {
  return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
}

// ═══════════════════════════════════════════════════════════════
// Quick Tasks System
// ═══════════════════════════════════════════════════════════════

export type QuickTaskPriority = 'high' | 'medium' | 'low';
export type QuickTaskAction = 'evaluate' | 'chat' | 'rebalance' | 'trim' | 'refresh' | 'review-alignment' | 'risk-check' | 'market-alert';

export interface QuickTask {
  id: string;
  title: string;
  description: string;
  triggerLabel: string;           // e.g. "Risk Alert", "Overweight Position"
  priority: QuickTaskPriority;
  action: QuickTaskAction;
  icon: string;                   // Material Symbols icon name
  actionLabel: string;            // button text, e.g. "Take Action"
  /** For trim tasks, the symbol to trim */
  symbol?: string;
  /** Chat intent URL for chat-based actions */
  chatIntent?: string;
}

export interface QuickTasksInput {
  positions: NPos[];
  totalValue: number;
  alignmentScore: AlignmentScore | null;
  riskMetrics: RiskMetrics;
  sectorWeights: SectorWeight[];
  strategyName: string | null;
  portfolioId: string;
  /** ISO date string of last evaluation/refresh, or null if never */
  lastRefreshedAt: string | null;
}

/**
 * Generate recommended Quick Tasks based on current portfolio state.
 * Returns max 2 tasks sorted by priority (high first).
 */
export function generateQuickTasks(input: QuickTasksInput): QuickTask[] {
  const tasks: QuickTask[] = [];
  const { positions, totalValue, alignmentScore, riskMetrics, sectorWeights, strategyName, portfolioId, lastRefreshedAt } = input;

  // 1. Strategy alignment < 70 → Rebalance
  if (alignmentScore && alignmentScore.overall < 70) {
    tasks.push({
      id: 'rebalance',
      title: 'Rebalance Portfolio',
      description: `Your strategy alignment dropped to ${alignmentScore.overall}%. Consider rebalancing to match your ${strategyName ?? 'strategy'} targets.`,
      triggerLabel: 'Low Alignment',
      priority: 'high',
      action: 'rebalance',
      icon: 'swap_horiz',
      actionLabel: 'Rebalance',
      chatIntent: `/chat?intent=rebalance-check&portfolio_id=${portfolioId}&from=portfolio&source=system`,
    });
  }

  // 2. Single position > 25% of portfolio → Trim
  for (const p of positions) {
    if (p.assetType === 'cash') continue;
    const val = Number(p.marketValue ?? 0) || (Number(p.quantity) * Number(p.currentPrice ?? 0));
    const weight = totalValue > 0 ? (val / totalValue) * 100 : 0;
    if (weight > 25) {
      tasks.push({
        id: `trim-${p.symbol}`,
        title: `Trim ${p.symbol}`,
        description: `${p.symbol} is ${weight.toFixed(0)}% of your portfolio — above the 25% max position size. Consider trimming to reduce concentration risk.`,
        triggerLabel: 'Overweight Position',
        priority: 'medium',
        action: 'trim',
        icon: 'trending_down',
        actionLabel: 'Review',
        symbol: p.symbol,
        chatIntent: `/chat?intent=analyze-stock&ticker=${p.symbol}&from=portfolio&source=system`,
      });
      break; // only show the most overweight one
    }
  }

  // 3. HHI > 0.25 → High concentration risk
  if (riskMetrics.hhi > 0.25 && !tasks.some(t => t.id === 'rebalance')) {
    tasks.push({
      id: 'risk-concentration',
      title: 'Re-evaluate Risk Exposure',
      description: `Portfolio concentration (HHI: ${(riskMetrics.hhi * 100).toFixed(0)}) is high. Holdings are clustered — consider diversifying.`,
      triggerLabel: 'Risk Alert',
      priority: 'high',
      action: 'risk-check',
      icon: 'shield',
      actionLabel: 'Analyze',
      chatIntent: `/chat?intent=risk-analysis&portfolio_id=${portfolioId}&from=portfolio&source=system`,
    });
  }

  // 4. Top sector > 45% → Sector drift warning
  const topSector = sectorWeights[0];
  if (topSector && topSector.weight > 45) {
    tasks.push({
      id: 'sector-drift',
      title: `${topSector.sector} Overexposure`,
      description: `${topSector.sector} sector is ${topSector.weight.toFixed(0)}% of your portfolio. Broad sector drift increases systematic risk.`,
      triggerLabel: 'Sector Drift',
      priority: 'medium',
      action: 'review-alignment',
      icon: 'pie_chart',
      actionLabel: 'Review',
      chatIntent: `/chat?intent=sector-analysis&from=portfolio&source=system`,
    });
  }

  // 5. Mock market alert (deterministic based on date)
  const dayOfMonth = new Date().getDate();
  if (dayOfMonth % 7 === 0 || dayOfMonth === 15) {
    tasks.push({
      id: 'market-alert',
      title: 'Market Volatility Alert',
      description: 'VIX has risen above 25, indicating elevated market uncertainty. Review your portfolio risk exposure.',
      triggerLabel: 'Market Signal',
      priority: 'medium',
      action: 'market-alert',
      icon: 'warning',
      actionLabel: 'Review',
      chatIntent: `/chat?intent=market-analysis&from=portfolio&source=system`,
    });
  }

  // 6. Portfolio stale (> 7 days since last refresh) — mock check
  if (lastRefreshedAt) {
    const daysSince = (Date.now() - new Date(lastRefreshedAt).getTime()) / 86400000;
    if (daysSince > 7) {
      tasks.push({
        id: 'refresh-stale',
        title: 'Refresh Portfolio Data',
        description: `Portfolio data hasn't been refreshed in ${Math.floor(daysSince)} days. Prices and metrics may be outdated.`,
        triggerLabel: 'Stale Data',
        priority: 'low',
        action: 'refresh',
        icon: 'refresh',
        actionLabel: 'Refresh',
      });
    }
  }

  // Sort by priority (high > medium > low) and return max 2
  const priorityOrder: Record<QuickTaskPriority, number> = { high: 0, medium: 1, low: 2 };
  tasks.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
  return tasks.slice(0, 2);
}

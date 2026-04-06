import React, { useMemo } from 'react';
import type { CardData } from '@intellinvest/contracts';
import { renderCardData } from '../../lib/chat-cards.js';
import { CompositeLayout, type CompositeCardState } from './CompositeLayout.js';
import { CardErrorBoundary } from './CardErrorBoundary.js';
import { HoldingsTable } from './HoldingsTable.js';
import { SectorHeatmap } from './SectorHeatmap.js';
import { EarningsPreview } from './EarningsPreview.js';
import { StrategyCard } from './StrategyCard.js';
import { RiskCard } from './RiskCard.js';
import { PerformanceCard } from './PerformanceCard.js';
import { MomentumCard } from './MomentumCard.js';
import { StockAnalysisCard } from './StockAnalysisCard.js';
import { NewsImpactCard } from './NewsImpactCard.js';
import { TaskPlanCard } from './TaskPlanCard.js';
import { ComplianceCard } from './ComplianceCard.js';
import { RebalanceCard } from './RebalanceCard.js';
import { MarketAnalysisCard } from './MarketAnalysisCard.js';
import { StrategyRefineCard } from './StrategyRefineCard.js';
import { GoalSetupFormCard } from './GoalSetupFormCard.js';
import { GoalEditFormCard } from './GoalEditFormCard.js';
import { StrategySetupFormCard } from './StrategySetupFormCard.js';
import { StrategyEditFormCard } from './StrategyEditFormCard.js';
import { TaskCreateFormCard } from './TaskCreateFormCard.js';
import { TaskEditFormCard } from './TaskEditFormCard.js';
import { CandlestickChart } from '../charts/CandlestickChart.js';
import { OHLCChart } from '../charts/OHLCChart.js';
import { RenkoChart } from '../charts/RenkoChart.js';
import { HeikinAshiChart } from '../charts/HeikinAshiChart.js';
import { FootprintChart } from '../charts/FootprintChart.js';
import { KagiChart } from '../charts/KagiChart.js';
import { TaskTodayCard } from './TaskTodayCard.js';
import { TaskGeneratedCard } from './TaskGeneratedCard.js';
import { TaskCompletedCard } from './TaskCompletedCard.js';
import { TaskSummaryCard } from './TaskSummaryCard.js';
import { GoalProgressCard } from './GoalProgressCard.js';
import { ReportListCard } from './ReportListCard.js';
import { DividendAnalysisCard } from './DividendAnalysisCard.js';
import { BacktestResultCard } from './BacktestResultCard.js';
import { MacroDashboardCard } from './MacroDashboardCard.js';
import { ComparisonTableCard } from './ComparisonTableCard.js';
import { MarketNewsCard } from './MarketNewsCard.js';
import { NewsAnalysisCard } from './NewsAnalysisCard.js';
import { PromptGuideCard } from './PromptGuideCard.js';
import { EtfAnalysisCard } from './EtfAnalysisCard.js';
import { WatchlistViewCard } from './WatchlistViewCard.js';
import { ProvenanceBadge } from './ProvenanceBadge.js';

/**
 * Card Group fallback — maps card_types that share a renderer with another type.
 * When a card_type is not found directly in CARD_MAP, we check CARD_GROUP
 * for a shared renderer. This enables the "pseudo 1:1" split where new
 * card_types can temporarily reuse an existing renderer until a dedicated
 * component is built.
 */
const CARD_GROUP: Record<string, string> = {
  // Step 2: allocation_review shares HoldingsTable with portfolio_review
  allocation_review: 'portfolio_review',
};

const CARD_MAP: Record<string, React.ComponentType<{ data: Record<string, unknown>; title: string; subtitle?: string }>> = {
  portfolio_review: HoldingsTable,
  sector_analysis: SectorHeatmap,
  earnings_analysis: EarningsPreview,
  strategy_report: StrategyCard,
  risk_analysis: RiskCard,
  performance_report: PerformanceCard,
  momentum_scan: MomentumCard,
  stock_analysis: StockAnalysisCard,
  news_impact: NewsImpactCard,
  task_plan: TaskPlanCard,
  compliance_check: ComplianceCard,
  rebalance_analysis: RebalanceCard,
  market_analysis: MarketAnalysisCard,
  strategy_refine: StrategyRefineCard,
  // Interactive form cards
  goal_setup_form: GoalSetupFormCard,
  goal_edit_form: GoalEditFormCard,
  strategy_setup_form: StrategySetupFormCard,
  strategy_edit_form: StrategyEditFormCard,
  task_create_form: TaskCreateFormCard,
  task_edit_form: TaskEditFormCard,
  // Data display cards
  task_today: TaskTodayCard,
  task_generated: TaskGeneratedCard,
  task_completed: TaskCompletedCard,
  task_summary: TaskSummaryCard,
  goal_progress: GoalProgressCard,
  report_list: ReportListCard,
  dividend_analysis: DividendAnalysisCard,
  backtest_result: BacktestResultCard,
  macro_dashboard: MacroDashboardCard,
  comparison_table: ComparisonTableCard,
  market_news: MarketNewsCard,
  news_analysis: NewsAnalysisCard,
  // S3-3: Prompt guide card
  prompt_guide: PromptGuideCard,
  // Step 1: Split from stock_analysis (dedicated components)
  etf_analysis: EtfAnalysisCard,
  watchlist_view: WatchlistViewCard,
  // Charts
  chart_candlestick: CandlestickChart,
  chart_ohlc: OHLCChart,
  chart_renko: RenkoChart,
  chart_heikin_ashi: HeikinAshiChart,
  chart_footprint: FootprintChart,
  chart_kagi: KagiChart,
};

/** Wrapper component that renders HTML string cards via dangerouslySetInnerHTML */
function HtmlCardBridge({ cardData }: { cardData: CardData }) {
  const html = useMemo(() => renderCardData(cardData as any), [cardData]);
  return <div className="card-glow" dangerouslySetInnerHTML={{ __html: html }} />;
}

interface CardRendererProps {
  cardData: CardData;
  /** Card Pipeline V2: composite card state (from useCompositeCard) */
  compositeState?: CompositeCardState;
  onRetrySlot?: (slot_id: string) => void;
}

export function CardRenderer({ cardData, compositeState, onRetrySlot }: CardRendererProps) {
  // Card Pipeline V2: Composite card rendering
  if (compositeState) {
    return <CompositeLayout state={compositeState} onRetrySlot={onRetrySlot} />;
  }

  // Guard: card_data from DB history may be incomplete
  if (!cardData || !cardData.card_type) return null;

  const data = cardData.data ?? {};
  const provenance = (data as Record<string, unknown>)._provenance as
    | Array<{ metric_id: string; metric_name: string; formula: string; inputs_used: Record<string, { value: unknown; source: string; timestamp: string }>; computed_at: string; data_source: 'live' | 'cache' | 'computed' | 'unavailable'; data_age_ms: number; confidence: number }>
    | undefined;

  // 1. Try React component (CARD_MAP), then card_group fallback
  const Component = CARD_MAP[cardData.card_type]
    ?? CARD_MAP[CARD_GROUP[cardData.card_type] ?? ''];
  if (Component) {
    return (
      <CardErrorBoundary cardType={cardData.card_type}>
        <div className="relative">
          {provenance && provenance.length > 0 && (
            <div className="absolute top-3 right-3 z-10">
              <ProvenanceBadge provenance={provenance} />
            </div>
          )}
          <Component
            data={data}
            title={cardData.title ?? ''}
            subtitle={cardData.subtitle}
          />
        </div>
      </CardErrorBoundary>
    );
  }

  // 2. Fallback to HTML renderer (card-renderers/)
  return <HtmlCardBridge cardData={cardData} />;
}

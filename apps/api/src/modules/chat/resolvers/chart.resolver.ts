/**
 * ChartResolver (CH) — Resolves chart data cards.
 *
 * Uses container.ohlcvRepo directly for historical OHLCV data (audit fix M-3).
 * Classifies chart type from intent + entities, formats data for frontend chart library.
 *
 * - Simple mode (streaming: false): returns complete chart data
 * - Streaming mode (streaming: true): delegates to ChartAnalysisEngine (CP-11)
 *
 * FEAT-15 · CP-10
 */

import type { ResolverType } from '@intellinvest/config';
import type { ICardResolver, ResolverContext, ResolverResult, ResolverPartialUpdate } from './base-resolver.js';

// ─── Chart Types ────────────────────────────────────────────────────────────

type ChartType = 'candlestick' | 'ohlc' | 'line' | 'area' | 'bar' | 'scatter' | 'heatmap';
type ChartLayout = 'single' | 'overlay' | 'split_panel';

interface ChartPlan {
  chart_type: ChartType;
  data_requirements: {
    symbols: string[];
    timeframe: string;
    indicators: IndicatorConfig[];
  };
  layout: ChartLayout;
  streaming: boolean;
}

export interface IndicatorConfig {
  name: 'RSI' | 'MACD' | 'SMA' | 'EMA' | 'BOLLINGER' | 'ATR' | 'VWAP';
  period?: number;
  params?: Record<string, number>;
}

// ─── Chart card types ───────────────────────────────────────────────────────

const CH_CARD_TYPES = new Set([
  'chart_candlestick', 'chart_ohlc', 'chart_renko',
  'chart_heikin_ashi', 'chart_footprint', 'chart_kagi',
]);

// ─── Intent → Chart type ────────────────────────────────────────────────────

const INTENT_CHART_MAP: Record<string, ChartType> = {
  'chart-candlestick': 'candlestick',
  'chart-ohlc': 'ohlc',
  'chart-renko': 'candlestick',
  'chart-heikin-ashi': 'candlestick',
  'chart-footprint': 'candlestick',
  'chart-kagi': 'line',
};

// ─── Timeframe parsing ──────────────────────────────────────────────────────

const TIMEFRAME_MAP: Record<string, { days: number; label: string }> = {
  '1D':  { days: 1,    label: '1 Day' },
  '1W':  { days: 7,    label: '1 Week' },
  '1M':  { days: 30,   label: '1 Month' },
  '3M':  { days: 90,   label: '3 Months' },
  '6M':  { days: 180,  label: '6 Months' },
  '1Y':  { days: 365,  label: '1 Year' },
  '3Y':  { days: 1095, label: '3 Years' },
  '5Y':  { days: 1825, label: '5 Years' },
};

// ─── ChartResolver ──────────────────────────────────────────────────────────

export class ChartResolver implements ICardResolver {
  readonly type: ResolverType = 'CH';

  canResolve(card_type: string): boolean {
    return CH_CARD_TYPES.has(card_type);
  }

  async resolve(ctx: ResolverContext): Promise<ResolverResult> {
    const plan = this.classify(ctx);

    // Fetch OHLCV data from container.ohlcvRepo (audit fix M-3)
    const { container } = ctx;
    const symbol = plan.data_requirements.symbols[0] ?? 'SPY';
    const timeframeInfo = TIMEFRAME_MAP[plan.data_requirements.timeframe] ?? TIMEFRAME_MAP['1M']!;

    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - timeframeInfo.days * 86_400_000);

    let ohlcvData: unknown[] = [];
    try {
      ohlcvData = await container.ohlcvRepo.findBars(
        symbol,
        startDate.toISOString().split('T')[0]!,
        endDate.toISOString().split('T')[0]!,
        'daily',
      );
    } catch (err) {
      // OHLCV data not available — return empty chart
      // Log silently; container may not expose a logger directly
      if (typeof console !== 'undefined') {
        console.warn('[ChartResolver] OHLCV fetch failed for', symbol, err instanceof Error ? err.message : err);
      }
    }

    // Determine if streaming mode needed
    const shouldStream = plan.data_requirements.indicators.length >= 3
      || timeframeInfo.days >= 365;

    return {
      card_type: ctx.intent ? this.resolveCardType(ctx.intent) : 'chart_candlestick',
      data: {
        chart_type: plan.chart_type,
        symbol,
        timeframe: plan.data_requirements.timeframe,
        timeframe_label: timeframeInfo.label,
        layout: plan.layout,
        ohlcv: ohlcvData,
        data_points: Array.isArray(ohlcvData) ? ohlcvData.length : 0,
        indicators: plan.data_requirements.indicators.map(i => i.name),
        streaming: shouldStream,
      },
      metadata: {
        data_source: ohlcvData.length > 0 ? 'cache' : 'mock',
        degraded: ohlcvData.length === 0,
      },
    };
  }

  async *resolveStreaming(ctx: ResolverContext): AsyncIterable<ResolverPartialUpdate> {
    // Phase 1: basic data
    const result = await this.resolve(ctx);
    yield { phase: 'progress', progress: 0.5, message: 'Loading chart data...' };
    yield { phase: 'complete', result };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private classify(ctx: ResolverContext): ChartPlan {
    const chartType = INTENT_CHART_MAP[ctx.intent] ?? 'candlestick';
    const symbols = ctx.entities
      .filter(e => e.type === 'ticker' || e.type === 'symbol')
      .map(e => e.value.toUpperCase());

    const timeframe = ctx.entities.find(e => e.type === 'timeframe')?.value ?? '1M';
    const indicators = this.parseIndicators(ctx);

    return {
      chart_type: chartType,
      data_requirements: {
        symbols: symbols.length > 0 ? symbols : ['SPY'],
        timeframe,
        indicators,
      },
      layout: indicators.length > 2 ? 'split_panel' : 'single',
      streaming: indicators.length >= 3 || (TIMEFRAME_MAP[timeframe]?.days ?? 0) >= 365,
    };
  }

  private parseIndicators(ctx: ResolverContext): IndicatorConfig[] {
    const indicators: IndicatorConfig[] = [];
    for (const entity of ctx.entities) {
      if (entity.type === 'indicator') {
        const name = entity.value.toUpperCase() as IndicatorConfig['name'];
        const validNames = ['RSI', 'MACD', 'SMA', 'EMA', 'BOLLINGER', 'ATR', 'VWAP'];
        if (validNames.includes(name)) {
          indicators.push({ name, period: 14 });
        }
      }
    }
    return indicators;
  }

  private resolveCardType(intent: string): string {
    const map: Record<string, string> = {
      'chart-candlestick': 'chart_candlestick',
      'chart-ohlc': 'chart_ohlc',
      'chart-renko': 'chart_renko',
      'chart-heikin-ashi': 'chart_heikin_ashi',
      'chart-footprint': 'chart_footprint',
      'chart-kagi': 'chart_kagi',
    };
    return map[intent] ?? 'chart_candlestick';
  }
}

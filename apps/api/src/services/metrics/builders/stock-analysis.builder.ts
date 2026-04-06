/**
 * Stock Analysis Card Data Builder
 *
 * Computes: price, change_pct, support, resistance, RSI, SMA, MACD, Bollinger
 * Sources: MarketDataResolver (quotes), marketRepo (indicators), ohlcvRepo (support/resistance)
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';

const STOCK_METRICS = [
  'price', 'change_pct', 'market_cap', 'pe_ratio',
  'rsi_14', 'sma_20', 'sma_50', 'sma_200', 'macd', 'bollinger',
  'support_20d', 'resistance_20d',
];

function signalFromRSI(rsi: number): string {
  if (rsi > 70) return 'Overbought';
  if (rsi < 30) return 'Oversold';
  if (rsi > 60) return 'Bullish';
  if (rsi < 40) return 'Bearish';
  return 'Neutral';
}

function signalFromMACD(macd: number, signal: number | null): string {
  if (signal == null) return macd > 0 ? 'Bullish' : 'Bearish';
  if (macd > signal) return 'Bullish';
  if (macd < signal) return 'Bearish';
  return 'Neutral';
}

function signalFromSMA(price: number, sma: number): string {
  const pct = ((price - sma) / sma) * 100;
  if (pct > 5) return 'Bullish';
  if (pct < -5) return 'Bearish';
  return 'Neutral';
}

async function buildStockAnalysis(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const symbol = params.symbols[0]!;
  const { metrics, provenance } = await engine.computeMetrics(symbol, STOCK_METRICS);

  const price = metrics.get('price')?.value as number | null;
  const changePct = metrics.get('change_pct')?.value as number | null;
  const rsi = metrics.get('rsi_14')?.value as number | null;
  const sma50 = metrics.get('sma_50')?.value as number | null;
  const sma200 = metrics.get('sma_200')?.value as number | null;
  const macdVal = metrics.get('macd')?.value as number | null;

  // Build indicators array in the shape StockAnalysisCard expects
  const indicators: Array<{
    name: string;
    value: number;
    signal: string;
    description: string;
  }> = [];

  if (rsi != null) {
    indicators.push({
      name: 'RSI (14)',
      value: Number(rsi.toFixed(1)),
      signal: signalFromRSI(rsi),
      description: 'Relative Strength Index — measures momentum. >70 overbought, <30 oversold.',
    });
  }

  const sma50Val = metrics.get('sma_50')?.value as number | null;
  if (sma50Val != null && price != null) {
    indicators.push({
      name: 'SMA (50)',
      value: Number(sma50Val.toFixed(2)),
      signal: signalFromSMA(price, sma50Val),
      description: '50-day Simple Moving Average — medium-term trend indicator.',
    });
  }

  const sma200Val = metrics.get('sma_200')?.value as number | null;
  if (sma200Val != null && price != null) {
    indicators.push({
      name: 'SMA (200)',
      value: Number(sma200Val.toFixed(2)),
      signal: signalFromSMA(price, sma200Val),
      description: '200-day Simple Moving Average — long-term trend indicator.',
    });
  }

  if (macdVal != null) {
    const macdProv = metrics.get('macd')?.provenance;
    const macdSignal = macdProv?.inputs_used?.['indicator_macd_signal']?.value as number | null ?? null;
    indicators.push({
      name: 'MACD',
      value: Number(macdVal.toFixed(3)),
      signal: signalFromMACD(macdVal, macdSignal),
      description: 'Moving Average Convergence Divergence — trend and momentum.',
    });
  }

  const bbMiddle = metrics.get('bollinger')?.value as number | null;
  if (bbMiddle != null) {
    const bbProv = metrics.get('bollinger')?.provenance;
    const upper = bbProv?.inputs_used?.['indicator_bb_upper']?.value as number | null;
    const lower = bbProv?.inputs_used?.['indicator_bb_lower']?.value as number | null;
    if (upper != null && lower != null && price != null) {
      const position = price > upper ? 'Overbought' : price < lower ? 'Oversold' : 'Neutral';
      indicators.push({
        name: 'Bollinger Bands',
        value: Number(bbMiddle.toFixed(2)),
        signal: position,
        description: `Upper: $${Number(upper).toFixed(2)}, Lower: $${Number(lower).toFixed(2)}`,
      });
    }
  }

  // Determine overall recommendation
  const bullishCount = indicators.filter(i => i.signal === 'Bullish').length;
  const bearishCount = indicators.filter(i => i.signal === 'Bearish' || i.signal === 'Overbought').length;
  let recommendation = 'Hold';
  if (bullishCount >= 3) recommendation = 'Buy';
  else if (bearishCount >= 3) recommendation = 'Sell';

  const data: Record<string, unknown> = {
    ticker: symbol,
    price: price,
    change_pct: changePct != null ? Number(changePct.toFixed(2)) : null,
    market_cap: metrics.get('market_cap')?.value ?? null,
    pe_ratio: metrics.get('pe_ratio')?.value ?? null,
    support: metrics.get('support_20d')?.value ?? null,
    resistance: metrics.get('resistance_20d')?.value ?? null,
    indicators,
    recommendation,
    // Preserve AI narrative if provided
    summary: params.aiNarrative?.summary ?? params.aiNarrative?.analysis ?? null,
  };

  return { data, provenance };
}

registerBuilder('stock_analysis', buildStockAnalysis);

/**
 * Chart Data Builder — Fetches real OHLCV data for all 6 chart card types.
 *
 * Replaces AI-fabricated candle/brick/line data with real market data from
 * FMP historical API + ohlcvRepo cache.
 *
 * Supported card types:
 *   - chart_candlestick: Raw OHLCV candles
 *   - chart_ohlc: Same OHLCV, different rendering style
 *   - chart_heikin_ashi: Heikin-Ashi transformed candles
 *   - chart_renko: Renko bricks computed from close prices
 *   - chart_kagi: Kagi lines computed from close prices
 *   - chart_footprint: Approximated bid/ask from OHLCV (real order flow unavailable)
 */

import type { BuilderParams, BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';
import { registerBuilder } from '../card-data-builder.js';

// ─── OHLCV Fetching (API → cache → fallback) ────────────────────────────────

interface OHLCVBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * Fetch OHLCV bars for a symbol. Strategy:
 * 1. Try external API via marketAdapters.fetchHistoricalBars()
 * 2. Cache results in ohlcvRepo for future use
 * 3. If API fails, try ohlcvRepo cache
 * 4. Return empty array if all fail
 */
async function fetchOHLCV(
  symbol: string,
  days: number,
  params: BuilderParams,
): Promise<{ bars: OHLCVBar[]; source: string; timestamp: string }> {
  const { container } = params;
  const to = new Date().toISOString().split('T')[0]!;
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().split('T')[0]!;
  const now = new Date().toISOString();

  // 1. Try external API
  try {
    const rawBars = await container.marketAdapters.fetchHistoricalBars(symbol, from, to, 'daily');
    if (rawBars.length > 0) {
      // Cache to ohlcvRepo (fire-and-forget)
      container.ohlcvRepo.upsertBars(
        rawBars.map(b => ({
          symbol,
          barDate: b.date,
          timeframe: 'daily' as const,
          open: String(b.open),
          high: String(b.high),
          low: String(b.low),
          close: String(b.close),
          volume: b.volume,
          adjClose: b.adjClose != null ? String(b.adjClose) : undefined,
          source: 'fmp',
        })),
      ).catch(() => {}); // ignore cache errors

      return {
        bars: rawBars.map(b => ({
          date: b.date,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
        })),
        source: 'api',
        timestamp: now,
      };
    }
  } catch {
    // API failed, try cache
  }

  // 2. Fallback to ohlcvRepo cache
  try {
    const cached = await container.ohlcvRepo.findBars(symbol, from, to, 'daily');
    if (cached.length > 0) {
      return {
        bars: cached.map(b => ({
          date: b.barDate,
          open: Number(b.open),
          high: Number(b.high),
          low: Number(b.low),
          close: Number(b.close),
          volume: b.volume ?? 0,
        })),
        source: 'cache',
        timestamp: cached[cached.length - 1]!.barDate ?? now,
      };
    }
  } catch {
    // cache also failed
  }

  return { bars: [], source: 'none', timestamp: now };
}

// ─── Chart Transformations ──────────────────────────────────────────────────

/** Standard candlestick / OHLC — just format the bars. */
function buildCandles(bars: OHLCVBar[]) {
  return bars.map(b => ({
    date: b.date,
    open: Number(b.open.toFixed(2)),
    high: Number(b.high.toFixed(2)),
    low: Number(b.low.toFixed(2)),
    close: Number(b.close.toFixed(2)),
    volume: b.volume,
  }));
}

/** Heikin-Ashi transformation of standard OHLCV. */
function buildHeikinAshi(bars: OHLCVBar[]) {
  if (bars.length === 0) return [];
  const ha: Array<{
    date: string;
    ha_open: number; ha_high: number; ha_low: number; ha_close: number;
    open: number; high: number; low: number; close: number;
    volume: number;
  }> = [];

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]!;
    const haClose = Number(((b.open + b.high + b.low + b.close) / 4).toFixed(2));
    const haOpen = i === 0
      ? Number(((b.open + b.close) / 2).toFixed(2))
      : Number(((ha[i - 1]!.ha_open + ha[i - 1]!.ha_close) / 2).toFixed(2));
    const haHigh = Number(Math.max(b.high, haOpen, haClose).toFixed(2));
    const haLow = Number(Math.min(b.low, haOpen, haClose).toFixed(2));

    // Emit both ha_* (for React HeikinAshiChart) and standard names (for HTML chart renderer fallback)
    ha.push({
      date: b.date,
      ha_open: haOpen, ha_high: haHigh, ha_low: haLow, ha_close: haClose,
      open: haOpen, high: haHigh, low: haLow, close: haClose,
      volume: b.volume,
    });
  }
  return ha;
}

/** Renko bricks from close prices. Box size = ATR-based or 2% of avg price. */
function buildRenko(bars: OHLCVBar[]) {
  if (bars.length < 2) return [];
  const closes = bars.map(b => b.close);
  const avgPrice = closes.reduce((s, c) => s + c, 0) / closes.length;
  const boxSize = Number((avgPrice * 0.02).toFixed(2)); // 2% box
  if (boxSize <= 0) return [];

  const bricks: Array<{ price: number; direction: 'up' | 'down' }> = [];
  let lastBrickPrice = closes[0]!;

  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i]! - lastBrickPrice;
    const numBricks = Math.floor(Math.abs(diff) / boxSize);
    const dir: 'up' | 'down' = diff > 0 ? 'up' : 'down';

    for (let j = 0; j < numBricks; j++) {
      lastBrickPrice += dir === 'up' ? boxSize : -boxSize;
      bricks.push({ price: Number(lastBrickPrice.toFixed(2)), direction: dir });
    }
  }
  return bricks;
}

/** Kagi lines from close prices. Reversal threshold = 4% of avg price. */
function buildKagi(bars: OHLCVBar[]) {
  if (bars.length < 2) return [];
  const closes = bars.map(b => b.close);
  const avgPrice = closes.reduce((s, c) => s + c, 0) / closes.length;
  const threshold = avgPrice * 0.04; // 4% reversal
  if (threshold <= 0) return [];

  const lines: Array<{ price: number; direction: 'yang' | 'yin' }> = [];
  let dir: 'yang' | 'yin' = closes[1]! > closes[0]! ? 'yang' : 'yin';
  let lastTurn = closes[0]!;
  lines.push({ price: Number(closes[0]!.toFixed(2)), direction: dir });

  for (let i = 1; i < closes.length; i++) {
    const c = closes[i]!;
    if (dir === 'yang' && c < lastTurn - threshold) {
      dir = 'yin';
      lastTurn = c;
      lines.push({ price: Number(c.toFixed(2)), direction: dir });
    } else if (dir === 'yin' && c > lastTurn + threshold) {
      dir = 'yang';
      lastTurn = c;
      lines.push({ price: Number(c.toFixed(2)), direction: dir });
    } else if ((dir === 'yang' && c > lastTurn) || (dir === 'yin' && c < lastTurn)) {
      lastTurn = c;
      lines[lines.length - 1] = { price: Number(c.toFixed(2)), direction: dir };
    }
  }
  return lines;
}

/** Footprint approximation from OHLCV (real Level 2 data not available). */
function buildFootprint(bars: OHLCVBar[]) {
  // Use last 20 bars, approximate bid/ask volume from OHLC position
  const recent = bars.slice(-20);
  return recent.map(b => {
    const range = b.high - b.low;
    const closePos = range > 0 ? (b.close - b.low) / range : 0.5;
    // Higher close = more ask (buying) volume
    const askVolume = Math.round(b.volume * closePos);
    const bidVolume = b.volume - askVolume;
    return {
      price: Number(((b.high + b.low) / 2).toFixed(2)),
      bid_volume: bidVolume,
      ask_volume: askVolume,
    };
  });
}

// ─── Provenance ─────────────────────────────────────────────────────────────

function makeProvenance(
  symbol: string,
  barCount: number,
  source: string,
  timestamp: string,
): MetricProvenance {
  return {
    metric_id: 'ohlcv_bars',
    formula: `Historical OHLCV (${barCount} bars)`,
    inputs_used: {
      symbol: { value: symbol, source, timestamp },
      bar_count: { value: barCount, source, timestamp },
    },
    computed_at: new Date().toISOString(),
    data_source: source === 'api' ? 'live' : source === 'cache' ? 'cache' : 'computed',
    data_age_ms: source === 'api' ? 0 : Date.now() - new Date(timestamp).getTime(),
    confidence: source === 'api' ? 1.0 : source === 'cache' ? 0.8 : 0,
  };
}

// ─── Builder Functions ──────────────────────────────────────────────────────

async function buildChartCandlestick(params: BuilderParams, _engine: MetricEngine): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? 'SPY';
  const { bars, source, timestamp } = await fetchOHLCV(symbol, 90, params);
  return {
    data: {
      ticker: symbol,
      candles: buildCandles(bars),
      bar_count: bars.length,
      timeframe: 'daily',
      _real_data: bars.length > 0,
    },
    provenance: [makeProvenance(symbol, bars.length, source, timestamp)],
  };
}

async function buildChartOhlc(params: BuilderParams, _engine: MetricEngine): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? 'SPY';
  const { bars, source, timestamp } = await fetchOHLCV(symbol, 90, params);
  return {
    data: {
      ticker: symbol,
      candles: buildCandles(bars),
      bar_count: bars.length,
      timeframe: 'daily',
      _real_data: bars.length > 0,
    },
    provenance: [makeProvenance(symbol, bars.length, source, timestamp)],
  };
}

async function buildChartHeikinAshi(params: BuilderParams, _engine: MetricEngine): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? 'SPY';
  const { bars, source, timestamp } = await fetchOHLCV(symbol, 90, params);
  return {
    data: {
      ticker: symbol,
      candles: buildHeikinAshi(bars),
      bar_count: bars.length,
      timeframe: 'daily',
      _real_data: bars.length > 0,
    },
    provenance: [makeProvenance(symbol, bars.length, source, timestamp)],
  };
}

async function buildChartRenko(params: BuilderParams, _engine: MetricEngine): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? 'SPY';
  const { bars, source, timestamp } = await fetchOHLCV(symbol, 180, params);
  const bricks = buildRenko(bars);
  return {
    data: {
      ticker: symbol,
      bricks,
      brick_count: bricks.length,
      _real_data: bars.length > 0,
    },
    provenance: [makeProvenance(symbol, bars.length, source, timestamp)],
  };
}

async function buildChartKagi(params: BuilderParams, _engine: MetricEngine): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? 'SPY';
  const { bars, source, timestamp } = await fetchOHLCV(symbol, 180, params);
  const lines = buildKagi(bars);
  return {
    data: {
      ticker: symbol,
      lines,
      line_count: lines.length,
      _real_data: bars.length > 0,
    },
    provenance: [makeProvenance(symbol, bars.length, source, timestamp)],
  };
}

async function buildChartFootprint(params: BuilderParams, _engine: MetricEngine): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? 'SPY';
  const { bars, source, timestamp } = await fetchOHLCV(symbol, 30, params);
  const levels = buildFootprint(bars);
  return {
    data: {
      ticker: symbol,
      levels,
      _approximated: true, // flag: real L2 data not available, using OHLCV approximation
      _real_data: bars.length > 0,
    },
    provenance: [makeProvenance(symbol, bars.length, source, timestamp)],
  };
}

// ─── Register all 6 chart builders ──────────────────────────────────────────

registerBuilder('chart_candlestick', buildChartCandlestick);
registerBuilder('chart_ohlc', buildChartOhlc);
registerBuilder('chart_heikin_ashi', buildChartHeikinAshi);
registerBuilder('chart_renko', buildChartRenko);
registerBuilder('chart_kagi', buildChartKagi);
registerBuilder('chart_footprint', buildChartFootprint);

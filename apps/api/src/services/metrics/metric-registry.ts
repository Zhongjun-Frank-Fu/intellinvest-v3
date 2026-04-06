/**
 * Metric Registry — Central source of truth for all financial metrics.
 *
 * Every metric displayed in a card has:
 *   - A human-readable formula
 *   - Declared input requirements (raw data keys)
 *   - Data source identifiers (which adapters/repos provide the inputs)
 *   - A pure compute function (inputs → value + provenance)
 *   - Unit and precision for formatting
 *
 * The MetricEngine uses this registry to resolve inputs, compute values,
 * and attach provenance metadata to every number shown to the user.
 */

import {
  computeVolatility,
  computeBeta,
  computeSharpe,
  computeSortino,
  computeVaR,
  computeCVaR,
  computeMaxDrawdown,
} from './risk-computations.js';

// ─── Core Types ─────────────────────────────────────────────────────────────

export type MetricCategory =
  | 'quote'
  | 'technical'
  | 'fundamental'
  | 'risk'
  | 'performance'
  | 'economic'
  | 'sentiment';

export type MetricUnit =
  | 'currency'
  | 'percent'
  | 'ratio'
  | 'number'
  | 'string'
  | 'index';

/** Raw input data resolved by the MetricEngine before computation. */
export type MetricInputs = Record<string, unknown>;

/** Result of computing a single metric. */
export interface ComputedMetric {
  value: number | string | null;
  provenance: MetricProvenance;
}

/** Full provenance trail for a computed metric. */
export interface MetricProvenance {
  metric_id: string;
  metric_name: string;
  formula: string;
  inputs_used: Record<
    string,
    { value: unknown; source: string; timestamp: string }
  >;
  computed_at: string;
  data_source: 'live' | 'cache' | 'computed' | 'unavailable';
  data_age_ms: number;
  /** 1.0 = all inputs from live API; degrades with staleness and fallbacks. */
  confidence: number;
}

/** Definition of a single financial metric. */
export interface MetricDefinition {
  id: string;
  name: string;
  category: MetricCategory;
  /** Human-readable formula, e.g. "RSI = 100 - 100 / (1 + avgGain / avgLoss)" */
  formula: string;
  /** Required raw-data keys that must be resolved before computation. */
  inputs: string[];
  /** Which data source types can provide the inputs. */
  data_sources: string[];
  /** Pure computation: takes resolved inputs, returns value + provenance. */
  compute: (inputs: MetricInputs) => ComputedMetric | null;
  unit: MetricUnit;
  precision: number;
}

// ─── Provenance Helpers ─────────────────────────────────────────────────────

function makeProvenance(
  id: string,
  name: string,
  formula: string,
  inputs: MetricInputs,
  inputKeys: string[],
  source: string,
): MetricProvenance {
  const now = new Date().toISOString();
  const inputsUsed: MetricProvenance['inputs_used'] = {};
  let oldestAge = 0;
  let confidence = 1.0;

  for (const key of inputKeys) {
    const val = inputs[key];
    const ts = (inputs[`${key}_timestamp`] as string) ?? now;
    const src = (inputs[`${key}_source`] as string) ?? source;
    const age = Date.now() - new Date(ts).getTime();
    if (age > oldestAge) oldestAge = age;
    if (src === 'cache') confidence = Math.min(confidence, 0.8);
    if (src === 'mock') confidence = Math.min(confidence, 0.3);
    inputsUsed[key] = { value: val, source: src, timestamp: ts };
  }

  return {
    metric_id: id,
    metric_name: name,
    formula,
    inputs_used: inputsUsed,
    computed_at: now,
    data_source: confidence >= 0.9 ? 'live' : confidence >= 0.5 ? 'cache' : 'computed',
    data_age_ms: oldestAge,
    confidence,
  };
}

function num(inputs: MetricInputs, key: string): number | null {
  const v = inputs[key];
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ─── Metric Definitions ─────────────────────────────────────────────────────

const DEFINITIONS: MetricDefinition[] = [
  // ── Quote Metrics ──────────────────────────────────────────────────────────

  {
    id: 'price',
    name: 'Current Price',
    category: 'quote',
    formula: 'Direct from quote API (last trade price)',
    inputs: ['quote_price'],
    data_sources: ['market_data_resolver'],
    unit: 'currency',
    precision: 2,
    compute: (inp) => {
      const v = num(inp, 'quote_price');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('price', 'Current Price', 'Direct from quote API', inp, ['quote_price'], 'market_data_resolver'),
      };
    },
  },
  {
    id: 'change_pct',
    name: 'Daily Change %',
    category: 'quote',
    formula: '(price - previousClose) / previousClose × 100',
    inputs: ['quote_price', 'quote_previous_close'],
    data_sources: ['market_data_resolver'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const price = num(inp, 'quote_price');
      const prevClose = num(inp, 'quote_previous_close');
      if (price == null || prevClose == null || prevClose === 0) return null;
      const value = ((price - prevClose) / prevClose) * 100;
      return {
        value,
        provenance: makeProvenance('change_pct', 'Daily Change %', '(price - previousClose) / previousClose × 100', inp, ['quote_price', 'quote_previous_close'], 'market_data_resolver'),
      };
    },
  },
  {
    id: 'market_cap',
    name: 'Market Capitalization',
    category: 'quote',
    formula: 'Direct from quote API',
    inputs: ['quote_market_cap'],
    data_sources: ['market_data_resolver'],
    unit: 'string',
    precision: 0,
    compute: (inp) => {
      const v = inp.quote_market_cap;
      if (v == null) return null;
      return {
        value: String(v),
        provenance: makeProvenance('market_cap', 'Market Capitalization', 'Direct from quote API', inp, ['quote_market_cap'], 'market_data_resolver'),
      };
    },
  },
  {
    id: 'volume',
    name: 'Trading Volume',
    category: 'quote',
    formula: 'Direct from quote API (current session volume)',
    inputs: ['quote_volume'],
    data_sources: ['market_data_resolver'],
    unit: 'number',
    precision: 0,
    compute: (inp) => {
      const v = num(inp, 'quote_volume');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('volume', 'Trading Volume', 'Direct from quote API', inp, ['quote_volume'], 'market_data_resolver'),
      };
    },
  },

  // ── Fundamental Metrics ────────────────────────────────────────────────────

  {
    id: 'pe_ratio',
    name: 'P/E Ratio',
    category: 'fundamental',
    formula: 'price / EPS (TTM) — from fundamentals API or quote API',
    inputs: ['quote_pe_ratio'],
    data_sources: ['market_data_resolver', 'financials_repo'],
    unit: 'ratio',
    precision: 2,
    compute: (inp) => {
      const v = num(inp, 'quote_pe_ratio');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('pe_ratio', 'P/E Ratio', 'price / EPS (TTM)', inp, ['quote_pe_ratio'], 'market_data_resolver'),
      };
    },
  },
  {
    id: 'ps_ratio',
    name: 'P/S Ratio',
    category: 'fundamental',
    formula: 'market_cap / revenue_ttm',
    inputs: ['fundamental_market_cap', 'fundamental_revenue_ttm'],
    data_sources: ['financials_repo'],
    unit: 'ratio',
    precision: 2,
    compute: (inp) => {
      const mc = num(inp, 'fundamental_market_cap');
      const rev = num(inp, 'fundamental_revenue_ttm');
      if (mc == null || rev == null || rev === 0) return null;
      return {
        value: mc / rev,
        provenance: makeProvenance('ps_ratio', 'P/S Ratio', 'market_cap / revenue_ttm', inp, ['fundamental_market_cap', 'fundamental_revenue_ttm'], 'financials_repo'),
      };
    },
  },
  {
    id: 'dividend_yield',
    name: 'Dividend Yield',
    category: 'fundamental',
    formula: 'annual_dividend_per_share / price × 100',
    inputs: ['fundamental_annual_dividend', 'quote_price'],
    data_sources: ['financials_repo', 'market_data_resolver'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const div = num(inp, 'fundamental_annual_dividend');
      const price = num(inp, 'quote_price');
      if (div == null || price == null || price === 0) return null;
      return {
        value: (div / price) * 100,
        provenance: makeProvenance('dividend_yield', 'Dividend Yield', 'annual_dividend / price × 100', inp, ['fundamental_annual_dividend', 'quote_price'], 'financials_repo'),
      };
    },
  },
  {
    id: 'payout_ratio',
    name: 'Payout Ratio',
    category: 'fundamental',
    formula: 'total_dividends / net_income × 100',
    inputs: ['fundamental_total_dividends', 'fundamental_net_income'],
    data_sources: ['financials_repo'],
    unit: 'percent',
    precision: 1,
    compute: (inp) => {
      const divs = num(inp, 'fundamental_total_dividends');
      const ni = num(inp, 'fundamental_net_income');
      if (divs == null || ni == null || ni === 0) return null;
      return {
        value: (Math.abs(divs) / Math.abs(ni)) * 100,
        provenance: makeProvenance('payout_ratio', 'Payout Ratio', 'total_dividends / net_income × 100', inp, ['fundamental_total_dividends', 'fundamental_net_income'], 'financials_repo'),
      };
    },
  },
  {
    id: 'revenue_growth',
    name: 'Revenue Growth (YoY)',
    category: 'fundamental',
    formula: '(revenue_ttm - revenue_prior_year) / revenue_prior_year × 100',
    inputs: ['fundamental_revenue_ttm', 'fundamental_revenue_prior'],
    data_sources: ['financials_repo'],
    unit: 'percent',
    precision: 1,
    compute: (inp) => {
      const cur = num(inp, 'fundamental_revenue_ttm');
      const prior = num(inp, 'fundamental_revenue_prior');
      if (cur == null || prior == null || prior === 0) return null;
      return {
        value: ((cur - prior) / Math.abs(prior)) * 100,
        provenance: makeProvenance('revenue_growth', 'Revenue Growth (YoY)', '(revenue_ttm - revenue_prior) / revenue_prior × 100', inp, ['fundamental_revenue_ttm', 'fundamental_revenue_prior'], 'financials_repo'),
      };
    },
  },

  // ── Technical Indicators ───────────────────────────────────────────────────

  {
    id: 'rsi_14',
    name: 'RSI (14-day)',
    category: 'technical',
    formula: 'RSI = 100 - 100 / (1 + avgGain_14d / avgLoss_14d)',
    inputs: ['indicator_rsi'],
    data_sources: ['market_repo', 'twelve_data'],
    unit: 'number',
    precision: 1,
    compute: (inp) => {
      const v = num(inp, 'indicator_rsi');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('rsi_14', 'RSI (14-day)', 'RSI = 100 - 100 / (1 + avgGain_14d / avgLoss_14d)', inp, ['indicator_rsi'], 'twelve_data'),
      };
    },
  },
  {
    id: 'sma_20',
    name: 'SMA (20-day)',
    category: 'technical',
    formula: 'SMA(20) = mean(close_prices, 20 days)',
    inputs: ['indicator_sma20'],
    data_sources: ['market_repo', 'twelve_data'],
    unit: 'currency',
    precision: 2,
    compute: (inp) => {
      const v = num(inp, 'indicator_sma20');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('sma_20', 'SMA (20-day)', 'mean(close_prices, 20 days)', inp, ['indicator_sma20'], 'twelve_data'),
      };
    },
  },
  {
    id: 'sma_50',
    name: 'SMA (50-day)',
    category: 'technical',
    formula: 'SMA(50) = mean(close_prices, 50 days)',
    inputs: ['indicator_sma50'],
    data_sources: ['market_repo', 'twelve_data'],
    unit: 'currency',
    precision: 2,
    compute: (inp) => {
      const v = num(inp, 'indicator_sma50');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('sma_50', 'SMA (50-day)', 'mean(close_prices, 50 days)', inp, ['indicator_sma50'], 'twelve_data'),
      };
    },
  },
  {
    id: 'sma_200',
    name: 'SMA (200-day)',
    category: 'technical',
    formula: 'SMA(200) = mean(close_prices, 200 days)',
    inputs: ['indicator_sma200'],
    data_sources: ['market_repo', 'twelve_data'],
    unit: 'currency',
    precision: 2,
    compute: (inp) => {
      const v = num(inp, 'indicator_sma200');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('sma_200', 'SMA (200-day)', 'mean(close_prices, 200 days)', inp, ['indicator_sma200'], 'twelve_data'),
      };
    },
  },
  {
    id: 'macd',
    name: 'MACD',
    category: 'technical',
    formula: 'MACD = EMA(12) - EMA(26); Signal = EMA(9 of MACD)',
    inputs: ['indicator_macd', 'indicator_macd_signal', 'indicator_macd_histogram'],
    data_sources: ['market_repo', 'twelve_data'],
    unit: 'number',
    precision: 3,
    compute: (inp) => {
      const macd = num(inp, 'indicator_macd');
      const signal = num(inp, 'indicator_macd_signal');
      const histogram = num(inp, 'indicator_macd_histogram');
      if (macd == null) return null;
      return {
        value: macd,
        provenance: makeProvenance('macd', 'MACD', 'MACD = EMA(12) - EMA(26); Signal = EMA(9 of MACD)', inp, ['indicator_macd', 'indicator_macd_signal', 'indicator_macd_histogram'], 'twelve_data'),
      };
    },
  },
  {
    id: 'bollinger',
    name: 'Bollinger Bands',
    category: 'technical',
    formula: 'Middle = SMA(20); Upper = SMA(20) + 2σ; Lower = SMA(20) - 2σ',
    inputs: ['indicator_bb_upper', 'indicator_bb_middle', 'indicator_bb_lower'],
    data_sources: ['market_repo', 'twelve_data'],
    unit: 'currency',
    precision: 2,
    compute: (inp) => {
      const upper = num(inp, 'indicator_bb_upper');
      const middle = num(inp, 'indicator_bb_middle');
      const lower = num(inp, 'indicator_bb_lower');
      if (middle == null) return null;
      return {
        value: middle,
        provenance: makeProvenance('bollinger', 'Bollinger Bands', 'Middle = SMA(20); Upper = SMA(20) + 2σ; Lower = SMA(20) - 2σ', inp, ['indicator_bb_upper', 'indicator_bb_middle', 'indicator_bb_lower'], 'twelve_data'),
      };
    },
  },
  {
    id: 'support_20d',
    name: '20-Day Support',
    category: 'technical',
    formula: 'min(low_price, past 20 trading days)',
    inputs: ['ohlcv_lows_20d'],
    data_sources: ['ohlcv_repo'],
    unit: 'currency',
    precision: 2,
    compute: (inp) => {
      const lows = inp.ohlcv_lows_20d as number[] | undefined;
      if (!lows || lows.length === 0) return null;
      const value = Math.min(...lows);
      return {
        value,
        provenance: makeProvenance('support_20d', '20-Day Support', 'min(low_price, past 20 trading days)', inp, ['ohlcv_lows_20d'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'resistance_20d',
    name: '20-Day Resistance',
    category: 'technical',
    formula: 'max(high_price, past 20 trading days)',
    inputs: ['ohlcv_highs_20d'],
    data_sources: ['ohlcv_repo'],
    unit: 'currency',
    precision: 2,
    compute: (inp) => {
      const highs = inp.ohlcv_highs_20d as number[] | undefined;
      if (!highs || highs.length === 0) return null;
      const value = Math.max(...highs);
      return {
        value,
        provenance: makeProvenance('resistance_20d', '20-Day Resistance', 'max(high_price, past 20 trading days)', inp, ['ohlcv_highs_20d'], 'ohlcv_repo'),
      };
    },
  },

  // ── Risk Metrics ───────────────────────────────────────────────────────────

  {
    id: 'volatility',
    name: 'Annualized Volatility',
    category: 'risk',
    formula: 'std(daily_returns) × √252',
    inputs: ['ohlcv_daily_returns'],
    data_sources: ['ohlcv_repo'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const returns = inp.ohlcv_daily_returns as number[] | undefined;
      if (!returns || returns.length < 20) return null;
      const value = computeVolatility(returns);
      return {
        value,
        provenance: makeProvenance('volatility', 'Annualized Volatility', 'std(daily_returns) × √252', inp, ['ohlcv_daily_returns'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'beta',
    name: 'Beta (vs SPY)',
    category: 'risk',
    formula: 'cov(asset_returns, market_returns) / var(market_returns)',
    inputs: ['ohlcv_daily_returns', 'ohlcv_market_returns'],
    data_sources: ['ohlcv_repo'],
    unit: 'ratio',
    precision: 2,
    compute: (inp) => {
      const assetReturns = inp.ohlcv_daily_returns as number[] | undefined;
      const marketReturns = inp.ohlcv_market_returns as number[] | undefined;
      if (!assetReturns || !marketReturns || assetReturns.length < 20) return null;
      const value = computeBeta(assetReturns, marketReturns);
      return {
        value,
        provenance: makeProvenance('beta', 'Beta (vs SPY)', 'cov(asset_returns, market_returns) / var(market_returns)', inp, ['ohlcv_daily_returns', 'ohlcv_market_returns'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'sharpe',
    name: 'Sharpe Ratio',
    category: 'risk',
    formula: '(annualized_return - risk_free_rate) / annualized_volatility',
    inputs: ['ohlcv_daily_returns'],
    data_sources: ['ohlcv_repo'],
    unit: 'ratio',
    precision: 2,
    compute: (inp) => {
      const returns = inp.ohlcv_daily_returns as number[] | undefined;
      if (!returns || returns.length < 20) return null;
      const value = computeSharpe(returns, 0.05);
      return {
        value,
        provenance: makeProvenance('sharpe', 'Sharpe Ratio', '(annualized_return - rf) / annualized_volatility', inp, ['ohlcv_daily_returns'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'sortino',
    name: 'Sortino Ratio',
    category: 'risk',
    formula: '(annualized_return - MAR) / downside_deviation',
    inputs: ['ohlcv_daily_returns'],
    data_sources: ['ohlcv_repo'],
    unit: 'ratio',
    precision: 2,
    compute: (inp) => {
      const returns = inp.ohlcv_daily_returns as number[] | undefined;
      if (!returns || returns.length < 20) return null;
      const value = computeSortino(returns, 0.0);
      return {
        value,
        provenance: makeProvenance('sortino', 'Sortino Ratio', '(annualized_return - MAR) / downside_deviation', inp, ['ohlcv_daily_returns'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'var_95',
    name: 'Value at Risk (95%)',
    category: 'risk',
    formula: 'percentile(daily_returns, 5th) × √(holding_period)',
    inputs: ['ohlcv_daily_returns'],
    data_sources: ['ohlcv_repo'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const returns = inp.ohlcv_daily_returns as number[] | undefined;
      if (!returns || returns.length < 20) return null;
      const value = computeVaR(returns, 0.95);
      return {
        value,
        provenance: makeProvenance('var_95', 'Value at Risk (95%)', 'percentile(daily_returns, 5th)', inp, ['ohlcv_daily_returns'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'cvar_95',
    name: 'Conditional VaR (95%)',
    category: 'risk',
    formula: 'mean(daily_returns where return < VaR_95)',
    inputs: ['ohlcv_daily_returns'],
    data_sources: ['ohlcv_repo'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const returns = inp.ohlcv_daily_returns as number[] | undefined;
      if (!returns || returns.length < 20) return null;
      const value = computeCVaR(returns, 0.95);
      return {
        value,
        provenance: makeProvenance('cvar_95', 'Conditional VaR (95%)', 'mean(returns where return < VaR_95)', inp, ['ohlcv_daily_returns'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'max_drawdown',
    name: 'Maximum Drawdown',
    category: 'performance',
    formula: 'max((peak_value - trough_value) / peak_value) × 100',
    inputs: ['ohlcv_close_prices'],
    data_sources: ['ohlcv_repo'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const closes = inp.ohlcv_close_prices as number[] | undefined;
      if (!closes || closes.length < 5) return null;
      const value = computeMaxDrawdown(closes);
      return {
        value,
        provenance: makeProvenance('max_drawdown', 'Maximum Drawdown', 'max((peak - trough) / peak) × 100', inp, ['ohlcv_close_prices'], 'ohlcv_repo'),
      };
    },
  },
  {
    id: 'total_return',
    name: 'Total Return',
    category: 'performance',
    formula: '(end_price - start_price) / start_price × 100',
    inputs: ['ohlcv_close_prices'],
    data_sources: ['ohlcv_repo'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const closes = inp.ohlcv_close_prices as number[] | undefined;
      if (!closes || closes.length < 2) return null;
      const start = closes[0]!;
      const end = closes[closes.length - 1]!;
      if (start === 0) return null;
      const value = ((end - start) / start) * 100;
      return {
        value,
        provenance: makeProvenance('total_return', 'Total Return', '(end_price - start_price) / start_price × 100', inp, ['ohlcv_close_prices'], 'ohlcv_repo'),
      };
    },
  },

  // ── Sentiment / Economic ───────────────────────────────────────────────────

  {
    id: 'fear_greed',
    name: 'Fear & Greed Index',
    category: 'sentiment',
    formula: 'Direct from sentiment API (CNN Fear & Greed composite)',
    inputs: ['sentiment_fear_greed'],
    data_sources: ['market_repo'],
    unit: 'index',
    precision: 0,
    compute: (inp) => {
      const v = num(inp, 'sentiment_fear_greed');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('fear_greed', 'Fear & Greed Index', 'Composite sentiment index (0=Extreme Fear, 100=Extreme Greed)', inp, ['sentiment_fear_greed'], 'market_repo'),
      };
    },
  },
  {
    id: 'gdp_growth',
    name: 'GDP Growth Rate',
    category: 'economic',
    formula: 'Direct from economic data provider (quarterly, annualized)',
    inputs: ['economic_gdp'],
    data_sources: ['economic_indicator_repo'],
    unit: 'percent',
    precision: 1,
    compute: (inp) => {
      const v = num(inp, 'economic_gdp');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('gdp_growth', 'GDP Growth Rate', 'Quarterly GDP growth rate (annualized)', inp, ['economic_gdp'], 'economic_indicator_repo'),
      };
    },
  },
  {
    id: 'cpi',
    name: 'CPI (Consumer Price Index)',
    category: 'economic',
    formula: 'Direct from economic data provider (year-over-year %)',
    inputs: ['economic_cpi'],
    data_sources: ['economic_indicator_repo'],
    unit: 'percent',
    precision: 1,
    compute: (inp) => {
      const v = num(inp, 'economic_cpi');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('cpi', 'CPI', 'Consumer Price Index (YoY %)', inp, ['economic_cpi'], 'economic_indicator_repo'),
      };
    },
  },
  {
    id: 'fed_rate',
    name: 'Federal Funds Rate',
    category: 'economic',
    formula: 'Direct from economic data provider (target upper bound)',
    inputs: ['economic_fed_rate'],
    data_sources: ['economic_indicator_repo'],
    unit: 'percent',
    precision: 2,
    compute: (inp) => {
      const v = num(inp, 'economic_fed_rate');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('fed_rate', 'Federal Funds Rate', 'Fed Funds target rate (upper bound)', inp, ['economic_fed_rate'], 'economic_indicator_repo'),
      };
    },
  },
  {
    id: 'unemployment',
    name: 'Unemployment Rate',
    category: 'economic',
    formula: 'Direct from economic data provider (monthly, seasonally adjusted)',
    inputs: ['economic_unemployment'],
    data_sources: ['economic_indicator_repo'],
    unit: 'percent',
    precision: 1,
    compute: (inp) => {
      const v = num(inp, 'economic_unemployment');
      if (v == null) return null;
      return {
        value: v,
        provenance: makeProvenance('unemployment', 'Unemployment Rate', 'Unemployment rate (seasonally adjusted)', inp, ['economic_unemployment'], 'economic_indicator_repo'),
      };
    },
  },
];

// ─── Registry ───────────────────────────────────────────────────────────────

const METRIC_REGISTRY = new Map<string, MetricDefinition>();
for (const def of DEFINITIONS) {
  METRIC_REGISTRY.set(def.id, def);
}

export function getMetricDefinition(id: string): MetricDefinition | undefined {
  return METRIC_REGISTRY.get(id);
}

export function getMetricDefinitions(ids: string[]): MetricDefinition[] {
  return ids.map(id => METRIC_REGISTRY.get(id)).filter(Boolean) as MetricDefinition[];
}

export function getAllMetricIds(): string[] {
  return [...METRIC_REGISTRY.keys()];
}

export function getMetricsByCategory(category: MetricCategory): MetricDefinition[] {
  return [...METRIC_REGISTRY.values()].filter(d => d.category === category);
}

export { METRIC_REGISTRY };

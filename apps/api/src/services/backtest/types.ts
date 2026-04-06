/**
 * Backtest Engine — Type Definitions
 *
 * Inspired by:
 *   - QuantConnect/LEAN: Modular pipeline (Alpha → Portfolio → Risk → Execution)
 *   - Backtrader: Event-driven lifecycle (next, notify_order, notify_trade)
 *   - VectorBT: Vectorized performance metrics
 *   - Zipline: Point-in-time data access (anti look-ahead bias)
 *
 * Design principles:
 *   1. No look-ahead bias — strategies see only past + current bar
 *   2. Realistic execution — slippage, commission, partial fills
 *   3. Full provenance — every signal, order, fill is logged
 *   4. Strategy-agnostic — pluggable strategy interface
 *   5. Comprehensive analytics — Sharpe, Sortino, Monte Carlo, walk-forward
 */

// ─── OHLCV Bar ─────────────────────────────────────────────────────────────

export interface Bar {
  date: string;           // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// ─── Data Feed ─────────────────────────────────────────────────────────────

/**
 * Point-in-time data feed that prevents look-ahead bias.
 * At each step, only bars up to (and including) the current index are visible.
 */
export interface IDataFeed {
  readonly symbol: string;
  readonly bars: readonly Bar[];
  readonly length: number;

  /** Current bar index (0-based). */
  readonly currentIndex: number;

  /** Current bar. */
  current(): Bar;

  /** Advance to the next bar. Returns false if exhausted. */
  advance(): boolean;

  /** Get the last N bars (inclusive of current). Never returns future bars. */
  lookback(n: number): Bar[];

  /** Get closing prices for the last N bars. */
  closes(n: number): number[];

  /** Simple Moving Average of close prices over window N. */
  sma(period: number): number | null;

  /** Exponential Moving Average of close prices over window N. */
  ema(period: number): number | null;

  /** RSI over N periods. */
  rsi(period: number): number | null;

  /** MACD (fast, slow, signal). Returns { macd, signal, histogram } or null. */
  macd(fast?: number, slow?: number, signal?: number): { macd: number; signal: number; histogram: number } | null;

  /** Bollinger Bands (period, stdDevMultiplier). Returns { upper, middle, lower } or null. */
  bollinger(period?: number, mult?: number): { upper: number; middle: number; lower: number } | null;

  /** Average True Range over N periods. */
  atr(period: number): number | null;

  // ─── Extended Indicators (Phase 1 expansion) ───────────────────────

  /** Double Exponential Moving Average. */
  dema(period: number): number | null;

  /** Volume Weighted Average Price. */
  vwap(): number | null;

  /** Stochastic Oscillator. Returns { k, d } or null. */
  stochastic(kPeriod?: number, kSmooth?: number, dPeriod?: number): { k: number; d: number } | null;

  /** Average Directional Index (trend strength). */
  adx(period?: number): number | null;

  /** Williams %R (momentum oscillator, -100 to 0). */
  williamsR(period?: number): number | null;

  /** Commodity Channel Index. */
  cci(period?: number): number | null;

  /** On-Balance Volume. */
  obv(): number | null;

  /** Parabolic SAR. Returns { sar, trend } or null. */
  parabolicSAR(step?: number, max?: number): { sar: number; trend: 'up' | 'down' } | null;

  /** Ichimoku Cloud. Returns { tenkan, kijun, senkouA, senkouB, chikou } or null. */
  ichimoku(tenkanPeriod?: number, kijunPeriod?: number, senkouBPeriod?: number): {
    tenkan: number; kijun: number; senkouA: number; senkouB: number; chikou: number;
  } | null;

  /** Keltner Channels (EMA ± ATR * mult). Returns { upper, middle, lower } or null. */
  keltnerChannels(emaPeriod?: number, atrPeriod?: number, mult?: number): { upper: number; middle: number; lower: number } | null;

  /** Donchian Channels (N-period high/low). Returns { upper, middle, lower } or null. */
  donchianChannels(period?: number): { upper: number; middle: number; lower: number } | null;

  /** TRIX (triple-smoothed EMA rate of change). */
  trix(period?: number): number | null;

  /** Reset feed to beginning. */
  reset(): void;
}

// ─── Order & Execution ─────────────────────────────────────────────────────

export type OrderSide = 'buy' | 'sell';

export type OrderType = 'market' | 'limit' | 'stop' | 'stop_limit';

export type OrderStatus = 'pending' | 'filled' | 'partial' | 'cancelled' | 'rejected';

export interface Order {
  id: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  limitPrice?: number;    // for limit / stop_limit
  stopPrice?: number;     // for stop / stop_limit
  status: OrderStatus;
  createdAt: string;      // bar date when order was placed
  filledAt?: string;      // bar date when order was filled
  filledPrice?: number;
  filledQuantity?: number;
  commission?: number;
  slippage?: number;
}

export interface Fill {
  orderId: string;
  symbol: string;
  side: OrderSide;
  quantity: number;
  price: number;          // execution price (after slippage)
  commission: number;
  slippage: number;       // price impact from slippage model
  timestamp: string;
}

// ─── Position & Portfolio ──────────────────────────────────────────────────

export interface Position {
  symbol: string;
  quantity: number;       // positive = long, negative = short
  avgCostBasis: number;
  marketValue: number;
  unrealizedPnL: number;
  unrealizedPnLPct: number;
}

export interface PortfolioSnapshot {
  date: string;
  equity: number;         // cash + market value of all positions
  cash: number;
  marketValue: number;    // sum of position market values
  positions: Position[];
  dailyReturn: number;    // percent
  drawdown: number;       // percent from peak
}

// ─── Trades (round-trip) ───────────────────────────────────────────────────

export interface Trade {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  entryDate: string;
  entryPrice: number;
  exitDate: string;
  exitPrice: number;
  quantity: number;
  pnl: number;
  pnlPct: number;
  holdingDays: number;
  commission: number;
  mae: number;            // Maximum Adverse Excursion (worst intra-trade loss %)
  mfe: number;            // Maximum Favorable Excursion (best intra-trade gain %)
}

// ─── Strategy Interface ────────────────────────────────────────────────────

export type SignalAction = 'buy' | 'sell' | 'short' | 'cover' | 'hold';

export interface Signal {
  action: SignalAction;
  symbol: string;
  /** Position sizing: 0-1 as fraction of equity, or absolute shares if > 1. */
  size: number;
  /** Optional limit/stop prices for non-market orders. */
  orderType?: OrderType;
  limitPrice?: number;
  stopPrice?: number;
  /** Reason string for provenance. */
  reason?: string;
}

/**
 * Strategy interface — implement this to create a custom strategy.
 *
 * Lifecycle:
 *   1. init()    — called once with config, set up internal state
 *   2. warmup()  — returns number of bars needed before signals are valid
 *   3. next()    — called on each bar, return signals
 *   4. onFill()  — called when an order is filled (optional)
 */
export interface IStrategy {
  readonly name: string;
  readonly description: string;

  /** Initialize with user-provided parameters. */
  init(params: StrategyParams): void;

  /** Minimum bars needed before strategy can generate signals. */
  warmup(): number;

  /**
   * Called on each bar. Return signals to place orders.
   * The DataFeed is positioned at the current bar.
   * MUST NOT access future data (the DataFeed enforces this).
   */
  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[];

  /** Called when an order is filled. Optional — for strategies that need fill feedback. */
  onFill?(fill: Fill, portfolio: PortfolioSnapshot): void;
}

export interface StrategyParams {
  [key: string]: unknown;
}

// ─── Broker Interface ─────────────────────────────────────────────────

/**
 * Abstract broker interface — implemented by SimulatedBroker (backtest)
 * and AlpacaBroker (live trading, Phase 5).
 */
export interface IBroker {
  /** Submit an order. Returns the order object, or null if rejected. */
  submitOrder(
    symbol: string,
    side: OrderSide,
    quantity: number,
    type?: OrderType,
    opts?: { limitPrice?: number; stopPrice?: number; currentDate?: string },
  ): Order | null;

  /** Process pending orders against the given bar. Returns fills. */
  processOrders(bar: Bar, avgVolume?: number): Fill[];

  /** Get quantity of a specific position. */
  getPositionQuantity(symbol: string): number;

  /** Check if a position exists for symbol. */
  hasPosition(symbol: string): boolean;

  /** Get current cash balance. */
  getCash(): number;

  /** Get total equity given current prices. */
  getEquity(currentPrices: Map<string, number>): number;

  /** Get portfolio snapshot. */
  getSnapshot(date: string, currentPrices: Map<string, number>, prevEquity: number): PortfolioSnapshot;

  /** Get all pending orders. */
  getPendingOrders(): Order[];

  /** Get all completed fills. */
  getFills(): Fill[];

  /** Get all completed round-trip trades. */
  getCompletedTrades(): Trade[];

  /** Update MAE/MFE tracking for open trades. */
  updateTradeExcursions(currentPrices: Map<string, number>): void;

  /** Cancel all pending orders, optionally for a specific symbol. */
  cancelAllPending(symbol?: string): void;

  /** Submit a target-percent order: set position to fraction of equity. */
  submitTargetPctOrder(
    symbol: string,
    targetPct: number,
    currentPrice: number,
    currentDate: string,
  ): Order | null;
}

// ─── Multi-Asset Data Feed ────────────────────────────────────────────

/**
 * Synchronized multi-symbol data feed.
 * Aligns bars across symbols by date and provides per-symbol IDataFeed access.
 */
export interface IMultiDataFeed {
  /** All symbols in this feed. */
  getSymbols(): string[];

  /** Get the IDataFeed for a specific symbol. */
  getFeed(symbol: string): IDataFeed;

  /** Current date across all feeds. */
  currentDate(): string;

  /** Advance all feeds to the next date. Returns false if exhausted. */
  advance(): boolean;

  /** Reset all feeds to the beginning. */
  reset(): void;
}

// ─── Clock Interface ────────────────────────────────────���─────────────

/**
 * Clock abstraction — BacktestClock for simulation, LiveClock for real-time.
 */
export interface IClock {
  now(): Date;
  isMarketOpen(): boolean;
}

// ─── Cost Model ────────────────────────────────────────────────────────────

export interface SlippageModel {
  type: 'fixed' | 'percentage' | 'volume_impact';
  /** Fixed: absolute price impact per share. Percentage: fraction (0.001 = 0.1%). */
  value: number;
}

export interface CommissionModel {
  type: 'per_trade' | 'per_share' | 'percentage';
  /** Per-trade: flat fee. Per-share: fee per share. Percentage: fraction of trade value. */
  value: number;
  minimum?: number;       // minimum commission per order
}

// ─── Engine Configuration ──────────────────────────────────────────────────

export interface BacktestConfig {
  /** Symbol(s) to backtest. */
  symbols: string[];

  /** Strategy to run. */
  strategy: string;

  /** Strategy-specific parameters. */
  strategyParams: StrategyParams;

  /** Initial portfolio cash. */
  initialCapital: number;

  /** Date range. */
  startDate: string;      // YYYY-MM-DD
  endDate: string;        // YYYY-MM-DD

  /** Benchmark symbol for relative metrics. Default: SPY. */
  benchmark?: string;

  /** Cost models. */
  slippage?: SlippageModel;
  commission?: CommissionModel;

  /** Risk limits. */
  maxPositionSize?: number;     // max fraction of equity per position (0-1)
  maxDrawdownStop?: number;     // stop backtest if drawdown exceeds this %
  maxOpenPositions?: number;    // max concurrent positions

  /** Data frequency. */
  timeframe?: 'daily' | 'weekly' | 'monthly';

  /** Margin configuration (enables short selling and leverage). */
  margin?: {
    enabled: boolean;
    initialMarginReq?: number;      // default 0.5
    maintenanceMarginReq?: number;   // default 0.25
    maxLeverage?: number;            // default 2.0
    borrowRate?: number;             // default 0.05
    shortBorrowRate?: number;        // default 0.02
  };
}

// ─── Backtest Results ──────────────────────────────────────────────────────

export interface PerformanceMetrics {
  totalReturn: number;          // %
  annualizedReturn: number;     // %
  maxDrawdown: number;          // % (positive number)
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  volatility: number;           // annualized %
  winRate: number;              // %
  profitFactor: number;
  payoffRatio: number;          // avg win / avg loss
  totalTrades: number;
  avgTradePnL: number;         // $
  avgHoldingDays: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  expectancy: number;           // avg $ per trade
  sqn: number;                  // System Quality Number
  var95: number;                // Value at Risk (95%) daily %
  cvar95: number;               // Conditional VaR (95%) daily %
  beta: number;                 // vs benchmark
  alpha: number;                // vs benchmark annualized %
  informationRatio: number;     // risk-adjusted active return
  tailRatio: number;            // 95th percentile gain / 5th percentile loss
  omegaRatio: number;           // probability-weighted gain/loss ratio
}

export interface MonteCarloResult {
  /** Number of simulations run. */
  numSimulations: number;
  /** Distribution of final equity values. */
  equityDistribution: {
    p5: number;
    p25: number;
    p50: number;    // median
    p75: number;
    p95: number;
  };
  /** Distribution of max drawdowns. */
  drawdownDistribution: {
    p5: number;
    p25: number;
    p50: number;
    p75: number;
    p95: number;
  };
  /** Probability of ruin (equity drops below threshold). */
  probabilityOfRuin: number;
  /** Expected max drawdown at 95% confidence. */
  expectedMaxDrawdown95: number;
}

export interface WalkForwardResult {
  /** Number of walk-forward windows. */
  windows: number;
  /** In-sample vs out-of-sample results per window. */
  windowResults: Array<{
    inSample: { startDate: string; endDate: string; sharpe: number; return: number };
    outOfSample: { startDate: string; endDate: string; sharpe: number; return: number };
  }>;
  /** Walk-forward efficiency: OOS Sharpe / IS Sharpe. */
  efficiency: number;
  /** Combined out-of-sample equity curve. */
  oosEquityCurve: Array<{ date: string; value: number }>;
  /** Combined OOS metrics. */
  oosMetrics: PerformanceMetrics;
}

export interface BacktestResult {
  config: BacktestConfig;
  metrics: PerformanceMetrics;
  benchmarkMetrics: PerformanceMetrics | null;

  /** Benchmark (buy-and-hold) equity curve. */
  benchmarkEquityCurve: PortfolioSnapshot[];

  /** Daily portfolio snapshots. */
  equityCurve: PortfolioSnapshot[];

  /** All completed round-trip trades. */
  trades: Trade[];

  /** All order fills. */
  fills: Fill[];

  /** Monthly returns grid [year][month]. */
  monthlyReturns: Array<{ year: number; month: number; return: number }>;

  /** Drawdown series. */
  drawdownSeries: Array<{ date: string; drawdown: number }>;

  /** Monte Carlo simulation (optional). */
  monteCarlo?: MonteCarloResult;

  /** Walk-forward optimization (optional). */
  walkForward?: WalkForwardResult;

  /** Execution metadata. */
  executionTimeMs: number;
  totalBarsProcessed: number;
  warnings: string[];
}

// ─── Strategy Registry ─────────────────────────────────────────────────────

export interface StrategyDefinition {
  id: string;
  name: string;
  description: string;
  category: 'trend' | 'momentum' | 'mean_reversion' | 'volatility' | 'composite';
  /** Default parameters with descriptions. */
  defaultParams: Record<string, { value: unknown; description: string; min?: number; max?: number }>;
  /** Factory function to create strategy instance. */
  create: () => IStrategy;
}

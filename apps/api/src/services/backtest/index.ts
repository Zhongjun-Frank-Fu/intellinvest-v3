/**
 * Backtest Module — Public API
 *
 * Usage:
 *   import { BacktestEngine, listStrategies } from './services/backtest/index.js';
 *
 *   const engine = new BacktestEngine();
 *   const result = await engine.run(config, bars);
 */

export { BacktestEngine } from './engine.js';
export { MultiAssetEngine } from './multi-engine.js';
export type { MultiAssetConfig, MultiAssetResult } from './multi-engine.js';
export { MultiDataFeed } from './multi-data-feed.js';
export { DataFeed } from './data-feed.js';
export { IndicatorCache } from './indicators.js';
export { SimulatedBroker, resetBrokerIds } from './broker.js';
export { createBroker, createDataFeed, BacktestClock } from './factory.js';
export { MarginAccount, DEFAULT_MARGIN_CONFIG } from './margin.js';
export type { MarginConfig } from './margin.js';
export { STRATEGY_REGISTRY, getStrategyDefinition, listStrategies } from './strategies/index.js';
export { computePerformanceMetrics, computeMonthlyReturns } from './analytics/performance.js';
export { runMonteCarlo, runBootstrapMonteCarlo } from './analytics/monte-carlo.js';
export type { BootstrapResult } from './analytics/monte-carlo.js';
export { generateWindows, assembleWalkForwardResult } from './analytics/walk-forward.js';
export { ParameterOptimizer } from './optimizer.js';
export type { ParamRange, OptimizerConfig, OptimizerTrialResult, OptimizerResult, WalkForwardOptimizerResult } from './optimizer.js';

// ─── Live Trading ──────────────────────────────────────────────────
export { LiveClock, AlpacaBroker, LiveDataFeed, LiveEngine } from './live/index.js';
export type {
  AlpacaConfig, AlpacaAccount, AlpacaPosition,
  LiveDataFeedConfig, LiveEngineConfig, LiveEngineStatus, LiveInterval,
} from './live/index.js';

export {
  backtestRunSchema,
  walkForwardSchema,
  pipelineBacktestSchema,
  slippageSchema,
  commissionSchema,
  isValidStrategy,
  validStrategyIds,
  backtestConfigSchema,
} from './schemas.js';

export type {
  BacktestRunInput,
  WalkForwardInput,
  PipelineBacktestInput,
  BacktestConfigInput,
} from './schemas.js';

export type {
  Bar,
  Order,
  Fill,
  Position,
  PortfolioSnapshot,
  Trade,
  Signal,
  SignalAction,
  IStrategy,
  IDataFeed,
  IBroker,
  IMultiDataFeed,
  IClock,
  StrategyParams,
  SlippageModel,
  CommissionModel,
  BacktestConfig,
  BacktestResult,
  PerformanceMetrics,
  MonteCarloResult,
  WalkForwardResult,
  StrategyDefinition,
} from './types.js';

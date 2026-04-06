/**
 * Live Trading Module — Public API
 *
 * Provides real-time trading capabilities using the same strategy
 * interface as backtesting, ensuring consistent behavior.
 */

export { LiveClock } from './clock.js';
export { AlpacaBroker } from './alpaca-broker.js';
export type { AlpacaConfig, AlpacaAccount, AlpacaPosition } from './alpaca-broker.js';
export { LiveDataFeed } from './live-data-feed.js';
export type { LiveDataFeedConfig } from './live-data-feed.js';
export { LiveEngine } from './engine.js';
export type { LiveEngineConfig, LiveEngineStatus, LiveInterval } from './engine.js';

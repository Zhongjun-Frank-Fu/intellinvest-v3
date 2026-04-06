/**
 * Strategy Registry — All built-in strategy templates.
 *
 * Each strategy implements the IStrategy interface with:
 *   - init(params)  → configure from user parameters
 *   - warmup()      → minimum bars before signals are valid
 *   - next(feed, portfolio) → return signals on each bar
 *
 * Strategies are registered in STRATEGY_REGISTRY for lookup by id.
 */

export { SmaCrossoverStrategy } from './sma-crossover.js';
export { MacdStrategy } from './macd-strategy.js';
export { RsiStrategy } from './rsi-strategy.js';
export { BollingerStrategy } from './bollinger-strategy.js';
export { MomentumStrategy } from './momentum-strategy.js';
export { MeanReversionStrategy } from './mean-reversion.js';
export { DualThrustStrategy } from './dual-thrust.js';
export { TurtleStrategy } from './turtle-strategy.js';
export { AdxTrendStrategy } from './adx-trend.js';
export { StochasticRsiStrategy } from './stochastic-rsi.js';
export { KeltnerBreakoutStrategy } from './keltner-breakout.js';
export { IchimokuCloudStrategy } from './ichimoku-cloud.js';

import type { StrategyDefinition } from '../types.js';
import { SmaCrossoverStrategy } from './sma-crossover.js';
import { MacdStrategy } from './macd-strategy.js';
import { RsiStrategy } from './rsi-strategy.js';
import { BollingerStrategy } from './bollinger-strategy.js';
import { MomentumStrategy } from './momentum-strategy.js';
import { MeanReversionStrategy } from './mean-reversion.js';
import { DualThrustStrategy } from './dual-thrust.js';
import { TurtleStrategy } from './turtle-strategy.js';
import { AdxTrendStrategy } from './adx-trend.js';
import { StochasticRsiStrategy } from './stochastic-rsi.js';
import { KeltnerBreakoutStrategy } from './keltner-breakout.js';
import { IchimokuCloudStrategy } from './ichimoku-cloud.js';

export const STRATEGY_REGISTRY = new Map<string, StrategyDefinition>([
  ['sma_crossover', {
    id: 'sma_crossover',
    name: 'SMA Crossover',
    description: 'Buy when fast SMA crosses above slow SMA; sell on reverse cross. Classic trend-following strategy.',
    category: 'trend',
    defaultParams: {
      fastPeriod: { value: 10, description: 'Fast SMA period', min: 2, max: 100 },
      slowPeriod: { value: 30, description: 'Slow SMA period', min: 5, max: 200 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new SmaCrossoverStrategy(),
  }],

  ['macd', {
    id: 'macd',
    name: 'MACD Signal',
    description: 'Buy when MACD crosses above signal line; sell on reverse. Captures momentum shifts.',
    category: 'momentum',
    defaultParams: {
      fastPeriod: { value: 12, description: 'MACD fast EMA', min: 2, max: 50 },
      slowPeriod: { value: 26, description: 'MACD slow EMA', min: 5, max: 100 },
      signalPeriod: { value: 9, description: 'Signal line EMA', min: 2, max: 30 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new MacdStrategy(),
  }],

  ['rsi', {
    id: 'rsi',
    name: 'RSI Overbought/Oversold',
    description: 'Buy when RSI drops below oversold level; sell when RSI rises above overbought. Mean-reversion strategy.',
    category: 'mean_reversion',
    defaultParams: {
      period: { value: 14, description: 'RSI period', min: 2, max: 50 },
      overbought: { value: 70, description: 'Overbought threshold', min: 55, max: 90 },
      oversold: { value: 30, description: 'Oversold threshold', min: 10, max: 45 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new RsiStrategy(),
  }],

  ['bollinger', {
    id: 'bollinger',
    name: 'Bollinger Band Squeeze',
    description: 'Buy on lower band touch (mean reversion) or upper band breakout (momentum). Adapts to volatility.',
    category: 'volatility',
    defaultParams: {
      period: { value: 20, description: 'Bollinger period', min: 5, max: 50 },
      stdDev: { value: 2.0, description: 'Standard deviation multiplier', min: 1.0, max: 3.0 },
      mode: { value: 'reversion', description: 'reversion (buy low band) or breakout (buy upper break)' },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new BollingerStrategy(),
  }],

  ['momentum', {
    id: 'momentum',
    name: 'Price Momentum',
    description: 'Buy when N-day return exceeds threshold; sell when momentum reverses. Trend-following with momentum confirmation.',
    category: 'momentum',
    defaultParams: {
      lookbackDays: { value: 20, description: 'Momentum lookback period', min: 5, max: 120 },
      entryThreshold: { value: 0.05, description: 'Minimum return to enter (5%)', min: 0.01, max: 0.30 },
      exitThreshold: { value: -0.03, description: 'Return threshold to exit (-3%)', min: -0.20, max: -0.01 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new MomentumStrategy(),
  }],

  ['mean_reversion', {
    id: 'mean_reversion',
    name: 'Mean Reversion (Z-Score)',
    description: 'Buy when price Z-score drops below -N; sell when it reverts to +N. Statistical arbitrage approach.',
    category: 'mean_reversion',
    defaultParams: {
      lookbackDays: { value: 20, description: 'Z-score calculation window', min: 10, max: 120 },
      entryZ: { value: -2.0, description: 'Z-score to enter long', min: -3.0, max: -0.5 },
      exitZ: { value: 0.0, description: 'Z-score to exit', min: -0.5, max: 1.5 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new MeanReversionStrategy(),
  }],

  ['dual_thrust', {
    id: 'dual_thrust',
    name: 'Dual Thrust Breakout',
    description: 'Breakout strategy using N-day high/low range. Enters on range expansion; exits on contraction or trailing stop.',
    category: 'trend',
    defaultParams: {
      lookbackDays: { value: 4, description: 'Range calculation lookback', min: 1, max: 20 },
      kUp: { value: 0.7, description: 'Upper breakout multiplier', min: 0.1, max: 1.5 },
      kDown: { value: 0.7, description: 'Lower breakout multiplier', min: 0.1, max: 1.5 },
      trailingStopPct: { value: 0.03, description: 'Trailing stop loss %', min: 0.01, max: 0.10 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new DualThrustStrategy(),
  }],

  ['turtle', {
    id: 'turtle',
    name: 'Turtle Breakout',
    description: 'Classic Turtle Trading: buy on N-day high breakout, ATR-based position sizing and stops. The legendary trend-following system.',
    category: 'trend',
    defaultParams: {
      entryPeriod: { value: 20, description: 'Donchian channel entry period', min: 10, max: 60 },
      exitPeriod: { value: 10, description: 'Donchian channel exit period', min: 5, max: 30 },
      atrPeriod: { value: 20, description: 'ATR period for sizing and stops', min: 10, max: 40 },
      riskPerTrade: { value: 0.01, description: 'Risk per trade as fraction of equity (1%)', min: 0.005, max: 0.03 },
      atrStopMultiplier: { value: 2.0, description: 'ATR multiplier for stop loss', min: 1.0, max: 4.0 },
    },
    create: () => new TurtleStrategy(),
  }],

  ['adx_trend', {
    id: 'adx_trend',
    name: 'ADX Trend Filter',
    description: 'Trade with the trend when ADX confirms strength. Uses EMA direction for entry/exit.',
    category: 'trend',
    defaultParams: {
      adxPeriod: { value: 14, description: 'ADX calculation period', min: 7, max: 50 },
      adxThreshold: { value: 25, description: 'Minimum ADX for trend confirmation', min: 15, max: 50 },
      fastEma: { value: 12, description: 'Fast EMA period', min: 5, max: 50 },
      slowEma: { value: 26, description: 'Slow EMA period', min: 10, max: 100 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new AdxTrendStrategy(),
  }],

  ['stochastic_rsi', {
    id: 'stochastic_rsi',
    name: 'Stochastic + RSI',
    description: 'Dual confirmation: Stochastic K/D crossover in oversold/overbought zone confirmed by RSI filter.',
    category: 'mean_reversion',
    defaultParams: {
      kPeriod: { value: 14, description: 'Stochastic %K period', min: 5, max: 30 },
      kSmooth: { value: 3, description: 'Stochastic %K smoothing', min: 1, max: 10 },
      dPeriod: { value: 3, description: 'Stochastic %D period', min: 1, max: 10 },
      rsiPeriod: { value: 14, description: 'RSI period', min: 5, max: 30 },
      overbought: { value: 80, description: 'Stochastic overbought threshold', min: 60, max: 95 },
      oversold: { value: 20, description: 'Stochastic oversold threshold', min: 5, max: 40 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new StochasticRsiStrategy(),
  }],

  ['keltner_breakout', {
    id: 'keltner_breakout',
    name: 'Keltner Channel Breakout',
    description: 'Buy when price breaks above upper Keltner channel (EMA + ATR). Exit at middle band.',
    category: 'volatility',
    defaultParams: {
      emaPeriod: { value: 20, description: 'EMA center line period', min: 5, max: 50 },
      atrPeriod: { value: 10, description: 'ATR period for channel width', min: 5, max: 30 },
      atrMult: { value: 1.5, description: 'ATR multiplier for channel width', min: 0.5, max: 3.0 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new KeltnerBreakoutStrategy(),
  }],

  ['ichimoku_cloud', {
    id: 'ichimoku_cloud',
    name: 'Ichimoku Cloud',
    description: 'Trade with the Ichimoku Cloud system: buy above cloud with Tenkan/Kijun bullish cross.',
    category: 'composite',
    defaultParams: {
      tenkanPeriod: { value: 9, description: 'Tenkan-sen (conversion line) period', min: 5, max: 20 },
      kijunPeriod: { value: 26, description: 'Kijun-sen (base line) period', min: 15, max: 60 },
      senkouBPeriod: { value: 52, description: 'Senkou Span B (leading span) period', min: 30, max: 120 },
      positionSize: { value: 0.95, description: 'Fraction of equity per trade', min: 0.1, max: 1.0 },
    },
    create: () => new IchimokuCloudStrategy(),
  }],
]);

export function getStrategyDefinition(id: string): StrategyDefinition | undefined {
  return STRATEGY_REGISTRY.get(id);
}

export function listStrategies(): StrategyDefinition[] {
  return [...STRATEGY_REGISTRY.values()];
}

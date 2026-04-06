/**
 * Backtest Shared Zod Schemas
 *
 * Single source of truth for backtest parameter validation.
 * Used by: routes.ts, backtest.pipeline.ts, backtest-trigger.ts
 */

import { z } from 'zod';
import {
  BACKTEST_DEFAULT_INITIAL_CAPITAL,
  BACKTEST_DEFAULT_COMMISSION_PCT,
} from '@intellinvest/config';
import { STRATEGY_REGISTRY } from './strategies/index.js';

// ─── Cost Model Schemas ───────────────────────────────────────────────────

export const slippageSchema = z.object({
  type: z.enum(['fixed', 'percentage', 'volume_impact']),
  value: z.number().min(0),
});

export const commissionSchema = z.object({
  type: z.enum(['per_trade', 'per_share', 'percentage']),
  value: z.number().min(0),
  minimum: z.number().min(0).optional(),
});

// ─── Core Backtest Run Schema ─────────────────────────────────────────────

export const backtestRunSchema = z.object({
  symbol: z.string().min(1).max(10).toUpperCase(),
  strategy: z.string().min(1),
  strategy_params: z.record(z.unknown()).optional(),
  initial_capital: z.number().min(100).max(100_000_000).optional().default(BACKTEST_DEFAULT_INITIAL_CAPITAL),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  benchmark: z.string().optional().default('SPY'),
  slippage: slippageSchema.optional(),
  commission: commissionSchema.optional(),
  max_position_size: z.number().min(0.01).max(1.0).optional(),
  max_drawdown_stop: z.number().min(1).max(100).optional(),
  include_monte_carlo: z.boolean().optional().default(true),
});

export const walkForwardSchema = backtestRunSchema.extend({
  num_windows: z.number().int().min(2).max(20).optional().default(5),
  in_sample_ratio: z.number().min(0.5).max(0.9).optional().default(0.7),
});

// ─── Pipeline Backtest Config Schema ──────────────────────────────────────

/** Lighter schema for Chat pipeline usage (symbol/dates come from PipelineInput). */
export const pipelineBacktestSchema = z.object({
  strategy: z.string().min(1).default('sma_crossover'),
  strategy_params: z.record(z.unknown()).optional(),
  initial_capital: z.number().min(100).optional().default(BACKTEST_DEFAULT_INITIAL_CAPITAL),
  commission_pct: z.number().min(0).max(1).optional().default(BACKTEST_DEFAULT_COMMISSION_PCT),
});

// ─── Backtest Config Update Schema ───────────────────────────────────────

/** Schema for PATCH /strategies/:id/backtest-config user input. */
export const backtestConfigSchema = z.object({
  strategy_type: z.string().refine(isValidStrategy, { message: 'Invalid strategy type' }),
  primary_ticker: z.string().min(1).max(10).toUpperCase().optional(),
  params: z.record(z.unknown()).optional(),
});

export type BacktestConfigInput = z.infer<typeof backtestConfigSchema>;

// ─── Helpers ──────────────────────────────────────────────────────────────

/** Validate that a strategy ID exists in the registry. */
export function isValidStrategy(id: string): boolean {
  return STRATEGY_REGISTRY.has(id);
}

/** Get all valid strategy IDs. */
export function validStrategyIds(): string[] {
  return [...STRATEGY_REGISTRY.keys()];
}

export type BacktestRunInput = z.infer<typeof backtestRunSchema>;
export type WalkForwardInput = z.infer<typeof walkForwardSchema>;
export type PipelineBacktestInput = z.infer<typeof pipelineBacktestSchema>;

/**
 * AnalyticsResolver (AN) — Resolves analytics/computation-heavy cards.
 *
 * Delegates to IAnalysisPipelineRegistry for backtest, risk analysis,
 * scenario analysis, and correlation cards.
 *
 * If no pipeline is registered for a card_type, returns a stub result
 * so the frontend can render a placeholder.
 *
 * FEAT-15 · CP-12
 */

import type { ResolverType } from '@intellinvest/config';
import type { ICardResolver, ResolverContext, ResolverResult, ResolverPartialUpdate } from './base-resolver.js';
import type { IAnalysisPipelineRegistry, PipelineInput } from './analysis-pipelines/index.js';

// ─── Analytics card types ──────────────────────────────────────────────────

const AN_CARD_TYPES = new Set([
  'backtest_result',
  'risk_analysis',
  'rebalance_analysis',
  'compliance_check',
]);

// ─── Intent → card_type mapping ────────────────────────────────────────────

const INTENT_CARD_MAP: Record<string, string> = {
  'backtest': 'backtest_result',
  'risk-analysis': 'risk_analysis',
  'rebalance': 'rebalance_analysis',
  'compliance-check': 'compliance_check',
};

// ─── AnalyticsResolver ─────────────────────────────────────────────────────

export class AnalyticsResolver implements ICardResolver {
  readonly type: ResolverType = 'AN';

  constructor(private readonly pipelineRegistry?: IAnalysisPipelineRegistry) {}

  canResolve(card_type: string): boolean {
    return AN_CARD_TYPES.has(card_type);
  }

  async resolve(ctx: ResolverContext): Promise<ResolverResult> {
    const cardType = INTENT_CARD_MAP[ctx.intent] ?? 'risk_analysis';

    // Extract symbols and params from entities
    const symbols = ctx.entities
      .filter(e => e.type === 'ticker' || e.type === 'symbol')
      .map(e => e.value.toUpperCase());

    const timeframe = ctx.entities.find(e => e.type === 'timeframe')?.value;

    const params: Record<string, unknown> = {};
    for (const entity of ctx.entities) {
      if (entity.type === 'param' || entity.type === 'config') {
        params[entity.value] = entity.confidence;
      }
    }

    // Merge upstream_data (waterfall mode)
    if (ctx.upstream_data) {
      Object.assign(params, ctx.upstream_data);
    }

    // Try pipeline registry
    const pipeline = this.pipelineRegistry?.getPipeline(cardType);
    if (pipeline) {
      const input: PipelineInput = {
        user_id: ctx.user_id,
        symbols: symbols.length > 0 ? symbols : ['SPY'],
        timeframe,
        params,
      };

      const start = Date.now();
      const result = await pipeline.run(input);
      const compute_ms = Date.now() - start;

      return {
        card_type: cardType,
        data: result.data,
        metadata: {
          data_source: result.metadata?.data_source ?? 'mock',
          degraded: result.metadata?.degraded ?? false,
          data_age_ms: compute_ms,
        },
      };
    }

    // No pipeline registered — return stub
    return {
      card_type: cardType,
      data: {
        symbols: symbols.length > 0 ? symbols : ['SPY'],
        timeframe: timeframe ?? '1Y',
        status: 'pipeline_not_available',
        message: `Analysis pipeline for ${cardType} is not yet configured`,
      },
      metadata: {
        data_source: 'mock',
        degraded: true,
      },
    };
  }

  async *resolveStreaming(ctx: ResolverContext): AsyncIterable<ResolverPartialUpdate> {
    const cardType = INTENT_CARD_MAP[ctx.intent] ?? 'risk_analysis';
    const symbols = ctx.entities
      .filter(e => e.type === 'ticker' || e.type === 'symbol')
      .map(e => e.value.toUpperCase());

    const pipeline = this.pipelineRegistry?.getPipeline(cardType);
    if (pipeline?.runStreaming) {
      const input: PipelineInput = {
        user_id: ctx.user_id,
        symbols: symbols.length > 0 ? symbols : ['SPY'],
        timeframe: ctx.entities.find(e => e.type === 'timeframe')?.value,
        params: {},
      };

      for await (const update of pipeline.runStreaming(input)) {
        if (update.phase === 'progress') {
          yield { phase: 'progress', progress: update.progress, message: update.message };
        } else if (update.phase === 'partial') {
          yield { phase: 'partial', data: update.data };
        } else {
          yield {
            phase: 'complete',
            result: {
              card_type: cardType,
              data: update.result.data,
              metadata: {
                data_source: update.result.metadata?.data_source ?? 'mock',
                degraded: update.result.metadata?.degraded ?? false,
              },
            },
          };
        }
      }
      return;
    }

    // Fallback to sync
    yield { phase: 'progress', progress: 0.3, message: 'Running analysis...' };
    const result = await this.resolve(ctx);
    yield { phase: 'complete', result };
  }
}

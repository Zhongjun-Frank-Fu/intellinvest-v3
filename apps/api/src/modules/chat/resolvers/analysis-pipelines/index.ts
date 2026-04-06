/**
 * IAnalysisPipeline + IAnalysisPipelineRegistry — Pluggable analysis pipeline interface.
 *
 * Each pipeline (backtest, scenario, risk-attribution, etc.) implements IAnalysisPipeline.
 * AnalyticsResolver delegates to the registry to find the correct pipeline for a card_type.
 *
 * FEAT-15 · CP-12
 */

// ─── Pipeline Types ────────────────────────────────────────────────────────

export interface PipelineInput {
  user_id: string;
  symbols: string[];
  timeframe?: string;
  params: Record<string, unknown>;
}

export interface PipelineResult {
  data: Record<string, unknown>;
  metadata?: {
    compute_ms?: number;
    data_source?: 'live' | 'cache' | 'mock';
    degraded?: boolean;
  };
}

export type PipelineProgressUpdate =
  | { phase: 'progress'; progress: number; message?: string }
  | { phase: 'partial'; data: Record<string, unknown> }
  | { phase: 'complete'; result: PipelineResult };

// ─── Pipeline Interface ────────────────────────────────────────────────────

export interface IAnalysisPipeline {
  /** Unique pipeline identifier (e.g., 'backtest', 'risk_analysis', 'scenario') */
  readonly id: string;

  /** Card types this pipeline can handle */
  canHandle(card_type: string): boolean;

  /** Run the analysis pipeline */
  run(input: PipelineInput): Promise<PipelineResult>;

  /** Streaming variant for long-running pipelines */
  runStreaming?(input: PipelineInput): AsyncIterable<PipelineProgressUpdate>;
}

// ─── Pipeline Registry ─────────────────────────────────────────────────────

export interface IAnalysisPipelineRegistry {
  register(pipeline: IAnalysisPipeline): void;
  getPipeline(card_type: string): IAnalysisPipeline | undefined;
  listPipelines(): string[];
}

export class AnalysisPipelineRegistry implements IAnalysisPipelineRegistry {
  private readonly pipelines: IAnalysisPipeline[] = [];

  register(pipeline: IAnalysisPipeline): void {
    this.pipelines.push(pipeline);
  }

  getPipeline(card_type: string): IAnalysisPipeline | undefined {
    return this.pipelines.find(p => p.canHandle(card_type));
  }

  listPipelines(): string[] {
    return this.pipelines.map(p => p.id);
  }
}

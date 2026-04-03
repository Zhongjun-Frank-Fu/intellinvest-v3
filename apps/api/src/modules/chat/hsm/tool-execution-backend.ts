/**
 * Tool Execution Backend — Abstraction layer between tool-executor and AI Orchestrator.
 *
 * Decouples the HSM tool execution from the concrete AIOrchestrator/Container,
 * enabling independent testing and future remote execution backends.
 *
 * P02-S5-T01
 */

export interface ToolExecutionInput {
  useCase: string;
  payload: unknown;
  userId: string;
  traceId: string;
}

export interface ToolExecutionOutput {
  output: unknown;
  tokens: number;
}

/**
 * Backend interface for executing AI tool calls.
 * Implementations: LocalToolBackend (in-process), future: RemoteToolBackend (queue-based).
 */
export interface IToolExecutionBackend {
  execute(input: ToolExecutionInput): Promise<ToolExecutionOutput>;
}

/**
 * Local tool backend — delegates directly to the in-process AIOrchestrator.
 */
export class LocalToolBackend implements IToolExecutionBackend {
  private orchestrator: {
    execute(params: {
      use_case: string;
      input: unknown;
      user_id: string;
      trace_id: string;
    }): Promise<{ output: unknown; usage?: { total_tokens?: number } }>;
  };

  constructor(orchestrator: {
    execute(params: {
      use_case: string;
      input: unknown;
      user_id: string;
      trace_id: string;
    }): Promise<{ output: unknown; usage?: { total_tokens?: number } }>;
  }) {
    this.orchestrator = orchestrator;
  }

  async execute(input: ToolExecutionInput): Promise<ToolExecutionOutput> {
    const result = await this.orchestrator.execute({
      use_case: input.useCase,
      input: input.payload,
      user_id: input.userId,
      trace_id: input.traceId,
    });
    return {
      output: result.output,
      tokens: result.usage?.total_tokens ?? 0,
    };
  }
}

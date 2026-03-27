import { eq, and, gte, sql } from 'drizzle-orm';
import { aiRuns } from '@intellinvest/domain/schema';
import type { DatabaseClient } from '@intellinvest/domain';

export interface TokenUsageRecord {
  use_case: string;
  input_tokens: number;
  output_tokens: number;
  provider_id: string;
  model_id: string;
  latency_ms: number;
  trace_id: string;
  prompt_id: string;
  prompt_version: string;
  input_hash: string;
  output_valid: boolean;
  fallback_used: boolean;
  error_message?: string;
}

export class TokenTracker {
  constructor(private db: DatabaseClient) {}

  async record(usage: TokenUsageRecord): Promise<string> {
    const [run] = await this.db
      .insert(aiRuns)
      .values({
        traceId: usage.trace_id,
        useCase: usage.use_case,
        promptId: usage.prompt_id,
        promptVersion: usage.prompt_version,
        providerId: usage.provider_id,
        modelId: usage.model_id,
        inputHash: usage.input_hash,
        outputValid: usage.output_valid,
        fallbackUsed: usage.fallback_used,
        latencyMs: usage.latency_ms,
        tokenInput: usage.input_tokens,
        tokenOutput: usage.output_tokens,
        errorMessage: usage.error_message ?? null,
      })
      .returning();
    return run!.id;
  }

  async getDailyUsage(date: string): Promise<number> {
    const result = await this.db
      .select({
        total: sql<number>`coalesce(sum(${aiRuns.tokenInput} + ${aiRuns.tokenOutput}), 0)`,
      })
      .from(aiRuns)
      .where(gte(aiRuns.createdAt, date));
    return Number(result[0]?.total ?? 0);
  }

  async getMonthlyUsage(yearMonth: string): Promise<number> {
    const result = await this.db
      .select({
        total: sql<number>`coalesce(sum(${aiRuns.tokenInput} + ${aiRuns.tokenOutput}), 0)`,
      })
      .from(aiRuns)
      .where(gte(aiRuns.createdAt, `${yearMonth}-01`));
    return Number(result[0]?.total ?? 0);
  }

  /** Get daily usage filtered by use_case. */
  async getDailyUsageByUseCase(date: string, useCase: string): Promise<number> {
    const result = await this.db
      .select({
        total: sql<number>`coalesce(sum(${aiRuns.tokenInput} + ${aiRuns.tokenOutput}), 0)`,
      })
      .from(aiRuns)
      .where(and(gte(aiRuns.createdAt, date), eq(aiRuns.useCase, useCase)));
    return Number(result[0]?.total ?? 0);
  }
}

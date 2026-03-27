import type { PromptSpec } from './types.js';
import type { PromptRegistry } from './registry.js';

/**
 * Repository interface for prompt version storage.
 * Matches the PromptRepository from @intellinvest/domain.
 */
export interface PromptStore {
  getActivePrompt(promptId: string): Promise<{
    promptId: string;
    version: string;
    useCase: string;
    systemPrompt: string;
    userTemplate: string;
    model: string;
    maxTokens: number;
    temperature: string;
    outputSchemaRef: string | null;
  } | null>;
}

/**
 * DbPromptRegistry — reads prompt specs from database with in-memory cache.
 * Falls back to the hardcoded PromptRegistry if DB lookup fails or returns null.
 *
 * Data Architecture v0.2 — Layer E (Operational / Config)
 */
export class DbPromptRegistry {
  private cache = new Map<string, { spec: PromptSpec; cachedAt: number }>();
  private readonly cacheTtlMs: number;

  constructor(
    private store: PromptStore,
    private fallback: PromptRegistry,
    opts?: { cacheTtlMs?: number },
  ) {
    this.cacheTtlMs = opts?.cacheTtlMs ?? 300_000; // 5 min default
  }

  async get(useCase: string): Promise<PromptSpec> {
    // 1. Check in-memory cache
    const cached = this.cache.get(useCase);
    if (cached && Date.now() - cached.cachedAt < this.cacheTtlMs) {
      return cached.spec;
    }

    // 2. Try DB
    try {
      const row = await this.store.getActivePrompt(useCase);
      if (row) {
        const spec: PromptSpec = {
          id: row.promptId,
          version: row.version,
          use_case: row.useCase,
          system_prompt: row.systemPrompt,
          user_template: row.userTemplate,
          model: row.model,
          max_tokens: row.maxTokens,
          temperature: parseFloat(row.temperature),
          output_schema_ref: row.outputSchemaRef ?? undefined,
        };
        this.cache.set(useCase, { spec, cachedAt: Date.now() });
        return spec;
      }
    } catch (err) {
      console.warn(
        `[DbPromptRegistry] DB lookup failed for "${useCase}", using fallback:`,
        err instanceof Error ? err.message : err,
      );
    }

    // 3. Fallback to hardcoded registry
    return this.fallback.get(useCase);
  }

  has(useCase: string): boolean {
    return this.cache.has(useCase) || this.fallback.has(useCase);
  }

  /** Invalidate cache for a specific use_case or all. */
  invalidate(useCase?: string): void {
    if (useCase) {
      this.cache.delete(useCase);
    } else {
      this.cache.clear();
    }
  }

  /** List all specs from fallback (DB listing is async and not used here). */
  list(): PromptSpec[] {
    return this.fallback.list();
  }
}

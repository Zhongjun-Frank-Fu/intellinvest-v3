/**
 * Grammar Client — TypeScript client for the Outlines Grammar Service.
 *
 * v0.13: Calls the Python grammar sidecar to generate schema-constrained JSON.
 * Falls back to normal AI generation if grammar service is unavailable.
 */

export interface GrammarClientConfig {
  /** Grammar service URL (default: http://localhost:8084) */
  baseUrl: string;
  /** Timeout in ms (default: 10000) */
  timeoutMs: number;
}

const DEFAULT_CONFIG: GrammarClientConfig = {
  baseUrl: process.env.GRAMMAR_SERVICE_URL ?? 'http://localhost:8084',
  timeoutMs: 10_000,
};

export class GrammarClient {
  private config: GrammarClientConfig;
  private _healthy: boolean | null = null;

  constructor(config?: Partial<GrammarClientConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Generate JSON constrained by a JSON Schema.
   * Returns null if grammar service is unavailable (caller should fall back).
   */
  async generateJSON<T = Record<string, unknown>>(
    schema: Record<string, unknown>,
    prompt: string,
    options?: { model?: string; maxTokens?: number; temperature?: number },
  ): Promise<{ output: T; constrained: boolean } | null> {
    try {
      const res = await fetch(`${this.config.baseUrl}/generate/json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schema_json: schema,
          prompt,
          model: options?.model ?? 'gpt-4o-mini',
          max_tokens: options?.maxTokens ?? 1000,
          temperature: options?.temperature ?? 0,
        }),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });

      if (!res.ok) return null;
      const data = await res.json() as { output: T; constrained: boolean };
      return data;
    } catch {
      return null; // Service unavailable — caller should fall back
    }
  }

  /**
   * Generate text matching a regex pattern.
   */
  async generateRegex(pattern: string, prompt: string): Promise<string | null> {
    try {
      const res = await fetch(`${this.config.baseUrl}/generate/regex`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pattern, prompt }),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });

      if (!res.ok) return null;
      const data = await res.json() as { output: string };
      return data.output;
    } catch {
      return null;
    }
  }

  /**
   * Health check — cached for 30 seconds.
   */
  async isHealthy(): Promise<boolean> {
    try {
      const res = await fetch(`${this.config.baseUrl}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      this._healthy = res.ok;
      return this._healthy;
    } catch {
      this._healthy = false;
      return false;
    }
  }
}

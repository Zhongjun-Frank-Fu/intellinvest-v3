/**
 * T14-03: Secrets Manager Integration
 *
 * Provides a pluggable abstraction for loading secrets from different backends.
 * Supports runtime refresh without restart via `refresh()`.
 *
 * Default: reads from process.env (no-op).
 * Cloudflare/AWS stubs fall back to env vars until implemented.
 */

/** Interface for pluggable secret-loading backends. */
export interface ISecretsProvider {
  /** Load all secrets from the backend. */
  loadSecrets(): Promise<Record<string, string>>;

  /** Refresh secrets at runtime (re-fetch from backend without restart). */
  refresh(): Promise<Record<string, string>>;

  /** Get a single secret by key. Returns undefined if not found. */
  get(key: string): string | undefined;
}

/** Default provider — returns current process.env values (no-op). */
export class EnvSecretsProvider implements ISecretsProvider {
  private cache: Record<string, string> = {};

  async loadSecrets(): Promise<Record<string, string>> {
    this.cache = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) {
        this.cache[key] = value;
      }
    }
    return { ...this.cache };
  }

  async refresh(): Promise<Record<string, string>> {
    return this.loadSecrets();
  }

  get(key: string): string | undefined {
    return this.cache[key] ?? process.env[key];
  }
}

/**
 * Cloudflare Secrets provider stub.
 * Reads from Cloudflare Workers environment / KV in production.
 * Falls back to env vars until fully implemented.
 */
export class CloudflareSecretsProvider implements ISecretsProvider {
  private cache: Record<string, string> = {};

  async loadSecrets(): Promise<Record<string, string>> {
    // TODO: Implement Cloudflare Workers secrets / KV integration
    console.warn('[secrets] Cloudflare provider not yet implemented — using env vars');
    const fallback = new EnvSecretsProvider();
    this.cache = await fallback.loadSecrets();
    return { ...this.cache };
  }

  async refresh(): Promise<Record<string, string>> {
    return this.loadSecrets();
  }

  get(key: string): string | undefined {
    return this.cache[key];
  }
}

/**
 * Factory function that creates the appropriate SecretsProvider.
 *
 * @param provider - The provider key: 'env' (default), 'cloudflare', or 'aws'.
 * @returns An initialized ISecretsProvider instance with secrets loaded.
 */
export async function createSecretsProvider(
  provider: 'env' | 'cloudflare' | 'aws' = 'env',
): Promise<ISecretsProvider> {
  let instance: ISecretsProvider;

  switch (provider) {
    case 'cloudflare':
      instance = new CloudflareSecretsProvider();
      break;
    case 'aws':
      // AWS Secrets Manager — stub
      console.warn('[secrets] AWS provider not yet implemented — using env vars');
      instance = new EnvSecretsProvider();
      break;
    case 'env':
    default:
      instance = new EnvSecretsProvider();
  }

  await instance.loadSecrets();
  return instance;
}

/**
 * @deprecated Use `createSecretsProvider()` instead. Kept for backward compatibility.
 */
export async function loadSecrets(
  provider: 'env' | 'cloudflare' | 'aws' = 'env',
): Promise<Record<string, string>> {
  const p = await createSecretsProvider(provider);
  return p.loadSecrets();
}

// Re-export legacy type alias
export type SecretsProvider = ISecretsProvider;

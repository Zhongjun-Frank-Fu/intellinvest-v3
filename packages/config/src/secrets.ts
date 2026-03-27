/**
 * T-010: Secrets Manager Integration
 *
 * Provides a pluggable abstraction for loading secrets from different backends.
 * Default: reads from process.env (no-op). Stubs for Cloudflare and AWS are
 * placeholders for future implementation.
 */

/** Interface for pluggable secret-loading backends. */
export interface SecretsProvider {
  loadSecrets(): Promise<Record<string, string>>;
}

/** Default provider — returns current process.env values (no-op). */
export class EnvSecretsProvider implements SecretsProvider {
  async loadSecrets(): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) {
        result[key] = value;
      }
    }
    return result;
  }
}

/**
 * Factory function that resolves and invokes the appropriate SecretsProvider.
 *
 * @param provider - The provider key: 'env' (default), 'cloudflare', or 'aws'.
 * @returns A record of secret key-value pairs merged from the provider.
 */
export async function loadSecrets(
  provider: 'env' | 'cloudflare' | 'aws' = 'env',
): Promise<Record<string, string>> {
  switch (provider) {
    case 'cloudflare': {
      console.warn(
        '[secrets] Cloudflare secrets provider is not yet implemented — falling back to env vars',
      );
      return new EnvSecretsProvider().loadSecrets();
    }
    case 'aws': {
      console.warn(
        '[secrets] AWS secrets provider is not yet implemented — falling back to env vars',
      );
      return new EnvSecretsProvider().loadSecrets();
    }
    case 'env':
    default:
      return new EnvSecretsProvider().loadSecrets();
  }
}

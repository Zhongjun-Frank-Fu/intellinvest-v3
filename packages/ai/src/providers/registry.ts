import type { AIProvider } from './types.js';

export class ProviderRegistry {
  private providers: AIProvider[] = [];

  register(provider: AIProvider): void {
    this.providers.push(provider);
  }

  get primary(): AIProvider {
    if (this.providers.length === 0) {
      throw new Error('No AI providers registered');
    }
    return this.providers[0]!;
  }

  get fallbacks(): AIProvider[] {
    return this.providers.slice(1);
  }

  get all(): AIProvider[] {
    return [...this.providers];
  }

  getById(id: string): AIProvider | undefined {
    return this.providers.find((p) => p.id === id);
  }
}

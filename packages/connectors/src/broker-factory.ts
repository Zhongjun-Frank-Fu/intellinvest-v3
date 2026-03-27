import type { BrokerAdapter } from './broker-adapter.js';
import { MockBrokerAdapter } from './mock-broker.js';
import { AlpacaBrokerAdapter, type AlpacaConfig } from './alpaca-broker.js';

export interface BrokerFactoryConfig {
  /** Which broker provider to use. Defaults to 'mock'. */
  provider: 'mock' | 'alpaca';
  alpaca?: AlpacaConfig;
}

/**
 * Factory that creates the appropriate BrokerAdapter based on configuration.
 *
 * Usage:
 *   const broker = createBrokerAdapter({ provider: 'alpaca', alpaca: { apiKey, secretKey } });
 *   const result = await broker.submitOrder({ ... });
 */
export function createBrokerAdapter(config: BrokerFactoryConfig): BrokerAdapter {
  switch (config.provider) {
    case 'alpaca': {
      if (!config.alpaca?.apiKey || !config.alpaca?.secretKey) {
        console.warn('[BrokerFactory] Alpaca keys missing — falling back to MockBrokerAdapter');
        return new MockBrokerAdapter();
      }
      return new AlpacaBrokerAdapter(config.alpaca);
    }
    case 'mock':
    default:
      return new MockBrokerAdapter();
  }
}

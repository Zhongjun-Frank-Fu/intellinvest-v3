import { DEMO_MARKET_DATA, type MarketDataPoint } from '@intellinvest/domain';

/**
 * Resolves market data for a list of stock symbols.
 *
 * v1: Returns data from the static demo table.
 * v2+: Will query market_snapshots table or external market data APIs.
 */
export class MarketDataResolver {
  async resolve(symbols: string[]): Promise<Record<string, MarketDataPoint>> {
    const result: Record<string, MarketDataPoint> = {};
    for (const symbol of symbols) {
      const data = DEMO_MARKET_DATA[symbol.toUpperCase()];
      if (data) {
        result[symbol.toUpperCase()] = data;
      }
    }
    return result;
  }
}

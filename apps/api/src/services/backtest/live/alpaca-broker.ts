/**
 * Alpaca Broker — Live trading broker via Alpaca API.
 *
 * Implements IBroker for real market execution.
 * Supports both paper trading and live trading.
 *
 * Requires:
 *   - ALPACA_API_KEY and ALPACA_SECRET_KEY env vars
 *   - ALPACA_PAPER=true (default) for paper trading
 *
 * Note: This is a placeholder implementation. Full integration
 * requires the @alpacahq/alpaca-trade-api package.
 */

import type {
  IBroker,
  Order,
  OrderSide,
  OrderType,
  Fill,
  Trade,
  Position,
  PortfolioSnapshot,
  Bar,
} from '../types.js';

export interface AlpacaConfig {
  apiKey: string;
  secretKey: string;
  paper: boolean;
}

/**
 * Alpaca broker implementation.
 *
 * Paper trading uses: https://paper-api.alpaca.markets
 * Live trading uses:  https://api.alpaca.markets
 */
export class AlpacaBroker implements IBroker {
  private readonly config: AlpacaConfig;
  private readonly baseUrl: string;
  private fills: Fill[] = [];
  private trades: Trade[] = [];
  private pendingOrders: Order[] = [];

  constructor(config: AlpacaConfig) {
    this.config = config;
    this.baseUrl = config.paper
      ? 'https://paper-api.alpaca.markets'
      : 'https://api.alpaca.markets';
  }

  submitOrder(
    symbol: string,
    side: OrderSide,
    quantity: number,
    type: OrderType = 'market',
    opts?: { limitPrice?: number; stopPrice?: number; currentDate?: string },
  ): Order | null {
    const order: Order = {
      id: `alpaca-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      symbol,
      side,
      type,
      quantity,
      limitPrice: opts?.limitPrice,
      stopPrice: opts?.stopPrice,
      status: 'pending',
      createdAt: opts?.currentDate ?? new Date().toISOString().slice(0, 10),
    };

    this.pendingOrders.push(order);

    // In production, this would call:
    // POST /v2/orders { symbol, qty, side, type, time_in_force, limit_price, stop_price }
    // via this.apiRequest('POST', '/v2/orders', body)

    return order;
  }

  processOrders(_bar: Bar, _avgVolume?: number): Fill[] {
    // In production: poll GET /v2/orders?status=filled
    // and convert Alpaca fills to our Fill type.
    // For now, return empty — real fills come asynchronously from Alpaca.
    return [];
  }

  getPositionQuantity(symbol: string): number {
    // In production: GET /v2/positions/{symbol}
    void symbol;
    return 0;
  }

  hasPosition(symbol: string): boolean {
    return this.getPositionQuantity(symbol) !== 0;
  }

  getCash(): number {
    // In production: GET /v2/account → cash field
    return 0;
  }

  getEquity(currentPrices: Map<string, number>): number {
    // In production: GET /v2/account → equity field
    void currentPrices;
    return 0;
  }

  getSnapshot(date: string, currentPrices: Map<string, number>, prevEquity: number): PortfolioSnapshot {
    void currentPrices;
    // In production: compose from GET /v2/account + GET /v2/positions
    return {
      date,
      equity: prevEquity,
      cash: prevEquity,
      marketValue: 0,
      positions: [],
      dailyReturn: 0,
      drawdown: 0,
    };
  }

  getPendingOrders(): Order[] {
    return this.pendingOrders;
  }

  getFills(): Fill[] {
    return this.fills;
  }

  getCompletedTrades(): Trade[] {
    return this.trades;
  }

  updateTradeExcursions(_currentPrices: Map<string, number>): void {
    // In production: track MAE/MFE from real-time price feed
  }

  cancelAllPending(symbol?: string): void {
    // In production: DELETE /v2/orders (all) or DELETE /v2/orders/{id}
    if (symbol) {
      this.pendingOrders = this.pendingOrders.filter(o => o.symbol !== symbol);
    } else {
      this.pendingOrders = [];
    }
  }

  submitTargetPctOrder(
    symbol: string,
    targetPct: number,
    currentPrice: number,
    currentDate: string,
  ): Order | null {
    const equity = this.getCash(); // Simplified — in production, use getEquity()
    const targetValue = equity * targetPct;
    const currentQty = this.getPositionQuantity(symbol);
    const targetQty = Math.floor(targetValue / currentPrice);
    const delta = targetQty - currentQty;

    if (Math.abs(delta) < 1) return null;

    return this.submitOrder(
      symbol,
      delta > 0 ? 'buy' : 'sell',
      Math.abs(delta),
      'market',
      { currentDate },
    );
  }

  // ─── Alpaca API helpers (placeholder) ────────────────────────────

  /** Get Alpaca account info. */
  async getAccount(): Promise<AlpacaAccount> {
    return this.apiRequest<AlpacaAccount>('GET', '/v2/account');
  }

  /** Get all positions from Alpaca. */
  async getPositions(): Promise<AlpacaPosition[]> {
    return this.apiRequest<AlpacaPosition[]>('GET', '/v2/positions');
  }

  /** Close all positions. */
  async closeAllPositions(): Promise<void> {
    await this.apiRequest('DELETE', '/v2/positions');
  }

  private async apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const response = await fetch(url, {
      method,
      headers: {
        'APCA-API-KEY-ID': this.config.apiKey,
        'APCA-API-SECRET-KEY': this.config.secretKey,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Alpaca API error ${response.status}: ${text}`);
    }

    return response.json() as Promise<T>;
  }
}

// ─── Alpaca API types ─────────────────────────────────────────────────

export interface AlpacaAccount {
  id: string;
  account_number: string;
  status: string;
  cash: string;
  portfolio_value: string;
  buying_power: string;
  equity: string;
  last_equity: string;
  pattern_day_trader: boolean;
  trading_blocked: boolean;
}

export interface AlpacaPosition {
  asset_id: string;
  symbol: string;
  qty: string;
  side: 'long' | 'short';
  avg_entry_price: string;
  market_value: string;
  unrealized_pl: string;
  current_price: string;
}

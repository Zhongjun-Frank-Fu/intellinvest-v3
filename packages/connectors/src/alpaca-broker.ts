import type { BrokerAdapter, SubmitOrderInput, BrokerResult, OrderStatusResult } from './broker-adapter.js';

/**
 * Alpaca Markets broker adapter.
 * Supports both paper and live trading via configurable baseUrl.
 *
 * Paper: https://paper-api.alpaca.markets
 * Live:  https://api.alpaca.markets
 *
 * @see https://docs.alpaca.markets/reference/postorder
 */
export interface AlpacaConfig {
  apiKey: string;
  secretKey: string;
  /** Defaults to paper trading endpoint */
  baseUrl?: string;
}

interface AlpacaOrderResponse {
  id: string;
  status: string;
  filled_qty: string;
  filled_avg_price: string | null;
  symbol: string;
  side: string;
  qty: string;
  type: string;
  time_in_force: string;
}

const ALPACA_STATUS_MAP: Record<string, BrokerResult['status']> = {
  filled: 'filled',
  partially_filled: 'partial',
  canceled: 'cancelled',
  expired: 'cancelled',
  rejected: 'failed',
  pending_new: 'failed',
  new: 'failed',       // still pending — treat as not-yet-filled
  accepted: 'failed',  // still pending
};

const POLL_STATUS_MAP: Record<string, OrderStatusResult['status']> = {
  new: 'pending',
  accepted: 'pending',
  pending_new: 'pending',
  accepted_for_bidding: 'pending',
  filled: 'filled',
  partially_filled: 'partial',
  canceled: 'cancelled',
  expired: 'cancelled',
  rejected: 'failed',
  suspended: 'failed',
  stopped: 'failed',
};

export class AlpacaBrokerAdapter implements BrokerAdapter {
  readonly providerId = 'alpaca';
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(config: AlpacaConfig) {
    if (!config.apiKey || !config.secretKey) {
      throw new Error('[AlpacaBrokerAdapter] apiKey and secretKey are required');
    }
    this.baseUrl = (config.baseUrl ?? 'https://paper-api.alpaca.markets').replace(/\/$/, '');
    this.headers = {
      'APCA-API-KEY-ID': config.apiKey,
      'APCA-API-SECRET-KEY': config.secretKey,
      'Content-Type': 'application/json',
    };
  }

  async submitOrder(order: SubmitOrderInput): Promise<BrokerResult> {
    const body: Record<string, unknown> = {
      symbol: order.symbol,
      qty: order.quantity,
      side: order.side,
      type: order.orderType,
      time_in_force: order.timeInForce,
    };
    if (order.orderType === 'limit' && order.limitPrice) {
      body.limit_price = order.limitPrice;
    }
    if (order.orderType === 'stop' && order.limitPrice) {
      body.stop_price = order.limitPrice;
    }

    const res = await fetch(`${this.baseUrl}/v2/orders`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errorText = await res.text();
      return {
        externalOrderId: '',
        filledQuantity: '0',
        filledPrice: '0',
        commission: '0',
        status: 'failed',
        rawResponse: errorText,
      };
    }

    const data = (await res.json()) as AlpacaOrderResponse;

    // For market orders, Alpaca may not fill immediately — poll for result
    if (data.status === 'new' || data.status === 'accepted') {
      return await this.pollUntilTerminal(data.id, order.quantity);
    }

    return {
      externalOrderId: data.id,
      filledQuantity: data.filled_qty ?? '0',
      filledPrice: data.filled_avg_price ?? '0',
      commission: '0', // Alpaca is commission-free
      status: ALPACA_STATUS_MAP[data.status] ?? 'failed',
      rawResponse: JSON.stringify(data),
    };
  }

  async getOrderStatus(externalId: string): Promise<OrderStatusResult> {
    const res = await fetch(`${this.baseUrl}/v2/orders/${externalId}`, {
      method: 'GET',
      headers: this.headers,
    });

    if (!res.ok) {
      return { externalOrderId: externalId, status: 'failed' };
    }

    const data = (await res.json()) as AlpacaOrderResponse;
    return {
      externalOrderId: data.id,
      status: POLL_STATUS_MAP[data.status] ?? 'failed',
      filledQuantity: data.filled_qty,
      filledPrice: data.filled_avg_price ?? undefined,
    };
  }

  async cancelOrder(externalId: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/v2/orders/${externalId}`, {
      method: 'DELETE',
      headers: this.headers,
    });
    if (!res.ok && res.status !== 404) {
      const errorText = await res.text();
      throw new Error(`[AlpacaBrokerAdapter] cancel failed: ${res.status} ${errorText}`);
    }
  }

  /**
   * Poll order status until terminal state (filled/cancelled/failed).
   * Max 10 attempts with exponential backoff starting at 500ms.
   */
  private async pollUntilTerminal(orderId: string, requestedQty: string): Promise<BrokerResult> {
    const MAX_ATTEMPTS = 10;
    let delayMs = 500;

    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await new Promise((r) => setTimeout(r, delayMs));
      delayMs = Math.min(delayMs * 1.5, 5000);

      const status = await this.getOrderStatus(orderId);
      if (status.status === 'filled' || status.status === 'partial') {
        return {
          externalOrderId: orderId,
          filledQuantity: status.filledQuantity ?? requestedQty,
          filledPrice: status.filledPrice ?? '0',
          commission: '0',
          status: status.status === 'filled' ? 'filled' : 'partial',
        };
      }
      if (status.status === 'cancelled' || status.status === 'failed') {
        return {
          externalOrderId: orderId,
          filledQuantity: '0',
          filledPrice: '0',
          commission: '0',
          status: status.status === 'cancelled' ? 'cancelled' : 'failed',
        };
      }
    }

    // Timeout — still pending after max attempts
    return {
      externalOrderId: orderId,
      filledQuantity: '0',
      filledPrice: '0',
      commission: '0',
      status: 'failed',
      rawResponse: 'Order did not reach terminal state within polling timeout',
    };
  }
}

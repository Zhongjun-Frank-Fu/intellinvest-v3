/** Broker adapter interface — implement for each brokerage provider. */

export interface SubmitOrderInput {
  symbol: string;
  side: 'buy' | 'sell';
  quantity: string;
  orderType: 'market' | 'limit' | 'stop';
  limitPrice?: string;
  timeInForce: 'day' | 'gtc' | 'ioc';
}

export interface BrokerResult {
  externalOrderId: string;
  filledQuantity: string;
  filledPrice: string;
  commission: string;
  status: 'filled' | 'partial' | 'failed' | 'cancelled';
  rawResponse?: string;
}

export interface OrderStatusResult {
  externalOrderId: string;
  status: 'pending' | 'filled' | 'partial' | 'cancelled' | 'failed';
  filledQuantity?: string;
  filledPrice?: string;
}

export interface BrokerAdapter {
  readonly providerId: string;
  submitOrder(order: SubmitOrderInput): Promise<BrokerResult>;
  getOrderStatus(externalId: string): Promise<OrderStatusResult>;
  cancelOrder(externalId: string): Promise<void>;
}

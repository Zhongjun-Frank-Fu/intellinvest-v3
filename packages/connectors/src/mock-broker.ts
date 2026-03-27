import type { BrokerAdapter, SubmitOrderInput, BrokerResult, OrderStatusResult } from './broker-adapter.js';

/**
 * Mock broker adapter for development and testing.
 * - 100% fill rate
 * - Random price float +/- 0.5%
 * - Simulated 100-300ms latency
 * - Zero commission
 */
export class MockBrokerAdapter implements BrokerAdapter {
  readonly providerId = 'mock-broker';

  async submitOrder(order: SubmitOrderInput): Promise<BrokerResult> {
    // Simulate network latency
    await sleep(100 + Math.random() * 200);

    const basePrice = order.limitPrice ? parseFloat(order.limitPrice) : 100;
    const drift = basePrice * (Math.random() * 0.01 - 0.005); // +/- 0.5%
    const filledPrice = (basePrice + drift).toFixed(2);

    return {
      externalOrderId: `MOCK-ORD-${crypto.randomUUID().slice(0, 8)}`,
      filledQuantity: order.quantity,
      filledPrice,
      commission: '0.00',
      status: 'filled',
    };
  }

  async getOrderStatus(externalId: string): Promise<OrderStatusResult> {
    return {
      externalOrderId: externalId,
      status: 'filled',
      filledQuantity: '0',
      filledPrice: '0',
    };
  }

  async cancelOrder(_externalId: string): Promise<void> {
    await sleep(50);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

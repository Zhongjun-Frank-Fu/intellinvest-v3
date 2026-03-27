import { describe, it, expect, vi } from 'vitest';
import { MockBrokerAdapter } from '../mock-broker.js';
import { AlpacaBrokerAdapter } from '../alpaca-broker.js';
import { createBrokerAdapter } from '../broker-factory.js';
import type { SubmitOrderInput } from '../broker-adapter.js';

const SAMPLE_ORDER: SubmitOrderInput = {
  symbol: 'AAPL',
  side: 'buy',
  quantity: '10',
  orderType: 'market',
  timeInForce: 'day',
};

// ── MockBrokerAdapter ──────────────────────────────────────

describe('MockBrokerAdapter', () => {
  const mock = new MockBrokerAdapter();

  it('has providerId "mock-broker"', () => {
    expect(mock.providerId).toBe('mock-broker');
  });

  it('submitOrder returns filled result', async () => {
    const result = await mock.submitOrder(SAMPLE_ORDER);
    expect(result.status).toBe('filled');
    expect(result.externalOrderId).toMatch(/^MOCK-ORD-/);
    expect(parseFloat(result.filledQuantity)).toBe(10);
    expect(parseFloat(result.filledPrice)).toBeGreaterThan(0);
    expect(result.commission).toBe('0.00');
  });

  it('submitOrder with limit price stays within ±0.5%', async () => {
    const limitOrder: SubmitOrderInput = {
      ...SAMPLE_ORDER,
      orderType: 'limit',
      limitPrice: '150.00',
    };
    const result = await mock.submitOrder(limitOrder);
    const price = parseFloat(result.filledPrice);
    expect(price).toBeGreaterThan(150 * 0.994);
    expect(price).toBeLessThan(150 * 1.006);
  });

  it('getOrderStatus returns filled', async () => {
    const status = await mock.getOrderStatus('MOCK-ORD-12345');
    expect(status.status).toBe('filled');
    expect(status.externalOrderId).toBe('MOCK-ORD-12345');
  });

  it('cancelOrder resolves without error', async () => {
    await expect(mock.cancelOrder('MOCK-ORD-12345')).resolves.toBeUndefined();
  });
});

// ── AlpacaBrokerAdapter ────────────────────────────────────

describe('AlpacaBrokerAdapter', () => {
  it('throws when missing keys', () => {
    expect(() => new AlpacaBrokerAdapter({ apiKey: '', secretKey: '' })).toThrow(
      /apiKey and secretKey are required/,
    );
  });

  it('has providerId "alpaca"', () => {
    const adapter = new AlpacaBrokerAdapter({ apiKey: 'test', secretKey: 'test' });
    expect(adapter.providerId).toBe('alpaca');
  });

  it('submitOrder calls Alpaca API', async () => {
    const mockResponse = {
      id: 'alpaca-order-123',
      status: 'filled',
      filled_qty: '10',
      filled_avg_price: '150.25',
      symbol: 'AAPL',
      side: 'buy',
      qty: '10',
      type: 'market',
      time_in_force: 'day',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    } as Response);

    const adapter = new AlpacaBrokerAdapter({
      apiKey: 'test-key',
      secretKey: 'test-secret',
      baseUrl: 'https://paper-api.alpaca.markets',
    });

    const result = await adapter.submitOrder(SAMPLE_ORDER);
    expect(result.externalOrderId).toBe('alpaca-order-123');
    expect(result.filledQuantity).toBe('10');
    expect(result.filledPrice).toBe('150.25');
    expect(result.status).toBe('filled');
    expect(result.commission).toBe('0');

    vi.restoreAllMocks();
  });

  it('submitOrder returns failed on API error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () => '{"message":"forbidden"}',
    } as Response);

    const adapter = new AlpacaBrokerAdapter({
      apiKey: 'bad-key',
      secretKey: 'bad-secret',
    });

    const result = await adapter.submitOrder(SAMPLE_ORDER);
    expect(result.status).toBe('failed');
    expect(result.rawResponse).toContain('forbidden');

    vi.restoreAllMocks();
  });

  it('getOrderStatus calls GET /v2/orders/:id', async () => {
    const mockStatus = {
      id: 'alpaca-order-456',
      status: 'filled',
      filled_qty: '5',
      filled_avg_price: '200.00',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    } as Response);

    const adapter = new AlpacaBrokerAdapter({
      apiKey: 'test',
      secretKey: 'test',
    });

    const status = await adapter.getOrderStatus('alpaca-order-456');
    expect(status.status).toBe('filled');
    expect(status.filledQuantity).toBe('5');

    vi.restoreAllMocks();
  });
});

// ── BrokerFactory ──────────────────────────────────────────

describe('createBrokerAdapter', () => {
  it('returns MockBrokerAdapter by default', () => {
    const adapter = createBrokerAdapter({ provider: 'mock' });
    expect(adapter.providerId).toBe('mock-broker');
  });

  it('returns AlpacaBrokerAdapter when configured', () => {
    const adapter = createBrokerAdapter({
      provider: 'alpaca',
      alpaca: { apiKey: 'key', secretKey: 'secret' },
    });
    expect(adapter.providerId).toBe('alpaca');
  });

  it('falls back to mock when alpaca keys are missing', () => {
    const adapter = createBrokerAdapter({
      provider: 'alpaca',
      alpaca: { apiKey: '', secretKey: '' },
    });
    expect(adapter.providerId).toBe('mock-broker');
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock fetch globally before importing the module
const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ data: {} }) });
vi.stubGlobal('fetch', mockFetch);

describe('API Client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ data: {} }) });
  });

  it('getApiBaseUrl returns configured URL', async () => {
    const { getApiBaseUrl } = await import('../../lib/api-client.js');
    const url = getApiBaseUrl();
    expect(typeof url).toBe('string');
    expect(url).toContain('localhost');
  });

  it('ApiError has correct properties', async () => {
    const { ApiError } = await import('../../lib/api-client.js');
    const err = new ApiError(404, 'NOT_FOUND', 'Resource not found');
    expect(err.status).toBe(404);
    expect(err.code).toBe('NOT_FOUND');
    expect(err.message).toBe('Resource not found');
    expect(err instanceof Error).toBe(true);
  });

  it('ApiError has name set to ApiError', async () => {
    const { ApiError } = await import('../../lib/api-client.js');
    const err = new ApiError(500, 'INTERNAL', 'Server error');
    expect(err.name).toBe('ApiError');
  });

  it('api object exports expected modules', async () => {
    const { api } = await import('../../lib/api-client.js');
    expect(api.auth).toBeDefined();
    expect(api.strategies).toBeDefined();
    expect(api.portfolio).toBeDefined();
    expect(api.tasks).toBeDefined();
    expect(api.market).toBeDefined();
    expect(api.chat).toBeDefined();
    expect(api.notifications).toBeDefined();
    expect(api.execution).toBeDefined();
  });

  it('api.auth has expected methods', async () => {
    const { api } = await import('../../lib/api-client.js');
    expect(typeof api.auth.me).toBe('function');
    expect(typeof api.auth.login).toBe('function');
    expect(typeof api.auth.register).toBe('function');
    expect(typeof api.auth.logout).toBe('function');
  });

  it('api.strategies has expected methods', async () => {
    const { api } = await import('../../lib/api-client.js');
    expect(typeof api.strategies.list).toBe('function');
    expect(typeof api.strategies.get).toBe('function');
    expect(typeof api.strategies.create).toBe('function');
  });

  it('api.portfolio has expected methods', async () => {
    const { api } = await import('../../lib/api-client.js');
    expect(typeof api.portfolio.list).toBe('function');
    expect(typeof api.portfolio.create).toBe('function');
    expect(typeof api.portfolio.positions).toBe('function');
  });

  it('api.market has expected methods', async () => {
    const { api } = await import('../../lib/api-client.js');
    expect(typeof api.market.quotes).toBe('function');
  });

  it('api.chat has expected methods', async () => {
    const { api } = await import('../../lib/api-client.js');
    expect(typeof api.chat.systemEntry).toBe('function');
    expect(typeof api.chat.send).toBe('function');
    expect(typeof api.chat.stream).toBe('function');
    expect(typeof api.chat.streamUrl).toBe('function');
  });

  it('publicFetch returns null on network error', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));
    const { publicFetch } = await import('../../lib/api-client.js');
    const result = await publicFetch('/market/snapshot');
    expect(result).toBeNull();
  });

  it('publicFetch returns null on non-ok response', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false });
    const { publicFetch } = await import('../../lib/api-client.js');
    const result = await publicFetch('/market/snapshot');
    expect(result).toBeNull();
  });
});

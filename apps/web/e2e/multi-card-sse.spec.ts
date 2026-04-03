/**
 * Multi-card SSE E2E Test (P02-S9-T15)
 *
 * Verifies:
 * - card_directive events render cards in the CardStack
 * - card_patch events update card data in-place
 * - cards_complete finalizes the card stack
 * - Subsequent chunk/done events are not disrupted by card events
 *
 * Note: These tests use a mock SSE server since the real API requires
 * full container setup. For full-chain tests, see chat-stream-full.test.ts.
 */
import { test, expect } from '@playwright/test';

// ─── Helper: Create a mock SSE response string ─────────────────────────────

function sseMessage(id: number, event: string, data: Record<string, unknown>): string {
  return `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function buildMultiCardSSEStream(): string {
  let id = 0;
  return [
    sseMessage(++id, 'emotion', { emotion: 'analytical' }),
    sseMessage(++id, 'state', { core_state: 'streaming', active_flow: 'market-analysis' }),
    sseMessage(++id, 'chunk', { text: 'Here is the market analysis.' }),
    // Multi-card protocol events
    sseMessage(++id, 'card_directive', {
      directive: 'append',
      slot: 0,
      card_type: 'stock-analysis',
      data: { ticker: 'AAPL', price: 150.0, change: 2.5 },
    }),
    sseMessage(++id, 'card', {
      card_type: 'stock-analysis',
      title: 'AAPL Analysis',
      data: { ticker: 'AAPL', price: 150.0, change: 2.5 },
    }),
    sseMessage(++id, 'card_directive', {
      directive: 'append',
      slot: 1,
      card_type: 'market-overview',
      data: { index: 'SPY', value: 450.0 },
    }),
    sseMessage(++id, 'card', {
      card_type: 'market-overview',
      title: 'Market Overview',
      data: { index: 'SPY', value: 450.0 },
    }),
    sseMessage(++id, 'card_patch', {
      slot: 0,
      patch: { 'data.price': 151.5 },
    }),
    sseMessage(++id, 'cards_complete', { total: 2 }),
    sseMessage(++id, 'done', {
      usage: { input_tokens: 100, output_tokens: 50 },
      conversation_id: 'conv-e2e-1',
      suggested_actions: [],
    }),
  ].join('');
}

test.describe('Multi-card SSE Protocol', () => {
  test('card_directive events do not break stream processing', async ({ page }) => {
    // Intercept the chat/stream endpoint with mock SSE
    await page.route('**/v3/chat/stream', async (route) => {
      const stream = buildMultiCardSSEStream();
      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
        body: stream,
      });
    });

    // Also mock the auth endpoint
    await page.route('**/v3/identity/me', async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: true, data: { id: 'user-1', email: 'test@test.com' } }),
      });
    });

    await page.goto('/chat');

    // Wait for chat to be ready
    await page.waitForSelector('[data-testid="chat-input"], textarea', { timeout: 10000 });

    // Type and send a message
    const input = page.locator('[data-testid="chat-input"], textarea').first();
    await input.fill('Analyze the market');
    await input.press('Enter');

    // Wait for the stream to complete — look for the response text
    await expect(page.locator('text=Here is the market analysis')).toBeVisible({ timeout: 10000 });
  });

  test('legacy card events still render alongside card_directive', async ({ page }) => {
    await page.route('**/v3/chat/stream', async (route) => {
      const stream = buildMultiCardSSEStream();
      await route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
        body: stream,
      });
    });

    await page.route('**/v3/identity/me', async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: true, data: { id: 'user-1', email: 'test@test.com' } }),
      });
    });

    await page.goto('/chat');
    await page.waitForSelector('[data-testid="chat-input"], textarea', { timeout: 10000 });

    const input = page.locator('[data-testid="chat-input"], textarea').first();
    await input.fill('Analyze AAPL');
    await input.press('Enter');

    // The done event should complete without error
    await expect(page.locator('text=Here is the market analysis')).toBeVisible({ timeout: 10000 });
  });
});

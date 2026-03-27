import { test, expect } from '@playwright/test';

test.describe('Demo v1.1 — Chat Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/demov1.1-chat');
  });

  test('chat page loads with header and input', async ({ page }) => {
    await expect(page.getByText('AI Agent', { exact: false })).toBeVisible();
    const input = page.locator('#chat-input, textarea[placeholder], input[placeholder*="message" i], input[placeholder*="ask" i]').first();
    await expect(input).toBeVisible();
  });

  test('pre-loaded demo messages are visible', async ({ page }) => {
    const aiMessages = page.locator('.msg-enter');
    await expect(aiMessages.first()).toBeVisible();
    const count = await aiMessages.count();
    expect(count).toBeGreaterThanOrEqual(2);
  });

  test('chat input accepts text', async ({ page }) => {
    const input = page.locator('#chat-input, textarea[placeholder], input[placeholder*="message" i], input[placeholder*="ask" i]').first();
    await input.fill('Show my portfolio');
    await expect(input).toHaveValue('Show my portfolio');
  });

  test('send button exists and is interactive', async ({ page }) => {
    const sendBtn = page.locator('button[type="submit"], #send-btn, button:has(span:text("send"))').first();
    await expect(sendBtn).toBeVisible();
  });

  test('API status badge is visible', async ({ page }) => {
    const badge = page.locator('#api-status-badge');
    await expect(badge).toBeVisible();
  });

  test('clear chat button works', async ({ page }) => {
    const moreBtn = page.locator('#chat-more-wrap button').first();
    await moreBtn.click();
    const clearBtn = page.locator('#chat-more-dd button', { hasText: 'Clear Chat' });
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();
    await expect(page.locator('#chat-more-dd')).toHaveClass(/hidden/);
  });

  // --- Chat Sessions Sidebar ---
  test('chat sessions are listed in sidebar on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/demov1.1-chat');
    // Sidebar is visible on desktop via CSS media query
    const sidebar = page.locator('aside#app-sidebar');
    await expect(sidebar).toBeVisible({ timeout: 3000 });
    // Check for Active Sessions heading
    await expect(sidebar.getByText('Active Sessions', { exact: false })).toBeVisible();
  });

  test('share button is clickable', async ({ page }) => {
    const shareBtn = page.locator('button[data-tooltip="Share"], button:has(span:text("ios_share"))').first();
    await expect(shareBtn).toBeVisible();
  });
});

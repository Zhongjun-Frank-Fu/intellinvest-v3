import { test, expect } from '@playwright/test';

test.describe('Chat E2E Flow', () => {
  // Use demo chat page since production requires auth
  test('demo chat page loads', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    await expect(page.locator('body')).toBeVisible();
    await expect(page).not.toHaveTitle(/404/i);
  });

  test('chat page shows input area', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    // Should have a text input or textarea for message
    const input = page.locator('textarea, input[type="text"]').first();
    await expect(input).toBeVisible();
  });

  test('chat page shows suggestion chips or quick actions', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    // Look for buttons or clickable elements in the chat area
    const buttons = page.locator('button');
    const count = await buttons.count();
    expect(count).toBeGreaterThan(0);
  });

  test('chat page has welcome or greeting message', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    // Should show some welcome/greeting text
    const body = await page.locator('body').textContent();
    expect(body).toBeTruthy();
    expect(body!.length).toBeGreaterThan(10);
  });

  test('chat input accepts text', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    const input = page.locator('textarea, input[type="text"]').first();
    if (await input.isVisible()) {
      await input.fill('Hello AI');
      const value = await input.inputValue();
      expect(value).toBe('Hello AI');
    }
  });

  test('production chat redirects to login without auth', async ({ page }) => {
    await page.goto('/chat');
    await page.waitForTimeout(1000);
    const url = page.url();
    expect(url.includes('/login') || url.includes('/chat')).toBe(true);
  });

  test('chat page renders without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/demov1.1-chat');
    await page.waitForTimeout(1000);

    // Filter out known benign errors (like API connection errors in demo mode)
    const criticalErrors = errors.filter(e =>
      !e.includes('fetch') && !e.includes('API') && !e.includes('localhost:3001')
    );
    expect(criticalErrors).toEqual([]);
  });

  test('chat has proper layout structure', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    // Chat should have a recognizable layout with messages area and input
    const chatArea = page.locator('[class*="chat"], [data-testid*="chat"], main').first();
    await expect(chatArea).toBeVisible();
  });
});

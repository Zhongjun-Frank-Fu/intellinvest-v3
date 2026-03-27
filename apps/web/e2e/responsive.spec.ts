import { test, expect } from '@playwright/test';

test.describe('Responsive — Mobile viewport', () => {
  test('demo dashboard loads on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demov1.1');
    await expect(page).toHaveTitle(/dashboard/i);
  });

  test('chat page loads on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demov1.1-chat');
    await expect(page).toHaveTitle(/chat/i);
    const input = page.locator('#chat-input, textarea[placeholder], input[placeholder*="message" i], input[placeholder*="ask" i]').first();
    await expect(input).toBeVisible();
  });

  test('login page is usable on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  });
});

test.describe('Responsive — Tablet viewport', () => {
  test('demo dashboard loads on tablet', async ({ page }) => {
    await page.setViewportSize({ width: 810, height: 1080 });
    await page.goto('/demov1.1');
    await expect(page).toHaveTitle(/dashboard/i);
  });
});

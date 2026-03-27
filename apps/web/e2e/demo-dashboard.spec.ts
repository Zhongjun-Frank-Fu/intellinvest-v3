import { test, expect } from '@playwright/test';

test.describe('Demo v1.1 — Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/demov1.1');
  });

  test('dashboard shows key stat cards', async ({ page }) => {
    // The dashboard has stat cards: Portfolio Value, Daily P&L, etc.
    const statCards = page.locator('[class*="rounded-xl"]');
    const count = await statCards.count();
    expect(count).toBeGreaterThanOrEqual(3);
  });

  test('portfolio value label is displayed', async ({ page }) => {
    await expect(page.getByText('Portfolio Value', { exact: false })).toBeVisible();
  });

  test('user avatar/initials shown in header', async ({ page }) => {
    // Header should have user avatar
    const avatar = page.locator('[class*="avatar"], [class*="rounded-full"]').first();
    await expect(avatar).toBeVisible();
  });

  test('notification bell is present', async ({ page }) => {
    const bell = page.locator('button:has(span:text("notifications")), [data-tooltip*="notification" i]').first();
    await expect(bell).toBeVisible();
  });

  test('sidebar toggle works on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/demov1.1');

    // Sidebar should be hidden on mobile initially
    const sidebar = page.locator('aside').first();
    // Look for toggle button
    const toggle = page.locator('button:has(span:text("menu")), [data-sidebar-toggle]').first();
    if (await toggle.isVisible()) {
      await toggle.click();
      // After click, sidebar should become visible
      await expect(sidebar).toBeVisible();
    }
  });
});

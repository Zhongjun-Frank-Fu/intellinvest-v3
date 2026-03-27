import { test, expect } from '@playwright/test';

test.describe('Demo v1.1 — Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/demov1.1');
  });

  test('dashboard page loads with correct title', async ({ page }) => {
    await expect(page).toHaveTitle(/Dashboard/i);
  });

  // --- Tab Switcher ---
  test('header has all 4 main tabs', async ({ page }) => {
    const tabs = page.locator('a[role="tab"]');
    await expect(tabs).toHaveCount(4);

    for (const label of ['Overview', 'Chat', 'Execution', 'Community']) {
      await expect(page.locator('a[role="tab"]', { hasText: label })).toBeVisible();
    }
  });

  test('clicking Chat tab navigates to chat page', async ({ page }) => {
    await page.locator('a[role="tab"]', { hasText: 'Chat' }).click();
    await expect(page).toHaveURL(/demov1\.1-chat/);
  });

  test('clicking Execution tab navigates to conduct page', async ({ page }) => {
    await page.locator('a[role="tab"]', { hasText: 'Execution' }).click();
    await expect(page).toHaveURL(/demov1\.1-conduct/);
  });

  test('clicking Community tab navigates to community page', async ({ page }) => {
    await page.locator('a[role="tab"]', { hasText: 'Community' }).click();
    await expect(page).toHaveURL(/demov1\.1-community/);
  });

  // --- Sidebar Navigation ---
  test('Overview tab shows sidebar with key nav items', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/demov1.1');
    const sidebar = page.locator('aside').first();
    for (const label of ['Dashboard', 'Strategy', 'Portfolio', 'Reports', 'Market']) {
      await expect(sidebar.getByText(label, { exact: false }).first()).toBeVisible();
    }
  });

  test('sidebar Strategy link navigates to strategies page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/demov1.1');
    const stratLink = page.locator('a[href*="strategies"]').first();
    await stratLink.click();
    await expect(page).toHaveURL(/demov1\.1-strategies/);
  });

  test('sidebar Portfolio link navigates to portfolio page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/demov1.1');
    const link = page.locator('a[href*="portfolio"]').first();
    await link.click();
    await expect(page).toHaveURL(/demov1\.1-portfolio/);
  });

  // --- Execution Tab Sidebar ---
  test('Execution tab shows Execution & Activity sidebar items', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('a[role="tab"]', { hasText: 'Execution' }).click();
    await page.waitForURL(/demov1\.1-conduct/);
    const sidebar = page.locator('aside').first();
    await expect(sidebar.getByText('Execution', { exact: false }).first()).toBeVisible();
    await expect(sidebar.getByText('Activity', { exact: false }).first()).toBeVisible();
  });

  // --- Settings ---
  test('settings page loads with General tab active', async ({ page }) => {
    await page.goto('/demov1.1-settings');
    await expect(page).toHaveTitle(/Settings/i);
    await expect(page.getByText('General', { exact: true }).first()).toBeVisible();
  });
});

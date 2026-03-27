import { test, expect } from '@playwright/test';

test.describe('Strategy Page — Critical Path Smoke Tests', () => {
  test('strategies page loads and renders layout', async ({ page }) => {
    await page.goto('/strategies');

    // The page should load without errors (not a 404)
    await expect(page).not.toHaveTitle(/404/i);

    // ProdLayout renders with "Strategies" title
    await expect(page).toHaveTitle(/Strateg/i);

    // The page should contain the StrategyManager island container
    // (the island mounts client-side; verify the page shell renders)
    const content = page.locator('.page-enter');
    await expect(content).toBeVisible();
  });

  test('strategies page shows strategy workspace content', async ({ page }) => {
    await page.goto('/strategies');

    // Wait for the React island to hydrate — look for any rendered content
    // The StrategyManager island loads goals/strategies from API;
    // without API it will show loading or empty state
    // Give the island a moment to hydrate and settle
    await page.waitForTimeout(1000);

    // The page should still be on /strategies (no redirect)
    await expect(page).toHaveURL(/\/strategies/);

    // The page body should have meaningful content (not blank)
    const bodyText = await page.locator('body').textContent();
    expect(bodyText?.length).toBeGreaterThan(50);
  });

  test('strategies page is accessible from navigation', async ({ page }) => {
    await page.goto('/strategies');

    // The page shell should include sidebar navigation (ProdLayout)
    // Look for the nav element or sidebar structure
    const sidebar = page.locator('nav, aside, [class*="sidebar"]').first();
    await expect(sidebar).toBeVisible({ timeout: 5000 });
  });
});

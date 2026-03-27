import { test, expect } from '@playwright/test';

test.describe('Portfolio Page — Critical Path Smoke Tests', () => {
  test('portfolio page loads and renders layout', async ({ page }) => {
    await page.goto('/portfolio');

    // The page should load without errors (not a 404)
    await expect(page).not.toHaveTitle(/404/i);

    // ProdLayout renders with "Portfolio" title
    await expect(page).toHaveTitle(/Portfolio/i);

    // The page shell renders with the page-enter animation class
    const content = page.locator('.page-enter');
    await expect(content).toBeVisible();
  });

  test('portfolio page shows new-user onboarding state', async ({ page }) => {
    await page.goto('/portfolio');

    // Without auth, the page defaults to IS_NEW_USER = true
    // which shows the portfolio choice screen or new-user content
    // Wait for client-side JS to settle
    await page.waitForTimeout(1000);

    // The page should still be on /portfolio (no redirect for unauthenticated)
    await expect(page).toHaveURL(/\/portfolio/);

    // The page body should have meaningful content
    const bodyText = await page.locator('body').textContent();
    expect(bodyText?.length).toBeGreaterThan(50);
  });

  test('portfolio page contains portfolio-related UI elements', async ({ page }) => {
    await page.goto('/portfolio');

    // The page should have portfolio-related text content
    // (the Astro page contains headings like "Get Started with Your Portfolio")
    const pageText = await page.locator('body').textContent();
    expect(pageText?.toLowerCase()).toContain('portfolio');
  });

  test('portfolio page includes sidebar navigation', async ({ page }) => {
    await page.goto('/portfolio');

    // ProdLayout includes sidebar/nav structure
    const sidebar = page.locator('nav, aside, [class*="sidebar"]').first();
    await expect(sidebar).toBeVisible({ timeout: 5000 });
  });
});

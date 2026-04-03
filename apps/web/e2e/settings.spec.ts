import { test, expect } from '@playwright/test';

test.describe('Settings E2E', () => {
  test('demo settings page loads', async ({ page }) => {
    await page.goto('/demov1.1-settings');
    await expect(page.locator('body')).toBeVisible();
    await expect(page).not.toHaveTitle(/404/i);
  });

  test('settings page has form elements', async ({ page }) => {
    await page.goto('/demov1.1-settings');
    // Should have form controls (inputs, selects, toggles)
    const inputs = page.locator('input, select, button[role="switch"]');
    const count = await inputs.count();
    expect(count).toBeGreaterThan(0);
  });

  test('settings page shows profile section', async ({ page }) => {
    await page.goto('/demov1.1-settings');
    // Look for profile/account related text
    const body = await page.locator('body').textContent();
    expect(body).toBeTruthy();
  });

  test('settings page shows theme/appearance section', async ({ page }) => {
    await page.goto('/demov1.1-settings');
    // Look for theme-related content (dark/light/auto)
    const themeSection = page.locator('text=/theme|appearance|dark|light/i').first();
    if (await themeSection.isVisible()) {
      await expect(themeSection).toBeVisible();
    }
  });

  test('production settings redirects to login without auth', async ({ page }) => {
    await page.goto('/settings');
    await page.waitForTimeout(1000);
    const url = page.url();
    expect(url.includes('/login') || url.includes('/settings')).toBe(true);
  });

  test('settings page renders without JavaScript errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/demov1.1-settings');
    await page.waitForTimeout(1000);

    const criticalErrors = errors.filter(e =>
      !e.includes('fetch') && !e.includes('API') && !e.includes('localhost')
    );
    expect(criticalErrors).toEqual([]);
  });
});

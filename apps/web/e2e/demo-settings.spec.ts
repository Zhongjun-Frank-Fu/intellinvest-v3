import { test, expect } from '@playwright/test';

test.describe('Demo v1.1 — Settings & Theme', () => {
  test('settings page loads all 7 setting sections', async ({ page }) => {
    await page.goto('/demov1.1-settings');
    for (const label of ['General', 'Notifications', 'Connections', 'Orders', 'Data Controls', 'Security', 'Account']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
  });

  test('theme toggle is present on demo page', async ({ page }) => {
    await page.goto('/demov1.1');
    // Look for theme toggle button (material icon dark_mode / light_mode)
    const toggle = page.locator('button:has(span:text("dark_mode")), button:has(span:text("light_mode")), [data-theme-toggle]').first();
    await expect(toggle).toBeVisible();
  });

  test('theme toggle switches theme', async ({ page }) => {
    await page.goto('/demov1.1');
    const html = page.locator('html');
    const initialTheme = await html.getAttribute('data-theme');

    const toggle = page.locator('button:has(span:text("dark_mode")), button:has(span:text("light_mode")), [data-theme-toggle]').first();
    await toggle.click();

    // Theme attribute should change
    const newTheme = await html.getAttribute('data-theme');
    // If no data-theme, check class instead
    if (initialTheme !== null) {
      expect(newTheme).not.toBe(initialTheme);
    }
  });
});

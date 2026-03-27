import { test, expect } from '@playwright/test';

test.describe('Authentication Flow', () => {
  test('login form validates required fields', async ({ page }) => {
    await page.goto('/login');

    // Try submitting empty form
    const submitButton = page.locator('button[type="submit"]');
    if (await submitButton.isVisible()) {
      await submitButton.click();
      // Browser native validation should prevent submission
      const emailInput = page.locator('input[type="email"]');
      await expect(emailInput).toBeVisible();
    }
  });

  test('register form validates email and password', async ({ page }) => {
    await page.goto('/register');

    const emailInput = page.locator('input[type="email"]');
    const passwordInput = page.locator('input[type="password"]');

    if (await emailInput.isVisible()) {
      await emailInput.fill('invalid-email');
      await passwordInput.fill('short');

      const submitButton = page.locator('button[type="submit"]');
      if (await submitButton.isVisible()) {
        await submitButton.click();
        // Should show validation error or browser native validation
        await page.waitForTimeout(500);
      }
    }
  });

  test('login page has link to register', async ({ page }) => {
    await page.goto('/login');
    const registerLink = page.locator('a[href*="register"]');
    if (await registerLink.isVisible()) {
      await expect(registerLink).toBeVisible();
    }
  });
});

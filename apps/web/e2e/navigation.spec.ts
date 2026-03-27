import { test, expect } from '@playwright/test';

test.describe('Navigation & Page Load', () => {
  test('landing page loads', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/IntelliInvest/i);
  });

  test('login page loads', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('register page loads', async ({ page }) => {
    await page.goto('/register');
    await expect(page.locator('input[type="email"]')).toBeVisible();
  });

  test('dashboard page loads', async ({ page }) => {
    await page.goto('/demov1.1');
    await expect(page.locator('body')).toBeVisible();
  });

  test('strategies page loads', async ({ page }) => {
    await page.goto('/demov1.1-strategies');
    await expect(page.locator('body')).toBeVisible();
  });

  test('tasks page loads', async ({ page }) => {
    await page.goto('/demov1.1-tasks');
    await expect(page.locator('body')).toBeVisible();
  });

  test('portfolio page loads', async ({ page }) => {
    await page.goto('/demov1.1-portfolio');
    await expect(page.locator('body')).toBeVisible();
  });

  test('market page loads', async ({ page }) => {
    await page.goto('/demov1.1-market');
    await expect(page.locator('body')).toBeVisible();
  });

  test('community page loads', async ({ page }) => {
    await page.goto('/demov1.1-community');
    await expect(page.locator('body')).toBeVisible();
  });

  test('settings page loads', async ({ page }) => {
    await page.goto('/demov1.1-settings');
    await expect(page.locator('body')).toBeVisible();
  });

  test('chat page loads', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    await expect(page.locator('body')).toBeVisible();
  });
});

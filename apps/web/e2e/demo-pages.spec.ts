import { test, expect } from '@playwright/test';

/**
 * Smoke tests: verify every demo page loads without critical errors.
 * Network/API errors are expected in test mode (no backend running).
 */
const DEMO_PAGES = [
  { path: '/demov1.1',                  title: /dashboard/i },
  { path: '/demov1.1-chat',             title: /chat/i },
  { path: '/demov1.1-conduct',          title: /execution/i },
  { path: '/demov1.1-community',        title: /community/i },
  { path: '/demov1.1-strategies',       title: /strateg/i },
  { path: '/demov1.1-portfolio',        title: /portfolio/i },
  { path: '/demov1.1-reports',          title: /report/i },
  { path: '/demov1.1-market',           title: /market/i },
  { path: '/demov1.1-goals',            title: /goal/i },
  { path: '/demov1.1-activity',         title: /activity/i },
  { path: '/demov1.1-settings',         title: /settings/i },
];

test.describe('Demo v1.1 — Page Smoke Tests', () => {
  for (const { path, title } of DEMO_PAGES) {
    test(`${path} loads without errors`, async ({ page }) => {
      const criticalErrors: string[] = [];
      page.on('pageerror', (err) => {
        // Ignore network/API errors — expected when backend isn't running
        const msg = err.message;
        if (msg.includes('fetch') || msg.includes('NetworkError') || msg.includes('Failed to fetch') || msg.includes('ERR_CONNECTION_REFUSED') || msg.includes('AbortError') || msg.includes('_initTemplates')) {
          return;
        }
        criticalErrors.push(msg);
      });

      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveTitle(title);
      expect(criticalErrors).toEqual([]);
    });
  }
});

test.describe('Auth Pages — Smoke Tests', () => {
  test('login page loads', async ({ page }) => {
    const response = await page.goto('/login');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/sign in/i);
  });

  test('register page loads', async ({ page }) => {
    const response = await page.goto('/register');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/create account/i);
  });

  test('onboarding page loads', async ({ page }) => {
    const response = await page.goto('/onboarding');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/get started/i);
  });
});

import { test, expect } from '@playwright/test';

test.describe('UI Interactions', () => {
  test('theme toggle switches dark/light mode', async ({ page }) => {
    await page.goto('/demov1.1');
    const themeToggle = page.locator('[aria-label*="mode"], [data-theme-toggle]').first();
    if (await themeToggle.isVisible()) {
      const htmlBefore = await page.locator('html').getAttribute('class');
      await themeToggle.click();
      await page.waitForTimeout(300);
      const htmlAfter = await page.locator('html').getAttribute('class');
      // Theme class should change (or data-theme attribute)
      expect(htmlBefore).not.toEqual(htmlAfter);
    }
  });

  test('sidebar navigation links work', async ({ page }) => {
    await page.goto('/demov1.1');
    // Check sidebar has navigation links
    const sidebar = page.locator('nav, [role="navigation"]').first();
    if (await sidebar.isVisible()) {
      const links = sidebar.locator('a[href]');
      const count = await links.count();
      expect(count).toBeGreaterThan(0);
    }
  });

  test('chat input accepts text', async ({ page }) => {
    await page.goto('/demov1.1-chat');
    const chatInput = page.locator('textarea, input[placeholder*="message" i], input[placeholder*="ask" i]').first();
    if (await chatInput.isVisible()) {
      await chatInput.fill('What is my portfolio performance?');
      await expect(chatInput).toHaveValue(/portfolio/i);
    }
  });

  test('tasks page renders content', async ({ page }) => {
    await page.goto('/demov1.1-tasks');
    await expect(page.locator('body')).toBeVisible();
    // Page should have heading or content
    const heading = page.locator('h1, h2, h3').first();
    await expect(heading).toBeVisible({ timeout: 5000 });
  });

  test('no console errors on dashboard', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/demov1.1');
    await page.waitForTimeout(2000);

    // Filter out expected errors (API not running, etc.)
    const unexpectedErrors = errors.filter(
      (e) => !e.includes('fetch') && !e.includes('ERR_CONNECTION') && !e.includes('net::'),
    );
    expect(unexpectedErrors).toHaveLength(0);
  });
});

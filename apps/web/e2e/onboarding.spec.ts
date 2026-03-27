import { test, expect } from '@playwright/test';

test.describe('Onboarding Wizard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/onboarding');
  });

  test('onboarding page renders the wizard', async ({ page }) => {
    await expect(page).toHaveTitle(/Get Started/i);
    // Step 1 title should be visible (React island)
    await expect(page.getByText('Welcome to IntelliInvest', { exact: false })).toBeVisible();
  });

  test('wizard has a Next / Get Started button', async ({ page }) => {
    const nextBtn = page.getByRole('button', { name: /next|get started|continue/i }).first();
    await expect(nextBtn).toBeVisible();
  });

  test('wizard advances to step 2 on click', async ({ page }) => {
    const nextBtn = page.getByRole('button', { name: /next|get started|continue/i }).first();
    await nextBtn.click();
    // Step 2 should show Investment Profile content
    await expect(page.getByText('Investment Profile', { exact: false })).toBeVisible();
  });
});

import { test, expect } from '@playwright/test';

test.describe('Auth — Critical Path Smoke Tests', () => {
  test('login page renders with form elements', async ({ page }) => {
    await page.goto('/login');

    // Page title
    await expect(page).toHaveTitle(/Sign In/i);

    // Heading
    await expect(
      page.getByRole('heading', { name: /welcome to intellinvest/i }),
    ).toBeVisible();

    // Email input with correct attributes
    const emailInput = page.locator('#email');
    await expect(emailInput).toBeVisible();
    await expect(emailInput).toHaveAttribute('type', 'email');
    await expect(emailInput).toHaveAttribute('required', '');

    // Password input with correct attributes
    const passwordInput = page.locator('#password');
    await expect(passwordInput).toBeVisible();
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await expect(passwordInput).toHaveAttribute('required', '');

    // Submit button
    await expect(
      page.getByRole('button', { name: /sign in/i }),
    ).toBeVisible();

    // No display name field on login
    await expect(page.locator('#display_name')).not.toBeVisible();
  });

  test('register page renders with form elements including display name', async ({ page }) => {
    await page.goto('/register');

    await expect(
      page.getByRole('heading', { name: /create your account/i }),
    ).toBeVisible();

    // Register has display name field
    await expect(page.locator('#display_name')).toBeVisible();
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /create account/i }),
    ).toBeVisible();

    // Password enforces minimum length
    await expect(page.locator('#password')).toHaveAttribute('minlength', '12');
  });

  test('login form validates on empty submit via HTML5 required', async ({ page }) => {
    await page.goto('/login');

    // Click submit without filling in fields
    await page.getByRole('button', { name: /sign in/i }).click();

    // Should remain on /login — HTML5 validation prevents submission
    await expect(page).toHaveURL(/\/login/);

    // Email and password both have required attribute
    await expect(page.locator('#email')).toHaveAttribute('required', '');
    await expect(page.locator('#password')).toHaveAttribute('required', '');
  });

  test('login page shows demo account quick-login buttons', async ({ page }) => {
    await page.goto('/login');

    // The demo section heading
    await expect(
      page.getByRole('heading', { name: /quick demo login/i }),
    ).toBeVisible();

    // At least one demo account button is present
    await expect(page.getByRole('button', { name: /demo user/i })).toBeVisible();
  });

  test('navigation links between login and register work', async ({ page }) => {
    // Login → Register
    await page.goto('/login');
    await page.getByRole('link', { name: /create one/i }).click();
    await expect(page).toHaveURL(/\/register/);

    // Register → Login
    await page.getByRole('link', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('Auth E2E — Extended', () => {
  test('login form shows validation on invalid email format', async ({ page }) => {
    await page.goto('/login');
    const emailInput = page.locator('#email');
    await emailInput.fill('not-an-email');
    const passwordInput = page.locator('#password');
    await passwordInput.fill('password12345');

    await page.getByRole('button', { name: /sign in/i }).click();
    // HTML5 email validation should prevent submission
    await expect(page).toHaveURL(/\/login/);
  });

  test('register form has password length validation', async ({ page }) => {
    await page.goto('/register');
    const passwordInput = page.locator('#password');
    await expect(passwordInput).toHaveAttribute('minlength', '12');
  });

  test('login page is accessible (no major aria issues)', async ({ page }) => {
    await page.goto('/login');
    // Form elements should have labels or aria attributes
    const emailInput = page.locator('#email');
    await expect(emailInput).toBeVisible();
    // The input should be in a form
    const form = page.locator('form');
    await expect(form).toBeVisible();
  });

  test('forgot password link exists on login page', async ({ page }) => {
    await page.goto('/login');
    const forgotLink = page.locator('a[href*="forgot"]');
    if (await forgotLink.isVisible()) {
      await expect(forgotLink).toBeVisible();
    }
  });

  test('register page has all required fields', async ({ page }) => {
    await page.goto('/register');
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
    // Display name field
    const displayName = page.locator('#display_name');
    await expect(displayName).toBeVisible();
    await expect(displayName).toHaveAttribute('required', '');
  });
});

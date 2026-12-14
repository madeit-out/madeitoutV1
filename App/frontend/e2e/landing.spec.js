import { test, expect } from '@playwright/test';

// A first-time visitor, not signed in.
test.use({ storageState: { cookies: [], origins: [] } });

test('landing page explains the product and offers the demo', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/made it out/i);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /try the live demo/i }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /sign in/i }).first()).toBeVisible();
});

test('protected pages send signed-out visitors to sign in', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
});

test('unknown pages show the not-found screen', async ({ page }) => {
  const res = await page.goto('/this-page-does-not-exist');
  expect(res.status()).toBe(200); // the SPA handles routing
  await expect(page.getByText(/not found|404|doesn.t exist/i).first()).toBeVisible();
});

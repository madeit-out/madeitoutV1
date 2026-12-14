import { test, expect } from '@playwright/test';
import { DEMO_TRIPS } from './helpers';

test('dashboard lists the guest trips grouped by date', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/guest/i);
  for (const title of DEMO_TRIPS) {
    await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: /past trips/i })).toBeVisible();
});

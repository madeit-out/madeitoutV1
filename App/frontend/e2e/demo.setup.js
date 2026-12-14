import { test as setup, expect } from '@playwright/test';

// One guest demo for the whole run: the demo endpoint is rate limited, and
// this is exactly what a first-time visitor does.
setup('start the guest demo from the landing page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /try the live demo/i }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/guest/i);
  await page.context().storageState({ path: 'e2e/.auth/demo.json' });
});

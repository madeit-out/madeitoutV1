import { test, expect } from '@playwright/test';
import { openTrip } from './helpers';

// CI has no Duffel or LiteAPI keys, so search answers with labelled demo data.

test('find a flight from a trip and add it to the itinerary', async ({ page }) => {
  await openTrip(page, 'Tokyo Spring Break');
  await page.getByRole('link', { name: /flights & hotels/i }).last().click();
  await expect(page).toHaveURL(/\/travel\?trip=[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { level: 1, name: /flights & hotels/i })).toBeVisible();

  // The destination airport and dates come from the trip.
  await expect(page.getByLabel('To', { exact: true })).toHaveValue('HND');
  await page.getByLabel('From', { exact: true }).fill('SFO');
  await page.getByRole('button', { name: /search flights/i }).click();

  await expect(page.getByRole('heading', { name: /flights found/i })).toBeVisible();
  await expect(page.getByText(/sample results/i)).toBeVisible();

  await page.getByRole('button', { name: /^add .* flight sfo to hnd to trip$/i }).first().click();
  await expect(page.getByText(/added 2 events to tokyo spring break/i)).toBeVisible();

  await page.getByRole('link', { name: /view itinerary/i }).click();
  await expect(page.getByRole('button', { name: /flight sfo → hnd/i }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /flight hnd → sfo/i }).first()).toBeVisible();
});

test('search hotels and add one to a chosen trip', async ({ page }) => {
  await page.goto('/travel?tab=hotels');
  await expect(page.getByRole('tab', { name: /hotels/i })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Add results to').selectOption({ label: 'Tokyo Spring Break' });
  await expect(page.getByLabel('Destination')).toHaveValue('Tokyo, Japan');

  await page.getByRole('button', { name: /search hotels/i }).click();
  await expect(page.getByRole('heading', { name: /hotels found/i })).toBeVisible();
  await page.getByRole('button', { name: /^add .* to trip$/i }).first().click();
  await expect(page.getByText(/added 2 events to tokyo spring break/i)).toBeVisible();
});

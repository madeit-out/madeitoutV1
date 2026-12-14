import { test, expect } from '@playwright/test';
import { openTrip, unique } from './helpers';

test('itinerary shows each day with its events', async ({ page }) => {
  await openTrip(page, 'Lisbon Long Weekend');
  await expect(page.getByRole('heading', { name: /^day 1/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /fado night/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /day trip to sintra/i })).toBeVisible();
});

test('a member can add an event to the itinerary', async ({ page }) => {
  await openTrip(page, 'Tokyo Spring Break');
  const title = `Ramen crawl ${unique()}`;

  await page.getByRole('button', { name: /add event/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /new event/i })).toBeVisible();

  // Put the event on the trip's first day.
  const day = await firstTripDay(page, 'Tokyo Spring Break');

  await dialog.locator('input[name="title"]').fill(title);
  await dialog.locator('input[name="location"]').fill('Shinjuku');
  await dialog.locator('input[name="start_time"]').fill(`${day}T19:00`);
  await dialog.locator('input[name="end_time"]').fill(`${day}T20:30`);
  await dialog.getByRole('button', { name: /create event/i }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: new RegExp(title) })).toBeVisible();

  // It is saved, not just shown: it survives a reload.
  await page.reload();
  await expect(page.getByRole('button', { name: new RegExp(title) })).toBeVisible();
});

async function firstTripDay(page, title) {
  const res = await page.request.get('/api/trips/my-trips', {
    headers: { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem('token'))}` },
  });
  const trip = (await res.json()).find((t) => t.title === title);
  return trip.arrival.slice(0, 10);
}

import { expect } from '@playwright/test';

// The seeded demo trips (see App/Backend/App/demo.py).
export const DEMO_TRIPS = ['Lisbon Long Weekend', 'Tokyo Spring Break', 'Mexico City Food Tour'];

/** A unique suffix so repeated runs never collide on names or emails. */
export const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Opens a trip's itinerary from the dashboard. */
export async function openTrip(page, title) {
  await page.goto('/dashboard');
  await page.getByRole('link', { name: title }).first().click();
  await expect(page).toHaveURL(/\/trips\/[a-f0-9]{24}\/itinerary$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

/** Date as YYYY-MM-DD, offset by a number of days from today. */
export function isoDate(daysFromToday) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

import { test, expect } from '@playwright/test';
import { isoDate, unique } from './helpers';

// A brand-new user, so this also covers sign-up and sign-in.
test.use({ storageState: { cookies: [], origins: [] } });

test('new user signs up, plans a trip by hand and signs back in', async ({ page }) => {
  const id = unique();
  const email = `e2e-${id}@example.com`;
  const password = 'e2e-password-123';
  const tripName = `Lisbon with friends ${id}`;

  // Sign up
  await page.goto('/signup');
  await page.getByLabel('Username').fill(`e2e${id}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: /create account|sign up/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Create a trip with the manual flow
  await page.goto('/create-trip');
  await page.getByLabel('Start date').fill(isoDate(30));
  await page.getByLabel('End date').fill(isoDate(34));
  await page.getByRole('button', { name: /continue/i }).click();
  await page.getByRole('button', { name: /plan it myself/i }).click();
  await page.getByLabel('Trip name').fill(tripName);
  await page.getByLabel('Destination').fill('Lisbon, Portugal');
  await page.getByRole('button', { name: /^next/i }).click();
  await page.getByRole('button', { name: /create trip/i }).click();

  await expect(page).toHaveURL(/\/trips\/[a-f0-9]{24}\/itinerary$/);
  await expect(page.getByRole('heading', { level: 1, name: tripName })).toBeVisible();

  // Sign out, then back in: the trip is still there.
  await page.getByRole('button', { name: /account menu/i }).click();
  await page.getByRole('menuitem', { name: /sign out/i }).or(page.getByRole('button', { name: /sign out/i })).click();
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: /^sign in/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('link', { name: tripName }).first()).toBeVisible();
});

test('wrong password shows an error and stays on sign in', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`nobody-${unique()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('definitely-wrong');
  await page.getByRole('button', { name: /^sign in/i }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByText(/invalid|incorrect|wrong/i).first()).toBeVisible();
});

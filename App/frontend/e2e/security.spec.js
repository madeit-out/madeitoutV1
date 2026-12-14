import { test, expect } from '@playwright/test';
import { openTrip } from './helpers';

// The Content Security Policy must not break the real app: the theme script,
// the map (OpenStreetMap tiles) and live chat (Socket.IO) all have to work
// with it on. Any blocked resource fires a securitypolicyviolation event.
async function recordCspViolations(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
}

const violations = (page) => page.evaluate(() => window.__cspViolations);

test('pages are served with security headers', async ({ page }) => {
  const res = await page.goto('/');
  const headers = res.headers();
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('landing page runs without CSP violations', async ({ page }) => {
  await recordCspViolations(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('itinerary, map and chat run without CSP violations', async ({ page }) => {
  await recordCspViolations(page);
  await openTrip(page, 'Lisbon Long Weekend');
  await page.getByRole('button', { name: /^chat$/i }).click();
  const chat = page.getByRole('dialog', { name: /trip chat/i });
  await expect(chat.getByText(/grabbing a cab to alfama/i)).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('flights and hotels search runs without CSP violations', async ({ page }) => {
  await recordCspViolations(page);
  await page.goto('/travel?tab=hotels');
  await page.getByLabel('Add results to').selectOption({ label: 'Tokyo Spring Break' });
  await page.getByRole('button', { name: /search hotels/i }).click();
  await expect(page.getByRole('heading', { name: /hotels found/i })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

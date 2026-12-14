import { test, expect } from '@playwright/test';
import { openTrip, unique } from './helpers';

test('the group suggests, votes on and schedules an idea', async ({ page }) => {
  await openTrip(page, 'Lisbon Long Weekend');
  await page.getByRole('tab', { name: /ideas/i }).click();
  await expect(page).toHaveURL(/\?tab=ideas$/);

  // Seeded ideas are ranked by votes.
  const ideas = page.getByRole('list', { name: /ideas, most popular first/i });
  await expect(ideas.getByRole('listitem').first()).toContainText('Sunset at Miradouro da Senhora do Monte');
  await expect(ideas.getByRole('listitem').first()).toContainText(/top pick/i);

  const title = `Tile workshop ${unique()}`;
  await page.getByRole('button', { name: /suggest an idea/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/what should we do/i).fill(title);
  await dialog.getByLabel(/^where/i).fill('Alfama');
  await dialog.getByRole('button', { name: /suggest it/i }).click();
  await expect(dialog).toHaveCount(0);

  const card = ideas.getByRole('listitem').filter({ hasText: title });
  // Suggesting counts as a yes vote; tapping it again takes the vote back.
  const yes = card.getByRole('button', { name: /remove your vote for/i });
  await expect(yes).toHaveAttribute('aria-pressed', 'true');
  await yes.click();
  await expect(card.getByRole('button', { name: /i'm in for/i })).toHaveAttribute('aria-pressed', 'false');
  await card.getByRole('button', { name: /i'm in for/i }).click();
  await expect(card).toContainText('1 of 3 in');

  await card.getByRole('button', { name: /add to itinerary/i }).click();
  const promote = page.getByRole('dialog');
  await promote.getByLabel(/starts/i).fill('09:00');
  await promote.getByLabel(/ends/i).fill('11:00');
  await promote.getByRole('button', { name: /add to itinerary/i }).click();
  await expect(promote).toHaveCount(0);
  await expect(page.getByText('Already on the itinerary')).toBeVisible();

  await page.getByRole('tab', { name: /itinerary/i }).click();
  await expect(page.getByRole('button', { name: new RegExp(title) })).toBeVisible();
});

test('expenses split between members and settle up', async ({ page }) => {
  await openTrip(page, 'Tokyo Spring Break');
  await page.getByRole('tab', { name: /expenses/i }).click();
  await expect(page.getByText('Shinjuku hotel deposit')).toBeVisible();

  const description = `Sushi ${unique()}`;
  await page.getByRole('button', { name: /^add expense$/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/what was it for/i).fill(description);
  await dialog.getByLabel(/amount/i).fill('80');
  await expect(dialog).toContainText('$20.00 each, split 4 ways');
  await dialog.getByRole('group', { name: /split equally/i }).getByText('Marcus').click(); // leave Marcus out
  await expect(dialog.getByRole('checkbox', { name: 'Marcus' })).not.toBeChecked();
  await expect(dialog).toContainText('$26.67 each, split 3 ways');
  await dialog.getByRole('button', { name: /^add expense$/i }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(description)).toBeVisible();
  await expect(page.getByText("You're owed", { exact: true })).toBeVisible();

  // Mark every payment owed to the guest as received.
  const received = page.getByRole('button', { name: /mark as received/i });
  while (await received.count()) {
    await received.first().click();
    await expect(page.getByRole('button', { name: /saving/i })).toHaveCount(0);
  }
  await expect(page.getByText(/everyone's square/i)).toBeVisible();
});

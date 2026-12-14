import { test, expect } from '@playwright/test';
import { openTrip, unique } from './helpers';

test('trip chat shows history and delivers new messages live', async ({ page }) => {
  await openTrip(page, 'Lisbon Long Weekend');
  await page.getByRole('button', { name: /^chat$/i }).click();

  const chat = page.getByRole('dialog', { name: /trip chat/i });
  await expect(chat.getByRole('heading', { name: /trip chat/i })).toBeVisible();
  // Seeded history arrives over Socket.IO.
  await expect(chat.getByText(/grabbing a cab to alfama/i)).toBeVisible();

  const text = `Who's up for pastéis? ${unique()}`;
  await chat.getByRole('textbox', { name: /message/i }).fill(text);
  await chat.getByRole('button', { name: /send message/i }).click();
  await expect(chat.getByText(text)).toBeVisible();

  // Reopening loads it back from the database.
  await page.reload();
  await page.getByRole('button', { name: /^chat$/i }).click();
  await expect(page.getByRole('dialog', { name: /trip chat/i }).getByText(text)).toBeVisible();
});

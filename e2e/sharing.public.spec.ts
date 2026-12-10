import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { lastSignInLink } from './outbox';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)
  ).toEqual([]);
}

test('share a cookbook with a link: a newcomer signs up through it, joins, gets promoted, leaves', async ({
  page,
  browser,
  consoleErrors,
}) => {
  // The owner makes a link.
  await signIn(page, uniqueEmail('owner'), 'Olga Petrova');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Share' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Share this cookbook' })).toBeVisible();
  await page.getByRole('button', { name: 'Make invite link' }).click();
  const link = await page.getByRole('textbox', { name: 'Your invite link' }).inputValue();
  expect(link).toMatch(/\/join#[A-Za-z0-9_-]{32}$/);
  await expectAccessible(page);

  // A newcomer, signed out, opens it in their own browser.
  const theirs = await browser.newContext();
  consoleErrors.watch(theirs);
  const guest = await theirs.newPage();
  await guest.goto(link);
  await expect(guest.getByRole('heading', { name: 'You’re invited to a cookbook' })).toBeVisible();
  expect(guest.url()).not.toContain('#'); // the token leaves the address bar at once
  await expectAccessible(guest);

  const email = uniqueEmail('guest');
  await guest.getByRole('link', { name: 'Sign in to join' }).click();
  await guest.getByLabel('Email').fill(email);
  await guest.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await guest.getByRole('heading', { name: 'Check your email' }).waitFor();
  await guest.goto(await lastSignInLink(email));
  await guest.getByLabel('Your name').fill('Vera Petrova');
  await guest.getByRole('button', { name: 'Continue' }).click();

  // Back on /join with the token kept in this browser.
  await expect(guest.getByRole('heading', { name: 'Join “My cookbook”' })).toBeVisible();
  await expect(guest.getByText('Olga Petrova invited you.', { exact: false })).toBeVisible();
  await guest.getByRole('button', { name: 'Join cookbook' }).click();
  await expect(guest.getByRole('heading', { level: 1, name: 'My cookbook' })).toBeVisible();
  await expect(guest.getByText('Can view')).toBeVisible();
  await expect(guest.getByRole('link', { name: 'Add recipe' })).toHaveCount(0);
  // The cookbook is shared now, so it shows its recent activity.
  const activity = guest.getByRole('region', { name: 'Recent activity' });
  await expect(activity.getByText('You joined the cookbook')).toBeVisible();
  await expectAccessible(guest);

  // It's on their shelf, from Olga.
  await guest.getByRole('link', { name: 'Cook, home' }).click();
  await expect(guest.getByRole('heading', { name: 'Shared with you' })).toBeVisible();
  await expect(guest.getByText(/From Olga Petrova · Can view/)).toBeVisible();

  // The owner sees them and lets them edit.
  await page.reload();
  await page.getByRole('combobox', { name: 'What Vera Petrova can do' }).selectOption('editor');
  await expect(page.getByText('Vera Petrova now can edit')).toBeVisible();
  await guest
    .getByRole('region', { name: 'Shared with you' })
    .getByRole('link', { name: 'My cookbook' })
    .click();
  await expect(guest.getByRole('link', { name: 'Add recipe' })).toBeVisible();

  // They leave.
  await guest.getByRole('link', { name: 'People' }).click();
  await guest.getByRole('button', { name: 'Leave cookbook' }).click();
  await guest.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(guest.getByRole('heading', { level: 1, name: /^Hi, Vera/ })).toBeVisible();
  await expect(guest.getByRole('heading', { name: 'Shared with you' })).toHaveCount(0);
  await theirs.close();
});

test('a dead invite link says so, whatever the reason', async ({ page }) => {
  await signIn(page, uniqueEmail('dead'), 'Dead Link');
  await page.goto('/join#' + 'A'.repeat(32));
  await expect(page.getByRole('heading', { name: 'This invite link doesn’t work' })).toBeVisible();
  await page.goto('/join');
  await expect(page.getByRole('heading', { name: 'This invite link doesn’t work' })).toBeVisible();
});

test('a dot on the shelf when someone else joined, gone once the cookbook is opened', async ({
  page,
  browser,
  consoleErrors,
}) => {
  const news = 'Something new since you last looked';
  await signIn(page, uniqueEmail('dot-owner'), 'Dora Owner');
  const ownShelf = page.getByRole('region', { name: 'Your cookbooks' });
  await expect(ownShelf.getByRole('link', { name: 'My cookbook' })).toBeVisible();
  await expect(ownShelf.getByText(news)).toHaveCount(0);
  await ownShelf.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Make invite link' }).click();
  const link = await page.getByRole('textbox', { name: 'Your invite link' }).inputValue();

  const theirs = await browser.newContext();
  consoleErrors.watch(theirs);
  const guest = await theirs.newPage();
  await signIn(guest, uniqueEmail('dot-guest'), 'Gleb Guest');
  await guest.goto(link);
  await guest.getByRole('button', { name: 'Join cookbook' }).click();
  await expect(guest.getByRole('heading', { level: 1, name: 'My cookbook' })).toBeVisible();
  // Their own joining is no news to them.
  await guest.goto('/');
  const sharedShelf = guest.getByRole('region', { name: 'Shared with you' });
  await expect(sharedShelf.getByRole('link', { name: 'My cookbook' })).toBeVisible();
  await expect(sharedShelf.getByText(news)).toHaveCount(0);
  await theirs.close();

  // The owner sees a dot until they open the cookbook.
  await page.goto('/');
  await expect(ownShelf.getByText(news)).toHaveCount(1);
  await ownShelf.getByRole('link', { name: 'My cookbook' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My cookbook' })).toBeVisible();
  await page.goto('/');
  await expect(ownShelf.getByRole('link', { name: 'My cookbook' })).toBeVisible();
  await expect(ownShelf.getByText(news)).toHaveCount(0);
});

import { lastSignInLink } from './outbox';
import { expect, test } from './fixtures';

test('a new person signs in with a magic link, picks a name, and signs out', async ({ page }) => {
  const email = `new-${Date.now()}@example.com`;

  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in\?next=%2F$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  await page.goto(await lastSignInLink(email));
  await expect(page).toHaveURL(/\/welcome/);
  await page.getByLabel('Your name').fill('  Grandma   Olga ');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Hi, Grandma' })).toBeVisible();
  // The session never carries the email.
  const session = await page.request.get('/api/auth/session').then((res) => res.json());
  expect(JSON.stringify(session)).not.toContain(email);

  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test('a used link explains itself', async ({ page }) => {
  const email = `again-${Date.now()}@example.com`;
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const link = await lastSignInLink(email);

  await page.goto(link);
  await expect(page).toHaveURL(/\/welcome/);
  await page.context().clearCookies();

  await page.goto(link);
  await expect(page.getByText(/expired or was already used/)).toBeVisible();
});

test('a malformed email is refused before anything is sent', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('grandma');
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByText(/Enter an email address/)).toBeVisible();
});

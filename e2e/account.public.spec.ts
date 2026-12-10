import { readFile } from 'node:fs/promises';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('downloads your data, then deletes the account and signs out', async ({ page }) => {
  const email = uniqueEmail('account');
  await signIn(page, email, 'Leaving Cook');

  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Your account' }).click();
  await page.getByRole('heading', { level: 1, name: 'Your account' }).waitFor();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download your data' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^cook-export-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(data.profile).toMatchObject({ name: 'Leaving Cook', email });
  expect(data.ownedCookbooks.map((c: { name: string }) => c.name)).toEqual(['My cookbook']);

  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(dialog.getByText('My cookbook')).toBeVisible();
  const confirm = dialog.getByRole('button', { name: 'Delete my account' });
  await expect(confirm).toBeDisabled();
  await dialog
    .getByRole('textbox', { name: 'Type “delete my account” to confirm' })
    .fill('delete my account');
  await confirm.click();

  await page.waitForURL(/\/sign-in\?deleted=1$/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Your account and the cookbooks you owned' })
  ).toBeVisible();
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in/);
});

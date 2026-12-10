import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('the account menu switches the interface to Russian and back', async ({ page }) => {
  await signIn(page, uniqueEmail('lang'), 'Olga Petrova');
  await expect(page.getByRole('heading', { level: 1, name: 'Hi, Olga' })).toBeVisible();

  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitemradio', { name: 'Русский' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Привет, Olga' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');

  // The choice is a cookie: it survives a reload.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Привет, Olga' })).toBeVisible();

  await page.getByRole('button', { name: 'Аккаунт' }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hi, Olga' })).toBeVisible();
});

test('the sign-in page follows the browser language until a choice is made', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'ru-RU' });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
  await context.close();
});

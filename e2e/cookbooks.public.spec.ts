import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('a new account starts with a cookbook, renames it, adds and deletes another', async ({
  page,
}) => {
  await signIn(page, uniqueEmail('books'), 'Olga Petrova');

  await expect(page.getByRole('heading', { level: 1, name: 'Hi, Olga' })).toBeVisible();
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My cookbook' })).toBeVisible();

  await page.getByRole('button', { name: 'Cookbook actions' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Family favourites');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Family favourites' })).toBeVisible();
  await expect(page.getByText('Cookbook renamed')).toBeVisible();

  await page.getByRole('link', { name: 'Cook, home' }).click();
  await page.getByRole('button', { name: 'New cookbook' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Baking');
  await page.getByRole('button', { name: 'Create cookbook' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Baking' })).toBeVisible();

  await page.getByRole('button', { name: 'Cookbook actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete cookbook' }).click();
  const confirm = page.getByRole('button', { name: 'Delete cookbook' });
  await expect(confirm).toBeDisabled();
  await page.getByRole('textbox', { name: 'Type “Baking” to confirm' }).fill('baking');
  await confirm.click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Family favourites' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Baking' })).toHaveCount(0);
});

test('someone else’s cookbook looks exactly like one that doesn’t exist', async ({
  page,
  browser,
  consoleErrors,
}) => {
  await signIn(page, uniqueEmail('owner'), 'Owner');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My cookbook' })).toBeVisible();
  const privateUrl = page.url();

  const strangerContext = await browser.newContext();
  consoleErrors.watch(strangerContext);
  const stranger = await strangerContext.newPage();
  // A 404 document logs "Failed to load resource" for itself.
  consoleErrors.allow(/Failed to load resource: the server responded with a status of 404/);
  await signIn(stranger, uniqueEmail('stranger'), 'Stranger');

  await stranger.goto(privateUrl);
  await expect(stranger.getByRole('heading', { name: 'This cookbook isn’t here' })).toBeVisible();
  const forPrivate = await stranger.locator('main').innerText();

  await stranger.goto('/cookbooks/does-not-exist');
  await expect(stranger.getByRole('heading', { name: 'This cookbook isn’t here' })).toBeVisible();
  expect(await stranger.locator('main').innerText()).toBe(forPrivate);
  await strangerContext.close();
});

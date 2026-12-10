import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('add a recipe to the shopping list, see it on another device, tick it off and clear it', async ({
  page,
  browser,
  consoleErrors,
}) => {
  const email = uniqueEmail('shopping');
  await signIn(page, email, 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Pancakes');
  await page.getByRole('textbox', { name: 'Servings' }).fill('4');
  await page.getByRole('textbox', { name: 'Ingredient 1', exact: true }).fill('1 cup flour');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pancakes' })).toBeVisible();

  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'Add to shopping list' }).click();
  await expect(page.getByText('Added 1 ingredient to your shopping list')).toBeVisible();

  // The list is saved to the account: another browser signed in as Olga sees it.
  const other = await browser.newContext();
  consoleErrors.watch(other);
  const phone = await other.newPage();
  await signIn(phone, email);
  await phone.goto('/shopping-list');
  await expect(phone.getByText('1½ cup')).toBeVisible();
  await other.close();

  await page.getByRole('link', { name: 'Shopping list' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeVisible();
  await expect(page.getByText('1½ cup')).toBeVisible();
  await page.getByRole('checkbox', { name: /flour/ }).check();
  // The save runs in the background (a server action posting the empty list).
  const savedEmpty = page.waitForResponse(
    (res) => res.request().method() === 'POST' && !!res.request().postData()?.startsWith('[[],')
  );
  await page.getByRole('button', { name: 'Clear ticked' }).click();
  await expect(page.getByText('Nothing on your list yet')).toBeVisible();
  await savedEmpty;

  // Cleared for good, not just on this screen.
  await page.reload();
  await expect(page.getByText('Nothing on your list yet')).toBeVisible();
});

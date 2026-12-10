import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('add a recipe to the shopping list, tick it off and clear it', async ({ page }) => {
  await signIn(page, uniqueEmail('shopping'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Pancakes');
  await page.getByRole('textbox', { name: 'Servings' }).fill('4');
  await page.getByRole('textbox', { name: 'Quantity, ingredient 1' }).fill('1');
  await page.getByRole('textbox', { name: 'Unit, ingredient 1' }).fill('cup');
  await page.getByRole('textbox', { name: 'Ingredient 1', exact: true }).fill('flour');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pancakes' })).toBeVisible();

  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'Add to shopping list' }).click();
  await page.getByRole('link', { name: 'Shopping list' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeVisible();
  await expect(page.getByText('1½ cup')).toBeVisible();
  await page.getByRole('checkbox', { name: /flour/ }).check();
  await page.getByRole('button', { name: 'Clear ticked' }).click();
  await expect(page.getByText('Nothing on your list yet')).toBeVisible();
});

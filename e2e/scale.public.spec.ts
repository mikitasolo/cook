import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('scale servings and convert units on the recipe page and in cook mode, without changing the recipe', async ({
  page,
}) => {
  await signIn(page, uniqueEmail('scale'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Pancakes');
  await page.getByRole('textbox', { name: 'Servings' }).fill('4');
  await page.getByRole('textbox', { name: 'Quantity, ingredient 1' }).fill('1');
  await page.getByRole('textbox', { name: 'Unit, ingredient 1' }).fill('cup');
  await page.getByRole('textbox', { name: 'Ingredient 1', exact: true }).fill('flour');
  await page.getByRole('button', { name: 'Paste steps' }).click();
  await page.getByRole('dialog', { name: 'Paste steps' }).getByRole('textbox').fill('1. Mix.');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pancakes' })).toBeVisible();

  await expect(page.getByText('1 cup', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await expect(page.getByText('1½ cup')).toBeVisible();
  await page.getByLabel('Units').selectOption('metric');
  await expect(page.getByText('360 ml')).toBeVisible();

  // Cook mode shares the choice.
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await page.getByRole('button', { name: 'Ingredients' }).click();
  await expect(page.getByText('360 ml')).toBeVisible();
  await page.getByRole('link', { name: 'Leave cook mode' }).click();

  // The saved recipe is untouched.
  await page.getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByRole('textbox', { name: 'Quantity, ingredient 1' })).toHaveValue('1');
  await expect(page.getByRole('textbox', { name: 'Unit, ingredient 1' })).toHaveValue('cup');
});

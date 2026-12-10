import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('add a recipe by pasting, cook from it, edit it, delete it', async ({ page }) => {
  await signIn(page, uniqueEmail('recipes'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New recipe' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Syrniki');
  await page.getByRole('textbox', { name: 'Servings' }).fill('4');
  await page.getByRole('textbox', { name: 'Cook, min' }).fill('20');

  await page.getByRole('button', { name: 'Paste a list' }).click();
  await page
    .getByRole('dialog', { name: 'Paste a list of ingredients' })
    .getByRole('textbox')
    .fill('500 g tvorog\n2 eggs\n3 ст. л. муки, просеянной');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Ingredient 3', exact: true })).toHaveValue(
    '3 ст. л. муки, просеянной'
  );

  await page.getByRole('button', { name: 'Paste steps' }).click();
  await page
    .getByRole('dialog', { name: 'Paste steps' })
    .getByRole('textbox')
    .fill('1. Mix everything.\n2. Shape and fry until golden.');
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Syrniki' })).toBeVisible();
  await expect(page.getByText('4 people', { exact: true })).toBeVisible();

  const flour = page.getByRole('checkbox', { name: /муки/ });
  await flour.check();
  await expect(flour).toBeChecked();
  await expect(page.getByText('Shape and fry until golden.')).toBeVisible();

  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Grandma’s syrniki');

  // An unsaved edit asks before a header link leaves, and before the back button does.
  await page.getByRole('link', { name: 'Cook, home' }).click();
  const discard = page.getByRole('dialog', { name: 'Discard your changes?' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('textbox', { name: 'Recipe name' })).toHaveValue('Grandma’s syrniki');
  await page.goBack();
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Keep editing' }).click();

  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Grandma’s syrniki' })).toBeVisible();

  await page.getByRole('link', { name: 'My cookbook' }).click();
  await expect(page.getByRole('link', { name: 'Grandma’s syrniki' })).toBeVisible();
  await page.getByRole('link', { name: 'Grandma’s syrniki' }).click();

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My cookbook' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No recipes yet' })).toBeVisible();
});

test('the home shelf counts recipes', async ({ page }) => {
  await signIn(page, uniqueEmail('count'), 'Counter');
  await expect(page.getByRole('listitem').filter({ hasText: 'My cookbook' })).toContainText(
    '0 recipes'
  );
});

test('copy a recipe into another cookbook', async ({ page }) => {
  await signIn(page, uniqueEmail('copy'), 'Olga');
  await page.getByRole('button', { name: 'New cookbook' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Weeknights');
  await page.getByRole('button', { name: 'Create cookbook' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Weeknights' })).toBeVisible();

  await page.getByRole('link', { name: 'Cook, home' }).click();
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Plov');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plov' })).toBeVisible();
  const original = page.url();

  await page.getByRole('button', { name: 'More recipe actions' }).click();
  await page.getByRole('menuitem', { name: 'Copy to another cookbook' }).click();
  const dialog = page.getByRole('dialog', { name: 'Copy to another cookbook' });
  await expect(dialog.getByRole('option')).toHaveText(['Weeknights']);
  await dialog.getByRole('button', { name: 'Copy recipe' }).click();

  // The copy opens, in the other cookbook.
  await expect(page.getByRole('link', { name: 'Weeknights' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Plov' })).toBeVisible();
  expect(page.url()).not.toBe(original);
});

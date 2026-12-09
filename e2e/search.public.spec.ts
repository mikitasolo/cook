import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

async function addRecipe(page: Page, title: string, tags: string[], ingredients = '') {
  await page.getByRole('link', { name: 'Add recipe' }).first().click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill(title);
  if (ingredients) {
    await page.getByRole('button', { name: 'Paste a list' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill(ingredients);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
  }
  const tagField = page.getByRole('combobox', { name: 'Tags' });
  for (const tag of tags) {
    await tagField.fill(tag);
    await tagField.press('Enter');
  }
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.getByRole('link', { name: 'My cookbook' }).click();
}

test('tag recipes, filter and sort a cookbook, search across cookbooks', async ({ page }) => {
  await signIn(page, uniqueEmail('search'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await addRecipe(page, 'Борщ', ['soup', 'Family'], '3 свёклы\n1 кг говядины');
  await addRecipe(page, 'Syrniki', ['breakfast']);
  await addRecipe(page, 'Okroshka', ['soup', 'summer']);

  // Tags show on the recipe and link back to the filtered cookbook.
  await page.getByRole('link', { name: 'Борщ' }).click();
  await page
    .getByRole('navigation', { name: 'Tags' })
    .getByRole('link', { name: 'family' })
    .click();
  await expect(page).toHaveURL(/\?tag=family$/);
  await expect(page.getByRole('link', { name: 'Борщ' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Syrniki' })).toHaveCount(0);

  // Filter chips: on, then off.
  const filters = page.getByRole('navigation', { name: 'Filter by tag' });
  await filters.getByRole('link', { name: 'soup' }).click();
  await expect(page.getByRole('link', { name: 'Okroshka' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Борщ' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Syrniki' })).toHaveCount(0);
  await filters.getByRole('link', { name: 'soup' }).click();
  await expect(page.getByRole('link', { name: 'Syrniki' })).toBeVisible();

  // Sort by name.
  await page.getByRole('combobox', { name: 'Sort recipes' }).selectOption('name');
  await expect(page).toHaveURL(/sort=name/);
  await expect(page.locator('main ul h3')).toHaveText(['Okroshka', 'Syrniki', 'Борщ']);

  // Search from the header, by an ingredient written with ё, typed with е.
  await page.getByRole('link', { name: 'Search recipes' }).click();
  await page.getByRole('searchbox', { name: 'Search recipes' }).fill('свеклы');
  await page.getByRole('searchbox', { name: 'Search recipes' }).press('Enter');
  await expect(page).toHaveURL(/\/search\?q=/);
  await expect(page.getByRole('link', { name: 'Борщ' })).toBeVisible();
  await expect(page.getByText('1 recipe')).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)
  ).toEqual([]);

  await page.getByRole('searchbox', { name: 'Search recipes' }).fill('pizza');
  await page.getByRole('searchbox', { name: 'Search recipes' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Nothing for “pizza”' })).toBeVisible();
});

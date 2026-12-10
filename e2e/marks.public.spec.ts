import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

async function addRecipe(page: Page, title: string) {
  await page.getByRole('link', { name: 'Add recipe' }).first().click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill(title);
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

test('mark recipes as favorite and want to cook, then filter by them', async ({ page }) => {
  await signIn(page, uniqueEmail('marks'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await addRecipe(page, 'Syrniki');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await addRecipe(page, 'Borscht');

  const favorite = page.getByRole('button', { name: 'Favorite' });
  const want = page.getByRole('button', { name: 'Want to cook' });
  await expect(favorite).toHaveAttribute('aria-pressed', 'false');
  await favorite.click();
  await expect(page.getByText('Added to favorites')).toBeVisible();
  await want.click();
  await expect(page.getByText('Saved to want to cook')).toBeVisible();
  await page.reload();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await expect(want).toHaveAttribute('aria-pressed', 'true');

  // The cookbook filter shows only the marked recipe.
  await page.getByRole('link', { name: 'My cookbook' }).click();
  const marks = page.getByRole('navigation', { name: 'Filter by your marks' });
  await marks.getByRole('link', { name: 'Favorites' }).click();
  await expect(page).toHaveURL(/\?mark=favorite$/);
  await expect(page.getByRole('link', { name: 'Borscht' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Syrniki' })).toHaveCount(0);

  // Home shows the "Want to cook" shelf.
  await page.goto('/');
  const shelf = page.getByRole('region', { name: 'Want to cook' });
  await expect(shelf.getByRole('link', { name: 'Borscht' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)
  ).toEqual([]);

  // Search lists every favorite when no words are typed.
  await page.goto('/search?mark=favorite');
  await expect(page.getByRole('link', { name: 'Borscht' })).toBeVisible();
  await expect(page.getByText('1 recipe')).toBeVisible();
});

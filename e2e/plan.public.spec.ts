import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)
  ).toEqual([]);
}

test('plan a recipe for today, log it from the plan, and shop for the week', async ({ page }) => {
  await signIn(page, uniqueEmail('plan'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).first().click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Borscht');
  await page.getByRole('textbox', { name: 'Ingredient 1', exact: true }).fill('2 beets');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Borscht' })).toBeVisible();

  // The day defaults to today.
  await page.getByRole('button', { name: 'Add to plan' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add to your meal plan' });
  await expectNoSeriousViolations(page);
  // Shared with the cookbook rather than just for me (the default).
  await expect(dialog.getByRole('radio', { name: 'Just me' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'Everyone in My cookbook' }).check();
  await dialog.getByRole('button', { name: 'Add to plan' }).click();
  await expect(page.getByText('Added to your plan')).toBeVisible();

  await page.getByRole('link', { name: 'Meal plan' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Meal plan' })).toBeVisible();
  const today = page.locator('li[aria-current="date"]');
  await expect(today.getByRole('link', { name: 'Borscht' })).toBeVisible();
  await expect(today.getByText('Shared in My cookbook · planned by you')).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'My cookbook' })
  ).toBeVisible();
  await expectNoSeriousViolations(page);

  await page.getByRole('button', { name: /Add this week’s ingredients/ }).click();
  await expect(page.getByText('Added 1 ingredient to your shopping list')).toBeVisible();

  await today.getByRole('button', { name: /^Cooked it: Borscht/ }).click();
  await expect(page.getByText('Added to the cook log')).toBeVisible();
  await expect(today.getByText('Cooked', { exact: true })).toBeVisible();
  // Nothing left to shop for once it's cooked.
  await expect(page.getByRole('button', { name: /Add this week’s ingredients/ })).toHaveCount(0);

  await today.getByRole('button', { name: /^Remove Borscht from/ }).click();
  await expect(page.getByText('Removed from your plan')).toBeVisible();
  await expect(page.getByText('Nothing planned this week')).toBeVisible();

  // The week's ingredients wait on the shopping list.
  await page.goto('/shopping-list');
  await expect(page.getByRole('checkbox', { name: /beets/ })).toBeVisible();
});

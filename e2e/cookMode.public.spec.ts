import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test(`cook mode steps through a recipe and has no serious accessibility violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((value) => localStorage.setItem('cook-theme', value), theme);
    await signIn(page, uniqueEmail(`cookmode-${theme}`), 'Olga');
    await page.getByRole('link', { name: 'My cookbook' }).click();
    await page.getByRole('link', { name: 'Add recipe' }).click();
    await page.getByRole('textbox', { name: 'Recipe name' }).fill('Soup');
    await page.getByRole('textbox', { name: 'Ingredient 1', exact: true }).fill('water');
    await page.getByRole('button', { name: 'Paste steps' }).click();
    await page
      .getByRole('dialog', { name: 'Paste steps' })
      .getByRole('textbox')
      .fill('1. Boil the water.\n2. Simmer for 20 minutes.');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Soup' })).toBeVisible();

    await page.getByRole('link', { name: 'Cook mode' }).click();
    await expect(page.getByText('Boil the water.')).toBeVisible();
    await expectNoSeriousViolations(page);

    await page.keyboard.press('ArrowRight');
    await expect(page.getByText('Simmer for 20 minutes.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start 20 minutes timer' })).toBeVisible();
    await page.getByRole('button', { name: 'Ingredients' }).click();
    await page.getByRole('checkbox', { name: /water/ }).check();
    await expectNoSeriousViolations(page);
    await page.getByRole('button', { name: 'Ingredients' }).click();

    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByRole('heading', { name: 'All done' })).toBeVisible();
    await expectNoSeriousViolations(page);
    await page.getByRole('link', { name: 'Back to the recipe' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Soup' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /water/ })).toBeChecked();
  });
}

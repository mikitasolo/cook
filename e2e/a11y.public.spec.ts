import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

// Serious and critical axe violations fail the suite, in both themes. A new
// screen gets a scan here.
const SCREENS = [
  ['sign-in', '/sign-in'],
  ['sign-in, link expired', '/sign-in?error=Verification'],
  ['sign-in, account deleted', '/sign-in?deleted=1'],
  ['UI kit', '/dev/ui'],
  ['offline page', '/offline'],
  ['unsubscribe, dead link', '/unsubscribe'],
  [
    'unsubscribe, confirm',
    '/unsubscribe#aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  ],
] as const;

for (const theme of ['light', 'dark'] as const) {
  for (const [name, path] of SCREENS) {
    test(`${name} has no serious accessibility violations (${theme})`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem('cook-theme', value), theme);
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    });
  }
}

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test(`signed-in home, the account page, a cookbook, the recipe form and a recipe and the meal plan have no serious accessibility violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((value) => localStorage.setItem('cook-theme', value), theme);
    await signIn(page, uniqueEmail(`a11y-${theme}`), 'Axe Tester');
    await expectNoSeriousViolations(page);
    await page.getByRole('button', { name: 'Account' }).click();
    await expectNoSeriousViolations(page);
    await page.getByRole('menuitem', { name: 'Your account' }).click();
    await page.getByRole('heading', { level: 1, name: 'Your account' }).waitFor();
    await expectNoSeriousViolations(page);
    await page.getByRole('button', { name: 'Delete account' }).click();
    await page.getByRole('dialog', { name: 'Delete your account?' }).waitFor();
    await expectNoSeriousViolations(page);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('link', { name: 'Cook, home' }).click();
    await page.getByRole('link', { name: 'My cookbook' }).click();
    await page.getByRole('heading', { level: 1, name: 'My cookbook' }).waitFor();
    await expectNoSeriousViolations(page);
    await page.getByRole('link', { name: 'Add recipe' }).click();
    await page.getByRole('textbox', { name: 'Recipe name' }).fill('Tea');
    await page.getByRole('textbox', { name: 'Ingredient 1', exact: true }).fill('2 cups water');
    await page.keyboard.press('Tab'); // the parsed read-out appears
    await expectNoSeriousViolations(page);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await page.getByRole('heading', { level: 1, name: 'Tea' }).waitFor();
    await expectNoSeriousViolations(page);
    // The shopping list, empty and with a line on it.
    await page.getByRole('link', { name: 'Shopping list' }).click();
    await page.getByText('Nothing on your list yet').waitFor();
    await expectNoSeriousViolations(page);
    await page.goBack();
    await page.getByRole('button', { name: 'Add to shopping list' }).click();
    await page.getByRole('link', { name: 'Shopping list' }).click();
    await page.getByRole('checkbox', { name: /water/ }).check();
    await expectNoSeriousViolations(page);
    // The meal plan, with a recipe on it, and its add dialog.
    await page.goBack();
    await page.getByRole('button', { name: 'Add to plan' }).click();
    await page.getByRole('dialog', { name: 'Add to your meal plan' }).waitFor();
    await expectNoSeriousViolations(page);
    await page
      .getByRole('dialog', { name: 'Add to your meal plan' })
      .getByRole('button', { name: 'Add to plan' })
      .click();
    await page.getByText('Added to your plan').waitFor();
    await page.getByRole('link', { name: 'Meal plan' }).click();
    await page.getByRole('link', { name: 'Tea' }).waitFor();
    await expectNoSeriousViolations(page);
  });
}

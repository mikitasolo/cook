import { expect, test } from './fixtures';

test('home page loads with the app name', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Cook' })).toBeVisible();
  await expect(page).toHaveTitle('Cook');
});

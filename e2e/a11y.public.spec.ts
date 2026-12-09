import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

// Serious and critical axe violations fail the suite, in both themes. A new
// screen gets a scan here.
const SCREENS = [
  ['sign-in', '/sign-in'],
  ['sign-in, link expired', '/sign-in?error=Verification'],
  ['UI kit', '/dev/ui'],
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

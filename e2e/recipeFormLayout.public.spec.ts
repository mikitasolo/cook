import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

// regression: the servings / prep / cook labels sit above their inputs in a grid; a label that
// wrapped to two lines (Russian at 390) pushed only its own input down, so the row misaligned.
for (const [locale, width] of [
  ['en', 390],
  ['ru', 390],
  ['ru', 1280],
] as const) {
  test(`the servings, prep and cook inputs line up (${locale}, ${width}px)`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, uniqueEmail('layout'), 'Olga');
    await context.addCookies([
      { name: 'cook-locale', value: locale, domain: 'localhost', path: '/' },
    ]);
    await page.waitForURL((url) => !url.pathname.startsWith('/welcome'));
    await page.reload();
    await page.locator('a[href^="/cookbooks/"]').first().click();
    await page.locator('a[href$="/recipes/new"]').first().click();
    const row = page.locator('input[inputmode="numeric"]');
    await expect(row).toHaveCount(3);
    if (process.env.SHOT_DIR) {
      await page.screenshot({ path: `${process.env.SHOT_DIR}/${locale}-${width}.png` });
    }
    const tops = await row.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
  });
}

import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

test('log a cook with a rating and a photo, see it in the history and on the card', async ({
  page,
}) => {
  await signIn(page, uniqueEmail('cooklog'), 'Olga Petrova');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Plov');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plov' })).toBeVisible();
  await expect(page.getByText(/Nobody has logged this one yet/)).toBeVisible();

  await page.getByRole('button', { name: 'I cooked this' }).click();
  const dialog = page.getByRole('dialog', { name: 'I cooked this' });
  await dialog.getByRole('radio', { name: /^4 of 5/ }).click();
  await dialog.getByRole('textbox', { name: 'Notes' }).fill('More cumin next time');
  await dialog.getByLabel('Add photos').setInputFiles({
    name: 'plov.jpg',
    mimeType: 'image/jpeg',
    buffer: await sharp({
      create: { width: 900, height: 600, channels: 3, background: '#b5532a' },
    })
      .jpeg()
      .toBuffer(),
  });
  await expect(dialog.getByRole('img', { name: 'Photo 1' })).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)
  ).toEqual([]);

  await dialog.getByRole('button', { name: 'Add to the log' }).click();
  await expect(page.getByText('Added to the cook log')).toBeVisible();
  await expect(page.getByText(/Cooked once · last on/)).toBeVisible();
  await expect(page.getByText('Olga Petrova (you)')).toBeVisible();
  await expect(page.getByText('More cumin next time')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Photo 1 of 1, full size' })).toBeVisible();

  await page.getByRole('button', { name: 'Entry actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await page
    .getByRole('dialog', { name: 'Edit entry' })
    .getByRole('radio', { name: /^5 of 5/ })
    .click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('img', { name: '5 out of 5' })).toBeVisible();

  await page.getByRole('link', { name: 'My cookbook' }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'Plov' });
  await expect(card).toContainText('5.0');
  await expect(card).toContainText('Cooked');
});

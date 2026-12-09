import sharp from 'sharp';
import { signIn, uniqueEmail } from './auth';
import { expect, failedRequest, test } from './fixtures';

async function photo(color: string) {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
}

test('add photos to a recipe, choose the cover, see it on the card', async ({
  page,
  consoleErrors,
}) => {
  // The disguised SVG below is refused with a 400 on purpose.
  consoleErrors.allow(failedRequest(/\/api\/photos/));
  await signIn(page, uniqueEmail('photos'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Plov');

  await page.getByLabel('Add photos').setInputFiles([
    { name: 'pot.jpg', mimeType: 'image/jpeg', buffer: await photo('#b5532a') },
    { name: 'plate.jpg', mimeType: 'image/jpeg', buffer: await photo('#3f6a2e') },
  ]);
  await expect(page.getByRole('img', { name: 'Cover photo' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Photo 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Make photo 2 the cover' }).click();

  // Not a photo: refused with a reason, nothing added.
  await page.getByLabel('Add photos').setInputFiles({
    name: 'trick.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  });
  await expect(page.getByText(/isn’t a photo we can use/)).toBeVisible();
  await expect(page.getByRole('img', { name: /^Photo 3/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plov' })).toBeVisible();
  const cover = page.getByRole('img', { name: 'Plov' });
  await expect(cover).toBeVisible();
  await page.getByRole('button', { name: 'Show photo 2 of 2' }).click();
  await expect(page.getByRole('img', { name: 'Plov, photo 2' })).toBeVisible();

  await page.getByRole('link', { name: 'My cookbook' }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'Plov' });
  await expect(card.locator('img')).toBeVisible();
  await expect(card.locator('img')).toHaveJSProperty('complete', true);
});

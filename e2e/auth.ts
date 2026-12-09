import type { Page } from '@playwright/test';
import { lastSignInLink } from './outbox';

/** Signs `page` up or in through the real magic-link flow, setting a display name if asked for one. */
export async function signIn(page: Page, email: string, name = 'Test Cook') {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await page.getByRole('heading', { name: 'Check your email' }).waitFor();
  await page.goto(await lastSignInLink(email));
  if (page.url().includes('/welcome')) {
    await page.getByLabel('Your name').fill(name);
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await page.getByRole('heading', { level: 1 }).waitFor();
}

export function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

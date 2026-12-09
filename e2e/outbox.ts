import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** The sign-in link last emailed to `email` by the E2E server (see playwright.config.ts). */
export async function lastSignInLink(email: string): Promise<string> {
  const file = path.join('.data', 'e2e', 'outbox', `${encodeURIComponent(email)}.json`);
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      const { link } = JSON.parse(await readFile(file, 'utf8')) as { link: string };
      return link;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

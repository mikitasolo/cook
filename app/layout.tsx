import type { Metadata, Viewport } from 'next';
import { Literata, Onest } from 'next/font/google';
import { ToastProvider } from '@/components/ui/Toast';
import { LocaleProvider } from '@/lib/i18n/client';
import { getLocale, getT } from '@/lib/i18n/server';
import { THEME_SCRIPT } from '@/lib/theme';
import './globals.css';

// Self-hosted by next/font at build time. Both cover Cyrillic: names and
// recipes will be in more than one script.
const literata = Literata({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-literata',
  axes: ['opsz'],
  display: 'swap',
});
const onest = Onest({ subsets: ['latin', 'cyrillic'], variable: '--font-onest', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: { default: 'Cook', template: '%s · Cook' },
    description: t('meta.description'),
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f2ea' },
    { media: '(prefers-color-scheme: dark)', color: '#17130f' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    // The theme script sets data-theme before paint, so the server's markup differs on purpose.
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${literata.variable} ${onest.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <LocaleProvider locale={locale}>
          <ToastProvider>{children}</ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}

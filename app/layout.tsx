import type { Metadata, Viewport } from 'next';
import { Literata, Onest } from 'next/font/google';
import { ToastProvider } from '@/components/ui/Toast';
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

export const metadata: Metadata = {
  title: { default: 'Cook', template: '%s · Cook' },
  description: 'A private cookbook for your family.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f2ea' },
    { media: '(prefers-color-scheme: dark)', color: '#17130f' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme script sets data-theme before paint, so the server's markup differs on purpose.
    <html lang="en" suppressHydrationWarning className={`${literata.variable} ${onest.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

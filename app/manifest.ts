import type { MetadataRoute } from 'next';
import { getT } from '@/lib/i18n/server';

// The web app manifest, served at /manifest.webmanifest. It makes Cook
// installable (home screen, standalone window). Offline reading of the recipes
// a person opened is the service worker's job (public/sw.js, COOK-23), wiped on
// sign-out. Colours are the light tokens (--paper in
// app/globals.css); the dark theme colour is set per scheme in the layout's
// viewport.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return {
    id: '/',
    name: 'Cook',
    short_name: 'Cook',
    description: (await getT())('meta.description'),
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f7f2ea',
    theme_color: '#f7f2ea',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

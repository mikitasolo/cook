import type { MetadataRoute } from 'next';

// The web app manifest, served at /manifest.webmanifest. It makes Cook
// installable (home screen, standalone window) and nothing more: there is no
// service worker, so nothing is cached offline and no cookbook data is ever
// stored on the device by the app. Colours are the light tokens (--paper in
// app/globals.css); the dark theme colour is set per scheme in the layout's
// viewport.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Cook',
    short_name: 'Cook',
    description: 'A private cookbook for your family.',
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

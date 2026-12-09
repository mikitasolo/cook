import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

// Content-Security-Policy. Next.js injects inline bootstrap scripts, so a
// nonce-less policy has to allow 'unsafe-inline' for scripts and styles. It
// still closes clickjacking (frame-ancestors), plugin injection (object-src),
// <base> hijacking (base-uri) and off-site form posts (form-action). Dev also
// needs 'unsafe-eval' (React refresh) and a websocket (HMR).
//
// Cloudflare Turnstile, the sign-in bot check (components/TurnstileWidget.tsx),
// loads its script from challenges.cloudflare.com and draws its check in an
// iframe from there: allowed for scripts and frames, nothing else.
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${TURNSTILE_ORIGIN}${isDev ? " 'unsafe-eval'" : ''}`,
  `frame-src 'self' ${TURNSTILE_ORIGIN}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? ' ws:' : ''}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  // PGlite (local dev only, db/local.ts) loads its WebAssembly build and data
  // files from its own package directory, so it must not be bundled.
  serverExternalPackages: ['@electric-sql/pglite'],
  // Next's tracing copies sharp's binding but not the libvips it links, so on
  // Vercel the first import crashes (Wishlist's WIS-156). Ship libvips with the
  // one route that runs sharp.
  outputFileTracingIncludes: {
    '/api/photos': ['./node_modules/@img/sharp-libvips-*/lib/**/*'],
  },
  images: {
    // Photos come from our Vercel Blob store (public, under uploads/), or from
    // /api/local-uploads in local dev and E2E.
    remotePatterns: [
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com', pathname: '/uploads/**' },
    ],
    localPatterns: [{ pathname: '/api/local-uploads/**' }],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;

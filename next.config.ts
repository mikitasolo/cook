import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';
import { sentryBrowserEnv } from './lib/sentry/browserEnv';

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
//
// Sentry (error reports, lib/sentry/config.ts) needs no origin here: the
// browser posts its reports to our own /sentry-tunnel (app/sentry-tunnel), which
// connect-src 'self' already allows, and the server forwards them to Sentry.
//
// The web app manifest (app/manifest.ts) is same-origin, so default-src 'self'
// already covers manifest-src. The service worker (public/sw.js, offline
// recipes, COOK-23) is same-origin too: worker-src 'self' says so explicitly
// and allows nothing else. It keeps only the recipe pages a signed-in person
// opened, never an API answer, and is wiped on sign-out
// (docs/agents/backend.md, "Offline recipes").
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${TURNSTILE_ORIGIN}${isDev ? " 'unsafe-eval'" : ''}`,
  `frame-src 'self' ${TURNSTILE_ORIGIN}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "worker-src 'self'",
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
  // routes that run sharp: uploads, and the new-recipe page, whose import action
  // re-encodes the page's photo (COOK-28). Keys are picomatch globs: brackets escaped.
  outputFileTracingIncludes: {
    '/api/photos': ['./node_modules/@img/sharp-libvips-*/lib/**/*'],
    '/cookbooks/\\[id\\]/recipes/new': ['./node_modules/@img/sharp-libvips-*/lib/**/*'],
  },
  images: {
    // Photos come from our Vercel Blob store (public, under uploads/), or from
    // /api/local-uploads in local dev and E2E.
    remotePatterns: [
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com', pathname: '/uploads/**' },
    ],
    localPatterns: [{ pathname: '/api/local-uploads/**' }],
  },
  // The browser's Sentry DSN and environment, fixed at build time from the
  // server's SENTRY_DSN and Vercel's VERCEL_ENV (lib/sentry/browserEnv.ts), so
  // one variable turns on both halves.
  env: sentryBrowserEnv(process.env),
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The service worker is never served from the HTTP cache, so a fix to its
      // rules reaches every device on its next load.
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ],
      },
    ];
  },
};

// Sentry's build step. It uploads source maps only when SENTRY_AUTH_TOKEN is set
// (with SENTRY_ORG and SENTRY_PROJECT), and then deletes the browser ones from
// the build so they're never served; without a token the build skips source
// maps entirely and still passes. The release is the Vercel commit SHA.
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN?.trim() || undefined;

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: sentryAuthToken,
  sourcemaps: { disable: !sentryAuthToken, delete: true },
  release: { create: Boolean(sentryAuthToken) },
  silent: !process.env.CI,
  telemetry: false,
  // Navigation tracing is off (no tracing at all), so no onRouterTransitionStart hook.
  suppressOnRouterTransitionStartWarning: true,
  // Errors only: leave the tracing, replay and debug-log code out of the bundles.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeTracing: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
});

# Backend & platform

## Security headers

`next.config.ts` sets a Content-Security-Policy and the usual hardening headers on every route. A new third-party origin (analytics, error monitoring, an image host) is added there deliberately, only where it's used, with a comment saying why.

## Dates

A date a person picks (the day a dish was cooked) is a calendar date stored as `YYYY-MM-DD` (`date` in Postgres), never a timestamp: it must read the same in every time zone. Timestamps (`created_at`, `updated_at`) are `timestamptz`, in UTC.

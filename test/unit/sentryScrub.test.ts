import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';
import { describe, expect, it } from 'vitest';
import {
  EMAIL_REDACTED,
  FILTERED,
  pathOnly,
  scrubBreadcrumb,
  scrubEvent,
  scrubString,
  scrubValue,
} from '@/lib/sentry/scrub';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345'; // the shape of an invite token

function event(overrides: Partial<ErrorEvent>): ErrorEvent {
  return { type: undefined, event_id: 'e1f2', ...overrides } as ErrorEvent;
}

describe('scrubString', () => {
  it('replaces email addresses anywhere in a string', () => {
    expect(scrubString('No user for ann.lee+cook@example.co.uk, retrying')).toBe(
      `No user for ${EMAIL_REDACTED}, retrying`
    );
    expect(scrubString('a@b.io and c_d@e-f.org')).toBe(`${EMAIL_REDACTED} and ${EMAIL_REDACTED}`);
  });

  it('cuts every URL at its query or fragment, so an invite token never leaves', () => {
    expect(scrubString(`Failed on https://cook.example/join#${TOKEN} today`)).toBe(
      'Failed on https://cook.example/join today'
    );
    expect(scrubString(`navigated to /join#${TOKEN}`)).toBe('navigated to /join');
    expect(scrubString('GET /sign-in?next=%2Fcookbooks%2F1&email=x failed')).toBe(
      'GET /sign-in failed'
    );
    expect(scrubString('http://localhost:3500/a/b?c=1#d')).toBe('http://localhost:3500/a/b');
  });

  // regression: a failed Drizzle query's message lists every bound value
  // (a session token, a display name, a recipe's lines).
  it('removes a failed query’s parameters', () => {
    expect(
      scrubString(
        'Failed query: select "id" from "sessions" where "session_token" = $1\nparams: tok_abc,Ann'
      )
    ).toBe(
      `Failed query: select "id" from "sessions" where "session_token" = $1\nparams: ${FILTERED}`
    );
  });

  it('leaves ordinary text alone', () => {
    const text = 'Cannot read properties of undefined (reading "title") at 3/4 steps #2';
    expect(scrubString(text)).toBe(text);
  });
});

describe('scrubValue', () => {
  it('scrubs nested strings and replaces values under sensitive keys', () => {
    expect(
      scrubValue({
        note: 'sent to a@b.io',
        list: ['/join#x', 1, null, true],
        nested: {
          sessionToken: 'abc',
          Cookie: 'authjs.session-token=abc',
          authorization: 'Bearer x',
          password: 'p',
          userEmail: 'a@b.io',
          inviteToken: TOKEN,
          clientSecret: 's',
          keep: 'fine',
        },
      })
    ).toEqual({
      note: `sent to ${EMAIL_REDACTED}`,
      list: ['/join', 1, null, true],
      nested: {
        sessionToken: FILTERED,
        Cookie: FILTERED,
        authorization: FILTERED,
        password: FILTERED,
        userEmail: FILTERED,
        inviteToken: FILTERED,
        clientSecret: FILTERED,
        keep: 'fine',
      },
    });
  });

  it('scrubs an object referenced twice both times', () => {
    const shared = { note: 'a@b.io' };
    expect(scrubValue({ a: shared, b: shared })).toEqual({
      a: { note: EMAIL_REDACTED },
      b: { note: EMAIL_REDACTED },
    });
  });

  it('keeps errors, dates and URLs readable, scrubbed', () => {
    expect(
      scrubValue({
        cause: new Error('No user a@b.io'),
        at: new Date('2026-12-10T10:00:00Z'),
        link: new URL(`https://cook.example/join#${TOKEN}`),
      })
    ).toEqual({
      cause: { name: 'Error', message: `No user ${EMAIL_REDACTED}` },
      at: '2026-12-10T10:00:00.000Z',
      link: 'https://cook.example/join',
    });
  });

  it('survives cycles and runaway depth without sending them unchecked', () => {
    const cyclic: Record<string, unknown> = { name: 'a' };
    cyclic.self = cyclic;
    expect(scrubValue(cyclic)).toEqual({ name: 'a', self: FILTERED });

    let deep: Record<string, unknown> = { leaf: 'a@b.io' };
    for (let i = 0; i < 20; i++) deep = { deep };
    expect(JSON.stringify(scrubValue(deep))).not.toContain('a@b.io');
  });
});

describe('pathOnly', () => {
  it('keeps the path and drops query, fragment and credentials', () => {
    expect(pathOnly(`https://cook.example/join#${TOKEN}`)).toBe('https://cook.example/join');
    expect(pathOnly('https://user:pw@cook.example/a?b=c')).toBe('https://cook.example/a');
    expect(pathOnly('/recipes/1?x=1')).toBe('/recipes/1');
  });
});

describe('scrubEvent', () => {
  it('keeps only the method and path of the request', () => {
    const out = scrubEvent(
      event({
        request: {
          url: `https://cook.example/join?ref=mail#${TOKEN}`,
          method: 'POST',
          query_string: 'ref=mail',
          cookies: { 'authjs.session-token': 'abc' },
          headers: { cookie: 'x', 'user-agent': 'UA', referer: 'https://cook.example/a?b' },
          data: { email: 'a@b.io', token: TOKEN },
          env: { REMOTE_ADDR: '1.2.3.4' },
        },
      })
    );
    expect(out.request).toEqual({ url: 'https://cook.example/join', method: 'POST' });
  });

  it('keeps only the user id', () => {
    const out = scrubEvent(
      event({
        user: { id: 'u1', email: 'a@b.io', username: 'Ann', ip_address: '1.2.3.4', name: 'Ann' },
      })
    );
    expect(out.user).toEqual({ id: 'u1' });
    expect(scrubEvent(event({ user: { email: 'a@b.io' } })).user).toEqual({});
  });

  it('scrubs messages, exception values, breadcrumbs, extra, contexts and tags', () => {
    const out = scrubEvent(
      event({
        message: 'Could not send to a@b.io',
        logentry: { message: 'for %s', params: ['a@b.io'] },
        exception: {
          values: [
            {
              type: 'Error',
              value: `Bad link https://cook.example/join#${TOKEN} for a@b.io`,
              stacktrace: {
                frames: [{ filename: 'app:///page.js', function: 'join', vars: { token: TOKEN } }],
              },
            },
          ],
        },
        breadcrumbs: [{ category: 'navigation', data: { from: `/join#${TOKEN}`, to: '/join' } }],
        extra: { address: 'a@b.io', session: { token: TOKEN } },
        contexts: { trace: { trace_id: '0123456789abcdef0123456789abcdef', span_id: 'abc' } },
        tags: { who: 'a@b.io' },
      })
    );
    const sent = JSON.stringify(out);
    expect(sent).not.toContain('a@b.io');
    expect(sent).not.toContain(TOKEN);
    expect(out.exception?.values?.[0]?.value).toBe(
      `Bad link https://cook.example/join for ${EMAIL_REDACTED}`
    );
    expect(out.exception?.values?.[0]?.stacktrace?.frames?.[0]).toEqual({
      filename: 'app:///page.js',
      function: 'join',
    });
    expect(out.breadcrumbs?.[0]?.data).toEqual({ from: '/join', to: '/join' });
    // The SDK's own ids pass through untouched.
    expect(out.event_id).toBe('e1f2');
    expect(out.contexts?.trace?.trace_id).toBe('0123456789abcdef0123456789abcdef');
  });

  it('keeps the SDK’s in-process metadata by reference', () => {
    const metadata = { normalizedRequest: { headers: { cookie: 'x' } } };
    const out = scrubEvent(event({ sdkProcessingMetadata: metadata }));
    expect(out.sdkProcessingMetadata).toBe(metadata);
  });

  it('does not change the event it was given', () => {
    const input = event({ message: 'a@b.io', user: { id: 'u1', email: 'a@b.io' } });
    scrubEvent(input);
    expect(input.message).toBe('a@b.io');
    expect(input.user?.email).toBe('a@b.io');
  });
});

describe('scrubBreadcrumb', () => {
  // regression: click selectors quote aria-labels such as "What Ann Lee can do".
  it('drops DOM breadcrumbs, whose selectors quote names and recipe lines', () => {
    expect(
      scrubBreadcrumb({ category: 'ui.click', message: 'button[aria-label="What Ann Lee can do"]' })
    ).toBeNull();
    expect(scrubBreadcrumb({ category: 'ui.input', message: 'input[name="title"]' })).toBeNull();
  });

  it('scrubs console and fetch breadcrumbs', () => {
    const crumb: Breadcrumb = {
      category: 'console',
      message: 'Sign-in link for a@b.io',
      data: { arguments: ['a@b.io'], url: `/join?x=1#${TOKEN}`, method: 'POST' },
    };
    expect(scrubBreadcrumb(crumb)).toEqual({
      category: 'console',
      message: `Sign-in link for ${EMAIL_REDACTED}`,
      data: { arguments: [EMAIL_REDACTED], url: '/join', method: 'POST' },
    });
  });
});

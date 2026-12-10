import type { LookupAddress } from 'node:dns';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  decode,
  fetchRecipeImage,
  fetchRecipePage,
  httpsHop,
  isPhotoType,
  MAX_IMAGE_BYTES,
  MAX_REDIRECTS,
  PageFetchError,
  publicLookup,
  type Hop,
  type HopResponse,
} from '@/lib/recipeImport/fetchPage';

const HTML = '<html><head><title>Soup</title></head></html>';

function page(overrides: Partial<HopResponse> & { text?: string | Buffer } = {}): HopResponse {
  const { text = HTML, ...rest } = overrides;
  return {
    status: 200,
    location: null,
    contentType: 'text/html; charset=utf-8',
    contentEncoding: null,
    body: Readable.from([Buffer.from(text)]),
    ...rest,
  };
}

function redirect(location: string, status = 302): HopResponse {
  return page({ status, location, text: '' });
}

/** A fake network: answers by URL, records every URL asked for. */
function fakeHop(routes: Record<string, () => HopResponse>) {
  const asked: string[] = [];
  const hop: Hop = async (url) => {
    asked.push(url.href);
    const route = routes[url.href];
    if (!route) throw new Error(`unexpected fetch ${url.href}`);
    return route();
  };
  return { hop, asked };
}

async function failure(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(PageFetchError);
  return (error as PageFetchError).kind;
}

describe('fetchRecipePage', () => {
  it('fetches an https page and answers its HTML and URL, fragment dropped', async () => {
    const { hop, asked } = fakeHop({ 'https://example.com/soup': () => page() });
    const result = await fetchRecipePage('https://example.com/soup#steps', { hop });
    expect(result.html).toBe(HTML);
    expect(result.url.href).toBe('https://example.com/soup');
    expect(asked).toEqual(['https://example.com/soup']);
  });

  it('refuses a private or non-https URL before any request', async () => {
    const { hop, asked } = fakeHop({});
    expect(await failure(fetchRecipePage('https://127.0.0.1/', { hop }))).toBe('blocked');
    expect(await failure(fetchRecipePage('http://example.com/', { hop }))).toBe('invalid');
    expect(asked).toEqual([]);
  });

  it('follows redirects, re-checking each target', async () => {
    const { hop, asked } = fakeHop({
      'https://short.example/x': () => redirect('https://example.com/soup', 301),
      'https://example.com/soup': () => redirect('/soup/', 308),
      'https://example.com/soup/': () => page(),
    });
    const result = await fetchRecipePage('https://short.example/x', { hop });
    expect(result.url.href).toBe('https://example.com/soup/');
    expect(asked).toHaveLength(3);
  });

  it.each([
    ['http://169.254.169.254/latest/meta-data/', 'http'],
    ['https://169.254.169.254/latest/meta-data/', 'blocked'],
    ['https://[::ffff:127.0.0.1]/admin', 'blocked'],
    ['https://localhost/', 'blocked'],
    ['https://example.com:8080/', 'blocked'],
    ['http://example.com/soup', 'http'],
    ['file:///etc/passwd', 'http'],
  ])('refuses a redirect to %s without fetching it', async (target, kind) => {
    const { hop, asked } = fakeHop({ 'https://example.com/r': () => redirect(target) });
    expect(await failure(fetchRecipePage('https://example.com/r', { hop }))).toBe(kind);
    expect(asked).toEqual(['https://example.com/r']);
  });

  it(`stops after ${MAX_REDIRECTS} redirects`, async () => {
    const routes: Record<string, () => HopResponse> = {};
    for (let i = 0; i <= MAX_REDIRECTS + 1; i++) {
      routes[`https://example.com/${i}`] = () => redirect(`/${i + 1}`);
    }
    const { hop, asked } = fakeHop(routes);
    expect(await failure(fetchRecipePage('https://example.com/0', { hop }))).toBe(
      'too-many-redirects'
    );
    expect(asked).toHaveLength(MAX_REDIRECTS + 1);
  });

  it.each([
    ['application/json', 'not-html'],
    ['image/svg+xml', 'not-html'],
    [null, 'not-html'],
  ])('refuses a %s answer', async (contentType, kind) => {
    const { hop } = fakeHop({ 'https://example.com/': () => page({ contentType }) });
    expect(await failure(fetchRecipePage('https://example.com/', { hop }))).toBe(kind);
  });

  it('accepts XHTML', async () => {
    const { hop } = fakeHop({
      'https://example.com/': () => page({ contentType: 'application/xhtml+xml' }),
    });
    expect((await fetchRecipePage('https://example.com/', { hop })).html).toBe(HTML);
  });

  it('refuses an error status', async () => {
    const { hop } = fakeHop({ 'https://example.com/': () => page({ status: 404 }) });
    expect(await failure(fetchRecipePage('https://example.com/', { hop }))).toBe('http');
  });

  it('stops reading past the size cap', async () => {
    const { hop } = fakeHop({ 'https://example.com/': () => page({ text: 'x'.repeat(2000) }) });
    expect(await failure(fetchRecipePage('https://example.com/', { hop, maxBytes: 1000 }))).toBe(
      'too-large'
    );
  });

  it('caps the decompressed size, not the wire size (a gzip bomb)', async () => {
    const bomb = gzipSync(Buffer.alloc(5_000_000, 'a'));
    expect(bomb.length).toBeLessThan(20_000);
    const { hop } = fakeHop({
      'https://example.com/': () => page({ text: bomb, contentEncoding: 'gzip' }),
    });
    expect(await failure(fetchRecipePage('https://example.com/', { hop, maxBytes: 100_000 }))).toBe(
      'too-large'
    );
  });

  it('reads a gzipped page', async () => {
    const { hop } = fakeHop({
      'https://example.com/': () =>
        page({ text: gzipSync(Buffer.from(HTML)), contentEncoding: 'gzip' }),
    });
    expect((await fetchRecipePage('https://example.com/', { hop })).html).toBe(HTML);
  });

  it('refuses an encoding it can’t read', async () => {
    const { hop } = fakeHop({
      'https://example.com/': () => page({ contentEncoding: 'zstd-something' }),
    });
    expect(await failure(fetchRecipePage('https://example.com/', { hop }))).toBe('unreachable');
  });

  it('times out a slow site', async () => {
    const hop: Hop = (_url, signal) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    expect(await failure(fetchRecipePage('https://example.com/', { hop, timeoutMs: 20 }))).toBe(
      'timeout'
    );
  });

  it('times out a body that never ends', async () => {
    const body = new Readable({ read() {} });
    body.push('<html>');
    const { hop } = fakeHop({ 'https://example.com/': () => page({ body }) });
    expect(await failure(fetchRecipePage('https://example.com/', { hop, timeoutMs: 50 }))).toBe(
      'timeout'
    );
  });

  it('answers unreachable for a connection error', async () => {
    const hop: Hop = async () => {
      throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
    };
    expect(await failure(fetchRecipePage('https://nowhere.example/', { hop }))).toBe('unreachable');
  });
});

describe('fetchRecipeImage', () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const image = (overrides: Partial<HopResponse> & { text?: string | Buffer } = {}) =>
    page({ contentType: 'image/jpeg', text: JPEG, ...overrides });

  it('fetches an https image as bytes, asking for photo types only', async () => {
    const accepts: (string | undefined)[] = [];
    const hop: Hop = async (_url, _signal, accept) => {
      accepts.push(accept);
      return image();
    };
    const result = await fetchRecipeImage('https://cdn.example/borscht.jpg', { hop });
    expect(result.bytes.equals(JPEG)).toBe(true);
    expect(result.url.href).toBe('https://cdn.example/borscht.jpg');
    expect(accepts).toEqual([expect.stringMatching(/^image\//)]);
    expect(accepts[0]).not.toMatch(/svg|\*\/\*/);
  });

  it('keeps asking a page for HTML', async () => {
    const accepts: (string | undefined)[] = [];
    const hop: Hop = async (_url, _signal, accept) => {
      accepts.push(accept);
      return page();
    };
    await fetchRecipePage('https://example.com/', { hop });
    expect(accepts).toEqual([expect.stringMatching(/^text\/html/)]);
  });

  it.each(['image/png', 'image/webp', 'image/avif', 'IMAGE/JPEG; charset=binary'])(
    'reads %s',
    async (contentType) => {
      const { hop } = fakeHop({ 'https://cdn.example/a': () => image({ contentType }) });
      await expect(fetchRecipeImage('https://cdn.example/a', { hop })).resolves.toBeTruthy();
    }
  );

  it.each([
    'image/svg+xml',
    'text/html',
    'application/octet-stream',
    'image/tiff',
    'image/gif',
    null,
  ])('refuses content type %s without reading it', async (contentType) => {
    const body = Readable.from([JPEG]);
    const { hop } = fakeHop({
      'https://cdn.example/a': () => image({ contentType, body }),
    });
    expect(await failure(fetchRecipeImage('https://cdn.example/a', { hop }))).toBe('not-image');
    expect(body.destroyed).toBe(true);
  });

  it('refuses a page fetch that answers an image, and an image fetch that answers a page', async () => {
    const { hop } = fakeHop({
      'https://example.com/page': () => image(),
      'https://example.com/pic': () => page(),
    });
    expect(await failure(fetchRecipePage('https://example.com/page', { hop }))).toBe('not-html');
    expect(await failure(fetchRecipeImage('https://example.com/pic', { hop }))).toBe('not-image');
  });

  it('caps an image at the upload size by default', async () => {
    expect(MAX_IMAGE_BYTES).toBe(10 * 1024 * 1024);
    const { hop } = fakeHop({
      'https://cdn.example/big.jpg': () => image({ text: Buffer.alloc(MAX_IMAGE_BYTES + 1) }),
    });
    expect(await failure(fetchRecipeImage('https://cdn.example/big.jpg', { hop }))).toBe(
      'too-large'
    );
  });

  it('caps the decompressed image, not the wire size', async () => {
    const bomb = gzipSync(Buffer.alloc(5_000_000));
    const { hop } = fakeHop({
      'https://cdn.example/a.jpg': () => image({ text: bomb, contentEncoding: 'gzip' }),
    });
    expect(
      await failure(fetchRecipeImage('https://cdn.example/a.jpg', { hop, maxBytes: 100_000 }))
    ).toBe('too-large');
  });

  it('refuses a private or non-https image address before any request', async () => {
    const { hop, asked } = fakeHop({});
    expect(await failure(fetchRecipeImage('https://10.0.0.5/a.jpg', { hop }))).toBe('blocked');
    expect(await failure(fetchRecipeImage('https://[::1]/a.jpg', { hop }))).toBe('blocked');
    expect(await failure(fetchRecipeImage('http://cdn.example/a.jpg', { hop }))).toBe('invalid');
    expect(await failure(fetchRecipeImage('data:image/png;base64,AAAA', { hop }))).toBe('invalid');
    expect(asked).toEqual([]);
  });

  it('re-checks every redirect target, never following one to a private address', async () => {
    const { hop, asked } = fakeHop({
      'https://cdn.example/a.jpg': () => redirect('https://169.254.169.254/latest/meta-data'),
    });
    expect(await failure(fetchRecipeImage('https://cdn.example/a.jpg', { hop }))).toBe('blocked');
    expect(asked).toEqual(['https://cdn.example/a.jpg']);
  });

  it(`stops after ${MAX_REDIRECTS} redirects`, async () => {
    const routes: Record<string, () => HopResponse> = {};
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      routes[`https://cdn.example/${i}`] = () => redirect(`https://cdn.example/${i + 1}`);
    }
    const { hop } = fakeHop(routes);
    expect(await failure(fetchRecipeImage('https://cdn.example/0', { hop }))).toBe(
      'too-many-redirects'
    );
  });
});

describe('isPhotoType', () => {
  it('allows the four photo formats only', () => {
    expect(isPhotoType('image/jpeg')).toBe(true);
    expect(isPhotoType('image/webp; q=1')).toBe(true);
    expect(isPhotoType('image/svg+xml')).toBe(false);
    expect(isPhotoType('image/jpeg-but-not')).toBe(false);
    expect(isPhotoType('')).toBe(false);
    expect(isPhotoType(null)).toBe(false);
  });
});

describe('publicLookup', () => {
  const lookupWith = (addresses: LookupAddress[]) =>
    publicLookup((_host, callback) => callback(null, addresses));

  function run(lookup: ReturnType<typeof publicLookup>, options: { all?: boolean } = {}) {
    return new Promise<{ error: Error | null; address: unknown; family?: number }>((resolve) =>
      lookup('recipes.example', options, ((
        error: Error | null,
        address: unknown,
        family?: number
      ) => resolve({ error, address, family })) as never)
    );
  }

  it('passes public addresses through', async () => {
    const lookup = lookupWith([{ address: '93.184.216.34', family: 4 }]);
    expect(await run(lookup)).toEqual({ error: null, address: '93.184.216.34', family: 4 });
    expect((await run(lookup, { all: true })).address).toEqual([
      { address: '93.184.216.34', family: 4 },
    ]);
  });

  // DNS rebinding: a public-looking name answering a private address is refused
  // at connect time, where the address that's checked is the one dialled.
  it.each([
    [[{ address: '127.0.0.1', family: 4 }]],
    [[{ address: '169.254.169.254', family: 4 }]],
    [[{ address: '::1', family: 6 }]],
    [[{ address: '::ffff:10.0.0.1', family: 6 }]],
    [
      [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.1', family: 4 },
      ],
    ],
    [[]],
  ])('refuses a name resolving to %j', async (addresses) => {
    const { error } = await run(lookupWith(addresses as LookupAddress[]), { all: true });
    expect(error).toMatchObject({ code: 'EBLOCKEDADDRESS' });
  });

  it('answers not-found, not blocked, when no public address is in the family asked for', async () => {
    const lookup = lookupWith([{ address: '2606:4700:4700::1111', family: 6 }]);
    const result = await new Promise<{ error: NodeJS.ErrnoException | null }>((resolve) =>
      lookup('recipes.example', { family: 4 }, ((error: NodeJS.ErrnoException | null) =>
        resolve({ error })) as never)
    );
    expect(result.error?.code).toBe('ENOTFOUND');
  });

  it('passes DNS errors on', async () => {
    const dnsError = Object.assign(new Error('nope'), { code: 'ENOTFOUND' });
    const lookup = publicLookup((_host, callback) => callback(dnsError, []));
    expect((await run(lookup)).error).toBe(dnsError);
  });

  it('is what the real request dials through: localhost is refused before connecting', async () => {
    const error = await httpsHop(new URL('https://localhost:1/'), AbortSignal.timeout(5000)).then(
      () => null,
      (e: unknown) => e
    );
    expect(error).toMatchObject({ code: 'EBLOCKEDADDRESS' });
  });
});

describe('decode', () => {
  it('uses the header charset, then a meta charset, then UTF-8', () => {
    const cp1251 = Buffer.from([0xd1, 0xf3, 0xef]); // "Суп"
    expect(decode(cp1251, 'text/html; charset=windows-1251')).toBe('Суп');
    const withMeta = Buffer.concat([Buffer.from('<meta charset="windows-1251">'), cp1251]);
    expect(decode(withMeta, 'text/html')).toBe('<meta charset="windows-1251">Суп');
    expect(decode(Buffer.from('Суп'), 'text/html; charset=bogus-label')).toBe('Суп');
  });
});

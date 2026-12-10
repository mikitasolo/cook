import 'server-only';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request } from 'node:https';
import type { LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { MAX_UPLOAD_BYTES } from '@/lib/photos/process';
import { checkImportUrl, isPublicAddress } from './addressGuard';

/**
 * Fetches a recipe page for import, and then its photo, from the server only,
 * and only from the public internet (the SSRF rules are in addressGuard.ts):
 *
 * - every URL, the pasted one and each redirect target, passes `checkImportUrl`
 *   (https, default port, no credentials, public IP literal or a real name);
 * - names are resolved by `publicLookup` **at connect time**, inside the
 *   request, so the address that's checked is the address that's dialled (no
 *   window for DNS rebinding between a check and the fetch);
 * - redirects are followed by hand, at most `MAX_REDIRECTS`;
 * - one deadline for the whole thing, the expected content types only (HTML
 *   for a page, the four photo formats for its image), and a cap on the
 *   decompressed body.
 */

export const MAX_REDIRECTS = 5;
export const FETCH_TIMEOUT_MS = 10_000;
/** Recipe pages are big (inline scripts and styles); JSON-LD is usually early. */
export const MAX_PAGE_BYTES = 3 * 1024 * 1024;
/** A recipe's photo: no bigger than a photo someone uploads. */
export const MAX_IMAGE_BYTES = MAX_UPLOAD_BYTES;

const ACCEPT_HTML = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1';
const ACCEPT_IMAGE = 'image/avif,image/webp,image/png,image/jpeg;q=0.9';

export type FetchFailure =
  | 'invalid' // not a URL we fetch
  | 'blocked' // points somewhere private
  | 'unreachable' // DNS, TLS, connection
  | 'timeout'
  | 'http' // the site answered an error
  | 'too-many-redirects'
  | 'not-html'
  | 'not-image'
  | 'too-large';

export class PageFetchError extends Error {
  constructor(readonly kind: FetchFailure) {
    super(`Page fetch failed: ${kind}`);
    this.name = 'PageFetchError';
  }
}

/** A refused address, raised from inside the connection's DNS lookup. */
class BlockedAddressError extends Error {
  readonly code = 'EBLOCKEDADDRESS';
}

type Resolver = (
  hostname: string,
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void
) => void;

const resolveAll: Resolver = (hostname, callback) =>
  dnsLookup(hostname, { all: true, verbatim: true }, callback);

/**
 * A `lookup` for `https.request` that refuses a name if **any** of its
 * addresses isn't public (a name with one private address could be dialled on
 * that one).
 */
export function publicLookup(resolve: Resolver = resolveAll): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, (error, addresses) => {
      const reply = callback as (
        error: NodeJS.ErrnoException | null,
        address: string | LookupAddress[],
        family?: number
      ) => void;
      if (error) return reply(error, '', 0);
      const wanted = options.family
        ? addresses.filter((a) => a.family === options.family)
        : addresses;
      if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
        return reply(new BlockedAddressError('Address not allowed'), '', 0);
      }
      if (!wanted.length) {
        const none: NodeJS.ErrnoException = new Error('No address in that family');
        none.code = 'ENOTFOUND';
        return reply(none, '', 0);
      }
      if (options.all) return reply(null, wanted);
      reply(null, wanted[0].address, wanted[0].family);
    });
  };
}

export interface HopResponse {
  status: number;
  location: string | null;
  contentType: string | null;
  contentEncoding: string | null;
  body: Readable;
}

/** One request, no redirects followed. Injectable for tests. */
export type Hop = (url: URL, signal: AbortSignal, accept?: string) => Promise<HopResponse>;

export const httpsHop: Hop = (url, signal, accept = ACCEPT_HTML) =>
  new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        signal,
        lookup: publicLookup(),
        // A fresh connection each time: a pooled socket would skip the lookup.
        agent: false,
        headers: {
          accept,
          'accept-encoding': 'gzip, deflate, br',
          'user-agent': 'Mozilla/5.0 (compatible; CookRecipeImport/1.0)',
        },
      },
      (res) => {
        const header = (name: string) => {
          const value = res.headers[name];
          return (Array.isArray(value) ? value[0] : value) ?? null;
        };
        resolve({
          status: res.statusCode ?? 0,
          location: header('location'),
          contentType: header('content-type'),
          contentEncoding: header('content-encoding'),
          body: res,
        });
      }
    );
    req.on('error', reject);
    req.end();
  });

interface FetchOptions {
  hop?: Hop;
  timeoutMs?: number;
  maxBytes?: number;
}

/** The page's HTML and the URL it finally came from. */
export async function fetchRecipePage(
  pasted: string,
  { hop = httpsHop, timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_PAGE_BYTES }: FetchOptions = {}
): Promise<{ html: string; url: URL }> {
  const { bytes, contentType, url } = await fetchGuarded(pasted, {
    hop,
    timeoutMs,
    maxBytes,
    accept: ACCEPT_HTML,
    isWanted: isHtml,
    wrongType: 'not-html',
  });
  return { html: decode(bytes, contentType), url };
}

/**
 * A recipe page's photo, as bytes, through the same guard as the page. Only
 * the four photo content types are read; the bytes are only ever input for
 * `processPhoto`, which sniffs and re-encodes them (never stored or served as
 * they came).
 */
export async function fetchRecipeImage(
  imageUrl: string,
  { hop = httpsHop, timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_IMAGE_BYTES }: FetchOptions = {}
): Promise<{ bytes: Buffer; url: URL }> {
  const { bytes, url } = await fetchGuarded(imageUrl, {
    hop,
    timeoutMs,
    maxBytes,
    accept: ACCEPT_IMAGE,
    isWanted: isPhotoType,
    wrongType: 'not-image',
  });
  return { bytes, url };
}

async function fetchGuarded(
  pasted: string,
  {
    hop,
    timeoutMs,
    maxBytes,
    accept,
    isWanted,
    wrongType,
  }: Required<FetchOptions> & {
    accept: string;
    isWanted: (contentType: string | null) => boolean;
    wrongType: FetchFailure;
  }
): Promise<{ bytes: Buffer; contentType: string | null; url: URL }> {
  const signal = AbortSignal.timeout(timeoutMs);
  let check = checkImportUrl(pasted);

  for (let redirects = 0; ; redirects++) {
    if (!check.ok) throw new PageFetchError(check.reason);
    const url = check.url;
    url.hash = '';

    let res: HopResponse;
    try {
      res = await hop(url, signal, accept);
    } catch (error) {
      throw toFetchError(error, signal);
    }

    if (res.status >= 300 && res.status < 400 && res.location) {
      res.body.destroy();
      if (redirects >= MAX_REDIRECTS) throw new PageFetchError('too-many-redirects');
      let next: string;
      try {
        next = new URL(res.location, url).href;
      } catch {
        throw new PageFetchError('http');
      }
      check = checkImportUrl(next);
      // The person pasted a good link; the site sent us somewhere we don't go
      // (http, say). "Paste an https address" would be the wrong answer.
      if (!check.ok && check.reason === 'invalid') throw new PageFetchError('http');
      continue;
    }
    if (res.status < 200 || res.status >= 300) {
      res.body.destroy();
      throw new PageFetchError('http');
    }
    if (!isWanted(res.contentType)) {
      res.body.destroy();
      throw new PageFetchError(wrongType);
    }
    const bytes = await readCapped(res, maxBytes, signal);
    return { bytes, contentType: res.contentType, url };
  }
}

function toFetchError(error: unknown, signal: AbortSignal): PageFetchError {
  if (error instanceof PageFetchError) return error;
  if (signal.aborted) return new PageFetchError('timeout');
  if (error instanceof BlockedAddressError) return new PageFetchError('blocked');
  if ((error as { code?: string })?.code === 'EBLOCKEDADDRESS') {
    return new PageFetchError('blocked');
  }
  return new PageFetchError('unreachable');
}

export function isHtml(contentType: string | null): boolean {
  const type = contentType?.split(';')[0].trim().toLowerCase();
  return type === 'text/html' || type === 'application/xhtml+xml';
}

const PHOTO_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif']);

/** The content types a photo is read from: JPEG, PNG, WebP, AVIF (never SVG). */
export function isPhotoType(contentType: string | null): boolean {
  const type = contentType?.split(';')[0].trim().toLowerCase();
  return !!type && PHOTO_TYPES.has(type);
}

async function readCapped(res: HopResponse, maxBytes: number, signal: AbortSignal) {
  let stream: Readable = res.body;
  const encoding = res.contentEncoding?.trim().toLowerCase();
  if (encoding === 'gzip' || encoding === 'x-gzip') stream = res.body.pipe(createGunzip());
  else if (encoding === 'deflate') stream = res.body.pipe(createInflate());
  else if (encoding === 'br') stream = res.body.pipe(createBrotliDecompress());
  else if (encoding && encoding !== 'identity') {
    res.body.destroy();
    throw new PageFetchError('unreachable');
  }

  const chunks: Buffer[] = [];
  let size = 0;
  const stop = () => {
    res.body.destroy();
    stream.destroy();
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    // Errors from the raw body (a reset connection) surface on the pipe too.
    res.body.on('error', (error) => stream.destroy(error));
    for await (const chunk of stream) {
      size += (chunk as Buffer).length;
      if (size > maxBytes) {
        stop();
        throw new PageFetchError('too-large');
      }
      chunks.push(chunk as Buffer);
    }
  } catch (error) {
    throw toFetchError(error, signal);
  } finally {
    signal.removeEventListener('abort', stop);
  }
  return Buffer.concat(chunks);
}

/** The header's charset, else a `<meta>` one near the top, else UTF-8. */
export function decode(bytes: Buffer, contentType: string | null): string {
  const fromHeader = contentType?.match(/charset\s*=\s*["']?([\w.:-]+)/i)?.[1];
  const head = bytes.subarray(0, 4096).toString('latin1');
  const fromMeta = head.match(/<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i)?.[1];
  for (const label of [fromHeader, fromMeta]) {
    if (!label) continue;
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // An unknown label: try the next.
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

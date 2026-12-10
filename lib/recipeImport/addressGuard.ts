import { isIP } from 'node:net';

/**
 * The SSRF guard for importing a recipe from a web page: the server fetches a
 * URL a person pasted, so it must only ever reach the public internet.
 *
 * - `checkImportUrl`: https only, the default port only, no credentials, a real
 *   host name or a public IP literal. Run on the pasted URL and on every
 *   redirect target.
 * - `isPublicAddress`: an address the fetch may connect to. Everything private,
 *   loopback, link-local (cloud metadata), shared, reserved, multicast or
 *   documentation is refused, in IPv4 and IPv6, including IPv4 addresses
 *   carried in IPv6 (mapped `::ffff:a.b.c.d`, NAT64 `64:ff9b::/96`). In IPv6
 *   only global unicast (2000::/3) passes, minus the special ranges in it.
 *   The fetch checks this on the addresses DNS answers at connect time.
 */

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: 'invalid' | 'blocked' };

/** Longer than any recipe link; the same cap as a recipe's source URL. */
export const IMPORT_URL_MAX = 2000;

export function checkImportUrl(raw: string): UrlCheck {
  const value = raw.trim();
  if (!value || value.length > IMPORT_URL_MAX) return { ok: false, reason: 'invalid' };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'invalid' };
  // URL drops the default port, so anything left here is a non-default one.
  if (url.port !== '') return { ok: false, reason: 'blocked' };
  if (url.username || url.password) return { ok: false, reason: 'blocked' };

  const host = url.hostname.toLowerCase();
  // WHATWG URL has already turned "0x7f.1", "2130706433" and friends into a
  // dotted quad, so an IP literal is always in a form isIP recognises.
  const literal = host.startsWith('[') ? host.slice(1, -1) : host;
  if (isIP(literal)) {
    return isPublicAddress(literal) ? { ok: true, url } : { ok: false, reason: 'blocked' };
  }
  // A single-label name ("localhost", "intranet") or a name that only exists
  // on a local network is never a recipe site.
  const name = host.replace(/\.$/, '');
  if (
    !name.includes('.') ||
    /\.(?:localhost|local|internal|home|lan|corp|intranet|home\.arpa)$/.test(name)
  ) {
    return { ok: false, reason: 'blocked' };
  }
  return { ok: true, url };
}

/** True only for an IP address on the public internet. */
export function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const bytes = parseIPv4(address);
    return bytes !== null && isPublicIPv4(bytes);
  }
  if (version === 6) {
    const bytes = parseIPv6(address);
    return bytes !== null && isPublicIPv6(bytes);
  }
  return false;
}

export function parseIPv4(address: string): number[] | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const bytes = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  return bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255) ? bytes : null;
}

/** Sixteen bytes, or null. Zone ids ("fe80::1%eth0") are refused. */
export function parseIPv6(address: string): number[] | null {
  if (address.includes('%')) return null;
  let text = address.toLowerCase();
  // A trailing dotted quad ("::ffff:10.0.0.1") becomes two hex groups.
  const quad = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (quad) {
    const v4 = parseIPv4(quad[2]);
    if (!v4) return null;
    text = `${quad[1]}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array(Math.max(0, missing)).fill('0'), ...tail];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.flatMap((g) => {
    const n = parseInt(g, 16);
    return [n >> 8, n & 0xff];
  });
}

function inV4(bytes: number[], base: [number, number, number, number], prefix: number): boolean {
  const value = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  const net = ((base[0] << 24) | (base[1] << 16) | (base[2] << 8) | base[3]) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (value & mask) === (net & mask);
}

/** IANA special-purpose IPv4 ranges, plus multicast and the old class E. */
const BLOCKED_V4: [[number, number, number, number], number][] = [
  [[0, 0, 0, 0], 8], // "this network"
  [[10, 0, 0, 0], 8], // private
  [[100, 64, 0, 0], 10], // carrier-grade NAT (and some clouds' metadata)
  [[127, 0, 0, 0], 8], // loopback
  [[169, 254, 0, 0], 16], // link-local: cloud metadata (169.254.169.254)
  [[172, 16, 0, 0], 12], // private
  [[192, 0, 0, 0], 24], // IETF protocol assignments
  [[192, 0, 2, 0], 24], // documentation
  [[192, 88, 99, 0], 24], // 6to4 relay
  [[192, 168, 0, 0], 16], // private
  [[198, 18, 0, 0], 15], // benchmarking
  [[198, 51, 100, 0], 24], // documentation
  [[203, 0, 113, 0], 24], // documentation
  [[224, 0, 0, 0], 4], // multicast
  [[240, 0, 0, 0], 4], // reserved, and broadcast
];

function isPublicIPv4(bytes: number[]): boolean {
  return !BLOCKED_V4.some(([base, prefix]) => inV4(bytes, base, prefix));
}

function isPublicIPv6(bytes: number[]): boolean {
  const zeros = (from: number, to: number) => bytes.slice(from, to).every((b) => b === 0);
  // IPv4-mapped ::ffff:a.b.c.d: decided by the IPv4 address.
  if (zeros(0, 10) && bytes[10] === 0xff && bytes[11] === 0xff) {
    return isPublicIPv4(bytes.slice(12));
  }
  // NAT64 64:ff9b::/96: also an IPv4 address in disguise.
  if (
    bytes[0] === 0x00 &&
    bytes[1] === 0x64 &&
    bytes[2] === 0xff &&
    bytes[3] === 0x9b &&
    zeros(4, 12)
  ) {
    return isPublicIPv4(bytes.slice(12));
  }
  // Only global unicast (2000::/3). That alone refuses ::, ::1, the
  // IPv4-compatible ::/96, unique local fc00::/7 (incl. AWS's fd00:ec2::254),
  // link-local fe80::/10 and multicast ff00::/8.
  if ((bytes[0] & 0xe0) !== 0x20) return false;
  // Special ranges inside 2000::/3.
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] < 0x02) return false; // 2001::/23: Teredo, benchmarking, ORCHID
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x0d && bytes[3] === 0xb8)
    return false; // 2001:db8::/32 documentation
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return false; // 2002::/16 6to4 (carries IPv4)
  if (bytes[0] === 0x3f && (bytes[1] & 0xf0) === 0xf0) return false; // 3fff::/20 documentation
  return true;
}

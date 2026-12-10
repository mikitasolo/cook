import { describe, expect, it } from 'vitest';
import {
  checkImportUrl,
  IMPORT_URL_MAX,
  isPublicAddress,
  parseIPv6,
} from '@/lib/recipeImport/addressGuard';

describe('isPublicAddress', () => {
  it.each([
    '93.184.216.34',
    '8.8.8.8',
    '1.1.1.1',
    '172.15.255.255',
    '172.32.0.1',
    '100.63.255.255',
    '2606:4700:4700::1111',
    '2a00:1450:4001:80b::200e',
    '::ffff:8.8.8.8',
    '::ffff:808:808',
    '64:ff9b::808:808',
  ])('lets %s through', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    // IPv4 private, loopback, link-local (cloud metadata) and special ranges
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '100.100.100.200',
    '127.0.0.1',
    '127.255.255.254',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.170',
    '192.0.2.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.51.100.7',
    '203.0.113.9',
    '224.0.0.1',
    '240.0.0.1',
    '255.255.255.255',
    // IPv6 loopback, unspecified, ULA, link-local, multicast, documentation
    '::',
    '::1',
    'fc00::1',
    'fd00:ec2::254',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '2001::1',
    '2002:a00:1::1',
    '3fff::1',
    // IPv4 hidden in IPv6
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    '::ffff:10.0.0.1',
    '64:ff9b::7f00:1',
    '64:ff9b::a9fe:a9fe',
    '::127.0.0.1',
    '::7f00:1',
    // not addresses at all
    'localhost',
    '',
    'fe80::1%eth0',
  ])('refuses %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it('parses IPv6 in every shorthand to the same bytes', () => {
    const full = parseIPv6('0000:0000:0000:0000:0000:ffff:7f00:0001');
    expect(parseIPv6('::ffff:7f00:1')).toEqual(full);
    expect(parseIPv6('::ffff:127.0.0.1')).toEqual(full);
    expect(parseIPv6('1:2:3:4:5:6:7:8:9')).toBeNull();
    expect(parseIPv6('1::2::3')).toBeNull();
    expect(parseIPv6('::ffff:999.0.0.1')).toBeNull();
  });
});

describe('checkImportUrl', () => {
  it('accepts an https link to a named host', () => {
    const result = checkImportUrl('  https://www.example.com/recipes/borscht?x=1#steps ');
    expect(result.ok && result.url.hostname).toBe('www.example.com');
  });

  it('accepts the default port written out', () => {
    expect(checkImportUrl('https://example.com:443/r').ok).toBe(true);
  });

  it.each([
    '',
    'not a url',
    'http://example.com/recipe',
    'ftp://example.com/recipe',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,<p>hi</p>',
    `https://example.com/${'a'.repeat(IMPORT_URL_MAX)}`,
  ])('refuses %j as not a URL we fetch', (raw) => {
    expect(checkImportUrl(raw)).toEqual({ ok: false, reason: 'invalid' });
  });

  it.each([
    'https://example.com:8443/recipe',
    'https://example.com:80/recipe',
    'https://user:pass@example.com/recipe',
    'https://user@example.com/recipe',
    'https://localhost/recipe',
    'https://localhost./recipe',
    'https://intranet/recipe',
    'https://printer.local/',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://127.0.0.1/',
    'https://127.1/',
    'https://2130706433/',
    'https://0x7f000001/',
    'https://0177.0.0.1/',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.1/',
    'https://[::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://[::ffff:a9fe:a9fe]/',
    'https://[fd00:ec2::254]/',
    'https://[fe80::1]/',
  ])('refuses %s as pointing somewhere private', (raw) => {
    expect(checkImportUrl(raw)).toEqual({ ok: false, reason: 'blocked' });
  });

  it('accepts a public IP literal', () => {
    expect(checkImportUrl('https://93.184.216.34/recipe').ok).toBe(true);
    expect(checkImportUrl('https://[2606:4700:4700::1111]/recipe').ok).toBe(true);
  });
});

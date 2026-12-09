import { describe, it, expect } from 'vitest';
import { RUNS_SHARP, SHARP_FREE, traceProblems } from '@/scripts/check-native-trace.mjs';

const BINDING = 'node_modules/@img/sharp-linux-x64/lib/sharp-linux-x64.node';
const LIBVIPS = 'node_modules/@img/sharp-libvips-linux-x64/lib/libvips-cpp.so.8.18.7';
const OTHER = 'node_modules/next/dist/server/next-server.js';
const API_ROUTE = 'api/health/route.js.nft.json';
const PAGE = 'sign-in/page.js.nft.json';

/** A build as it should be: the upload route ships sharp with libvips, Auth.js's route ships none. */
function healthyBuild(): Map<string, string[]> {
  return new Map([
    ...RUNS_SHARP.map((trace): [string, string[]] => [trace, [OTHER, BINDING, LIBVIPS]]),
    ...SHARP_FREE.map((trace): [string, string[]] => [trace, [OTHER]]),
    [API_ROUTE, [OTHER]],
    [PAGE, [OTHER, BINDING]],
  ]);
}

describe('npm run check:trace', () => {
  it('passes a build that ships libvips with every route that ships sharp', () => {
    const { problems, shipping } = traceProblems(healthyBuild());
    expect(problems).toEqual([]);
    expect(shipping).toEqual(RUNS_SHARP);
  });

  // Next's tracing ships sharp's binding but not the libvips it links, so on
  // Vercel such a route 500s on its first `import('sharp')` (Wishlist's WIS-156).
  it.each([RUNS_SHARP[0], API_ROUTE, 'route.js.nft.json'])(
    'fails a build in which %s ships the binding without libvips',
    (trace) => {
      const build = healthyBuild();
      build.set(trace, [OTHER, BINDING]);
      expect(traceProblems(build).problems).toEqual([
        `${trace}: ships sharp's native binding but not libvips (libvips-cpp.*)`,
      ]);
    }
  );

  it.each(SHARP_FREE)('fails a build in which %s ships sharp', (trace) => {
    const build = healthyBuild();
    build.set(trace, [OTHER, BINDING, LIBVIPS]);
    expect(traceProblems(build).problems).toEqual([
      `${trace}: ships sharp's native binding, but sign-in mustn't depend on sharp`,
    ]);
  });

  it('fails a build in which the upload route ships no sharp, or a trace is missing', () => {
    const build = healthyBuild();
    build.set(RUNS_SHARP[0], [OTHER]);
    build.delete(SHARP_FREE[0]);
    expect(traceProblems(build).problems).toEqual([
      `${SHARP_FREE[0]}: trace file missing`,
      `${RUNS_SHARP[0]}: expected sharp's native binding in the trace, found none`,
    ]);
  });

  it("ignores sharp's wasm build", () => {
    const build = healthyBuild();
    build.set(API_ROUTE, ['node_modules/@img/sharp-wasm32/lib/sharp-wasm32.node']);
    expect(traceProblems(build).problems).toEqual([]);
  });
});

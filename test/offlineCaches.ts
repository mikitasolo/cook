/**
 * An in-memory Cache API (CacheStorage + Cache) for the offline tests: enough
 * of it for public/sw.js and lib/offline, keyed by URL.
 */

type Key = string | { url: string };

function urlOf(key: Key): string {
  return typeof key === 'string' ? key : key.url;
}

export class FakeCache {
  readonly entries = new Map<string, Response>();

  async match(key: Key): Promise<Response | undefined> {
    return this.entries.get(urlOf(key))?.clone();
  }

  async put(key: Key, response: Response): Promise<void> {
    this.entries.set(urlOf(key), response);
  }

  async delete(key: Key): Promise<boolean> {
    return this.entries.delete(urlOf(key));
  }

  async keys(): Promise<Request[]> {
    return [...this.entries.keys()].map((url) => new Request(url));
  }
}

export class FakeCacheStorage {
  readonly stores = new Map<string, FakeCache>();

  async open(name: string): Promise<FakeCache> {
    let cache = this.stores.get(name);
    if (!cache) {
      cache = new FakeCache();
      this.stores.set(name, cache);
    }
    return cache;
  }

  async has(name: string): Promise<boolean> {
    return this.stores.has(name);
  }

  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }

  async keys(): Promise<string[]> {
    return [...this.stores.keys()];
  }

  /** The URLs stored in one cache, for assertions. */
  urls(name: string): string[] {
    return [...(this.stores.get(name)?.entries.keys() ?? [])];
  }
}

// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECIPES_CACHE, SAVED_AT_HEADER, TITLE_HEADER } from '@/lib/offline/constants';
import { FakeCacheStorage } from '../offlineCaches';

const pathname = vi.hoisted(() => ({ current: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));
const offline = vi.hoisted(() => ({
  startOffline: vi.fn(async () => {}),
  rememberForOffline: vi.fn(async () => {}),
  clearOfflineData: vi.fn(async () => {}),
}));
vi.mock('@/lib/offline/client', () => offline);

const { OfflineSync, REMEMBER_AFTER_MS } = await import('@/components/offline/OfflineSync');
const { ClearOfflineData } = await import('@/components/offline/ClearOfflineData');
const { SavedRecipes } = await import('@/components/offline/SavedRecipes');
const { RetryLink } = await import('@/components/offline/RetryLink');

const RECIPE = '/recipes/0b9f6a52-3c1e-4d7a-9f0e-6a1b2c3d4e5f';

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

beforeEach(() => {
  for (const fn of Object.values(offline)) fn.mockClear();
  pathname.current = '/';
  setOnline(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('OfflineSync', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('registers nothing outside a production build', () => {
    render(<OfflineSync userId="u1" />);
    act(() => vi.advanceTimersByTime(REMEMBER_AFTER_MS));
    expect(offline.startOffline).not.toHaveBeenCalled();
    expect(offline.rememberForOffline).not.toHaveBeenCalled();
  });

  it('starts the worker for this person and asks it to keep each page that stays open', () => {
    const { rerender } = render(<OfflineSync userId="u1" enabled />);
    expect(offline.startOffline).toHaveBeenCalledWith('u1');
    expect(offline.rememberForOffline).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(REMEMBER_AFTER_MS));
    expect(offline.rememberForOffline).toHaveBeenLastCalledWith('/');

    // Only passed through: not asked for.
    pathname.current = `${RECIPE}/edit`;
    rerender(<OfflineSync userId="u1" enabled />);
    act(() => vi.advanceTimersByTime(REMEMBER_AFTER_MS - 1));
    pathname.current = RECIPE;
    rerender(<OfflineSync userId="u1" enabled />);
    act(() => vi.advanceTimersByTime(REMEMBER_AFTER_MS));
    expect(offline.rememberForOffline.mock.calls).toEqual([['/'], [RECIPE]]);
  });

  it('says so while offline, and asks for nothing until back online', () => {
    render(<OfflineSync userId="u1" enabled />);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => setOnline(false));
    act(() => vi.advanceTimersByTime(REMEMBER_AFTER_MS));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline');
    expect(offline.rememberForOffline).not.toHaveBeenCalled();
    act(() => setOnline(true));
    expect(screen.queryByRole('status')).toBeNull();
    act(() => vi.advanceTimersByTime(REMEMBER_AFTER_MS));
    expect(offline.rememberForOffline).toHaveBeenCalledOnce();
  });
});

describe('ClearOfflineData', () => {
  it('wipes as soon as it shows, and draws nothing', () => {
    const { container } = render(<ClearOfflineData />);
    expect(offline.clearOfflineData).toHaveBeenCalledOnce();
    expect(container).toBeEmptyDOMElement();
  });
});

describe('SavedRecipes', () => {
  it('lists the recipes kept on this device as plain links', async () => {
    const storage = new FakeCacheStorage();
    const cache = await storage.open(RECIPES_CACHE);
    await cache.put(
      `http://localhost${RECIPE}`,
      new Response('', {
        headers: { [TITLE_HEADER]: 'Borscht', [SAVED_AT_HEADER]: String(Date.now()) },
      })
    );
    await cache.put(
      'http://localhost/recipes/1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
      new Response('', { headers: { [SAVED_AT_HEADER]: String(Date.now()) } })
    );
    vi.stubGlobal('caches', storage);
    render(<SavedRecipes />);
    expect(await screen.findByRole('link', { name: 'Borscht' })).toHaveAttribute('href', RECIPE);
    expect(screen.getByRole('link', { name: 'Untitled recipe' })).toBeInTheDocument();
  });

  it('says nothing is saved yet', async () => {
    vi.stubGlobal('caches', new FakeCacheStorage());
    render(<SavedRecipes />);
    expect(await screen.findByText(/Nothing is saved yet/)).toBeInTheDocument();
  });

  it('treats an unreadable cache as empty', async () => {
    vi.stubGlobal('caches', {
      has: () => Promise.reject(new Error('SecurityError')),
    });
    render(<SavedRecipes />);
    await waitFor(() => expect(screen.getByText(/Nothing is saved yet/)).toBeInTheDocument());
  });
});

describe('RetryLink', () => {
  it('goes back to the page that could not load', () => {
    window.history.replaceState(null, '', `/offline?from=${encodeURIComponent('/search?q=soup')}`);
    render(<RetryLink />);
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/search?q=soup'
    );
  });

  it.each(['//evil.example', 'https://evil.example/', '/\\evil.example', ''])(
    'goes home instead of %j',
    (from) => {
      window.history.replaceState(null, '', `/offline?from=${encodeURIComponent(from)}`);
      render(<RetryLink />);
      expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', '/');
    }
  );
});

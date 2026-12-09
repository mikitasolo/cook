// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadTurnstile,
  TURNSTILE_SCRIPT_URL,
  TurnstileWidget,
  type TurnstileApi,
  type TurnstileHandle,
} from '@/components/TurnstileWidget';

type Options = Parameters<TurnstileApi['render']>[1];

function fakeTurnstile() {
  const api = {
    options: null as Options | null,
    render: vi.fn((_el: HTMLElement, options: Options) => {
      api.options = options;
      return 'w1';
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  };
  window.turnstile = api;
  return api;
}

afterEach(() => {
  delete window.turnstile;
  document.head.querySelectorAll('script').forEach((s) => s.remove());
  vi.useRealTimers();
});

describe('TurnstileWidget', () => {
  it('renders invisible-unless-needed in the app’s theme, and hands over the token', async () => {
    const api = fakeTurnstile();
    document.documentElement.dataset.theme = 'dark';
    const ref = createRef<TurnstileHandle>();
    const { unmount } = render(<TurnstileWidget ref={ref} siteKey="site" action="sign-in" />);
    await act(async () => {});
    expect(api.options).toMatchObject({
      sitekey: 'site',
      action: 'sign-in',
      appearance: 'interaction-only',
      theme: 'dark',
      'response-field': false,
    });

    const waiting = ref.current!.getToken(1000);
    act(() => api.options!.callback!('tok'));
    expect(await waiting).toBe('tok');
    expect(await ref.current!.getToken(1000)).toBe('tok');

    ref.current!.reset();
    expect(api.reset).toHaveBeenCalledWith('w1');
    act(() => api.options!['expired-callback']!());
    vi.useFakeTimers();
    const none = ref.current!.getToken(500);
    vi.advanceTimersByTime(500);
    expect(await none).toBeNull();

    unmount();
    expect(api.remove).toHaveBeenCalledWith('w1');
  });

  it('answers no token at once when the widget can’t render', async () => {
    const api = fakeTurnstile();
    api.render.mockImplementation(() => {
      throw new Error('bad sitekey');
    });
    const ref = createRef<TurnstileHandle>();
    render(<TurnstileWidget ref={ref} siteKey="site" action="sign-in" />);
    await act(async () => {});
    expect(await ref.current!.getToken(60_000)).toBeNull();
  });
});

describe('loadTurnstile', () => {
  it('adds Cloudflare’s script once, and drops a failed one so the next call retries', async () => {
    const first = loadTurnstile();
    const second = loadTurnstile();
    const scripts = document.head.querySelectorAll('script');
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toBe(TURNSTILE_SCRIPT_URL);
    scripts[0].dispatchEvent(new Event('error'));
    await expect(first).rejects.toThrow('did not load');
    await expect(second).rejects.toThrow('did not load');
    expect(document.head.querySelectorAll('script')).toHaveLength(0);

    const third = loadTurnstile();
    const api = fakeTurnstile();
    document.head.querySelector('script')!.dispatchEvent(new Event('load'));
    expect(await third).toBe(api);
    expect(await loadTurnstile()).toBe(api);
  });
});

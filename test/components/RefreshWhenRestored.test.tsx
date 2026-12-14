// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RefreshWhenRestored } from '@/components/shell/RefreshWhenRestored';

const refresh = vi.fn();
const router = { refresh };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

let next = 0;
const freshRender = () => `render-${++next}`;

function pageShow(persisted: boolean) {
  const event = new Event('pageshow') as PageTransitionEvent;
  Object.defineProperty(event, 'persisted', { value: persisted });
  act(() => {
    window.dispatchEvent(event);
  });
}

beforeEach(() => refresh.mockClear());

describe('RefreshWhenRestored', () => {
  it('does nothing on a fresh server render, Strict Mode included', () => {
    render(
      <StrictMode>
        <RefreshWhenRestored renderId={freshRender()} />
      </StrictMode>
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  // regression: COOK-48. Back to the home page showed the router's kept copy
  // of its last render, unread dot and all, until a reload.
  it('refreshes when the router shows a render this tab already showed (Back)', () => {
    const id = freshRender();
    render(<RefreshWhenRestored renderId={id} />).unmount();
    render(<RefreshWhenRestored renderId={id} />);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does not refresh again once the fresh render arrives', () => {
    const id = freshRender();
    render(<RefreshWhenRestored renderId={id} />).unmount();
    const restored = render(<RefreshWhenRestored renderId={id} />);
    restored.rerender(<RefreshWhenRestored renderId={freshRender()} />);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  // regression: COOK-48. The browser's back/forward cache restores the whole
  // document without mounting anything.
  it("refreshes when the browser's back/forward cache restores the page", () => {
    const view = render(<RefreshWhenRestored renderId={freshRender()} />);
    pageShow(false);
    expect(refresh).not.toHaveBeenCalled();
    pageShow(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    view.unmount();
    pageShow(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the restored copy while offline, where a refresh would fail', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const id = freshRender();
    render(<RefreshWhenRestored renderId={id} />).unmount();
    render(<RefreshWhenRestored renderId={id} />);
    pageShow(true);
    expect(refresh).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from '@/components/ui/Toast';

function Trigger({ withAction }: { withAction?: () => void }) {
  const { showToast } = useToast();
  return (
    <button
      onClick={() =>
        showToast(
          'Recipe deleted',
          withAction ? { action: { label: 'Undo', onClick: withAction } } : {}
        )
      }
    >
      go
    </button>
  );
}

afterEach(() => vi.useRealTimers());

describe('Toast', () => {
  it('announces the message and goes away by itself', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );
    act(() => screen.getByText('go').click());
    expect(screen.getByRole('status')).toHaveTextContent('Recipe deleted');
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByRole('status')).not.toHaveTextContent('Recipe deleted');
  });

  it('runs its one action and dismisses', async () => {
    const undo = vi.fn();
    render(
      <ToastProvider>
        <Trigger withAction={undo} />
      </ToastProvider>
    );
    await userEvent.click(screen.getByText('go'));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByText('Recipe deleted')).not.toBeInTheDocument();
  });

  it('keeps at most three, and can be dismissed', async () => {
    function Many() {
      const { showToast } = useToast();
      return <button onClick={() => showToast(`Toast ${Math.random()}`)}>many</button>;
    }
    render(
      <ToastProvider>
        <Many />
      </ToastProvider>
    );
    for (let i = 0; i < 5; i++) await userEvent.click(screen.getByText('many'));
    expect(screen.getAllByText(/^Toast /)).toHaveLength(3);
    await userEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]);
    expect(screen.getAllByText(/^Toast /)).toHaveLength(2);
  });

  it('refuses to be used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Trigger />)).toThrow('inside <ToastProvider>');
  });
});

describe('Toast, repeated messages', () => {
  // regression: logging three cooks in a row stacked three identical toasts.
  it('replaces an identical toast instead of stacking it', async () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );
    await userEvent.click(screen.getByText('go'));
    await userEvent.click(screen.getByText('go'));
    expect(screen.getAllByText('Recipe deleted')).toHaveLength(1);
  });
});

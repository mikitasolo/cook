// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { forwardRef, useImperativeHandle } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestSignInLink = vi.hoisted(() => vi.fn());
vi.mock('@/app/(auth)/sign-in/actions', () => ({ requestSignInLink }));
const widget = vi.hoisted(() => ({
  getToken: vi.fn(),
  reset: vi.fn(),
  rendered: vi.fn(),
  onLoadError: null as null | (() => void),
}));
vi.mock('@/components/TurnstileWidget', () => ({
  TurnstileWidget: forwardRef(function FakeWidget(
    props: { siteKey: string; onLoadError?: () => void },
    ref
  ) {
    widget.rendered(props.siteKey);
    widget.onLoadError = props.onLoadError ?? null;
    useImperativeHandle(ref, () => ({ getToken: widget.getToken, reset: widget.reset }));
    return null;
  }),
}));

const { SignInForm } = await import('@/app/(auth)/sign-in/SignInForm');

beforeEach(() => {
  requestSignInLink.mockReset();
  widget.getToken.mockReset();
  widget.reset.mockReset();
  widget.rendered.mockReset();
  widget.onLoadError = null;
});

async function submit(email = 'ann@example.com') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Email me a sign-in link' }));
}

describe('SignInForm', () => {
  it('confirms a just-deleted account, only when told to', () => {
    const { rerender } = render(
      <SignInForm next="/" linkExpired={false} accountDeleted turnstileSiteKey={null} />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your account and the cookbooks you owned have been deleted.'
    );
    rerender(<SignInForm next="/" linkExpired={false} turnstileSiteKey={null} />);
    expect(screen.queryByText(/have been deleted/)).toBeNull();
  });

  it('sends no token and draws no widget while Turnstile is off', async () => {
    requestSignInLink.mockResolvedValue({ status: 'sent', email: 'ann@example.com' });
    render(<SignInForm next="/" linkExpired={false} turnstileSiteKey={null} />);
    await submit();
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(widget.rendered).not.toHaveBeenCalled();
    const data: FormData = requestSignInLink.mock.calls[0][1];
    expect(data.get('cf-turnstile-response')).toBeNull();
    expect(data.get('next')).toBe('/');
  });

  it('adds the widget’s token to the submit, and asks for a fresh one after a failure', async () => {
    widget.getToken.mockResolvedValue('tok-1');
    requestSignInLink.mockResolvedValue({ status: 'failed', message: 'Too many sign-in links.' });
    render(<SignInForm next="/" linkExpired={false} turnstileSiteKey="site-key" />);
    expect(widget.rendered).toHaveBeenCalledWith('site-key');
    await submit();
    expect(await screen.findByText('Too many sign-in links.')).toBeInTheDocument();
    expect(requestSignInLink.mock.calls[0][1].get('cf-turnstile-response')).toBe('tok-1');
    expect(widget.reset).toHaveBeenCalledTimes(1);
  });

  it('asks to finish the check when no token came, without resetting it', async () => {
    widget.getToken.mockResolvedValue(null);
    requestSignInLink.mockResolvedValue({ status: 'failed', challenge: true, message: 'bot' });
    render(<SignInForm next="/" linkExpired={false} turnstileSiteKey="site-key" />);
    await submit();
    expect(
      await screen.findByText('Finish the “not a bot” check above, then try again.')
    ).toBeInTheDocument();
    expect(widget.reset).not.toHaveBeenCalled();
  });

  it('says how to unblock the check when its script couldn’t load, and loads it again', async () => {
    widget.getToken.mockResolvedValue(null);
    requestSignInLink.mockResolvedValue({ status: 'failed', challenge: true, message: 'bot' });
    render(<SignInForm next="/" linkExpired={false} turnstileSiteKey="site-key" />);
    act(() => widget.onLoadError!());
    const mounts = widget.rendered.mock.calls.length;
    await submit();
    expect(await screen.findByText(/Allow challenges\.cloudflare\.com/)).toBeInTheDocument();
    expect(widget.rendered.mock.calls.length).toBeGreaterThan(mounts);
  });

  it('submits without a token when none comes, and keeps an unspent one after a typo', async () => {
    widget.getToken.mockResolvedValue(null);
    requestSignInLink.mockResolvedValue({ status: 'invalid', message: 'Enter an email address' });
    render(<SignInForm next="/" linkExpired={false} turnstileSiteKey="site-key" />);
    await submit('grandma');
    expect(await screen.findByText('Enter an email address')).toBeInTheDocument();
    expect(requestSignInLink.mock.calls[0][1].get('cf-turnstile-response')).toBeNull();
    expect(widget.reset).not.toHaveBeenCalled();
  });
});

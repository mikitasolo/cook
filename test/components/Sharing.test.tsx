// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

const sharing = vi.hoisted(() => ({
  createInviteAction: vi.fn(),
  revokeInviteAction: vi.fn(),
  changeRoleAction: vi.fn(),
  removeMemberAction: vi.fn(),
  leaveCookbookAction: vi.fn(),
}));
const join = vi.hoisted(() => ({ previewInviteAction: vi.fn(), acceptInviteAction: vi.fn() }));
vi.mock('@/app/(app)/cookbooks/sharingActions', () => sharing);
vi.mock('@/app/(auth)/join/actions', () => join);
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { InviteLinks } = await import('@/components/sharing/InviteLinks');
const { PeopleList } = await import('@/components/sharing/PeopleList');
const { default: JoinInvite } = await import('@/app/(auth)/join/JoinInvite');

const TOKEN = 'A'.repeat(32);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  [...Object.values(sharing), ...Object.values(join)].forEach((fn) => fn.mockReset());
  localStorage.clear();
});
afterEach(() => window.history.replaceState(null, '', '/'));

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

describe('InviteLinks', () => {
  it('makes a link for the chosen role and shows it once, ready to copy', async () => {
    sharing.createInviteAction.mockResolvedValue({ ok: true, token: TOKEN });
    const user = userEvent.setup(); // installs its own clipboard, so stub ours after it
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    wrap(<InviteLinks cookbookId="c1" cookbookName="Family" live={[]} />);

    await user.selectOptions(screen.getByRole('combobox', { name: 'They can' }), 'editor');
    await user.click(screen.getByRole('button', { name: 'Make invite link' }));
    expect(sharing.createInviteAction).toHaveBeenCalledWith('c1', 'editor');
    const field = await screen.findByRole('textbox', { name: 'Your invite link' });
    expect(field).toHaveValue(`${window.location.origin}/join#${TOKEN}`);

    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/join#${TOKEN}`);
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('shows why a link wasn’t made, and turns live links off', async () => {
    sharing.createInviteAction.mockResolvedValue({
      ok: false,
      error: 'A cookbook can have 10 live links. Revoke one first.',
    });
    sharing.revokeInviteAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    wrap(
      <InviteLinks
        cookbookId="c1"
        cookbookName="Family"
        live={[{ id: 'l1', role: 'viewer', expiresIn: 'in 3 days' }]}
      />
    );
    expect(screen.getByText('Can view · expires in 3 days')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Make invite link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('10 live links');

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(sharing.revokeInviteAction).toHaveBeenCalledWith('c1', 'l1');
    expect(await screen.findByText('Link turned off')).toBeInTheDocument();
  });
});

describe('PeopleList', () => {
  const people = [
    { userId: 'o', name: 'Olga Owner', role: 'owner' as const },
    { userId: 'v', name: 'Vera Viewer', role: 'viewer' as const },
  ];

  it('gives the owner role and remove controls for members only', async () => {
    sharing.changeRoleAction.mockResolvedValue({ ok: true });
    sharing.removeMemberAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    wrap(<PeopleList cookbookId="c1" people={people} viewerId="o" viewerRole="owner" />);

    expect(screen.getByText('Olga Owner')).toBeInTheDocument();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'What Vera Viewer can do' }),
      'editor'
    );
    expect(sharing.changeRoleAction).toHaveBeenCalledWith('c1', 'v', 'editor');
    expect(await screen.findByText('Vera Viewer now can edit')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove Vera Viewer' }));
    const dialog = screen.getByRole('dialog', { name: 'Remove Vera Viewer?' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(sharing.removeMemberAction).toHaveBeenCalledWith('c1', 'v');
    expect(screen.queryByRole('button', { name: 'Leave cookbook' })).not.toBeInTheDocument();
  });

  it('shows a member who’s in and lets them leave', async () => {
    sharing.leaveCookbookAction.mockResolvedValue({
      ok: false,
      error: "This cookbook isn't available any more.",
    });
    const user = userEvent.setup();
    wrap(<PeopleList cookbookId="c1" people={people} viewerId="v" viewerRole="viewer" />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText('(you)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Leave cookbook' }));
    await user.click(screen.getByRole('button', { name: 'Leave' }));
    expect(sharing.leaveCookbookAction).toHaveBeenCalledWith('c1');
    expect(await screen.findByText("This cookbook isn't available any more.")).toBeInTheDocument();
  });
});

describe('JoinInvite', () => {
  it('reads the token from the fragment, hides it from the address bar, and joins', async () => {
    join.previewInviteAction.mockResolvedValue({
      status: 'ok',
      cookbookName: 'Family',
      inviterName: 'Olga',
      role: 'editor',
    });
    join.acceptInviteAction.mockResolvedValue({
      error: 'This invite link doesn’t work any more. Ask for a new one.',
    });
    window.history.replaceState(null, '', `/join#${TOKEN}`);
    const user = userEvent.setup();
    render(<JoinInvite />);

    expect(await screen.findByRole('heading', { name: 'Join “Family”' })).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(join.previewInviteAction).toHaveBeenCalledWith(TOKEN);
    expect(
      screen.getByText(/Olga invited you. You’ll be able to add and edit recipes/)
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Join cookbook' }));
    expect(join.acceptInviteAction).toHaveBeenCalledWith(TOKEN);
    expect(await screen.findByRole('alert')).toHaveTextContent('doesn’t work any more');
    // regression: the token was cleared before joining, so a refused join lost a live link.
    expect(JSON.parse(localStorage.getItem('cook-pending-invite')!).token).toBe(TOKEN);
  });

  it('keeps the token through sign-in when signed out', async () => {
    join.previewInviteAction.mockResolvedValue({ status: 'signed-out' });
    window.history.replaceState(null, '', `/join#${TOKEN}`);
    render(<JoinInvite />);
    expect(await screen.findByRole('link', { name: 'Sign in to join' })).toHaveAttribute(
      'href',
      '/sign-in?next=%2Fjoin'
    );
    expect(JSON.parse(localStorage.getItem('cook-pending-invite')!).token).toBe(TOKEN);
  });

  it('picks the token back up after sign-in', async () => {
    localStorage.setItem('cook-pending-invite', JSON.stringify({ token: TOKEN, at: Date.now() }));
    join.previewInviteAction.mockResolvedValue({
      status: 'already-in',
      cookbookId: 'c1',
      cookbookName: 'Family',
    });
    window.history.replaceState(null, '', '/join');
    render(<JoinInvite />);
    expect(await screen.findByRole('link', { name: 'Open the cookbook' })).toHaveAttribute(
      'href',
      '/cookbooks/c1'
    );
    expect(localStorage.getItem('cook-pending-invite')).toBeNull();
  });

  it('calls a missing or malformed token dead without asking the server', async () => {
    window.history.replaceState(null, '', '/join#not-a-token');
    render(<JoinInvite />);
    expect(
      await screen.findByRole('heading', { name: 'This invite link doesn’t work' })
    ).toBeInTheDocument();
    await waitFor(() => expect(window.location.hash).toBe(''));
    expect(join.previewInviteAction).not.toHaveBeenCalled();
  });

  it('says when joins are limited, keeping the token for a later reload', async () => {
    join.previewInviteAction.mockResolvedValue({
      status: 'busy',
      message: 'You’ve opened a lot of invite links. Try again in 4 minutes.',
    });
    window.history.replaceState(null, '', `/join#${TOKEN}`);
    render(<JoinInvite />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 4 minutes');
    expect(JSON.parse(localStorage.getItem('cook-pending-invite')!).token).toBe(TOKEN);
  });

  it('shows a dead link the server reports', async () => {
    join.previewInviteAction.mockResolvedValue({ status: 'invalid' });
    window.history.replaceState(null, '', `/join#${TOKEN}`);
    render(<JoinInvite />);
    expect(
      await screen.findByRole('heading', { name: 'This invite link doesn’t work' })
    ).toBeInTheDocument();
  });
});

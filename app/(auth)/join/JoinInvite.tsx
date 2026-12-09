'use client';

import { BookX, Users } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { useEffect, useState, useTransition } from 'react';
import { Button, buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/Skeleton';
import { clearPendingInvite, savePendingInvite, takePendingInvite } from '@/lib/pendingInvite';
import { roleLabel } from '@/lib/roleLabel';
import { acceptInviteAction, previewInviteAction, type InvitePreview } from './actions';

const TOKEN_FORMAT = /^[A-Za-z0-9_-]{32}$/;

type State = { status: 'loading' } | InvitePreview;

/**
 * The invite token arrives in the URL fragment (/join#token), which browsers
 * never send to a server. It's read here, removed from the address bar at
 * once, and, if the visitor still has to sign in, kept in this browser until
 * they come back.
 */
function readToken(): string | null {
  const found = window.location.hash.slice(1) || takePendingInvite();
  return found && TOKEN_FORMAT.test(found) ? found : null;
}

/** Rendered only in the browser (see JoinInviteLoader): the fragment exists nowhere else. */
export default function JoinInvite() {
  const [token] = useState(readToken);
  const [state, setState] = useState<State>(() =>
    token ? { status: 'loading' } : { status: 'invalid' }
  );
  const [error, setError] = useState<string | null>(null);
  const [joining, startJoining] = useTransition();

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', '/join');
    if (!token) {
      clearPendingInvite();
      return;
    }
    previewInviteAction(token).then(
      (preview) => {
        // Kept for later: signed out (back after sign-in), or busy (a reload
        // once the limit has passed; the address bar no longer has it).
        if (preview.status === 'signed-out' || preview.status === 'busy') savePendingInvite(token);
        else if (preview.status !== 'ok') clearPendingInvite();
        setState(preview);
      },
      () => setState({ status: 'invalid' })
    );
  }, [token]);

  if (state.status === 'loading') {
    return (
      <div aria-busy className="space-y-3">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="mt-4 h-11 w-full" />
      </div>
    );
  }

  if (state.status === 'invalid') {
    return (
      <div>
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-danger-soft text-danger">
          <Icon icon={BookX} size="lg" />
        </span>
        <h1 className="text-2xl">This invite link doesn’t work</h1>
        <p className="mt-2 text-muted">
          It may have expired or been turned off. Ask whoever sent it for a new one.
        </p>
        <Link
          href="/"
          className={buttonClassName({ variant: 'secondary', className: 'mt-6 w-full' })}
        >
          Go to your cookbooks
        </Link>
      </div>
    );
  }

  if (state.status === 'busy') {
    return (
      <div>
        <h1 className="text-2xl">Too many invite links at once</h1>
        <p role="alert" className="mt-2 text-muted">
          {state.message}
        </p>
        <Link
          href="/"
          className={buttonClassName({ variant: 'secondary', className: 'mt-6 w-full' })}
        >
          Go to your cookbooks
        </Link>
      </div>
    );
  }

  if (state.status === 'signed-out') {
    return (
      <div>
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Icon icon={Users} size="lg" />
        </span>
        <h1 className="text-2xl">You’re invited to a cookbook</h1>
        <p className="mt-2 text-muted">
          Sign in with your email (or make an account the same way) and you’ll come back here to
          join.
        </p>
        <Link
          href={'/sign-in?next=%2Fjoin' as Route}
          className={buttonClassName({ className: 'mt-6 w-full' })}
        >
          Sign in to join
        </Link>
      </div>
    );
  }

  if (state.status === 'already-in') {
    return (
      <div>
        <h1 className="text-2xl">You’re already in “{state.cookbookName}”</h1>
        <Link
          href={`/cookbooks/${state.cookbookId}` as Route}
          className={buttonClassName({ className: 'mt-6 w-full' })}
        >
          Open the cookbook
        </Link>
      </div>
    );
  }

  return (
    <div>
      <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Icon icon={Users} size="lg" />
      </span>
      <h1 className="text-2xl">Join “{state.cookbookName}”</h1>
      <p className="mt-2 text-muted">
        {state.inviterName ? `${state.inviterName} invited you.` : 'You’ve been invited.'}{' '}
        {state.role === 'editor'
          ? 'You’ll be able to add and edit recipes, and log when you cook them.'
          : 'You’ll be able to read the recipes and log when you cook them.'}
      </p>
      <p className="mt-3 text-sm text-muted">Access: {roleLabel(state.role)}</p>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-md bg-danger-soft px-3 py-2 text-sm font-medium text-danger"
        >
          {error}
        </p>
      )}
      <Button
        className="mt-6 w-full"
        pending={joining}
        onClick={() =>
          startJoining(async () => {
            if (!token) return;
            clearPendingInvite();
            const result = await acceptInviteAction(token);
            if (result?.error) {
              // Kept for a reload: a busy refusal passes, and the address bar no longer has it.
              savePendingInvite(token);
              setError(result.error);
            }
          })
        }
      >
        {joining ? 'Joining…' : 'Join cookbook'}
      </Button>
    </div>
  );
}

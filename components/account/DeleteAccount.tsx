'use client';

import { Trash2 } from 'lucide-react';
import { useActionState, useState } from 'react';
import { deleteAccountAction, type DeleteAccountState } from '@/app/(app)/account/actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { confirmsAccountDeletion, DELETE_ACCOUNT_PHRASE } from '@/lib/accountDeletion';
import { plural } from '@/lib/plural';

export interface OwnedCookbookItem {
  id: string;
  name: string;
  memberCount: number;
}

/**
 * "Delete account" and its confirm dialog (COOK-22): names every cookbook that
 * goes with the account, the shared ones first-class, and asks for a phrase.
 */
export function DeleteAccount({ ownedCookbooks }: { ownedCookbooks: OwnedCookbookItem[] }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [state, formAction, pending] = useActionState<DeleteAccountState, FormData>(
    deleteAccountAction,
    { error: null }
  );
  // The last answer, once the dialog is closed on it: not shown when reopened.
  const [dismissed, setDismissed] = useState<DeleteAccountState | null>(null);
  const close = () => {
    setTyped('');
    setDismissed(state);
    setOpen(false);
  };

  return (
    <>
      <Button variant="danger-soft" size="md" icon={Trash2} onClick={() => setOpen(true)}>
        Delete account
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Delete your account?"
        description="This can’t be undone. Download your data first if you want a copy."
        busy={pending}
        size="sm"
      >
        {open && (
          <form action={formAction} className="space-y-5 pb-3">
            {ownedCookbooks.length > 0 ? (
              <div className="text-sm">
                <p>
                  {ownedCookbooks.length === 1
                    ? 'Your cookbook is deleted, with every recipe, photo and cook log in it:'
                    : 'Your cookbooks are deleted, with every recipe, photo and cook log in them:'}
                </p>
                <ul className="mt-2 space-y-1">
                  {ownedCookbooks.map((cookbook) => (
                    <li key={cookbook.id} className="flex flex-wrap gap-x-2">
                      <span className="font-medium [overflow-wrap:anywhere]">{cookbook.name}</span>
                      {cookbook.memberCount > 0 && (
                        <span className="text-danger">
                          also gone for the {plural(cookbook.memberCount, 'person', 'people')} it’s
                          shared with
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm">You don’t own any cookbooks.</p>
            )}
            <p className="text-sm text-muted">
              Recipes and cooks you added to other people’s cookbooks stay there, shown as added by
              “Someone”. You’re signed out everywhere.
            </p>
            <Field
              label={`Type “${DELETE_ACCOUNT_PHRASE}” to confirm`}
              error={state === dismissed ? null : state.error}
            >
              <Input
                name="confirmation"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" size="md" onClick={close} disabled={pending} autoFocus>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                size="md"
                pending={pending}
                disabled={!confirmsAccountDeletion(typed)}
              >
                {pending ? 'Deleting…' : 'Delete my account'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}

'use client';

import { LogOut, UserMinus } from 'lucide-react';
import { useState, useTransition } from 'react';
import {
  changeRoleAction,
  leaveCookbookAction,
  removeMemberAction,
} from '@/app/(app)/cookbooks/sharingActions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { IconButton } from '@/components/ui/IconButton';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import type { CookbookRole } from '@/lib/access';
import { initials } from '@/lib/initials';
import { useT } from '@/lib/i18n/client';
import { roleLabel } from '@/lib/roleLabel';

export interface PersonView {
  userId: string;
  name: string | null;
  role: CookbookRole;
}

interface Props {
  cookbookId: string;
  people: PersonView[];
  viewerId: string;
  viewerRole: CookbookRole;
}

/** Who's in the cookbook. The owner changes roles and removes people; a member can leave. */
export function PeopleList({ cookbookId, people, viewerId, viewerRole }: Props) {
  const [removing, setRemoving] = useState<PersonView | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [pending, startTransition] = useTransition();
  const { showToast } = useToast();
  const t = useT();
  const isOwner = viewerRole === 'owner';

  const run = (
    action: () => Promise<{ ok: boolean; error?: string }>,
    success: string,
    after?: () => void
  ) =>
    startTransition(async () => {
      const result = await action();
      after?.();
      showToast(result.ok ? success : (result.error ?? t('common.wentWrong')), {
        tone: result.ok ? 'success' : 'error',
      });
    });

  return (
    <section aria-labelledby="people-heading">
      <h2 id="people-heading" className="text-xl">
        {t('people.heading')}
      </h2>
      <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
        {people.map((person) => {
          const name = person.name ?? t('common.someone');
          const you = person.userId === viewerId;
          return (
            <li
              key={person.userId}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
            >
              <span
                aria-hidden
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
              >
                {initials(name)}
              </span>
              <span className="min-w-[10rem] flex-1 font-medium [overflow-wrap:break-word]">
                {name}
                {you && <span className="font-normal text-muted"> {t('people.you')}</span>}
              </span>
              {isOwner && person.role !== 'owner' ? (
                <div className="ml-12 flex items-center gap-1 sm:ml-0">
                  <div className="w-36">
                    <Select
                      aria-label={t('people.whatCanDo', { name })}
                      value={person.role}
                      disabled={pending}
                      onChange={(e) =>
                        run(
                          () => changeRoleAction(cookbookId, person.userId, e.target.value),
                          t(e.target.value === 'editor' ? 'people.nowEdit' : 'people.nowView', {
                            name,
                          })
                        )
                      }
                      className="h-10"
                    >
                      <option value="viewer">{t('role.viewer')}</option>
                      <option value="editor">{t('role.editor')}</option>
                    </Select>
                  </div>
                  <IconButton
                    icon={UserMinus}
                    label={t('people.remove', { name })}
                    onClick={() => setRemoving(person)}
                  />
                </div>
              ) : (
                <span className="text-sm text-muted">{roleLabel(person.role, t)}</span>
              )}
            </li>
          );
        })}
      </ul>

      {!isOwner && (
        <Button
          variant="danger-soft"
          size="md"
          icon={LogOut}
          className="mt-4"
          onClick={() => setLeaving(true)}
        >
          {t('people.leave')}
        </Button>
      )}

      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        busy={pending}
        size="sm"
        title={
          removing?.name
            ? t('people.removeTitle', { name: removing.name })
            : t('people.removeTitleAnon')
        }
        description={t('people.removeBody')}
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={() => setRemoving(null)}
              disabled={pending}
              autoFocus
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              size="md"
              pending={pending}
              onClick={() =>
                removing &&
                run(
                  () => removeMemberAction(cookbookId, removing.userId),
                  removing.name
                    ? t('people.removed', { name: removing.name })
                    : t('people.removedAnon'),
                  () => setRemoving(null)
                )
              }
            >
              {t('common.remove')}
            </Button>
          </>
        }
      />
      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        busy={pending}
        size="sm"
        title={t('people.leaveTitle')}
        description={t('people.leaveBody')}
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={() => setLeaving(false)}
              disabled={pending}
              autoFocus
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              size="md"
              pending={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await leaveCookbookAction(cookbookId);
                  if (result && !result.ok) {
                    setLeaving(false);
                    showToast(result.error, { tone: 'error' });
                  }
                })
              }
            >
              {pending ? t('people.leaving') : t('people.leaveButton')}
            </Button>
          </>
        }
      />
    </section>
  );
}

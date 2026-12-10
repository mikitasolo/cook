'use client';

import { Check, Copy, Link2, Share2 } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { createInviteAction, revokeInviteAction } from '@/app/(app)/cookbooks/sharingActions';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import type { MemberRole } from '@/db/schema';
import { useT } from '@/lib/i18n/client';
import { roleLabel } from '@/lib/roleLabel';

export interface LiveInviteView {
  id: string;
  role: MemberRole;
  /** Whole days until it expires (0 is today), computed on the server. */
  daysLeft: number;
}

/** Owner only: make an invite link, copy or share it once, see and revoke live ones. */
export function InviteLinks({
  cookbookId,
  cookbookName,
  live,
}: {
  cookbookId: string;
  cookbookName: string;
  live: LiveInviteView[];
}) {
  const [role, setRole] = useState<MemberRole>('viewer');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const linkField = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { showToast } = useToast();
  const t = useT();
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const create = () =>
    startTransition(async () => {
      setError(null);
      setCopied(false);
      const result = await createInviteAction(cookbookId, role);
      if (result.ok) setLink(`${window.location.origin}/join#${result.token}`);
      else setError(result.error);
    });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      linkField.current?.select(); // clipboard refused: select it for a manual copy
    }
  };

  return (
    <section
      aria-labelledby="invite-heading"
      className="rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <h2 id="invite-heading" className="text-xl">
        {t('invite.heading')}
      </h2>
      <p className="mt-1 text-sm text-muted">{t('invite.lead')}</p>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label={t('invite.theyCan')} className="sm:w-56">
          <Select value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
            <option value="viewer">{t('invite.role.viewer')}</option>
            <option value="editor">{t('invite.role.editor')}</option>
          </Select>
        </Field>
        <Button icon={Link2} pending={pending} onClick={create}>
          {pending ? t('invite.making') : t('invite.make')}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      {link && (
        <div className="mt-5 rounded-lg bg-accent-soft/60 p-4">
          <Field label={t('invite.yourLink')} help={t('invite.linkHelp')}>
            <Input
              ref={linkField}
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
              className="font-mono text-sm"
            />
          </Field>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="md" variant="secondary" icon={copied ? Check : Copy} onClick={copy}>
              {copied ? t('invite.copied') : t('invite.copy')}
            </Button>
            {canShare && (
              <Button
                size="md"
                variant="secondary"
                icon={Share2}
                onClick={() =>
                  navigator
                    .share({ title: t('invite.shareTitle', { name: cookbookName }), url: link })
                    .catch(() => {})
                }
              >
                {t('cookbook.share')}
              </Button>
            )}
          </div>
        </div>
      )}

      {live.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold">{t('invite.live')}</h3>
          <ul className="mt-2 divide-y divide-line">
            {live.map((invite) => (
              <li key={invite.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex items-center gap-2 text-sm">
                  <Icon icon={Link2} size="sm" className="text-muted" />
                  {t('invite.expires', {
                    role: roleLabel(invite.role, t),
                    when:
                      invite.daysLeft <= 0
                        ? t('invite.when.today')
                        : invite.daysLeft === 1
                          ? t('invite.when.tomorrow')
                          : t('invite.when.days', { count: invite.daysLeft }),
                  })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    startTransition(async () => {
                      const result = await revokeInviteAction(cookbookId, invite.id);
                      showToast(result.ok ? t('invite.off') : result.error, {
                        tone: result.ok ? 'success' : 'error',
                      });
                    })
                  }
                >
                  {t('invite.turnOff')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

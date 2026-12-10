'use client';

import { EllipsisVertical, Pencil, Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { deleteCookLogAction, updateCookLogAction } from '@/app/(app)/recipes/cookLogActions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { useToast } from '@/components/ui/Toast';
import { CookLogDialog, type CookLogDraft } from './CookLogDialog';
import { useT } from '@/lib/i18n/client';

interface Props {
  logId: string;
  entry: CookLogDraft;
  canEdit: boolean;
  canDelete: boolean;
}

export function CookLogEntryActions({ logId, entry, canEdit, canDelete }: Props) {
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const [pending, startTransition] = useTransition();
  const { showToast } = useToast();
  const t = useT();

  const entries: MenuEntry[] = [
    ...(canEdit
      ? [
          {
            kind: 'item' as const,
            label: t('common.edit'),
            icon: Pencil,
            onSelect: () => setDialog('edit'),
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            kind: 'item' as const,
            label: t('common.delete'),
            icon: Trash2,
            danger: true,
            onSelect: () => setDialog('delete'),
          },
        ]
      : []),
  ];

  return (
    <>
      <Menu
        label={t('cooklog.entryActions')}
        trigger={<Icon icon={EllipsisVertical} size="md" />}
        triggerClassName="inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-surface-2"
        entries={entries}
      />
      {canEdit && (
        <CookLogDialog
          open={dialog === 'edit'}
          onClose={() => setDialog(null)}
          title={t('cooklog.editTitle')}
          initial={entry}
          submitLabel={t('common.save')}
          successMessage={t('cooklog.updated')}
          onSave={(input) => updateCookLogAction(logId, input)}
        />
      )}
      <Dialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        busy={pending}
        size="sm"
        title={t('cooklog.deleteTitle')}
        description={t('cooklog.deleteBody')}
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={() => setDialog(null)}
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
                  const result = await deleteCookLogAction(logId);
                  setDialog(null);
                  showToast(result.ok ? t('cooklog.deleted') : result.error, {
                    tone: result.ok ? 'success' : 'error',
                  });
                })
              }
            >
              {pending ? t('common.deleting') : t('cooklog.deleteButton')}
            </Button>
          </>
        }
      />
    </>
  );
}

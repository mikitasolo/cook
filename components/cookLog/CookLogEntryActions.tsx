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

  const entries: MenuEntry[] = [
    ...(canEdit
      ? [{ kind: 'item' as const, label: 'Edit', icon: Pencil, onSelect: () => setDialog('edit') }]
      : []),
    ...(canDelete
      ? [
          {
            kind: 'item' as const,
            label: 'Delete',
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
        label="Entry actions"
        trigger={<Icon icon={EllipsisVertical} size="md" />}
        triggerClassName="inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-surface-2"
        entries={entries}
      />
      {canEdit && (
        <CookLogDialog
          open={dialog === 'edit'}
          onClose={() => setDialog(null)}
          title="Edit entry"
          initial={entry}
          submitLabel="Save"
          successMessage="Entry updated"
          onSave={(input) => updateCookLogAction(logId, input)}
        />
      )}
      <Dialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        busy={pending}
        size="sm"
        title="Delete this entry?"
        description="It disappears from the cook log for everyone."
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={() => setDialog(null)}
              disabled={pending}
              autoFocus
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              pending={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteCookLogAction(logId);
                  setDialog(null);
                  showToast(result.ok ? 'Entry deleted' : result.error, {
                    tone: result.ok ? 'success' : 'error',
                  });
                })
              }
            >
              {pending ? 'Deleting…' : 'Delete entry'}
            </Button>
          </>
        }
      />
    </>
  );
}

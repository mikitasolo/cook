'use client';

import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useActionState, useState } from 'react';
import {
  deleteCookbookAction,
  renameCookbookAction,
  type FormState,
} from '@/app/(app)/cookbooks/actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Menu } from '@/components/ui/Menu';
import { useToast } from '@/components/ui/Toast';
import { COOKBOOK_NAME_MAX, confirmsName } from '@/lib/cookbookName';
import { useT } from '@/lib/i18n/client';

/** The owner's menu on a cookbook page: Rename, Delete. */
export function CookbookActions({ cookbookId, name }: { cookbookId: string; name: string }) {
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null);
  const t = useT();

  return (
    <>
      <Menu
        label={t('cookbook.actions')}
        trigger={<Icon icon={Ellipsis} size="md" />}
        triggerClassName="inline-flex size-10 items-center justify-center rounded-md border border-line-strong bg-surface hover:bg-surface-2"
        entries={[
          {
            kind: 'item',
            label: t('cookbook.rename'),
            icon: Pencil,
            onSelect: () => setDialog('rename'),
          },
          { kind: 'separator' },
          {
            kind: 'item',
            label: t('cookbook.delete'),
            icon: Trash2,
            danger: true,
            onSelect: () => setDialog('delete'),
          },
        ]}
      />
      <RenameDialog
        open={dialog === 'rename'}
        onClose={() => setDialog(null)}
        cookbookId={cookbookId}
        name={name}
      />
      <DeleteDialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        cookbookId={cookbookId}
        name={name}
      />
    </>
  );
}

interface DialogProps {
  open: boolean;
  onClose: () => void;
  cookbookId: string;
  name: string;
}

function RenameDialog({ open, onClose, cookbookId, name }: DialogProps) {
  const t = useT();
  const { showToast } = useToast();
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (previous, formData) => {
      const result = await renameCookbookAction(previous, formData);
      if (!result.error) {
        onClose();
        showToast(t('cookbook.renamed'));
      }
      return result;
    },
    { error: null }
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('cookbook.renameTitle')}
      busy={pending}
      size="sm"
    >
      {open && (
        <form action={formAction} className="space-y-5 pb-3">
          <input type="hidden" name="cookbookId" value={cookbookId} />
          <Field label={t('cookbook.name')} error={state.error}>
            <Input
              name="name"
              defaultValue={name}
              maxLength={COOKBOOK_NAME_MAX}
              required
              autoFocus
            />
          </Field>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="md" onClick={onClose} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" size="md" pending={pending}>
              {pending ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function DeleteDialog({ open, onClose, cookbookId, name }: DialogProps) {
  const t = useT();
  const [typed, setTyped] = useState('');
  const [state, formAction, pending] = useActionState<FormState, FormData>(deleteCookbookAction, {
    error: null,
  });

  return (
    <Dialog
      open={open}
      onClose={() => {
        setTyped('');
        onClose();
      }}
      title={t('cookbook.deleteTitle')}
      description={t('cookbook.deleteBody')}
      busy={pending}
      size="sm"
    >
      {open && (
        <form action={formAction} className="space-y-5 pb-3">
          <input type="hidden" name="cookbookId" value={cookbookId} />
          <Field label={t('cookbook.typeToConfirm', { name })} error={state.error}>
            <Input
              name="confirmation"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="md" onClick={onClose} disabled={pending} autoFocus>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="md"
              pending={pending}
              disabled={!confirmsName(typed, name)}
            >
              {pending ? t('common.deleting') : t('cookbook.delete')}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

'use client';

import { BookCopy, Ellipsis } from 'lucide-react';
import { useState, useTransition } from 'react';
import { copyRecipeAction } from '@/app/(app)/recipes/actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Select } from '@/components/ui/Select';

export interface CopyTargetOption {
  id: string;
  name: string;
  /** The owner's display name, for a cookbook shared with the viewer. */
  ownerName: string | null;
}

/**
 * The recipe page's "More" menu with "Copy to another cookbook", and the dialog
 * that picks where to. `targets` are only cookbooks the viewer may add recipes
 * to; the action checks again. On success the action opens the copy.
 */
export function CopyRecipe({
  recipeId,
  title,
  targets,
}: {
  recipeId: string;
  title: string;
  targets: CopyTargetOption[];
}) {
  const [open, setOpen] = useState(false);
  const [picked, setTargetId] = useState(targets[0]?.id ?? '');
  // A refresh can drop the picked cookbook from the list: fall back to the
  // first one, so what's sent is always what the select shows.
  const targetId = targets.some((target) => target.id === picked) ? picked : (targets[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const close = () => {
    setOpen(false);
    setError(null);
  };

  return (
    <>
      <Menu
        label="More recipe actions"
        trigger={<Icon icon={Ellipsis} size="md" />}
        triggerClassName="inline-flex size-10 items-center justify-center rounded-md border border-line-strong bg-surface hover:bg-surface-2"
        entries={[
          {
            kind: 'item',
            label: 'Copy to another cookbook',
            icon: BookCopy,
            onSelect: () => setOpen(true),
          },
        ]}
      />
      <Dialog
        open={open}
        onClose={close}
        busy={pending}
        size="sm"
        title="Copy to another cookbook"
        description={`A copy of “${title}” is added as a new recipe, with its photos. The cook log isn’t copied.`}
        footer={
          <>
            <Button variant="ghost" size="md" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button
              size="md"
              pending={pending}
              disabled={!targetId}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  const result = await copyRecipeAction(recipeId, targetId);
                  if (result?.error) setError(result.error);
                })
              }
            >
              {pending ? 'Copying…' : 'Copy recipe'}
            </Button>
          </>
        }
      >
        {open && (
          <div>
            <Field label="Cookbook" error={error}>
              <Select
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                disabled={pending}
                autoFocus
              >
                {targets.map((target) => (
                  <option key={target.id} value={target.id}>
                    {target.ownerName ? `${target.name} (${target.ownerName})` : target.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
      </Dialog>
    </>
  );
}

'use client';

import { BookOpen, ChefHat, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { IconButton } from '@/components/ui/IconButton';
import { Input, Textarea } from '@/components/ui/Input';
import { Menu } from '@/components/ui/Menu';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl">{title}</h2>
      {children}
    </section>
  );
}

export function KitPreview() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const { showToast } = useToast();

  return (
    <main className="mx-auto max-w-3xl space-y-12 px-4 py-10 sm:px-6">
      <header className="space-y-2">
        <Logo />
        <h1 className="text-4xl">Borscht with smoked pears</h1>
        <p className="text-lg text-muted">
          Grandma’s, from the green notebook. Serif and sans both cover Cyrillic: Бабушкин борщ.
        </p>
      </header>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button icon={Plus}>Add recipe</Button>
          <Button variant="secondary" icon={Pencil}>
            Edit
          </Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger-soft" icon={Trash2}>
            Delete
          </Button>
          <Button variant="danger">Delete recipe</Button>
          <Button pending>Saving…</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
          <IconButton icon={Pencil} label="Edit recipe" />
          <IconButton icon={Trash2} label="Delete recipe" variant="secondary" />
        </div>
      </Section>

      <Section title="Fields">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Recipe name">
            <Input placeholder="e.g. Plov" />
          </Field>
          <Field label="Servings" error="Enter a number from 1 to 99">
            <Input defaultValue="abc" inputMode="numeric" />
          </Field>
          <Field label="Cookbook" help="Where this recipe lives.">
            <Select defaultValue="family">
              <option value="family">Family</option>
              <option value="experiments">Experiments</option>
            </Select>
          </Field>
          <Field label="Notes">
            <Textarea placeholder="Less salt next time" />
          </Field>
        </div>
      </Section>

      <Section title="Overlays">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => setDialogOpen(true)}>
            Open dialog
          </Button>
          <Button variant="secondary" onClick={() => showToast('Recipe saved')}>
            Show toast
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              showToast('Recipe deleted', { action: { label: 'Undo', onClick: () => {} } })
            }
          >
            Toast with Undo
          </Button>
          <Button
            variant="secondary"
            onClick={() => showToast("Couldn't save. Try again.", { tone: 'error' })}
          >
            Error toast
          </Button>
          <Menu
            label="Recipe actions"
            align="start"
            triggerClassName="h-11 rounded-md border border-line-strong bg-surface px-4 text-base font-medium hover:bg-surface-2"
            trigger="Recipe actions"
            entries={[
              { kind: 'item', label: 'Edit', icon: Pencil, onSelect: () => {} },
              { kind: 'item', label: 'Log a cook', icon: ChefHat, onSelect: () => {} },
              { kind: 'separator' },
              { kind: 'item', label: 'Delete', icon: Trash2, danger: true, onSelect: () => {} },
            ]}
          />
        </div>
        <Dialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          title="Delete this recipe?"
          description="Its photos and cook log go with it. This can't be undone."
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialogOpen(false)} autoFocus>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => setDialogOpen(false)}>
                Delete recipe
              </Button>
            </>
          }
        />
      </Section>

      <Section title="States">
        <EmptyState
          icon={BookOpen}
          title="No recipes yet"
          actions={<Button icon={Plus}>Add the first one</Button>}
        >
          Start with the dish everyone asks you to make.
        </EmptyState>
        <EmptyState
          icon={TriangleAlert}
          tone="error"
          title="Couldn't load recipes"
          actions={<Button variant="secondary">Try again</Button>}
        >
          Check your connection and try again.
        </EmptyState>
        <div className="grid gap-5 sm:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <div key={key} className="space-y-3">
              <Skeleton className="aspect-[4/3] rounded-lg" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      </Section>
    </main>
  );
}

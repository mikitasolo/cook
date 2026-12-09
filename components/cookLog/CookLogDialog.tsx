'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input, Textarea } from '@/components/ui/Input';
import { StarRating } from '@/components/ui/StarRating';
import { useToast } from '@/components/ui/Toast';
import { todayIn } from '@/lib/calendarDate';
import { LOG_NOTES_MAX, type CookLogInput } from '@/lib/cookLog/input';
import type { FieldErrors } from '@/lib/recipes/types';

export interface CookLogDraft {
  cookedOn: string;
  rating: number | null;
  notes: string;
}

interface CookLogDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  initial?: CookLogDraft;
  submitLabel: string;
  successMessage: string;
  onSave: (
    input: CookLogInput
  ) => Promise<{ ok: true } | { ok: false; error: string; fieldErrors?: FieldErrors }>;
}

/** Log a cook, or edit an entry: when, how it went, notes for next time. */
export function CookLogDialog({
  open,
  onClose,
  title,
  initial,
  submitLabel,
  successMessage,
  onSave,
}: CookLogDialogProps) {
  const today = todayIn();
  const [draft, setDraft] = useState<CookLogDraft>(
    initial ?? { cookedOn: today, rating: null, notes: '' }
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { showToast } = useToast();

  const close = () => {
    setDraft(initial ?? { cookedOn: todayIn(), rating: null, notes: '' });
    setErrors({});
    setFormError(null);
    onClose();
  };

  const submit = () =>
    startTransition(async () => {
      const result = await onSave(draft);
      if (result.ok) {
        close();
        showToast(successMessage);
      } else {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
      }
    });

  return (
    <Dialog open={open} onClose={close} title={title} busy={pending} size="sm">
      {open && (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="space-y-5 pb-3"
        >
          {formError && !Object.keys(errors).length && (
            <p
              role="alert"
              className="rounded-md bg-danger-soft px-3 py-2 text-sm font-medium text-danger"
            >
              {formError}
            </p>
          )}
          <Field label="When" error={errors.cookedOn}>
            <Input
              type="date"
              value={draft.cookedOn}
              max={today}
              onChange={(e) => setDraft({ ...draft, cookedOn: e.target.value })}
              required
            />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">How did it turn out?</legend>
            <StarRating
              label="Rating"
              value={draft.rating}
              onChange={(rating) => setDraft({ ...draft, rating })}
            />
          </fieldset>
          <Field
            label="Notes"
            help="Optional. What you changed, what to try next time."
            error={errors.notes}
          >
            <Textarea
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              maxLength={LOG_NOTES_MAX}
              rows={3}
            />
          </Field>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="md" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="md" pending={pending}>
              {pending ? 'Saving…' : submitLabel}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { PhotosEditor, releaseUpload } from '@/components/recipes/PhotosEditor';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input, Textarea } from '@/components/ui/Input';
import { StarRating } from '@/components/ui/StarRating';
import { useToast } from '@/components/ui/Toast';
import { todayIn } from '@/lib/calendarDate';
import { LOG_NOTES_MAX, MAX_LOG_PHOTOS, type CookLogInput } from '@/lib/cookLog/input';
import type { PhotoView } from '@/lib/photos/data';
import type { FieldErrors } from '@/lib/recipes/types';
import { useT } from '@/lib/i18n/client';

export interface CookLogDraft {
  cookedOn: string;
  rating: number | null;
  notes: string;
  photos: PhotoView[];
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

const EMPTY = (): CookLogDraft => ({ cookedOn: todayIn(), rating: null, notes: '', photos: [] });

/** Log a cook, or edit an entry: when, how it went, notes for next time, a photo or three. */
export function CookLogDialog({
  open,
  onClose,
  title,
  initial,
  submitLabel,
  successMessage,
  onSave,
}: CookLogDialogProps) {
  const t = useT();
  const today = todayIn();
  const [draft, setDraft] = useState<CookLogDraft>(initial ?? EMPTY);
  /** Uploaded in this dialog and not saved yet: handed back if it closes unsaved. */
  const [fresh] = useState(() => new Set<string>());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pending, startTransition] = useTransition();
  const { showToast } = useToast();

  // The dialog stays mounted between uses: start each opening from the entry
  // as it is now (an edit saved a moment ago changed `initial`).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(initial ?? EMPTY());
      setErrors({});
      setFormError(null);
    }
  }

  const close = () => {
    for (const photo of draft.photos) if (fresh.has(photo.id)) releaseUpload(photo.id);
    fresh.clear();
    onClose();
  };

  const submit = () =>
    startTransition(async () => {
      const result = await onSave(draft);
      if (result.ok) {
        fresh.clear();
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
          <Field label={t('cooklog.when')} error={errors.cookedOn}>
            <Input
              type="date"
              value={draft.cookedOn}
              max={today}
              onChange={(e) => setDraft({ ...draft, cookedOn: e.target.value })}
              required
            />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t('cooklog.how')}</legend>
            <StarRating
              label={t('cooklog.rating')}
              value={draft.rating}
              onChange={(rating) => setDraft({ ...draft, rating })}
            />
          </fieldset>
          <Field label={t('recipe.notes')} help={t('cooklog.notesHelp')} error={errors.notes}>
            <Textarea
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              maxLength={LOG_NOTES_MAX}
              rows={3}
            />
          </Field>
          <PhotosEditor
            value={draft.photos}
            onChange={(photos) => setDraft((current) => ({ ...current, photos }))}
            fresh={fresh}
            onUploaded={(id) => fresh.add(id)}
            max={MAX_LOG_PHOTOS}
            cover={false}
            compact
            onUploadingChange={setUploading}
          />
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="md" onClick={close} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" size="md" pending={pending} disabled={uploading}>
              {pending ? t('common.saving') : submitLabel}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

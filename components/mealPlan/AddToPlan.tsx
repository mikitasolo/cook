'use client';

import { CalendarPlus } from 'lucide-react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { addToPlanAction } from '@/app/(app)/plan/actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { todayIn } from '@/lib/calendarDate';
import { useT } from '@/lib/i18n/client';
import { isPlanDay, PLAN_MAX_DAY, PLAN_MIN_DAY } from '@/lib/mealPlan/week';

/** This device's last "Who sees this" choice. */
const SHARE_KEY = 'cook:plan-share';

function savedShare(): boolean {
  try {
    return localStorage.getItem(SHARE_KEY) === 'cookbook';
  } catch {
    return false;
  }
}

function saveShare(shared: boolean) {
  try {
    localStorage.setItem(SHARE_KEY, shared ? 'cookbook' : 'me');
  } catch {
    // Storage full or blocked: the choice still applied to this entry.
  }
}

/**
 * "Add to plan": puts this recipe on a day of the meal plan, for the caller
 * alone ("Just me", the default) or shared with everyone in the recipe's
 * cookbook. The last choice is remembered in this browser.
 */
export function AddToPlan({
  recipeId,
  title,
  cookbookName,
}: {
  recipeId: string;
  title: string;
  cookbookName: string;
}) {
  const t = useT();
  const router = useRouter();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const show = () => {
    setDay(todayIn());
    setShared(savedShare());
    setError(null);
    setOpen(true);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!isPlanDay(day)) {
      setError(t('plan.error.day'));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await addToPlanAction(recipeId, day, shared);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      saveShare(shared);
      setOpen(false);
      showToast(t('plan.addedToast'), {
        action: {
          label: t('plan.viewPlan'),
          onClick: () => router.push(`/plan?week=${day}` as Route),
        },
      });
    } catch {
      setError(t('plan.error.network'));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="md" icon={CalendarPlus} onClick={show}>
        {t('plan.add')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        busy={pending}
        size="sm"
        title={t('plan.addTitle')}
        description={t('plan.addDescription', { title })}
      >
        <form onSubmit={submit} noValidate className="space-y-5 pb-3">
          <Field label={t('plan.day')} error={error}>
            <Input
              type="date"
              required
              autoFocus
              min={PLAN_MIN_DAY}
              max={PLAN_MAX_DAY}
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t('plan.who')}</legend>
            <div className="space-y-1">
              {[false, true].map((option) => (
                <label key={String(option)} className="flex items-start gap-2.5 py-1 text-sm">
                  <input
                    type="radio"
                    name="plan-share"
                    className="size-4.5 shrink-0 translate-y-0.5 accent-accent"
                    checked={shared === option}
                    onChange={() => setShared(option)}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {option ? t('plan.who.cookbook', { name: cookbookName }) : t('plan.who.me')}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="md" onClick={() => setOpen(false)} disabled={pending}>
              {t('plan.cancel')}
            </Button>
            <Button type="submit" size="md" pending={pending}>
              {pending ? t('plan.adding') : t('plan.add')}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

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

/** "Add to plan": puts this recipe on a day of the caller's own meal plan. */
export function AddToPlan({ recipeId, title }: { recipeId: string; title: string }) {
  const t = useT();
  const router = useRouter();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const show = () => {
    setDay(todayIn());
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
      const result = await addToPlanAction(recipeId, day);
      if (!result.ok) {
        setError(result.error);
        return;
      }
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

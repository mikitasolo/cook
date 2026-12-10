import { CalendarDays, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { MealPlanWeek } from '@/components/mealPlan/MealPlanWeek';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { getDb } from '@/db/client';
import { addDays, todayIn, type CalendarDate } from '@/lib/calendarDate';
import { getLocale, getT } from '@/lib/i18n/server';
import { planEntries } from '@/lib/mealPlan/data';
import {
  formatWeekRange,
  isPlanDay,
  weekDays,
  weekFromParam,
  weekStart,
} from '@/lib/mealPlan/week';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('plan.title') };
}

const navLink =
  'inline-flex h-10 items-center gap-1 rounded-full border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-surface-2';

/** A link to another week; at the edge of the plannable range, an empty slot. */
function WeekLink({ to, label, icon }: { to: CalendarDate; label: string; icon: LucideIcon }) {
  if (!isPlanDay(to) || !isPlanDay(addDays(to, 6))) return <span aria-hidden className="size-10" />;
  return (
    <Link href={`/plan?week=${to}` as Route} className={navLink} aria-label={label} title={label}>
      <Icon icon={icon} size="sm" />
    </Link>
  );
}

/**
 * The meal plan, one week (Monday to Sunday) at a time: `?week=` is any day
 * of it, the current week by default. The caller's own entries and the shared
 * entries of every cookbook they can open now (lib/mealPlan/data.ts).
 */
export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string | string[] }>;
}) {
  const params = await searchParams;
  // The server doesn't know the viewer's time zone: "this week" is the UTC one.
  const today = todayIn('UTC');
  const start = weekFromParam(params.week, today);
  const user = await requireUser(start === weekStart(today) ? '/plan' : `/plan?week=${start}`);
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const days = weekDays(start);
  const entries = await planEntries(await getDb(), user.id, days[0], days[6]);
  const range = formatWeekRange(start, locale === 'en' ? 'en-GB' : locale);
  const isThisWeek = start === weekStart(today);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl sm:text-4xl">{t('plan.title')}</h1>
      <p className="mt-2 text-muted">{t('plan.lead')}</p>

      <nav
        aria-label={t('plan.week', { range })}
        className="mt-6 mb-6 flex flex-wrap items-center gap-2"
      >
        <WeekLink to={addDays(start, -7)} label={t('plan.previousWeek')} icon={ChevronLeft} />
        <p className="min-w-0 flex-1 text-center font-serif text-lg font-semibold sm:flex-none sm:px-2">
          {range}
        </p>
        <WeekLink to={addDays(start, 7)} label={t('plan.nextWeek')} icon={ChevronRight} />
        {!isThisWeek && (
          <Link href="/plan" className={`${navLink} sm:ml-auto`}>
            {t('plan.thisWeek')}
          </Link>
        )}
      </nav>

      {entries.length === 0 && (
        <EmptyState icon={CalendarDays} title={t('plan.empty.title')} className="mb-6">
          {t('plan.empty.body')}
        </EmptyState>
      )}
      <MealPlanWeek
        userId={user.id}
        days={days}
        entries={entries}
        followToday={params.week === undefined}
      />
    </main>
  );
}

import { ChevronLeft, CookingPot, ExternalLink } from 'lucide-react';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { CookLogButton } from '@/components/cookLog/CookLogButton';
import { CookLogSection } from '@/components/cookLog/CookLogSection';
import { AddToPlan } from '@/components/mealPlan/AddToPlan';
import { CopyRecipe } from '@/components/recipes/CopyRecipe';
import { PhotoGallery } from '@/components/recipes/PhotoGallery';
import { PrintButton } from '@/components/recipes/PrintButton';
import { RecipeActions } from '@/components/recipes/RecipeActions';
import { RecipeMarks } from '@/components/recipes/RecipeMarks';
import { ScaledIngredients } from '@/components/recipes/ScaledIngredients';
import { TagChips } from '@/components/recipes/TagChips';
import { buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { getDb } from '@/db/client';
import { can } from '@/lib/access';
import { markCookbookSeenOnRead } from '@/lib/activity/unread';
import { todayIn } from '@/lib/calendarDate';
import { copyTargets } from '@/lib/cookbooks';
import { cookStats, listCookLog, NO_STATS } from '@/lib/cookLog/data';
import { recipePhotos } from '@/lib/photos/data';
import { getT } from '@/lib/i18n/server';
import { getRecipeForUser } from '@/lib/recipes/data';
import { marksOn } from '@/lib/recipes/marks';
import { formatMinutes, sourceHost, totalMinutes } from '@/lib/recipes/format';
import { getCurrentUser, requireUser } from '@/lib/session';

type Props = { params: Promise<{ recipeId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { recipeId } = await params;
  const user = await getCurrentUser();
  const found = user && (await getRecipeForUser(await getDb(), user.id, recipeId));
  return { title: found ? found.recipe.title : (await getT())('common.notFound') };
}

export default async function RecipePage({ params }: Props) {
  const { recipeId } = await params;
  const t = await getT();
  const user = await requireUser(`/recipes/${recipeId}`);
  const db = await getDb();
  const found = await getRecipeForUser(db, user.id, recipeId);
  if (!found) notFound();
  const { recipe, access } = found;
  const requestHeaders = await headers();
  const [log, stats, photos, copyTo, marks] = await Promise.all([
    listCookLog(db, recipe.id, user.id),
    cookStats(db, [recipe.id]).then((all) => all.get(recipe.id) ?? NO_STATS),
    recipePhotos(db, recipe.id),
    copyTargets(db, user.id, recipe.cookbookId),
    marksOn(db, user.id, recipe.id),
    // Opening a recipe counts as opening its cookbook (the home shelf's
    // unread dot). Alongside the reads, not before them, so the page waits
    // for no extra query: a cook logged on this recipe in the milliseconds
    // between the log read and this write goes unflagged, accepted like
    // markCookbookSeen's own window. Bookkeeping only: a failed write never
    // fails the page.
    markCookbookSeenOnRead(db, user.id, recipe.cookbookId, requestHeaders).catch(() => {}),
  ]);
  const currentYear = Number(todayIn('UTC').slice(0, 4));

  const total = totalMinutes(recipe.prepMinutes, recipe.cookMinutes);
  const facts = [
    recipe.servings != null && {
      kind: 'serves',
      label: t('recipe.serves'),
      value: t('recipe.people', { count: recipe.servings }),
    },
    recipe.prepMinutes != null && {
      kind: 'prep',
      label: t('recipe.prep'),
      value: formatMinutes(recipe.prepMinutes, t),
    },
    recipe.cookMinutes != null && {
      kind: 'cook',
      label: t('recipe.cook'),
      value: formatMinutes(recipe.cookMinutes, t),
    },
    total != null &&
      recipe.prepMinutes != null &&
      recipe.cookMinutes != null && {
        kind: 'total',
        label: t('recipe.total'),
        value: formatMinutes(total, t),
      },
  ].filter((fact): fact is { kind: string; label: string; value: string } => Boolean(fact));

  let stepNumber = 0;
  const steps = recipe.steps.map((line) =>
    line.kind === 'step' ? { ...line, number: ++stepNumber } : line
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 print:max-w-none print:p-0">
      <Link
        href={`/cookbooks/${access.cookbook.id}` as Route}
        className="-ml-1 inline-flex items-center gap-1 rounded-md px-1 text-sm font-medium text-muted hover:text-ink print:hidden"
      >
        <Icon icon={ChevronLeft} size="sm" />
        {access.cookbook.name}
      </Link>

      <header className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-3xl min-w-0">
          <h1 className="text-3xl [overflow-wrap:break-word] sm:text-4xl">{recipe.title}</h1>
          {recipe.description && <p className="mt-3 text-lg text-muted">{recipe.description}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 print:hidden">
          <RecipeMarks key={recipe.id} recipeId={recipe.id} initial={marks} />
          {steps.some((line) => line.kind === 'step') && (
            <Link
              href={`/recipes/${recipe.id}/cook` as Route}
              className={buttonClassName({ variant: 'secondary', size: 'md' })}
            >
              <Icon icon={CookingPot} size="sm" className="mr-2" />
              {t('recipe.cookMode')}
            </Link>
          )}
          <PrintButton />
          {can(access.role, 'log') && <CookLogButton recipeId={recipe.id} />}
          <AddToPlan
            recipeId={recipe.id}
            title={recipe.title}
            cookbookName={access.cookbook.name}
          />
          {can(access.role, 'editRecipes') && (
            <RecipeActions recipeId={recipe.id} title={recipe.title} />
          )}
          {copyTo.length > 0 && (
            <CopyRecipe recipeId={recipe.id} title={recipe.title} targets={copyTo} />
          )}
        </div>
      </header>

      {photos.length > 0 && (
        <div className="mt-6 max-w-3xl print:hidden">
          <PhotoGallery photos={photos} title={recipe.title} />
        </div>
      )}

      {recipe.tags.length > 0 && (
        <div className="mt-5 print:hidden">
          <TagChips cookbookId={access.cookbook.id} tags={recipe.tags} label={t('recipe.tags')} />
        </div>
      )}

      {facts.length > 0 && (
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 border-y border-line py-4 print:mt-4 print:py-2">
          {facts.map((fact) => (
            <div
              key={fact.kind}
              // The ingredient list prints its own (possibly scaled) servings line.
              className={
                fact.kind === 'serves' && recipe.ingredients.length > 0 ? 'print:hidden' : undefined
              }
            >
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                {fact.label}
              </dt>
              <dd className="mt-0.5 font-serif text-lg font-semibold">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] print:mt-5 print:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] print:gap-8">
        <section
          aria-labelledby="ingredients"
          className="lg:sticky lg:top-24 lg:self-start print:static"
        >
          <h2 id="ingredients" className="mb-4 text-2xl">
            {t('recipe.ingredients')}
          </h2>
          {recipe.ingredients.length > 0 ? (
            <ScaledIngredients
              recipeId={recipe.id}
              baseServings={recipe.servings}
              lines={recipe.ingredients}
              tickKey={`cook:ticks:${recipe.id}`}
              shopping={{ userId: user.id, title: recipe.title }}
            />
          ) : (
            <p className="text-muted">{t('recipe.noIngredients')}</p>
          )}
        </section>

        <section aria-labelledby="method">
          <h2 id="method" className="mb-4 text-2xl">
            {t('recipe.method')}
          </h2>
          {steps.length > 0 ? (
            <ol className="space-y-6 print:space-y-3">
              {steps.map((line) =>
                line.kind === 'section' ? (
                  <li
                    key={line.id}
                    className="pt-2 font-serif text-xl font-semibold print:break-after-avoid"
                  >
                    {line.title}
                  </li>
                ) : (
                  <li key={line.id} className="flex gap-4 print:break-inside-avoid">
                    <span
                      aria-hidden
                      className="w-7 shrink-0 text-right font-serif text-2xl leading-7 font-semibold text-accent"
                    >
                      {line.number}
                    </span>
                    <p className="text-lg leading-8 whitespace-pre-line">
                      <span className="sr-only">{t('recipe.step', { n: line.number })}</span>
                      {line.text}
                    </p>
                  </li>
                )
              )}
            </ol>
          ) : (
            <p className="text-muted">{t('recipe.noSteps')}</p>
          )}

          {recipe.notes && (
            <aside className="mt-10 rounded-xl border border-line bg-surface p-5 print:mt-6 print:break-inside-avoid print:bg-transparent">
              <h2 className="mb-2 text-lg">{t('recipe.notes')}</h2>
              <p className="whitespace-pre-line text-muted">{recipe.notes}</p>
            </aside>
          )}
          {recipe.sourceUrl && (
            <p className="mt-6 text-sm text-muted">
              {t('recipe.from')}{' '}
              <a
                href={recipe.sourceUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 font-medium text-accent underline-offset-4 hover:underline"
              >
                {sourceHost(recipe.sourceUrl)}
                <Icon icon={ExternalLink} size="xs" />
              </a>
            </p>
          )}
        </section>
      </div>
      <div className="print:hidden">
        <CookLogSection
          entries={log}
          stats={stats}
          role={access.role}
          viewerId={user.id}
          currentYear={currentYear}
          t={t}
        />
      </div>
    </main>
  );
}

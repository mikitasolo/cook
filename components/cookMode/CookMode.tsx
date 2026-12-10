'use client';

import { ArrowLeft, ArrowRight, ListChecks, X } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { CookLogButton } from '@/components/cookLog/CookLogButton';
import { ScaledIngredients } from '@/components/recipes/ScaledIngredients';
import { Button, buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { moveStep, swipeDelta, type CookStep } from '@/lib/recipes/cookMode';
import type { IngredientLine } from '@/lib/recipes/types';
import { StepTimers } from './StepTimers';
import { useWakeLock } from './useWakeLock';

/** Places whose arrows and drags belong to them, not to step navigation. */
const INTERACTIVE = 'dialog, input, textarea, select, [role="radiogroup"]';

interface CookModeProps {
  recipeId: string;
  title: string;
  steps: CookStep[];
  ingredients: IngredientLine[];
  /** Servings the recipe is written for, to scale the ingredients from. */
  servings: number | null;
  /** Whether this person may log a cook (anyone who can open the cookbook). */
  canLog: boolean;
  exitHref: string;
}

/**
 * Full-screen, one step at a time. Moves with the buttons, ← / →, or a swipe;
 * the last screen offers "I cooked this". Ticks are client-only (localStorage).
 */
export function CookMode({
  recipeId,
  title,
  steps,
  ingredients,
  servings,
  canLog,
  exitHref,
}: CookModeProps) {
  const [index, setIndex] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  useWakeLock();

  const count = steps.length;
  const go = useCallback((delta: 1 | -1) => setIndex((i) => moveStep(i, delta, count)), [count]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      // Leave arrows alone while a dialog or a form control has them.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(INTERACTIVE) || showIngredients) return;
      if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, showIngredients]);

  const onTouchStart = (event: TouchEvent) => {
    const t = event.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (event: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || showIngredients) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    const t = event.changedTouches[0];
    const delta = swipeDelta(t.clientX - start.x, t.clientY - start.y);
    if (delta) go(delta);
  };

  const step = steps[index];
  const done = index >= count;

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-paper"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <header className="flex items-center gap-2 border-b border-line px-3 py-2 sm:px-6">
        <Link
          href={exitHref as Route}
          aria-label="Leave cook mode"
          title="Leave cook mode"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-2"
        >
          <Icon icon={X} size="md" />
        </Link>
        <p className="min-w-0 flex-1 truncate font-serif text-lg font-semibold">{title}</p>
        <Button
          variant="secondary"
          size="md"
          icon={ListChecks}
          aria-expanded={showIngredients}
          aria-controls="cook-ingredients"
          onClick={() => setShowIngredients((open) => !open)}
        >
          Ingredients
        </Button>
      </header>

      {count > 0 && (
        <div
          role="progressbar"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={count}
          aria-valuenow={Math.min(index + 1, count)}
          aria-valuetext={done ? 'Done' : `Step ${index + 1} of ${count}`}
          className="h-1 bg-surface-2"
        >
          <div
            className="h-full bg-accent transition-[width] duration-200"
            style={{ width: `${(Math.min(index + (done ? 0 : 1), count) / count) * 100}%` }}
          />
        </div>
      )}

      <div className="relative flex-1 overflow-y-auto">
        <section
          id="cook-ingredients"
          hidden={!showIngredients}
          aria-label="Ingredients"
          className="absolute inset-0 z-10 overflow-y-auto bg-paper px-4 py-6 sm:px-6"
        >
          <div className="mx-auto max-w-2xl">
            <ScaledIngredients
              recipeId={recipeId}
              baseServings={servings}
              lines={ingredients}
              tickKey={`cook:ticks:${recipeId}`}
            />
          </div>
        </section>

        <main className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-5 py-8 sm:px-8">
          {count === 0 ? (
            <p className="text-center text-xl text-muted">This recipe has no steps yet.</p>
          ) : done ? (
            <div className="text-center">
              <h1 className="text-4xl sm:text-5xl">All done</h1>
              <p className="mt-3 text-xl text-muted">Enjoy it. Want to remember how it went?</p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                {canLog && <CookLogButton recipeId={recipeId} />}
                <Link
                  href={exitHref as Route}
                  className={buttonClassName({ variant: 'secondary', size: 'md' })}
                >
                  Back to the recipe
                </Link>
              </div>
            </div>
          ) : (
            <article aria-live="polite" key={step.id}>
              {step.section && (
                <p className="mb-2 text-sm font-medium tracking-wide text-muted uppercase">
                  {step.section}
                </p>
              )}
              <h1 className="font-serif text-2xl font-semibold text-accent">
                Step {step.number} of {count}
              </h1>
              <p className="mt-4 text-3xl leading-snug whitespace-pre-line sm:text-4xl sm:leading-snug">
                {step.text}
              </p>
            </article>
          )}
          {/* Every step's timers stay mounted (hidden when not current), so a running timer survives Next / Back. */}
          {steps.map((s, i) => (
            <div key={s.id} hidden={done || i !== index}>
              <StepTimers text={s.text} />
            </div>
          ))}
        </main>
      </div>

      {count > 0 && (
        <nav
          aria-label="Steps"
          className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-6"
        >
          <Button
            variant="secondary"
            size="lg"
            icon={ArrowLeft}
            disabled={index === 0}
            onClick={() => go(-1)}
          >
            Back
          </Button>
          <Button size="lg" icon={ArrowRight} disabled={done} onClick={() => go(1)}>
            {index === count - 1 ? 'Finish' : 'Next'}
          </Button>
        </nav>
      )}
    </div>
  );
}

'use client';

import { Timer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { detectTimers, formatClock, type DetectedTimer } from '@/lib/recipes/cookMode';
import { useT } from '@/lib/i18n/client';

/** One-tap countdowns for the durations a step mentions ("simmer 20 minutes"). */
export function StepTimers({ text }: { text: string }) {
  const timers = useMemo(() => detectTimers(text), [text]);
  if (timers.length === 0) return null;
  return (
    <ul className="mt-8 flex flex-wrap gap-3">
      {timers.map((timer, i) => (
        <li key={`${i}-${timer.label}`}>
          <TimerButton timer={timer} />
        </li>
      ))}
    </ul>
  );
}

function TimerButton({ timer }: { timer: DetectedTimer }) {
  const t = useT();
  // The end time, so the countdown stays right if the tab was throttled.
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  if (endsAt === null) {
    return (
      <Button
        variant="secondary"
        size="lg"
        icon={Timer}
        onClick={() => {
          setNow(Date.now());
          setEndsAt(Date.now() + timer.seconds * 1000);
        }}
      >
        {t('cookmode.timerStart', { label: timer.label })}
      </Button>
    );
  }

  const left = Math.ceil((endsAt - now) / 1000);
  const finished = left <= 0;
  return (
    <div className="flex items-center gap-3">
      <p
        role="timer"
        aria-label={t('cookmode.timer', { label: timer.label })}
        className="font-serif text-3xl font-semibold tabular-nums"
      >
        {finished ? t('cookmode.timeUp') : formatClock(left)}
      </p>
      <Button variant="ghost" size="md" onClick={() => setEndsAt(null)}>
        {finished ? t('ui.dismiss') : t('common.cancel')}
      </Button>
    </div>
  );
}

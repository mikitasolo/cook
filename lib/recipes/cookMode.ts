import type { StepLine } from '@/lib/recipes/types';

/** A step of the recipe as cook mode shows it: its number and the section it sits under. */
export interface CookStep {
  id: string;
  number: number;
  text: string;
  section: string | null;
}

/** Real steps only, numbered like the recipe page, each knowing its section heading. */
export function buildCookSteps(lines: StepLine[]): CookStep[] {
  const steps: CookStep[] = [];
  let section: string | null = null;
  for (const line of lines) {
    if (line.kind === 'section') section = line.title;
    else steps.push({ id: line.id, number: steps.length + 1, text: line.text, section });
  }
  return steps;
}

/** Which screen to show after a move: stays in range, 0..count (count = the "all done" screen). */
export function moveStep(current: number, delta: 1 | -1, count: number): number {
  return Math.min(count, Math.max(0, current + delta));
}

/** A swipe's step: left goes forward, right back, short or mostly vertical drags do nothing. */
export function swipeDelta(dx: number, dy: number, threshold = 60): 1 | -1 | 0 {
  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

export interface DetectedTimer {
  /** The words as written, "20 minutes". */
  label: string;
  seconds: number;
}

const UNIT_SECONDS: Record<string, number> = {
  h: 3600,
  hr: 3600,
  hrs: 3600,
  hour: 3600,
  hours: 3600,
  ч: 3600,
  час: 3600,
  часа: 3600,
  часов: 3600,
  m: 60,
  min: 60,
  mins: 60,
  minute: 60,
  minutes: 60,
  мин: 60,
  минута: 60,
  минуты: 60,
  минут: 60,
  минуту: 60,
  s: 1,
  sec: 1,
  secs: 1,
  second: 1,
  seconds: 1,
  сек: 1,
  секунд: 1,
  секунды: 1,
};

// "20 minutes", "1½ hours", "10-15 min", "10–15 минут" (a range takes the longer end).
// A written fraction ("1/2 hour") isn't understood, so it is skipped rather than misread as "2 hour".
const TIMER = /(?<![\d/])(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(½)?\s*(\p{L}+)/gu;
const MAX_SECONDS = 24 * 3600;

/** Durations written in a step ("simmer 20 minutes"), in order, to offer as timers. */
export function detectTimers(text: string): DetectedTimer[] {
  const found: DetectedTimer[] = [];
  for (const match of text.matchAll(TIMER)) {
    const unit = UNIT_SECONDS[match[4].toLowerCase()];
    if (!unit) continue;
    const amount = Number((match[2] ?? match[1]).replace(',', '.')) + (match[3] ? 0.5 : 0);
    const seconds = Math.round(amount * unit);
    if (seconds <= 0 || seconds > MAX_SECONDS) continue;
    found.push({ label: match[0].trim(), seconds });
  }
  return found;
}

/** 90 → "1:30", 3725 → "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

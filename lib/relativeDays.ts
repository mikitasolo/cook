/** Whole days until a moment: 0 or less is today, 1 is tomorrow. */
export function daysUntil(target: Date, now = new Date()): number {
  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
}

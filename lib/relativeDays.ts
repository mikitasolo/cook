/** "today", "tomorrow", "in 13 days": how far off a moment is, by whole days. */
export function inDays(target: Date, now = new Date()): string {
  const days = Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

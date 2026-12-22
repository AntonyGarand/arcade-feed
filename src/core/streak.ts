/** Streaks over calendar days (YYYY-MM-DD strings), forgiving one missed day a week. */

/** `date` moved by `days` (YYYY-MM-DD, local calendar). */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + days).toLocaleDateString('en-CA');
}

/** Days since the epoch: consecutive dates are consecutive integers, whatever daylight saving does. */
function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export interface Streaks {
  /** Active days in the current streak (0 when it's broken). Forgiven days don't count, they only bridge. */
  now: number;
  best: number;
  /** The current streak survives thanks to a day missed in the last week. */
  forgiven: boolean;
}

/** Two forgiven days are at least this far apart. */
const FORGIVE_EVERY = 7;

/**
 * The current and best streaks of `days` (any order). A streak runs over consecutive days and over single
 * missed days, with at most one missed in any seven. Today still counts as open: not having played yet
 * doesn't break anything.
 */
export function streaks(days: Iterable<string>, today: string): Streaks {
  const t = dayNumber(today);
  const list = [...new Set(days)]
    .map(dayNumber)
    .filter((n) => n <= t)
    .sort((a, b) => a - b);
  if (!list.length) return { now: 0, best: 0, forgiven: false };
  let start = 0; // index of the running streak's first day
  let missed = -Infinity; // the last forgiven day
  /** Step from an active day to the next one (`list[i]`), over the days missed between them. */
  const step = (from: number, to: number, i: number) => {
    const gap = to - from - 1;
    if (gap > 1) {
      start = i;
      missed = -Infinity;
    } else if (gap === 1) {
      // Two misses too close: the streak only goes back to the day after the earlier one.
      if (from + 1 - missed < FORGIVE_EVERY) start = list.findIndex((n) => n > missed);
      missed = from + 1;
    }
  };
  let best = 1;
  for (let i = 1; i < list.length; i++) {
    step(list[i - 1], list[i], i);
    best = Math.max(best, i - start + 1);
  }
  step(list[list.length - 1], t, list.length);
  const now = list.length - start;
  return { now, best, forgiven: now > 0 && t - missed <= FORGIVE_EVERY };
}

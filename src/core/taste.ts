import type { Result } from './levelling';

/** How many of a game's latest results count toward its affinity. */
const WINDOW = 20;
/** Results older than this no longer count: tastes change. */
const MAX_AGE_MS = 60 * 86_400_000;

/**
 * Feed weight multiplier in (0.5, 1]: below 1 for a game the player keeps leaving or skipping. Only feed
 * and Games-tab runs count (the player didn't choose the daily ones). Finished runs, won or lost, make up
 * for it, and a prior of two of each keeps one bad day from burying a game.
 */
export function affinity(recent: Result[] | undefined, now = Date.now()): number {
  const last = (recent ?? []).filter((r) => !r.dy && !r.ch && r.at >= now - MAX_AGE_MS).slice(-WINDOW);
  const kept = last.filter((r) => r.o === 'cleared' || r.o === 'lost').length;
  return Math.min(1, 0.5 + (kept + 2) / (last.length + 4));
}

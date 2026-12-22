import { dailyRuns, dayKey, getProfile, type DailyEntry } from './store';
import { shiftDate, streaks, type Streaks } from './streak';
import type { Difficulty, GameDef } from './types';

/**
 * The Daily: three runs a day, the same for everyone, at fixed levels (Easy, Medium, Hard) so scores
 * compare whatever level each player's feed is at. Games and seeds come from hashes of the date and the
 * slot, and a day changes at 4 am like the streaks (`dayKey`).
 */

/** Level of each of the day's runs. */
export const DAILY_LEVELS = [1, 2, 3] as const satisfies readonly Difficulty[];
/** Games that would head the list on the days just before are passed over, so days don't repeat. */
const REST_DAYS = 2;
/** Changing it changes every day that isn't stored yet. */
const DAILY_SEED = 0xa4cade;

/** FNV-1a, then a final mix so that ids that differ by one letter land far apart. */
function hash(str: string): number {
  let x = 0x811c9dc5 ^ DAILY_SEED;
  for (let i = 0; i < str.length; i++) x = Math.imul(x ^ str.charCodeAt(i), 0x01000193);
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

type Defs = Pick<GameDef, 'id' | 'category' | 'offByDefault'>[];

/** The day's games: for each slot the best-ranked one that isn't taken, resting, or of a category already in. */
function lineup(date: string, defs: Defs, resting: Set<string>): string[] {
  const out: Defs = [];
  DAILY_LEVELS.forEach((_, slot) => {
    const ranked = defs
      .filter((d) => !out.includes(d))
      .map((d) => ({ d, rank: hash(`${date}:${slot}:${d.id}`) }))
      .sort((a, b) => b.rank - a.rank || (a.d.id < b.d.id ? -1 : 1))
      .map((x) => x.d);
    const fresh = ranked.filter((d) => !resting.has(d.id));
    const pick = fresh.find((d) => out.every((o) => o.category !== d.category)) ?? fresh[0] ?? ranked[0];
    if (pick) out.push(pick);
  });
  return out.map((d) => d.id);
}

/**
 * The runs of `date`. Pure: depends on the date and the set of games. Each slot takes its best-ranked
 * game, so a game added later only takes the few slots it ranks first in; the other days don't change.
 */
export function generateDaily(date: string, defs: Defs): DailyEntry[] {
  const pool = defs.filter((d) => !d.offByDefault);
  const resting = new Set<string>();
  for (let i = 1; i <= REST_DAYS; i++) for (const id of lineup(shiftDate(date, -i), pool, new Set())) resting.add(id);
  return lineup(date, pool, resting).map((id, slot) => ({ id, d: DAILY_LEVELS[slot], seed: hash(`${date}:${slot}:${id}:seed`) }));
}

/** The runs of `date`, as stored in the profile (generated and stored on first use). */
export const getDaily = (date: string, defs: Defs): readonly DailyEntry[] => dailyRuns(date, () => generateDaily(date, defs));

/** A run counts as played once a try ended, cleared or lost. */
export const isPlayed = (e: DailyEntry): boolean => !!e.tries;

/** Every run of the day played: the day counts for the streak. */
export const isDone = (runs: readonly DailyEntry[] | undefined): boolean => !!runs?.length && runs.every(isPlayed);

/** Stars and points over a day's runs. */
export const dayTotals = (runs: readonly DailyEntry[]): { stars: number; score: number } => ({
  stars: runs.reduce((n, e) => n + (e.stars ?? 0), 0),
  score: runs.reduce((n, e) => n + (e.score ?? 0), 0),
});

export interface DailyStats extends Streaks {
  /** Days with every run played. */
  days: number;
  /** Most stars in a day. */
  bestStars: number;
}

export function dailyStats(today = dayKey()): DailyStats {
  const all = Object.entries(getProfile().daily ?? {});
  const done = all.filter(([, runs]) => isDone(runs)).map(([date]) => date);
  return {
    ...streaks(done, today),
    days: done.length,
    bestStars: Math.max(0, ...all.map(([, runs]) => dayTotals(runs).stars)),
  };
}

/** Three marks per run: stars earned and missed, or dashes when it wasn't played. */
const starText = (e: DailyEntry) => (isPlayed(e) ? '⭐'.repeat(e.stars ?? 0) + '▫️'.repeat(3 - (e.stars ?? 0)) : '➖➖➖');

/**
 * Spoiler-free text to share a day: no game names, the stars and score of each run, and a link to the
 * Daily (everyone who opens it the same day gets the same runs).
 */
export function dailyShareText(runs: readonly DailyEntry[], o: { title: string; origin: string; number: (n: number) => string }): string {
  const { stars } = dayTotals(runs);
  return [
    `${o.title} · ${stars}/${runs.length * 3} ★`,
    ...runs.map((e) => `${starText(e)}${isPlayed(e) ? ` ${o.number(e.score ?? 0)}` : ''}`),
    `${o.origin}/daily`,
  ].join('\n');
}

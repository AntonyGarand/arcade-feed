import { LEVELS, type Difficulty, type Stars } from './types';

/**
 * Auto-levelling rules, without any storage (see `record` in store.ts): which results count, when a
 * game's level moves, and the level a game nobody played yet starts at.
 */

/** `left`: scrolled away from a started run without finishing it. */
export type Outcome = 'cleared' | 'lost' | 'skipped' | 'left';

export interface Result {
  d: Difficulty;
  o: Outcome;
  score: number;
  stars: Stars;
  /** Length of the run (ms, paused time excluded). */
  ms: number;
  at: number;
  /** Seed of the level, so replays of it ("Again") are recognised. Absent on older results. */
  seed?: number;
  /** Played outside the feed (Games tab): counts in stats and auto-levelling. */
  lb?: true;
  /** A daily run: counts in stats, never in auto-levelling. */
  dy?: true;
  /** Played from a challenge link: counts in stats, never in auto-levelling. */
  ch?: true;
}

/** Giving up on a run sooner than this says "not now", not "too hard": it doesn't count as a loss. */
export const LEAVE_MIN_MS = 8000;

const gaveUp = (o: Outcome) => o === 'skipped' || o === 'left';

/** True when a result says something about the player's level in its game. */
export const countsForLevel = (r: Omit<Result, 'at'>): boolean => !r.dy && !r.ch && (!gaveUp(r.o) || r.ms >= LEAVE_MIN_MS);

/** What one level (seed) says about the player: a single result, however many times it was replayed. */
export interface FairResult {
  d: Difficulty;
  stars: Stars;
  at: number;
  seed?: number;
}

/**
 * One result per seed, oldest first. The first attempt decides, because replaying a level makes it
 * easier: a loss stays a loss, a ★ clear doesn't grow into ★★★. Two exceptions:
 * - a level lost first and cleared on a retry counts as a plain clear (★), so persisting never demotes;
 * - a run left and then finished counts as it finished.
 */
export function fairResults(runs: Result[]): FairResult[] {
  const out: FairResult[] = [];
  const seen = new Map<string, { fair: FairResult; left: boolean }>();
  for (const r of runs) {
    if (!countsForLevel(r)) continue;
    const key = r.seed == null ? undefined : `${r.d}:${r.seed}`;
    const before = key == null ? undefined : seen.get(key);
    if (!before) {
      const fair: FairResult = { d: r.d, stars: r.stars, at: r.at, ...(r.seed == null ? {} : { seed: r.seed }) };
      out.push(fair);
      if (key != null) seen.set(key, { fair, left: r.o === 'left' });
    } else if (before.left && !gaveUp(r.o)) {
      before.left = false;
      before.fair.stars = r.stars;
    } else if (before.fair.stars === 0 && r.o === 'cleared') before.fair.stars = 1;
  }
  return out;
}

/**
 * The level after `results` (one per seed, all played at `level` since it last changed): up after two
 * ★★★ clears in a row or three clears with ★★ or more, down after two losses in a row. A level the
 * player was already eased off from (`eased`) takes three ★★★ or five ★★ to get back to: without that,
 * a player between two levels bounces every few plays.
 */
export function nextLevel(level: Difficulty, results: Pick<FairResult, 'stars'>[], eased = 0): Difficulty {
  const last = (n: number, ok: (s: Stars) => boolean) => results.length >= n && results.slice(-n).every((r) => ok(r.stars));
  const [three, two] = eased && level + 1 >= eased ? [3, 5] : [2, 3];
  if (level < 5 && (last(three, (s) => s === 3) || last(two, (s) => s >= 2))) return (level + 1) as Difficulty;
  if (level > 1 && last(2, (s) => s === 0)) return (level - 1) as Difficulty;
  return level;
}

// ---------- carrying skill over between games ----------

/** One result as evidence of the player's level, in any game. */
export interface Evidence extends FairResult {
  id: string;
}

/** How many of the latest results the estimate looks at, over every game and within a category. */
const OVERALL = 12;
const IN_CATEGORY = 6;
/** Weight of the starting level against the overall results, and of the overall estimate against the category's. */
const START_WEIGHT = 3;
const OVERALL_WEIGHT = 4;
/** Above the starting level the estimate only rounds up from here: starting too low costs less than too high. */
const ROUND_UP_FROM = 0.75;

/** The level a result points to: ★★★ says a bit over a level above, a loss a level and a half below. */
const pointsTo = (e: Pick<FairResult, 'd' | 'stars'>) => e.d + [-1.5, -0.25, 0.5, 1.25][e.stars];

/**
 * Where a game without results of its own should start: the player's latest results overall, then those
 * of the same category, on top of the starting level they chose.
 */
export function estimateLevel(start: Difficulty, evidence: Evidence[], sameCategory: (id: string) => boolean): Difficulty {
  const blend = (prior: number, weight: number, list: Evidence[]) =>
    (prior * weight + list.reduce((a, e) => a + pointsTo(e), 0)) / (weight + list.length);
  const overall = blend(start, START_WEIGHT, evidence.slice(-OVERALL));
  const near = evidence.filter((e) => sameCategory(e.id)).slice(-IN_CATEGORY);
  const skill = blend(overall, OVERALL_WEIGHT, near);
  // One loss isn't enough to go below the level the player chose; two are.
  const level = Math.floor(skill + 1 - (skill < start ? 0.5 : ROUND_UP_FROM));
  return LEVELS[Math.max(1, Math.min(5, level)) - 1];
}

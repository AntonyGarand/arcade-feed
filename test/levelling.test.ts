import { beforeEach, describe, expect, it } from 'vitest';
import { estimateLevel, fairResults, LEAVE_MIN_MS, nextLevel, type Evidence, type Outcome, type Result } from '../src/core/levelling';
import { getProfile, prefs, record, resetProfile, retireGames, setCategories, setLevel, setWeight, stats, update } from '../src/core/store';
import { affinity } from '../src/core/taste';
import { Rng } from '../src/core/rng';
import type { Difficulty, Stars } from '../src/core/types';

let seed = 0;
/** Play one level of `id` at its current level: a new seed each time unless one is given. */
const run = (id: string, stars: Stars, opts: Partial<Result> = {}) =>
  record(id, { d: prefs(id).level, o: stars ? 'cleared' : 'lost', score: 100, stars, ms: 30_000, seed: ++seed, ...opts });

beforeEach(() => {
  resetProfile();
  setCategories([
    { id: 'a1', category: 'a' },
    { id: 'a2', category: 'a' },
    { id: 'b1', category: 'b' },
    { id: 'b2', category: 'b' },
  ]);
});

describe('starting level', () => {
  it('applies at once to every game without results, looked at before or not', () => {
    prefs('a1');
    stats('a1');
    setWeight('a2', 1);
    update({ startLevel: 3 });
    expect([prefs('a1').level, prefs('a2').level, prefs('b1').level]).toEqual([3, 3, 3]);
  });

  it('leaves played games and fixed levels alone', () => {
    run('a1', 1);
    setLevel('a2', 2);
    update({ startLevel: 4 });
    expect([prefs('a1').level, prefs('a2').level, prefs('b1').level]).toEqual([1, 2, 4]);
  });

  it('stores nothing for games that were only looked at', () => {
    prefs('a1');
    stats('a1');
    expect(getProfile().types).toEqual({});
    expect(getProfile().stats).toEqual({});
  });

  it('wins over what earlier results suggested', () => {
    for (let i = 0; i < 12; i++) run('a1', 3);
    expect(prefs('b1').level).toBeGreaterThan(2);
    update({ startLevel: 1 });
    expect(prefs('b1').level).toBe(1);
  });
});

describe('skill carried over between games', () => {
  const ev = (id: string, d: Difficulty, stars: Stars): Evidence => ({ id, d, stars, at: 0 });
  const no = () => false;

  it('needs more than a run or two', () => {
    expect(estimateLevel(1, [ev('a', 1, 3), ev('b', 1, 3)], no)).toBe(1);
    expect(
      estimateLevel(
        1,
        Array.from({ length: 8 }, () => ev('a', 1, 3)),
        no,
      ),
    ).toBe(2);
  });

  it('comes down fast when the starting level is too hard, but not on one loss', () => {
    expect(estimateLevel(3, [ev('a', 3, 0)], no)).toBe(3);
    expect(estimateLevel(3, [ev('a', 3, 0), ev('b', 3, 0)], no)).toBe(2);
    expect(estimateLevel(3, [ev('a', 3, 0), ev('b', 3, 0), ev('c', 3, 0), ev('d', 3, 0)], no)).toBe(2);
  });

  it('leans on the same category', () => {
    const mixed = [...Array.from({ length: 6 }, () => ev('a1', 3, 3)), ...Array.from({ length: 6 }, () => ev('b1', 1, 0))];
    const level = (cat: string) => estimateLevel(1, mixed, (id) => id.startsWith(cat));
    expect(level('a')).toBeGreaterThan(level('b'));
  });

  it('never moves a game that has results of its own', () => {
    run('b1', 1);
    for (let i = 0; i < 12; i++) run('a1', 3);
    expect(prefs('b1').level).toBe(1);
    expect(prefs('b2').level).toBeGreaterThan(1);
  });

  it('keeps the level a feed card was dealt at when the estimate moved meanwhile', () => {
    for (let i = 0; i < 12; i++) run('a1', 3);
    record('b1', { d: 1, o: 'cleared', score: 1, stars: 1, ms: 9000, seed: ++seed });
    expect(prefs('b1').level).toBe(1);
  });

  it('is built from the recent results of a profile from before it existed', async () => {
    const recent = Array.from({ length: 10 }, (_, i) => ({ d: 3, o: 'cleared', score: 1, stars: 3, ms: 1, at: i }));
    const played = { played: 10, cleared: 10, lost: 0, skipped: 0, time: 0, best: {}, stars: {}, recent };
    const looked = { level: 1, manual: false, weight: 2, since: 0 };
    const { importProfile } = await import('../src/core/store');
    importProfile(
      JSON.stringify({ v: 1, startLevel: 1, types: { a1: { ...looked, level: 3 }, b1: looked }, stats: { a1: played }, days: {} }),
    );
    expect(prefs('a1').level).toBe(3);
    expect(prefs('b1').level).toBeGreaterThan(1);
  });

  // A player whose real level is `t`, with the odds the thresholds were tuned with.
  const sig = (x: number) => 1 / (1 + Math.exp(-x));
  const play = (rng: Rng, t: number, d: number): Stars => {
    if (rng.next() > sig(1.3 * (t - d) + 1.1)) return 0;
    const u = rng.next();
    return u < sig(1.3 * (t - d) - 0.7) ? 3 : u < sig(1.3 * (t - d) + 0.6) ? 2 : 1;
  };

  it('places new games near the level of strong players, and never pushes weak ones up', () => {
    const start = (t: number) => {
      const rng = new Rng(5);
      const levels: number[] = [];
      for (let n = 0; n < 40; n++) {
        resetProfile();
        // Thirty cards, each of a new game.
        for (let i = 0; i < 30; i++) run(`g${i}`, play(rng, t, prefs(`g${i}`).level));
        levels.push(prefs('next').level);
      }
      return levels.reduce((a, b) => a + b, 0) / levels.length;
    };
    expect(start(4)).toBeGreaterThan(2.4);
    expect(start(1)).toBeLessThan(1.1);
    expect(start(0)).toBe(1);
  });
});

describe('fair results', () => {
  const res = (o: Outcome, stars: Stars, s: number, ms = 30_000): Result => ({ d: 1, o, stars, score: 0, ms, at: 0, seed: s });
  const stars = (...r: Result[]) => fairResults(r).map((x) => x.stars);

  it('takes the first attempt at each level', () => {
    expect(stars(res('cleared', 1, 1), res('cleared', 3, 1), res('cleared', 3, 1))).toEqual([1]);
    expect(stars(res('lost', 0, 1), res('lost', 0, 1), res('cleared', 3, 2))).toEqual([0, 3]);
  });

  it('counts a level cleared on a retry as a plain clear', () => {
    expect(stars(res('lost', 0, 1), res('cleared', 3, 1))).toEqual([1]);
  });

  it('counts leaving a started run as a loss, but not a quick flick', () => {
    expect(stars(res('left', 0, 1, LEAVE_MIN_MS))).toEqual([0]);
    expect(stars(res('left', 0, 1, LEAVE_MIN_MS - 1), res('skipped', 0, 2, 100))).toEqual([]);
  });

  it('lets a run that was left and then finished count as it finished', () => {
    expect(stars(res('left', 0, 1), res('cleared', 3, 1))).toEqual([3]);
  });

  it('asks for more to get back to a level the game was eased off from', () => {
    const r = (...s: Stars[]) => s.map((x) => ({ stars: x }));
    expect(nextLevel(2, r(3, 3))).toBe(3);
    expect(nextLevel(2, r(3, 3), 3)).toBe(2);
    expect(nextLevel(2, r(3, 3, 3), 3)).toBe(3);
    expect(nextLevel(2, r(2, 2, 2, 2, 2), 3)).toBe(3);
    expect(nextLevel(2, r(3, 3), 5)).toBe(3);
  });
});

describe('levels through the store', () => {
  it('ignores replays: "Again" neither demotes nor promotes twice', () => {
    update({ startLevel: 3 });
    run('a1', 0, { seed: 900 });
    expect(run('a1', 0, { seed: 900 }).levelChange).toBeUndefined();
    expect(run('b1', 3, { seed: 901 }).levelChange).toBeUndefined();
    expect(run('b1', 3, { seed: 901 }).levelChange).toBeUndefined();
    expect(run('b1', 3).levelChange).toEqual({ from: 3, to: 4 });
  });

  it('eases off after two runs left halfway, without counting them as played', () => {
    update({ startLevel: 3 });
    run('a1', 0, { o: 'left' });
    expect(run('a1', 0, { o: 'left' }).levelChange).toEqual({ from: 3, to: 2 });
    expect(stats('a1').played).toBe(0);
  });

  it('takes the level back when a run left behind the ease-off is cleared after all', () => {
    update({ startLevel: 3 });
    run('a1', 0, { o: 'left', seed: 910 });
    run('a1', 0, { o: 'left', seed: 911 });
    expect(prefs('a1').level).toBe(2);
    expect(run('a1', 1, { d: 3, seed: 912 }).levelChange).toBeUndefined(); // another level's run says nothing
    expect(run('a1', 3, { d: 3, seed: 911 }).levelChange).toEqual({ from: 2, to: 3 });
    expect(run('a1', 3, { d: 3, seed: 911 }).levelChange).toBeUndefined();
    expect(prefs('a1').level).toBe(3);
  });

  it('brings old Copycat bests down to what the game can still pay', () => {
    getProfile().stats['echo'] = { ...stats('a1'), best: { 1: 1030, 2: 900 } };
    retireGames([]);
    expect(stats('echo').best).toEqual({ 1: 850, 2: 900 });
  });

  it('never levels from daily, challenge or other-level runs', () => {
    update({ startLevel: 3 });
    run('a1', 1);
    for (const flag of [{ dy: true as const }, { ch: true as const }, { d: 5 as const, lb: true as const }])
      for (let i = 0; i < 3; i++) expect(run('a1', 0, flag).levelChange).toBeUndefined();
    expect(prefs('a1').level).toBe(3);
    // Losing on Master out of curiosity says nothing about the other games either.
    expect(prefs('b1').level).toBe(3);
  });
});

describe('taste', () => {
  const at = Date.now();
  const r = (o: Outcome, more: Partial<Result> = {}): Result => ({ d: 1, o, score: 0, stars: 0, ms: 9000, at, ...more });
  const many = (n: number, o: Outcome, more?: Partial<Result>) => Array.from({ length: n }, () => r(o, more));

  it('deals mildly fewer cards of games that keep being left, never more of any', () => {
    expect(affinity(undefined)).toBe(1);
    expect(affinity(many(1, 'left'))).toBeGreaterThan(0.85);
    expect(affinity(many(20, 'left'))).toBeCloseTo(0.58, 1);
    expect(affinity([...many(4, 'left'), ...many(4, 'lost')])).toBe(1);
    expect(affinity(many(20, 'cleared'))).toBe(1);
  });

  it('ignores daily runs and old results', () => {
    expect(affinity(many(20, 'left', { dy: true }))).toBe(1);
    expect(affinity(many(20, 'left', { at: at - 90 * 86_400_000 }))).toBe(1);
  });
});

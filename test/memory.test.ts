import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { memory } from '../src/games/memory';
import { _setLocaleForTests } from '../src/core/i18n';
import { kindsAt } from '../src/core/variety';
import {
  createLevel,
  GOLD_POINTS,
  GOLD_S,
  grant,
  KINDS,
  LIVES,
  LOOK,
  MOVE_S,
  press,
  roundsFor,
  runSeconds,
  SHOW_MORE,
  showFor,
  sideFor,
  step,
  tileCount,
  tilesIn,
  slide,
  moveTile,
  STREAK_TIERS,
  twistsFor,
  TWIST_MIN,
  shapesAt,
  fits,
  createOnShape,
  goals,
  threeTap,
  type TwistId,
  type Move,
  TIME_BONUS,
  TILE_POINTS,
  type KindId,
  type PressResult,
  type State,
} from '../src/games/memory/rules';
import { mountGame } from './support/mount';
import { SHAPES } from '../src/games/memory/pack';
import { variantOf } from '../src/games/memory/names';

const DT = 1 / 60;

/**
 * Run frames until the tiles go dark and the board settles (or the run ends); returns where the lit
 * tiles are then (a sliding grid has moved them on since they lit up).
 */
function watch(s: State, frame: (dt: number) => void = (dt) => step(s, dt)): number[] {
  for (let i = 0; i < 6000 && s.phase !== 'input' && s.phase !== 'done'; i++) frame(DT);
  return s.lit.flatMap((on, k) => (on ? [k] : []));
}

/** A sharp player taps a little faster than the three-star pace. */
const sharp = (d: Difficulty) => threeTap(d) - 0.04;

/** Wait `t` seconds of game time. */
const wait = (s: State, t: number) => {
  for (let x = 0; x < t - 1e-9; x += DT) step(s, DT);
};

/** Tap back what was seen, one tile every `tap` seconds; `slips` wrong tiles first in round 1. */
function autopilot(d: Difficulty, seed: number, tap: number, slips = 0, kind?: KindId, twist?: TwistId | null, level?: State) {
  const s = level ?? createLevel(d, new Rng(seed), kind, twist);
  const powers: string[] = [];
  let out: PressResult = '';
  while (out !== 'win' && out !== 'lose') {
    watch(s);
    if (s.phase === 'done') return { s, out: s.lives > 0 ? 'win' : 'lose', powers };
    const seen = [...s.order];
    if (s.round === 1)
      for (let k = 0, i = 0; k < slips; i++)
        if (!s.lit[i] && !s.hole[i]) {
          press(s, i);
          k++;
        }
    for (const k of seen) {
      wait(s, tap);
      out = press(s, k);
      if (s.unlocked) powers.push(s.unlocked);
    }
  }
  return { s, out, powers };
}

/** Sees at most `recall` tiles of a round at a glance, taps those back at an easy pace, then lets the clock run out. */
function human(d: Difficulty, seed: number, recall: number): boolean {
  const s = createLevel(d, new Rng(seed));
  while (s.phase !== 'done') {
    watch(s);
    for (const k of s.order.slice(0, recall)) {
      wait(s, 0.5);
      if (s.phase === 'input') press(s, k);
    }
    while (s.phase === 'input') step(s, DT);
  }
  return s.lives > 0;
}

describe('memory rules', () => {
  it('deals the same patterns from the same seed, and others from another', () => {
    expect(createLevel(3, new Rng(7)).patterns).toEqual(createLevel(3, new Rng(7)).patterns);
    expect(createLevel(3, new Rng(7)).patterns).not.toEqual(createLevel(3, new Rng(8)).patterns);
  });

  it('lights one tile more each round, all distinct and on the grid', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 10; seed++) {
        const s = createLevel(d, new Rng(seed));
        expect(s.patterns.length).toBe(roundsFor(d));
        s.patterns.forEach((p, r) => {
          expect(p.length).toBe(tilesIn(d, r + 1));
          expect(new Set(p).size).toBe(p.length);
          expect(p.every((i) => i >= 0 && i < s.side * s.side && !s.hole[i])).toBe(true);
        });
      }
  });

  it('stays within reach of a strong human memory: the recall each level asks for grows one tile at a time', () => {
    const needs = LEVELS.map((d) => {
      let recall = 3;
      while (![1, 2, 3, 4].every((seed) => human(d, seed * 7919, recall))) recall++;
      return recall;
    });
    expect(needs).toEqual([4, 6, 7, 8, 9]);
  });

  it('gets harder: bigger grid, more rounds and tiles, a shorter look', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(sideFor(d)).toBeGreaterThanOrEqual(sideFor(lo));
      expect(tileCount(d)).toBeGreaterThan(tileCount(lo));
      expect(showFor(d)).toBeLessThanOrEqual(showFor(lo));
      expect(memory.stars(d)[1]).toBeGreaterThan(memory.stars(lo)[1]);
    }
    for (const d of LEVELS) {
      expect(showFor(d)).toBeGreaterThanOrEqual(1);
      expect(runSeconds(d)).toBeGreaterThan(15);
      expect(runSeconds(d)).toBeLessThan(90);
    }
  });

  it('shows the tiles on the clock, and only takes taps once they go dark', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    expect(s.phase).toBe('intro');
    const lit = s.patterns[0][0];
    expect(press(s, lit)).toBe('');
    wait(s, 0.8);
    expect(s.phase).toBe('show');
    expect(press(s, lit)).toBe('');
    wait(s, showFor(2));
    expect(s.phase).toBe('input');
    expect(press(s, lit)).toBe('hit');
    expect(press(s, lit)).toBe('');
  });

  it('is cleared by a perfect, quick memory at every level with three stars', () => {
    for (const d of LEVELS) {
      const [, three] = memory.stars(d);
      for (let seed = 1; seed <= 4; seed++) {
        const r = autopilot(d, seed, sharp(d));
        expect(r.out, `${d}/${seed}`).toBe('win');
        expect(r.s.score, `${d}/${seed}`).toBeGreaterThanOrEqual(three);
      }
    }
  });

  it('gives two stars for a quick run with a slip, one for a slow one', () => {
    for (const d of LEVELS) {
      const [two, three] = memory.stars(d);
      const slip = autopilot(d, 2, 0.5, 1);
      expect(slip.out).toBe('win');
      // The slip costs a heart (a long streak afterwards may win it back).
      expect(slip.s.lives).toBeGreaterThanOrEqual(LIVES - 1);
      expect(slip.s.cleared.length).toBe(roundsFor(d));
      expect(slip.s.score, `level ${d}`).toBeGreaterThanOrEqual(two);
      expect(slip.s.score, `level ${d}`).toBeLessThan(three);
      // Slow (some rounds run out at the top levels) with a slip: one star at best.
      const slow = autopilot(d, 2, 1.2, 1);
      expect(slow.s.score, `level ${d}`).toBeLessThan(two);
    }
  });

  it('costs a heart for each wrong tile, and the run ends with the last one', () => {
    const s = createLevel(1, new Rng(4));
    watch(s);
    const wrong = [...s.lit.keys()].filter((i) => !s.lit[i] && !s.hole[i]);
    expect(press(s, wrong[0])).toBe('slip');
    expect(press(s, wrong[0])).toBe(''); // already marked
    expect(press(s, wrong[1])).toBe('slip');
    expect(press(s, wrong[2])).toBe('lose');
    expect(s.lives).toBe(0);
    expect(s.phase).toBe('done');
  });

  it('costs a heart when the clock runs out, shows the missed tiles and moves on', () => {
    const s = createLevel(1, new Rng(5), 'classic');
    watch(s);
    press(s, s.patterns[0][0]);
    let late = '';
    for (let i = 0; i < 2000 && !late; i++) late = step(s, DT).late;
    expect(late).toBe('late');
    expect(s.phase).toBe('late');
    expect(s.lives).toBe(LIVES - 1);
    expect(s.left).toBe(tilesIn(1, 1) - 1);
    watch(s);
    expect(s.round).toBe(2);
    expect(s.cleared).toEqual([false]);
    // Running out twice more ends the run.
    for (let i = 0; i < 2000 && late !== 'lose'; i++) late = step(s, DT).late || late;
    expect(late).toBe('lose');
    expect(s.round).toBe(3);
  });

  it('clears the level when the last round runs out with a heart to spare', () => {
    const s = createLevel(1, new Rng(6));
    for (let r = 1; r < s.rounds; r++) for (const k of watch(s)) press(s, k);
    watch(s);
    expect(s.round).toBe(s.rounds);
    let late = '';
    for (let i = 0; i < 2000 && !late; i++) late = step(s, DT).late;
    expect(late).toBe('win');
    expect(s.phase).toBe('done');
  });
});

describe('memory kinds', () => {
  it('deals the same kind from the same seed, and several kinds across seeds', () => {
    expect(createLevel(4, new Rng(3)).kind).toBe(createLevel(4, new Rng(3)).kind);
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBeGreaterThanOrEqual(5);
    for (let seed = 0; seed < 30; seed++) expect(createLevel(1, new Rng(seed)).kind).toMatch(/classic|shapes|quick/);
  });

  it('every kind allowed at a level is won by a sharp memory, with three stars', () => {
    for (const d of [2, 3, 4, 5] as const) {
      const [, three] = memory.stars(d);
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [1, 2, 3]) {
          const r = autopilot(d, seed, sharp(d), 0, id, null);
          expect(r.out, `${id} ${d}/${seed}`).toBe('win');
          expect(r.s.kind).toBe(id);
          expect(r.s.score, `${id} ${d}/${seed}`).toBeGreaterThanOrEqual(three);
          // ...and a slow one doesn't get them.
          expect(autopilot(d, seed, 1.2, 1, id, null).s.score, `${id} ${d}/${seed} slow`).toBeLessThan(three);
        }
    }
  });

  it('shaped grids cut their corners; nothing lights up in a hole and a hole takes no tap', () => {
    let generated = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = createLevel(3, new Rng(seed), 'shapes');
      expect(s.patterns.flat().some((i) => s.hole[i])).toBe(false);
      if (s.shape) continue;
      generated++;
      expect(s.side).toBe(sideFor(3) + 1);
      expect(s.hole[0]).toBe(true);
      expect(s.hole[s.side * s.side - 1]).toBe(true);
      // Punched holes come in mirror pairs.
      for (let i = 0; i < s.side * s.side; i++) expect(s.hole[i]).toBe(s.hole[moveTile(s.side, i, { type: 'flip', dir: 0 })]);
      watch(s);
      expect(press(s, 0)).toBe('');
      expect(s.lives).toBe(LIVES);
    }
    expect(generated).toBeGreaterThan(0);
  });

  it('a sliding grid moves the lit tiles one step over before the clock runs', () => {
    const s = createLevel(3, new Rng(5), 'shift');
    const lit = s.patterns[0];
    for (let i = 0; i < 600 && s.phase !== 'move'; i++) step(s, DT);
    expect(s.phase).toBe('move');
    expect(press(s, lit[0])).toBe('');
    wait(s, MOVE_S + DT);
    expect(s.phase).toBe('input');
    const moved = lit.map((i) => moveTile(s.side, i, s.moves[0]!)).sort((a, b) => a - b);
    expect(s.lit.flatMap((on, i) => (on ? [i] : []))).toEqual(moved);
    expect(slide(4, 3, 1)).toBe(0); // wraps around
    expect(slide(4, 1, 0)).toBe(13);
  });

  it('decoys flash too but are not to be tapped; flicker rounds show longer', () => {
    const s = createLevel(3, new Rng(5), 'decoys');
    expect(s.decoys.every((dc) => dc.length >= 1)).toBe(true);
    for (const [r, p] of s.patterns.entries()) for (const i of s.decoys[r]) expect(p).not.toContain(i);
    watch(s);
    expect(press(s, s.decoys[0][0])).toBe('slip');
    const f = createLevel(5, new Rng(5), 'flicker');
    expect(f.show).toBeGreaterThan(showFor(5));
  });

  it('golden tiles (one a round from the second) pay points and seconds; quick looks are short', () => {
    const s = createLevel(2, new Rng(6), 'classic');
    expect(s.golds.map((g) => g.length)).toEqual([0, 1, 1, 1, 1]);
    for (const [r, g] of s.golds.entries()) for (const i of g) expect(s.patterns[r]).toContain(i);
    for (const k of watch(s)) press(s, k);
    watch(s);
    const limit = s.limit;
    const score = s.score;
    expect(press(s, s.golds[1][0])).toBe('hit');
    expect(s.score).toBe(score + TILE_POINTS + GOLD_POINTS);
    expect(s.limit).toBe(limit + GOLD_S);
    expect(createLevel(2, new Rng(6), 'quick').show).toBeLessThan(showFor(2) * 0.8);
  });

  it('a long streak adds time, then a longer look, then a heart back', () => {
    const r = autopilot(5, 3, 0.4, 0, 'classic', null);
    expect(r.powers).toEqual(['time', 'look', 'heart', 'double']);
    expect(STREAK_TIERS[2]).toBeLessThanOrEqual(tileCount(3));

    const s = createLevel(2, new Rng(1), 'classic');
    watch(s);
    const limit = s.limit;
    grant(s, 'time');
    expect(s.limit).toBe(limit + TIME_BONUS);
    grant(s, 'look');
    for (const k of watch(s)) press(s, k);
    watch(s);
    expect(s.round).toBe(2);
    expect(s.show).toBeCloseTo((showFor(2) + SHOW_MORE * (s.round - 1)) * LOOK);
    s.lives = 1;
    grant(s, 'heart');
    expect(s.lives).toBe(2);
  });
});

describe('memory twists, moves, trails and shapes', () => {
  it('stacks a fitting twist on every kind at the top levels, none below, the same per seed', () => {
    for (let seed = 0; seed < 40; seed++) {
      expect(createLevel(3, new Rng(seed)).twist).toBeNull();
      for (const d of [4, 5] as const) {
        const s = createLevel(d, new Rng(seed));
        expect(s.twist).not.toBeNull();
        expect(twistsFor(s.kind)).toContain(s.twist);
        expect(createLevel(d, new Rng(seed)).patterns).toEqual(s.patterns);
        expect(createLevel(d, new Rng(seed)).moves).toEqual(s.moves);
      }
    }
    expect(TWIST_MIN).toBe(4);
  });

  it('every kind with every twist is won by a sharp memory at Master', () => {
    const [, three] = memory.stars(5);
    for (const { id } of kindsAt(5, KINDS))
      for (const twist of twistsFor(id))
        for (const seed of [1, 2]) {
          const r = autopilot(5, seed, sharp(5), 0, id, twist);
          expect(r.out, `${id}+${twist} ${seed}`).toBe('win');
          expect(r.s.score, `${id}+${twist} ${seed}`).toBeGreaterThanOrEqual(three);
        }
  });

  it('moving twists only go on still square grids, and each kind moves the way it says', () => {
    expect(twistsFor('shapes')).toEqual(['quick', 'decoys']);
    expect(twistsFor('spin')).toEqual(['quick', 'decoys']);
    expect(twistsFor('classic')).toContain('flip');
    expect(twistsFor('quick')).not.toContain('quick');
    const types = (s: State) => new Set(s.moves.map((m) => m?.type ?? null));
    expect(types(createLevel(4, new Rng(1), 'spin', null))).toEqual(new Set(['turn']));
    expect(types(createLevel(4, new Rng(1), 'mirror', null))).toEqual(new Set(['flip']));
    expect(types(createLevel(4, new Rng(1), 'shift', null))).toEqual(new Set(['slide']));
    expect(types(createLevel(4, new Rng(1), 'classic', 'slide'))).toEqual(new Set(['slide']));
    expect(types(createLevel(4, new Rng(1), 'trail', 'flip'))).toEqual(new Set(['flip']));
    expect(types(createLevel(4, new Rng(1), 'classic', 'quick'))).toEqual(new Set([null]));
    expect(createLevel(4, new Rng(1), 'classic', 'decoys').decoys.every((d) => d.length >= 1)).toBe(true);
  });

  it('turns and flips move every tile to a distinct tile, and undo themselves', () => {
    for (const side of [4, 5, 6])
      for (const m of [
        { type: 'turn', dir: 1 },
        { type: 'turn', dir: -1 },
        { type: 'flip', dir: 0 },
        { type: 'flip', dir: 1 },
      ] as const) {
        const to = [...Array(side * side).keys()].map((i) => moveTile(side, i, m));
        expect(new Set(to).size).toBe(side * side);
        const back: Move = m.type === 'turn' ? { type: 'turn', dir: m.dir === 1 ? -1 : 1 } : m;
        for (let i = 0; i < side * side; i++) expect(moveTile(side, moveTile(side, i, m), back)).toBe(i);
      }
    // A clockwise turn takes the top-left corner to the top-right one; a left-right flip too.
    expect(moveTile(4, 0, { type: 'turn', dir: 1 })).toBe(3);
    expect(moveTile(4, 0, { type: 'turn', dir: -1 })).toBe(12);
    expect(moveTile(4, 0, { type: 'flip', dir: 0 })).toBe(3);
    expect(moveTile(4, 0, { type: 'flip', dir: 1 })).toBe(12);
  });

  it('a spinning grid turns the lit tiles a quarter before the clock runs', () => {
    const s = createLevel(4, new Rng(5), 'spin', null);
    const lit = s.patterns[0];
    watch(s);
    const moved = lit.map((i) => moveTile(s.side, i, s.moves[0]!)).sort((a, b) => a - b);
    expect(s.lit.flatMap((on, i) => (on ? [i] : []))).toEqual(moved);
  });

  it('a trail is a path of side-by-side tiles, tapped back in order', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = createLevel(5, new Rng(seed), 'trail', null);
      s.flicks.forEach((path, r) => {
        expect(path.length).toBe(tilesIn(5, r + 1));
        expect(new Set(path).size).toBe(path.length);
        for (let k = 1; k < path.length; k++) {
          const [a, b] = [path[k - 1], path[k]];
          const dist = Math.abs((a % s.side) - (b % s.side)) + Math.abs(Math.floor(a / s.side) - Math.floor(b / s.side));
          expect(dist).toBe(1);
        }
      });
    }
    const s = createLevel(3, new Rng(2), 'trail', null);
    watch(s);
    const [first, second] = s.order;
    expect(press(s, second)).toBe('slip');
    expect(s.found[second]).toBe(false);
    expect(s.lives).toBe(LIVES - 1);
    expect(press(s, first)).toBe('hit');
    expect(press(s, second)).toBe('hit');
  });

  it('has a dozen hand-made shapes, each fitting every level it is tagged for', () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(SHAPES.map((p) => p.id)).size).toBe(SHAPES.length);
    for (const p of SHAPES) for (let d = p.min; d <= p.max; d++) expect(fits(p, d), `${p.id} ${d}`).toBe(true);
    for (const d of LEVELS) expect(shapesAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
  });

  it('every hand-made shape is won by a sharp memory at each of its levels, with three stars', () => {
    for (const p of SHAPES)
      for (let d = p.min; d <= p.max; d++) {
        const lv = d;
        const s = createOnShape(lv, new Rng(d * 7), p);
        expect(s.patterns.flat().some((i) => s.hole[i])).toBe(false);
        const r = autopilot(lv, 0, sharp(lv), 0, undefined, undefined, s);
        expect(r.out, `${p.id} ${d}`).toBe('win');
        expect(r.s.score, `${p.id} ${d}`).toBeGreaterThanOrEqual(goals(lv)[1]);
      }
  });

  it('deals the hand-made shapes alongside generated ones', () => {
    const seen = new Set<string | null>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(5, new Rng(seed), 'shapes').shape);
    expect(seen.has(null)).toBe(true);
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });
});

describe('memory game', () => {
  it('names its kind on the start gate, in both languages', () => {
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      for (let seed = 0; seed < 30; seed++) {
        const m = mountGame(memory, 4, seed);
        const s = createLevel(4, new Rng(seed));
        expect(m.variant?.id).toBe(`${s.kind}+${s.twist}`);
        expect(m.variant!.name.length).toBeLessThanOrEqual(18);
        expect(m.variant!.blurb!.length, m.variant!.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
      for (const { id } of KINDS)
        for (const twist of [null, ...twistsFor(id)]) {
          const v = variantOf(id, twist);
          expect(v.name.length, v.name).toBeLessThanOrEqual(18);
          expect(v.blurb!.length, v.blurb).toBeLessThanOrEqual(60);
        }
    }
    _setLocaleForTests('en');
  });

  it('mounts at every level and reports score, hearts and rounds', () => {
    for (const d of LEVELS) {
      const m = mountGame(memory, d, 2);
      expect(m.lives).toEqual([LIVES, LIVES]);
      expect(m.status).toContain(`1/${roundsFor(d)}`);
      m.run(2);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('is won from the keyboard, moving the cursor to the tiles that lit up', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(memory, d, 6);
      const s = createLevel(d, new Rng(6)); // the same level, stepped alongside to see the lights
      const key = (k: string) => {
        expect(m.inst.onKey?.(new KeyboardEvent('keydown', { key: k }))).toBe(true);
        m.inst.onKey?.(new KeyboardEvent('keyup', { key: k }));
      };
      key('ArrowUp'); // shows the cursor in the middle
      let at = Math.floor(s.side / 2) * s.side + Math.floor(s.side / 2);
      while (!m.outcome) {
        watch(s, (dt) => {
          step(s, dt);
          m.inst.frame?.(dt);
        });
        for (const k of s.order) {
          for (; at % s.side < k % s.side; at++) key('ArrowRight');
          for (; at % s.side > k % s.side; at--) key('a');
          for (; Math.floor(at / s.side) < Math.floor(k / s.side); at += s.side) key('s');
          for (; Math.floor(at / s.side) > Math.floor(k / s.side); at -= s.side) key('ArrowUp');
          key(k % 2 ? ' ' : 'Enter');
          press(s, k);
        }
      }
      expect(m.outcome).toBe('win');
      expect(m.score).toBe(s.score);
      expect(m.inst.onKey?.(new KeyboardEvent('keydown', { key: 'x' }))).toBe(false);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('is lost by running out the clock', () => {
    const m = mountGame(memory, 3, 3);
    m.run(120);
    expect(m.outcome).toBe('lose');
    expect(m.lives).toEqual([0, LIVES]);
  });
});

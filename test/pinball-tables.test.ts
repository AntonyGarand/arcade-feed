import { afterEach, describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { byLevel, LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { describeTable } from '../src/games/pinball/names';
import { cellX, cellY, PACK, PACK_COLS, PACK_ROWS } from '../src/games/pinball/pack';
import { step } from '../src/games/pinball/rules';
import {
  ARC,
  BALL_R,
  COMBO_TIERS,
  COMBO_WINDOW,
  createLevel,
  fuseFor,
  KINDS,
  LANE_Y1,
  SAUCER_R,
  type State,
  TWISTS,
} from '../src/games/pinball/table';
import { at, DT, onBumper, table, wins } from './pinball-play';

afterEach(() => _setLocaleForTests('en'));

describe('pinball tables, kinds and twists', () => {
  it('places every bumper apart from the others (all along their sway), inside the field and below the lanes', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS).filter((k) => k.id !== 'pack'))
        for (let seed = 1; seed <= 12; seed++) {
          const s = createLevel(d, new Rng(seed), id);
          // The kicker post at the top left, then the dealt bumpers (a target gallery or a pin garden
          // deals one fewer, a ghost table one more).
          const more = id === 'gallery' || id === 'pins' ? -1 : id === 'ghost' ? 1 : 0;
          expect(s.bumpers.length, `${id} level ${d} seed ${seed}`).toBeGreaterThanOrEqual(byLevel(d, [4, 4, 5, 6, 6]) + more);
          audit(s, `${id} level ${d} seed ${seed}`);
          let slack = Infinity;
          for (const a of s.bumpers)
            for (const b of s.bumpers.filter((q) => q !== a)) {
              const dx = Math.max(0, Math.abs(a.x0 - b.x0) - a.amp - b.amp);
              slack = Math.min(slack, Math.hypot(dx, a.y - b.y) - a.r - b.r);
            }
          expect(slack, `${id} level ${d} seed ${seed}`).toBeGreaterThan(2 * BALL_R);
          for (const b of s.bumpers.slice(1)) {
            expect(b.y - b.r).toBeGreaterThan(LANE_Y1 + 2 * BALL_R);
            expect(b.x0 - b.amp - b.r).toBeGreaterThan(4 + 2 * BALL_R);
            expect(b.x0 + b.amp + b.r).toBeLessThan(232 - 2 * BALL_R);
          }
          // Stars sit clear of every bumper.
          for (const q of s.stars)
            for (const b of s.bumpers) expect(Math.hypot(Math.max(0, Math.abs(q.x - b.x0) - b.amp), q.y - b.y)).toBeGreaterThan(b.r);
        }
  });

  it('deals the same kind, layout and twist from the same seed, at every level', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 20; seed++) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect(table(a), `level ${d} seed ${seed}`).toEqual(table(b));
        expect(describeTable(a)).toEqual(describeTable(b));
      }
  });

  it('stacks a twist on every Expert and Master table, never below', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      for (const d of [1, 2, 3] as const) expect(createLevel(d, new Rng(seed)).twist).toBeNull();
      for (const d of [4, 5] as const) {
        const s = createLevel(d, new Rng(seed));
        expect(s.twist).not.toBeNull();
        seen.add(s.twist!);
      }
    }
    expect(seen.size).toBe(TWISTS.length);
  });

  it('applies each twist', () => {
    const k = (twist: (typeof TWISTS)[number] | null) => createLevel(5, new Rng(3), 'classic', { twist });
    const plain = k(null);
    expect(Math.abs(k('tilt').tilt)).toBeGreaterThan(0);
    expect(k('wind').wind).toBeGreaterThan(0);
    expect(k('fuse').clock).toBe(fuseFor(5));
    expect(plain.clock).toBe(Infinity);
    expect(k('heavy').gravity).toBeGreaterThan(plain.gravity);
    expect(k('stubby').flippers[0].len).toBeLessThan(plain.flippers[0].len);
    expect(k('nosave').saveS).toBe(0);
    // Wind and tilt push a ball sideways; the clock ends the run.
    for (const tw of ['wind', 'tilt'] as const) {
      const s = k(tw);
      s.t = 2; // the wind is blowing by now
      at(s, 118, 150);
      s.gravity = 0;
      for (let i = 0; i < 20; i++) step(s, DT);
      expect(Math.abs(s.vx), tw).toBeGreaterThan(5);
    }
    const f = k('fuse');
    at(f, 118, 150);
    f.clock = 0.01;
    const ev = step(f, DT);
    expect(ev.over && ev.timeUp).toBe(true);
    // No ball save: the combo milestone that would give one starts a frenzy.
    const n = k('nosave');
    n.combo = COMBO_TIERS[1] - 1;
    n.tier = 1;
    n.comboLeft = COMBO_WINDOW;
    expect(onBumper(n, 1).unlocked).toBe('frenzy');
  });

  it('can reach the goal with every twist', () => {
    for (const twist of TWISTS) expect(wins(5, [1, 2, 3, 4], 'classic', { twist }), twist).toBeGreaterThanOrEqual(1);
  });

  it('names every kind, layout and twist briefly, in both languages', () => {
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      const check = (s: State) => {
        const v = describeTable(s);
        expect(v.name.length, v.id).toBeLessThanOrEqual(18);
        expect(v.blurb.length, `${v.id} ${v.blurb}`).toBeLessThanOrEqual(60);
        expect(v.blurb.length, v.id).toBeGreaterThan(0);
      };
      for (const { id } of KINDS) check(createLevel(5, new Rng(1), id, { twist: null }));
      for (const l of PACK) check(createLevel(l.max, new Rng(1), 'pack', { layout: l.id, twist: null }));
      for (const twist of TWISTS) for (const seed of [1, 2]) check(createLevel(5, new Rng(seed), 'classic', { twist }));
    }
  });
});

describe('pinball hand-made tables', () => {
  it('has at least 12 layouts of the right size, with known cells and a level range', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((l) => l.id)).size).toBe(PACK.length);
    for (const l of PACK) {
      expect(l.rows.length, l.id).toBe(PACK_ROWS);
      for (const row of l.rows) {
        expect(row.length, `${l.id} ${row}`).toBe(PACK_COLS);
        expect(row, l.id).toMatch(/^[.O~GoXSV*=\-LR]+$/);
        expect(row.slice(1, -1), l.id).not.toMatch(/[LR]/);
      }
      expect(l.min, l.id).toBeLessThanOrEqual(l.max);
      // Something to score on, and at most one saucer and one black hole.
      expect(l.rows.join('').match(/[O~G]/g)?.length ?? 0, l.id).toBeGreaterThanOrEqual(2);
      expect((l.rows.join('').match(/S/g) ?? []).length, l.id).toBeLessThanOrEqual(1);
      expect((l.rows.join('').match(/V/g) ?? []).length, l.id).toBeLessThanOrEqual(1);
    }
    // Every level can deal a few of them.
    for (const d of LEVELS) expect(PACK.filter((l) => d >= l.min && d <= l.max).length, `level ${d}`).toBeGreaterThanOrEqual(4);
    expect(cellX(7)).toBe(118);
    expect(cellY(0) - 15).toBeGreaterThan(LANE_Y1 + 2 * BALL_R);
  });

  it('places every layout soundly at every level it can be dealt', () => {
    for (const l of PACK)
      for (let d = l.min; d <= l.max; d++)
        for (const seed of [1, 2]) {
          const s = createLevel(d, new Rng(seed), 'pack', { layout: l.id, twist: null });
          expect(s.layout?.id).toBe(l.id);
          audit(s, `${l.id} level ${d}`);
        }
  });

  it('deals the layouts from the seed, alongside the generated tables', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 300; seed++) {
      const s = createLevel(((seed % 5) + 1) as Difficulty, new Rng(seed));
      if (s.layout) seen.add(s.layout.id);
    }
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });

  it('can clear every layout at both ends of its level range', () => {
    for (const l of PACK)
      for (const d of new Set([l.min, l.max]))
        expect(wins(d, [1, 2, 3, 4], 'pack', { layout: l.id, twist: null }), `${l.id} level ${d}`).toBeGreaterThanOrEqual(d < 5 ? 2 : 1);
  });
});

/**
 * Every solid piece has room around it: bumpers (along their whole sway), pins, mines, target banks,
 * the walls, the arch and the top lanes. Two pins may sit close enough to make a fence (the ball
 * can't squeeze through) but never leave a gap the ball could wedge in.
 */
function audit(s: State, label: string) {
  const solids = [
    ...s.bumpers.map((b) => ({ x: b.x0, y: b.y, r: b.r, amp: b.amp, pin: false })),
    ...s.pins.map((p) => ({ ...p, amp: 0, pin: true })),
    ...s.mines.map((m) => ({ ...m, amp: 0, pin: false })),
  ];
  for (let i = 0; i < solids.length; i++) {
    const a = solids[i];
    for (const b of solids.slice(i + 1)) {
      const gap = Math.hypot(Math.max(0, Math.abs(a.x - b.x) - a.amp - b.amp), a.y - b.y) - a.r - b.r;
      const fence = a.pin && b.pin && gap < 8;
      expect(fence || gap > 2 * BALL_R, `${label}: ${a.x},${a.y} ${b.x},${b.y} gap ${gap}`).toBe(true);
    }
    if (i === 0) continue; // the kicker post sits in the arch's corner on purpose
    expect(a.x - a.amp - a.r, `${label}: ${a.x},${a.y} left wall`).toBeGreaterThan(4 + 2 * BALL_R);
    expect(a.x + a.amp + a.r, `${label}: ${a.x},${a.y} right wall`).toBeLessThan(232 - 2 * BALL_R);
    expect(a.y - a.r, `${label}: ${a.x},${a.y} lanes`).toBeGreaterThan(LANE_Y1 + 2 * BALL_R);
    // Under the arch (its centre's height and up), keep clear of it all along the sway.
    const arch = Math.min(...[a.x - a.amp, a.x + a.amp].map((x) => ARC.r - Math.hypot(x - ARC.x, Math.min(0, a.y - ARC.y)) - a.r));
    expect(arch, `${label}: ${a.x},${a.y} arch`).toBeGreaterThan(2 * BALL_R);
    for (const box of s.boxes) {
      // A target plate is 3 units thick around its line, and a sliding bank sweeps its whole box.
      const cx = Math.max(box[0], Math.min(box[2], a.x));
      const cy = Math.max(box[1], Math.min(box[3], a.y));
      expect(Math.hypot(Math.max(0, Math.abs(a.x - cx) - a.amp), a.y - cy) - a.r - 3, `${label}: ${a.x},${a.y} bank`).toBeGreaterThan(
        2 * BALL_R,
      );
    }
  }
  // Banks sit inside the field, below the arch's corners.
  for (const t of s.targets) {
    expect(Math.min(t.ay, t.by), label).toBeGreaterThanOrEqual(140);
    expect(Math.max(t.ay, t.by), label).toBeLessThanOrEqual(262);
  }
  // The saucer and the black hole stay clear of the bumpers.
  for (const c of [s.saucer, s.vortex].filter((q) => q !== null))
    for (const b of s.bumpers)
      expect(Math.hypot(Math.max(0, Math.abs(c.x - b.x0) - b.amp), c.y - b.y) - b.r, label).toBeGreaterThan(SAUCER_R + BALL_R);
}

import { afterEach, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { _setLocaleForTests } from '../src/core/i18n';
import { type Difficulty, LEVELS } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { snip } from '../src/games/snip';
import { createLevel, createPuzzle, puffsFor, ropesFor, specFor, spikesFor, starGoals, tolFor, twistsFor } from '../src/games/snip/level';
import { PACK } from '../src/games/snip/pack';
import {
  act,
  type Action,
  BUBBLE_R,
  catchR,
  CHAIN_TIERS,
  CRIT_Y,
  cut,
  DELIVER_PTS,
  FPS,
  KINDS,
  MAGNET_R,
  pop,
  puff,
  puffAt,
  puffX,
  PUFF_TAP,
  SPEED_PTS,
  SPRINKLE_PTS,
  STAR_PTS,
  type State,
  step,
  swipe,
} from '../src/games/snip/rules';
import { type Mounted, mountGame } from './support/mount';

const DT = 1 / FPS;

/** Play a plan frame by frame (wait = frames after the previous action); returns how the run ended. */
function replay(s: State, plan: Action[], seconds = 20, tiers: number[] = []): State['phase'] {
  let i = 0;
  let since = 0;
  for (let f = 0; f < seconds * FPS && s.phase === 'play'; f++) {
    while (i < plan.length && since >= plan[i].wait) {
      act(s, plan[i++]);
      since = 0;
    }
    const ev = step(s, DT);
    if (ev.tier) tiers.push(ev.tier);
    since++;
  }
  return s.phase;
}

/** The plan with action `j` moved `by` frames. */
const nudge = (plan: Action[], j: number, by: number) => plan.map((a, k) => (k === j ? { ...a, wait: Math.max(0, a.wait + by) } : a));
const allAtOnce = (s: State) => s.ropes.map((_, i) => ({ rope: i, wait: i ? 0 : 30 }));

const press = (m: Mounted, key: string) => m.inst.onKey?.(new KeyboardEvent('keydown', { key }));

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.inst.destroy?.();
  mounted?.root.remove();
  mounted = null;
});

describe('snip rules', () => {
  it('deals the same level from the same seed', () => {
    for (const d of LEVELS)
      for (const seed of [42, 7]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect(a.ropes.map((r) => [r.ax, r.ay, r.len, r.rail])).toEqual(b.ropes.map((r) => [r.ax, r.ay, r.len, r.rail]));
        expect([a.kind, a.twist, a.puzzle]).toEqual([b.kind, b.twist, b.puzzle]);
        expect([a.critter, a.stars, a.spikes, a.plan, a.sprinkles, a.saws, a.zaps, a.wind, a.pace, a.puff, a.mouth]).toEqual([
          b.critter,
          b.stars,
          b.spikes,
          b.plan,
          b.sprinkles,
          b.saws,
          b.zaps,
          b.wind,
          b.pace,
          b.puff,
          b.mouth,
        ]);
      }
    expect(createLevel(4, new Rng(43)).plan).not.toEqual(createLevel(4, new Rng(42)).plan);
  });

  it('gets steeper: more ropes and spikes, less slack, higher goals', () => {
    for (const d of [1, 2, 3, 4] as const) {
      const n = (d + 1) as Difficulty;
      expect(ropesFor(n)).toBeGreaterThanOrEqual(ropesFor(d));
      expect(spikesFor(n)).toBeGreaterThanOrEqual(spikesFor(d));
      expect(tolFor(n)).toBeLessThan(tolFor(d));
      expect(puffsFor(n)).toBeLessThanOrEqual(puffsFor(d));
      expect(starGoals(n)[1]).toBeGreaterThan(starGoals(d)[1]);
      expect(snip.stars(d)).toEqual(starGoals(d));
    }
  });

  it('deals each kind its own pieces, plus the twist on top at Expert and Master', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const s = createLevel(d, new Rng(4), id);
        const at = `${id} level ${d}`;
        expect(s.kind).toBe(id);
        expect(s.puzzle).toBe('');
        expect(s.twist === null, at).toBe(d < 4);
        expect([null, ...twistsFor(id)], at).toContain(s.twist);
        const spec = specFor(d, id, s.twist);
        expect(s.ropes.length, at).toBe(ropesFor(d));
        expect(s.stars.length, at).toBe(3);
        expect(s.sprinkles.length, at).toBeGreaterThanOrEqual(3);
        expect(!!s.bubble, at).toBe(id === 'bubble');
        expect(Math.abs(s.wind), at).toBe(spec.wind);
        expect(!!s.pace, at).toBe(spec.pace);
        expect(!!s.puff, at).toBe(id === 'puffer');
        expect(s.ropes.filter((r) => r.rail).length, at).toBe(id === 'rail' ? 1 : 0);
        expect(s.spikes.length, at).toBe(spec.spikes);
        expect(s.saws.length, at).toBe(spec.saws);
        expect(s.zaps.length, at).toBe(spec.zaps);
        expect(s.mouth, at).toBe(spec.mouth);
      }
  });

  it('deals different kinds, twists and hand-made puzzles across seeds, gated by level', () => {
    for (const d of [1, 4, 5] as const) {
      const kinds = new Set<string>();
      const twists = new Set<string>();
      let puzzles = 0;
      for (let seed = 0; seed < 24; seed++) {
        const s = createLevel(d, new Rng(seed));
        if (s.puzzle) puzzles++;
        else kinds.add(s.kind);
        if (s.twist) twists.add(s.twist);
      }
      expect(kinds.size, `level ${d}`).toBeGreaterThanOrEqual(3);
      for (const k of kinds) expect(kindsAt(d, KINDS).map((x) => x.id)).toContain(k);
      expect(puzzles, `level ${d}`).toBeGreaterThan(2);
      expect(puzzles, `level ${d}`).toBeLessThan(20);
      expect(twists.size > 0, `level ${d}`).toBe(d >= 4);
      expect(twists.size === 0 || twists.size >= 3, `level ${d}`).toBe(true);
    }
  });

  it('clears every kind at every level by replaying its plan, three stars and all', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [4, 8]) {
          const s = createLevel(d, new Rng(seed), id);
          const tiers: number[] = [];
          const at = `${id}+${s.twist} level ${d} seed ${seed}`;
          expect(replay(s, s.plan, 20, tiers), at).toBe('won');
          expect(s.got, at).toBe(3);
          expect(
            s.sprinkles.every((p) => p.got),
            at,
          ).toBe(true);
          expect(tiers[0], at).toBe(1);
          expect(s.power, at).toBeGreaterThanOrEqual(2);
          expect(s.score, at).toBeGreaterThanOrEqual(snip.stars(d)[1]);
        }
  });

  it('makes the cut order matter from Hard up, and the blower matter in a blower level', () => {
    for (const d of [3, 4, 5] as const)
      for (const seed of [1, 2, 3]) {
        const s = createLevel(d, new Rng(seed), 'classic');
        const cuts = s.plan.map((a) => a.rope);
        const reversed = s.plan.map((a, k) => ({ ...a, rope: cuts[cuts.length - 1 - k] }));
        expect(replay(createLevel(d, new Rng(seed), 'classic'), reversed), `level ${d} seed ${seed}`).toBe('lost');
      }
    for (const d of [2, 5] as const)
      for (const seed of [1, 2]) {
        const s = createLevel(d, new Rng(seed), 'puffer');
        expect(s.plan.some((a) => a.rope === -2)).toBe(true);
        expect(
          replay(
            s,
            s.plan.filter((a) => a.rope !== -2),
          ),
        ).toBe('lost');
      }
  });

  it('can be cleared at every level by replaying the dealt plan, hand-made or not', () => {
    for (const d of LEVELS)
      for (const seed of [1, 7, 23, 42]) {
        const s = createLevel(d, new Rng(seed));
        const at = `level ${d} seed ${seed} ${s.puzzle || s.kind}`;
        expect(replay(s, s.plan), at).toBe('won');
        expect(s.got, at).toBe(3);
        expect(s.score, at).toBeGreaterThanOrEqual(3 * STAR_PTS + DELIVER_PTS + SPEED_PTS);
        expect(s.score, at).toBeGreaterThanOrEqual(snip.stars(d)[1]);
      }
  });

  it('times the quick-clear bonus from the first cut: reading the level is free, dawdling after it is not', () => {
    const points = (read: number, dawdle: number) => {
      const s = createLevel(1, new Rng(4), 'classic');
      for (let t = 0; t < read; t += 1 / FPS) step(s, 1 / FPS);
      const plan = s.plan;
      s.clock += dawdle;
      expect(replay(s, plan)).toBe('won');
      return s.score;
    };
    expect(points(10, 0)).toBe(points(0, 0));
    // Four seconds lost with every star in hand: two stars, not three.
    const slow = points(0, 4);
    expect(slow).toBeLessThan(snip.stars(1)[1]);
    expect(slow).toBeGreaterThanOrEqual(snip.stars(1)[0]);
  });

  it('forgives a little timing slack on every action', () => {
    for (const d of LEVELS)
      for (const seed of [5, 6]) {
        const base = createLevel(d, new Rng(seed));
        for (let j = 1; j < base.plan.length; j++)
          for (const sign of [-1, 1]) {
            const s = createLevel(d, new Rng(seed));
            expect(replay(s, nudge(s.plan, j, sign * tolFor(d))), `level ${d} seed ${seed} action ${j}`).toBe('won');
          }
      }
  });

  it('is lost when every rope is cut at once', () => {
    for (const d of LEVELS)
      for (const seed of [1, 2, 3]) {
        const s = createLevel(d, new Rng(seed));
        expect(replay(s, allAtOnce(s)), `level ${d} seed ${seed}`).toBe('lost');
      }
  });

  it('places the critter on the floor under the solution’s landing point', () => {
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(13));
      expect(s.critter!.y).toBe(CRIT_Y);
      expect(s.critter!.x).toBeGreaterThanOrEqual(40);
      expect(s.critter!.x).toBeLessThanOrEqual(260);
    }
  });
});

describe('snip pack', () => {
  it('holds at least 12 hand-made puzzles, each named and ranged', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      for (const p of PACK) expect(p.name().length, p.id).toBeLessThanOrEqual(18);
    }
    _setLocaleForTests('en');
    for (const p of PACK) expect(p.min, p.id).toBeLessThanOrEqual(p.max);
    for (const d of LEVELS) expect(PACK.some((p) => d >= p.min && d <= p.max)).toBe(true);
  });

  it('clears every puzzle, mirrored or not, at every level it is dealt at, for three stars', () => {
    for (const [i, p] of PACK.entries())
      for (let d = p.min; d <= p.max; d++)
        for (const mirror of [false, true]) {
          const at = `${p.id} level ${d}${mirror ? ' mirrored' : ''}`;
          const s = createPuzzle(d, i, mirror);
          expect(s, at).not.toBeNull();
          expect(s!.puzzle).toBe(p.id);
          expect(s!.kind).toBe(p.kind);
          expect(s!.stars.length, at).toBe(3);
          expect(s!.sprinkles.length, at).toBeGreaterThanOrEqual(2);
          const cx = s!.pace ? s!.pace.cx : s!.critter!.x;
          expect(cx, at).toBeGreaterThanOrEqual(40);
          expect(cx, at).toBeLessThanOrEqual(260);
          expect(replay(s!, s!.plan), at).toBe('won');
          expect(s!.got, at).toBe(3);
          expect(s!.score, at).toBeGreaterThanOrEqual(starGoals(d)[1]);
        }
  });

  it('forgives each puzzle’s timing slack at its lowest level, and punishes cutting everything at once', () => {
    for (const [i, p] of PACK.entries())
      for (const mirror of [false, true]) {
        const base = createPuzzle(p.min, i, mirror)!;
        for (let j = 1; j < base.plan.length; j++)
          for (const sign of [-1, 1]) {
            const s = createPuzzle(p.min, i, mirror)!;
            expect(replay(s, nudge(s.plan, j, sign * tolFor(p.min))), `${p.id} action ${j} ${sign}`).toBe('won');
          }
        const s = createPuzzle(p.min, i, mirror)!;
        expect(replay(s, allAtOnce(s)), p.id).toBe('lost');
      }
  });
});

describe('snip pieces', () => {
  it('keeps pacing critters, saws, rails and zappers still until the first cut, then moves them', () => {
    const p = createLevel(2, new Rng(6), 'pacer');
    const w = createLevel(4, new Rng(6), 'saws');
    const r = createLevel(3, new Rng(6), 'rail');
    const z = createLevel(4, new Rng(6), 'blink');
    const rope = r.ropes.find((x) => x.rail)!;
    const x0 = p.critter!.x;
    const sw0 = { ...w.saws[0] };
    const ax0 = rope.ax;
    const on0 = z.zaps.map((q) => q.on);
    for (let i = 0; i < 60; i++) for (const s of [p, w, r, z]) step(s, DT);
    expect(p.critter!.x).toBe(x0);
    expect([w.saws[0].x, w.saws[0].y]).toEqual([sw0.x, sw0.y]);
    expect(rope.ax).toBe(ax0);
    expect(z.zaps.map((q) => q.on)).toEqual(on0);
    const seen = new Set<boolean>();
    for (const s of [p, w, r, z]) cut(s, s.ropes.indexOf(s.ropes.find((x) => !x.rail)!));
    for (let i = 0; i < 2 * FPS; i++) {
      for (const s of [p, w, r, z]) step(s, DT);
      seen.add(z.zaps[0].on);
    }
    expect(Math.abs(p.critter!.x - x0)).toBeGreaterThan(1);
    expect(Math.hypot(w.saws[0].x - sw0.x, w.saws[0].y - sw0.y)).toBeGreaterThan(1);
    expect(Math.abs(rope.ax - ax0)).toBeGreaterThan(1);
    expect(seen).toEqual(new Set([true, false]));
  });

  it('only lets a lit zapper destroy the sweet', () => {
    const s = createLevel(4, new Rng(2), 'blink');
    s.spikes = [];
    s.saws = [];
    s.stars = [];
    s.sprinkles = [];
    const z = s.zaps[0];
    s.zaps = [z];
    z.x = s.x;
    z.y = s.y;
    // Off (its phase puts it at its darkest now), then lit.
    z.ph = -Math.PI / 2;
    step(s, DT);
    expect(s.phase).toBe('play');
    z.ph = Math.PI / 2;
    step(s, DT);
    expect(s.phase).toBe('lost');
    expect(s.why).toBe('spike');
  });

  it('blows the sweet across with each puff of the blower, until it is out of puffs', () => {
    const s = createLevel(2, new Rng(3), 'puffer');
    const calm = createLevel(2, new Rng(3), 'puffer');
    expect(s.puffs).toBe(puffsFor(2));
    for (const t of [s, calm]) for (const i of t.ropes.keys()) cut(t, i);
    expect(puffAt(s, 150, 5)).toBe(false);
    expect(puffAt(s, puffX(s.puff!) + s.puff!.dir * (PUFF_TAP - 4), s.puff!.y)).toBe(true);
    for (let i = 0; i < 20; i++) {
      step(s, DT);
      step(calm, DT);
    }
    expect(Math.sign(s.x - calm.x)).toBe(s.puff!.dir);
    while (s.puffs) puff(s);
    expect(puff(s)).toBe(false);
  });

  it('shrinks the critter’s mouth with the tiny twist', () => {
    const s = createLevel(1, new Rng(5), 'classic');
    const r = catchR(s);
    s.mouth = specFor(4, 'classic', 'tiny').mouth;
    expect(catchR(s)).toBeLessThan(r);
  });

  it('blows the sweet downwind in a breeze', () => {
    const s = createLevel(3, new Rng(2), 'breeze');
    const calm = createLevel(3, new Rng(2), 'breeze');
    calm.wind = 0;
    for (const t of [s, calm]) for (const i of t.ropes.keys()) cut(t, i);
    for (let i = 0; i < 30; i++) {
      step(s, DT);
      step(calm, DT);
    }
    expect(Math.sign(s.x - calm.x)).toBe(Math.sign(s.wind));
  });

  it('unlocks a magnet, a golden sweet and a feast as the chain grows', () => {
    const s = createLevel(1, new Rng(5), 'classic');
    s.stars = [];
    // Drop a pickup on the resting sweet every frame: it scoops each one up.
    const n = CHAIN_TIERS[2];
    s.sprinkles = [];
    const tiers: number[] = [];
    for (let i = 0; i < n; i++) {
      s.sprinkles.push({ x: s.x, y: s.y, got: false });
      const ev = step(s, DT);
      if (ev.tier) tiers.push(ev.tier);
    }
    expect(tiers).toEqual([1, 2, 3]);
    expect(s.power).toBe(3);
    expect(s.chain.mult).toBe(4);
    expect(s.score).toBeGreaterThan(n * SPRINKLE_PTS);
    expect(catchR(s)).toBeGreaterThan(22);
    // The magnet pulls a nearby sprinkle in.
    s.sprinkles.push({ x: s.x + MAGNET_R, y: s.y, got: false });
    for (let i = 0; i < 20; i++) step(s, DT);
    expect(s.sprinkles.at(-1)!.got).toBe(true);
  });

  it('breaks the chain after a pause between pickups', () => {
    const s = createLevel(1, new Rng(5), 'classic');
    s.stars = [];
    s.sprinkles = [{ x: s.x, y: s.y, got: false }];
    step(s, DT);
    expect(s.chain.count).toBe(1);
    cut(s, 0); // the chain's window runs from the first cut
    for (let i = 0; i < 2 * FPS; i++) step(s, DT);
    expect(s.chain.count).toBe(0);
  });

  it('keeps the sweet still until the first cut', () => {
    const s = createLevel(2, new Rng(9));
    const { x, y } = s;
    for (let i = 0; i < 10 * FPS; i++) step(s, DT);
    expect(s.phase).toBe('play');
    expect(Math.hypot(s.x - x, s.y - y)).toBeLessThan(0.5);
  });

  it('cuts the ropes a swipe crosses, and only those', () => {
    const s = createLevel(1, new Rng(5), 'classic');
    for (let i = 0; i < 30; i++) step(s, DT);
    const [r0, r1] = s.ropes;
    const mx = (r0.nx[4] + r0.nx[5]) / 2;
    const my = (r0.ny[4] + r0.ny[5]) / 2;
    const dx = r0.ny[5] - r0.ny[4];
    const dy = r0.nx[4] - r0.nx[5];
    const hits = swipe(s, mx - dx, my - dy, mx + dx, my + dy);
    expect(hits.map((h) => h.rope)).toEqual([0]);
    expect(r0.cut).toBe(true);
    expect(r1.cut).toBe(false);
    expect(swipe(s, 0, 395, 10, 399)).toEqual([]);
  });

  it('swings on the last rope, then falls once every rope is cut', () => {
    const s = createLevel(1, new Rng(8), 'classic');
    const y = s.y;
    cut(s, 0);
    for (let i = 0; i < 20; i++) step(s, DT);
    expect(Math.hypot(s.x - s.ropes[1].ax, s.y - s.ropes[1].ay)).toBeLessThanOrEqual(s.ropes[1].len + 0.01);
    cut(s, 1);
    for (let i = 0; i < 20; i++) step(s, DT);
    expect(s.y).toBeGreaterThan(y);
  });

  it('floats the sweet up in a bubble until it pops', () => {
    const s = createLevel(3, new Rng(4), 'classic');
    s.spikes = [];
    s.bubble = { x: s.x, y: s.y + 40, held: false, popped: false };
    for (const i of s.ropes.keys()) cut(s, i);
    let captured = false;
    for (let i = 0; i < 40 && !captured; i++) captured = step(s, DT).captured;
    expect(captured).toBe(true);
    const y = s.y;
    for (let i = 0; i < 30; i++) step(s, DT);
    expect(s.y).toBeLessThan(y);
    expect(Math.hypot(s.bubble.x - s.x, s.bubble.y - s.y)).toBeLessThan(BUBBLE_R);
    expect(pop(s)).toBe(true);
    for (let i = 0; i < 30; i++) step(s, DT);
    expect(s.y).toBeGreaterThan(y - 30);
  });
});

describe('snip game', () => {
  it('wins through the keyboard, reporting the score', () => {
    for (const d of LEVELS)
      for (const seed of [21, 5]) {
        const { plan } = createLevel(d, new Rng(seed));
        const m = (mounted = mountGame(snip, d, seed));
        let since = 0;
        let i = 0;
        for (let f = 0; f < 20 * FPS && !m.outcome; f++) {
          while (i < plan.length && since >= plan[i].wait) {
            const a = plan[i++];
            press(m, a.rope < 0 ? ' ' : String(a.rope + 1));
            since = 0;
          }
          m.run(DT);
          since++;
        }
        expect(m.outcome, `level ${d}`).toBe('win');
        expect(m.variant?.name.length, `level ${d}`).toBeGreaterThan(0);
        expect(m.score).toBeGreaterThanOrEqual(snip.stars(d)[1]);
        mounted.inst.destroy?.();
        mounted.root.remove();
        mounted = null;
      }
  });

  it('loses when the ropes are all cut at once, and reports ropes in the status', () => {
    const s = createLevel(1, new Rng(3));
    const m = (mounted = mountGame(snip, 1, 3));
    expect(m.status).toContain(`${s.ropes.length} ropes left`);
    m.run(0.5);
    for (const i of s.ropes.keys()) press(m, String(i + 1));
    expect(m.status).toContain('0 ropes left');
    m.run(10);
    expect(m.outcome).toBe('lose');
  });

  it('names every kind, twist and puzzle on the start gate, briefly, in both languages', () => {
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      const ids = new Set<string>();
      for (const d of [4, 5] as const)
        for (let seed = 0; seed < 16; seed++) {
          const m = mountGame(snip, d, seed);
          ids.add(m.variant!.id);
          expect(m.variant!.name.length).toBeLessThanOrEqual(18);
          expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
          m.inst.destroy?.();
          m.root.remove();
        }
      expect([...ids].some((id) => id.startsWith('pack-'))).toBe(true);
      expect([...ids].some((id) => id.includes('+'))).toBe(true);
    }
    _setLocaleForTests('en');
  });

  it('runs every level for a while without ending on its own', () => {
    for (const d of LEVELS) {
      const m = mountGame(snip, d, 99);
      m.run(5);
      expect(m.outcome, `level ${d}`).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });
});

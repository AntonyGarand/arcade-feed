import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { crossing } from '../src/games/crossing';
import { PACK } from '../src/games/crossing/pack';
import {
  createLevel,
  gatorAt,
  grant,
  sunk,
  KINDS,
  STREAK_WINDOW,
  hazard,
  homesFor,
  hop,
  HOP_S,
  itemX,
  livesFor,
  packAt,
  paceFor,
  queuedHop,
  reaches,
  riverFor,
  roadFor,
  route,
  SLOTS,
  START_ROW,
  step,
  SUBSTEPS,
  timeFor,
  travel,
  TWIST_FROM,
  TWISTS,
  twistsFor,
  type KindId,
  type State,
  type TwistId,
} from '../src/games/crossing/rules';

import { mountGame } from './support/mount';

const SUB = HOP_S / SUBSTEPS;
const KEYS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];

/** One hop slot: the action, then the solver's substeps. */
function slot(s: State, a: number) {
  if (a !== -1) hop(s, a as 0 | 1 | 2 | 3);
  let died = false;
  for (let j = 0; j < SUBSTEPS && !s.done; j++) died = step(s, SUB).died || died;
  return died;
}

/**
 * Follow the solver's plan, hopping at most every `every` slots (1 = perfect reflexes). A streak
 * reward (frozen traffic) changes the world, so it plans again right after one.
 */
function play(s: State, every: number) {
  let deaths = 0;
  let won = false;
  const rewards: string[] = [];
  while (!s.done) {
    const plan = route(s.lanes, s.filled, s.row, s.x, s.clock, 30, every, s.freeze) ?? [-1];
    for (const a of plan) {
      if (a !== -1 && hop(s, a) === 'win') won = true;
      if (s.done) break;
      if (slot(s, -1)) deaths++;
      if (s.reward && a !== -1) {
        rewards.push(s.reward);
        break;
      }
    }
  }
  return { s, won, deaths, rewards };
}

const autopilot = (d: Difficulty, seed: number, every: number, kind?: KindId, twist?: TwistId | null) =>
  play(createLevel(d, new Rng(seed), kind, { twist }), every);

/** Can a player hopping every 0.3 s reach each of these home slots from the start? */
const reachable = (s: State, slots: readonly number[]) => {
  const got = reaches(s.lanes, 0, 20, 2);
  return slots.every((k) => got[k]);
};

describe('crossing rules', () => {
  it('deals the same kind, twist and lanes from the same seed, and other lanes from another', () => {
    for (const d of LEVELS)
      for (const seed of [5, 12]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect([a.kind, a.twist, a.layout?.id, a.limit]).toEqual([b.kind, b.twist, b.layout?.id, b.limit]);
        expect(a.lanes).toEqual(b.lanes);
      }
    expect(createLevel(3, new Rng(5)).lanes).not.toEqual(createLevel(3, new Rng(6)).lanes);
  });

  it('gets harder: more lanes, faster traffic, shorter logs, more homes, fewer hearts', () => {
    const logs = (d: Difficulty) => {
      const lens = [1, 2, 3, 4, 5, 6].flatMap((seed) =>
        createLevel(d, new Rng(seed), 'classic', { twist: null })
          .lanes.filter((l) => l.kind === 'river')
          .flatMap((l) => l.items.filter((i) => i.type === 'log').map((i) => i.len)),
      );
      return lens.reduce((a, b) => a + b, 0) / lens.length;
    };
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(riverFor(d) + roadFor(d)).toBeGreaterThanOrEqual(riverFor(lo) + roadFor(lo));
      expect(paceFor(d)).toBeGreaterThan(paceFor(lo));
      expect(homesFor(d)).toBeGreaterThanOrEqual(homesFor(lo));
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor(lo));
      expect(logs(d)).toBeLessThan(logs(lo));
      // Less time per home.
      expect(timeFor(d) / homesFor(d)).toBeLessThan(timeFor(lo) / homesFor(lo));
    }
    expect(homesFor(5)).toBe(SLOTS.length);
    const lanes = createLevel(5, new Rng(1), 'classic').lanes;
    expect(lanes.filter((l) => l.kind === 'river' || l.kind === 'road').length).toBe(10);
  });

  it('keeps every home slot within reach of a player hopping every 0.3 s, in every kind and twist', () => {
    const all = SLOTS.map((_, k) => k);
    // Each kind at the first level that deals it and at Master, there with one twist (each comes up).
    kindsAt(5, KINDS).forEach(({ id }, k) => {
      const first = LEVELS.find((d) => kindsAt(d, KINDS).some((o) => o.id === id))!;
      expect(reachable(createLevel(first, new Rng(20), id), all), `${id} ${first}`).toBe(true);
      const twists = twistsFor(id);
      const twist = twists[k % twists.length];
      expect(reachable(createLevel(5, new Rng(21), id, { twist }), all), `${id} + ${twist}`).toBe(true);
    });
  });

  it('carries the hopper on a log and drowns it in the water', () => {
    const s = createLevel(1, new Rng(3), 'classic');
    const river = s.lanes.findIndex((l) => l.kind === 'river');
    expect(hazard(s.lanes, river, -2, 0)).toBe(true); // off the edge
    expect(hazard(s.lanes, START_ROW, 4, 0)).toBe(false);
    const lane = s.lanes[river];
    s.row = river;
    // Stand in the middle of the first log on screen.
    const mid = lane.items.map((i) => itemX(lane, i, 0) + i.len / 2 - 0.5).find((x) => x > 0 && x < 8)!;
    s.x = mid;
    const x0 = s.x;
    step(s, 0.1);
    expect(s.x).toBeCloseTo(x0 + lane.speed * 0.1);
    expect(s.lives).toBe(livesFor(1));
  });

  it('is cleared by the solver at every level, with stars matching the pace', () => {
    for (const d of LEVELS) {
      const [two, three] = crossing.stars(d);
      // Perfect reflexes: no splash, three stars.
      const fast = autopilot(d, 1, 1, 'classic', null);
      expect(fast.won, `fast ${d}`).toBe(true);
      expect(fast.deaths).toBe(0);
      expect(fast.s.homes).toBe(homesFor(d));
      expect(fast.s.score, `fast ${d}`).toBeGreaterThanOrEqual(three);
      // A hop every 0.3 s: two stars.
      const mid = autopilot(d, 1, 2, 'classic', null);
      expect(mid.won, `mid ${d}`).toBe(true);
      expect(mid.s.score, `mid ${d}`).toBeGreaterThanOrEqual(two);
    }
    // A hop every 0.45 s clears the easy levels, never with three stars.
    for (const d of [1, 2, 3] as const) {
      const steady = autopilot(d, 1, 3, 'classic', null);
      expect(steady.won, `steady ${d}`).toBe(true);
      expect(steady.s.score, `steady ${d}`).toBeLessThan(crossing.stars(d)[1]);
    }
  });

  it('deals different kinds across seeds, each only from its level on, and a twist from Expert', () => {
    const seen = new Set<string>();
    const twists = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const s = createLevel(5, new Rng(seed));
      seen.add(s.kind);
      if (s.twist) twists.add(s.twist);
      expect(twistsFor(s.kind)).toContain(s.twist);
    }
    expect(seen.size).toBeGreaterThanOrEqual(9);
    expect(twists.size).toBe(TWISTS.length);
    const easy = kindsAt(1, KINDS).map((k) => k.id);
    for (let seed = 0; seed < 12; seed++) {
      const s = createLevel(1, new Rng(seed));
      expect(easy).toContain(s.kind);
      expect(s.twist).toBeNull();
      expect(createLevel(TWIST_FROM, new Rng(seed)).twist).not.toBeNull();
    }
  });

  it('deals every hand-made layout somewhere, only within its levels', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const d of LEVELS) {
      expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
      for (const lay of PACK) expect(packAt(d).includes(lay), `${lay.id} ${d}`).toBe(d >= lay.min && d <= lay.max);
      for (let seed = 0; seed < 6; seed++) expect(packAt(d)).toContain(createLevel(d, new Rng(seed), 'pack', { twist: null }).layout);
    }
    for (const lay of PACK) {
      expect(lay.lanes.length, lay.id).toBe(11);
      for (const l of lay.lanes) for (const [, len, x] of l.items) expect(x + len, lay.id).toBeLessThanOrEqual(l.period);
    }
  });

  it('fills the lanes by kind: trains, turtles, rush hour, flood, lily pads, snakes, surges, gators', () => {
    const types = (kind: KindId) =>
      new Set(createLevel(4, new Rng(3), kind).lanes.flatMap((l) => l.items.map((i) => (l.rail ? 'rail' : i.type))));
    expect(types('railway').has('rail')).toBe(true);
    expect(types('turtles').has('turtle')).toBe(true);
    expect(types('classic').has('turtle')).toBe(false);
    expect(types('lilies').has('lily')).toBe(true);
    expect(types('snakes').has('snake')).toBe(true);
    const roads = (kind: KindId) => createLevel(3, new Rng(3), kind).lanes.filter((l) => l.kind === 'road').length;
    expect(roads('rush')).toBe(5);
    expect(roads('flood')).toBeLessThan(roads('classic'));
    // A surging lane moves on, but not at a steady speed.
    const surge = createLevel(3, new Rng(3), 'surge').lanes.find((l) => l.surge)!;
    const steps = [0, 1, 2, 3, 4].map((t) => travel(surge, t + 1) - travel(surge, t));
    expect(steps.every((d) => Math.sign(d) === Math.sign(surge.speed))).toBe(true);
    expect(Math.max(...steps.map(Math.abs)) - Math.min(...steps.map(Math.abs))).toBeGreaterThan(0.3);
    // Gators come up in the home slots, and a hop into one is a hit.
    const s = createLevel(4, new Rng(3), 'gators', { twist: null });
    const t = Array.from({ length: 200 }, (_, k) => k * 0.05).find((u) => gatorAt(s.lanes, 2, u))!;
    expect(hazard(s.lanes, 0, SLOTS[2], t)).toBe(true);
    s.clock = t;
    s.row = 1;
    s.x = SLOTS[2];
    s.lanes[1] = { kind: 'grass', speed: 0, period: 1, items: [] };
    hop(s, 0);
    expect(step(s, 0.01).died).toBe(true);
    expect(s.homes).toBe(0);
    // Twists: faster lanes, less time, a snake on the median.
    const at = (twist: TwistId | null) => createLevel(5, new Rng(4), 'classic', { twist });
    expect(at('hurry').limit).toBeLessThan(at(null).limit);
    expect(at('snake').lanes[6].median).toBe(true);
    expect(at(null).lanes[6].kind).toBe('grass');
  });

  it('diving turtles, sinking lily pads and crocodile jaws drown the hopper; their backs carry it', () => {
    const s = createLevel(4, new Rng(2), 'turtles');
    const row = s.lanes.findIndex((l) => l.items.some((i) => i.dive != null));
    const lane = s.lanes[row];
    const group = lane.items.find((i) => i.dive != null)!;
    // A moment it's on screen and up, and one it's on screen and under.
    const on = (t: number) => itemX(lane, group, t) + group.len / 2 - 0.5;
    const times = Array.from({ length: 1200 }, (_, k) => k * 0.05).filter((t) => on(t) > 0.5 && on(t) < 7.5);
    const up = times.find((t) => sunk(group, t) === 0)!;
    const under = times.find((t) => sunk(group, t) === 1)!;
    expect(hazard(s.lanes, row, on(up), up)).toBe(false);
    expect(hazard(s.lanes, row, on(under), under)).toBe(true);

    const lilies = createLevel(3, new Rng(2), 'lilies');
    const lr = lilies.lanes.findIndex((l) => l.items.some((i) => i.type === 'lily'));
    const pad = lilies.lanes[lr].items[0];
    const col = itemX(lilies.lanes[lr], pad, 0);
    const ts = Array.from({ length: 100 }, (_, k) => k * 0.05);
    expect(
      hazard(
        lilies.lanes,
        lr,
        col,
        ts.find((t) => sunk(pad, t) === 0)!,
      ),
    ).toBe(false);
    expect(
      hazard(
        lilies.lanes,
        lr,
        col,
        ts.find((t) => sunk(pad, t) === 1)!,
      ),
    ).toBe(true);

    const croc = { kind: 'river' as const, speed: 1, period: 20, items: [{ x0: 4, len: 3.4, tone: 0, type: 'croc' as const }] };
    const lanes = [croc];
    // At t = 0 it spans 0 to 3.4 (x0 4 minus the margin); it swims right, so its jaws are on the right.
    expect(hazard(lanes, 0, 0, 0)).toBe(false);
    expect(hazard(lanes, 0, 2.5, 0)).toBe(true);
  });

  it('every kind can be cleared at the levels it is dealt, with fitting stars', () => {
    for (const d of [2, 5] as const) {
      const [two, three] = crossing.stars(d);
      for (const { id } of kindsAt(d, KINDS)) {
        const fast = autopilot(d, 4, 1, id, null);
        expect(fast.won, `fast ${id} ${d}`).toBe(true);
        expect(fast.deaths, `fast ${id} ${d}`).toBe(0);
        expect(fast.s.score, `fast ${id} ${d}`).toBeGreaterThanOrEqual(three);
        if (d > 2) continue;
        const steady = autopilot(d, 4, 3, id, null);
        expect(steady.won, `steady ${id} ${d}`).toBe(true);
        expect(steady.s.score, `steady ${id} ${d}`).toBeGreaterThanOrEqual(two);
      }
    }
  });

  it('a twisted Master level is cleared by a quick player', () => {
    for (const [id, twist] of [
      ['classic', 'swift'],
      ['lilies', 'hurry'],
      ['surge', 'snake'],
      ['gators', 'crocs'],
      ['railway', 'shortLogs'],
      ['turtles', 'crowded'],
    ] as const) {
      const run = autopilot(5, 7, 1, id, twist);
      expect(run.won, `${id} + ${twist}`).toBe(true);
      expect(run.deaths, `${id} + ${twist}`).toBe(0);
    }
  });

  it('every hand-made layout can be cleared across its levels', () => {
    const all = SLOTS.map((_, k) => k);
    for (const lay of PACK) {
      for (const d of [lay.min, lay.max])
        expect(reachable(createLevel(d, new Rng(3), 'pack', { layout: lay.id, twist: null }), all), `${lay.id} level ${d}`).toBe(true);
      const [two] = crossing.stars(lay.max);
      const run = play(createLevel(lay.max, new Rng(3), 'pack', { layout: lay.id, twist: null }), 1);
      expect(run.won, lay.id).toBe(true);
      expect(run.deaths, lay.id).toBe(0);
      expect(run.s.score, lay.id).toBeGreaterThanOrEqual(two);
    }
  });

  it('quick forward hops build a streak: frozen traffic, then a shield, then a longer freeze', () => {
    const s = createLevel(2, new Rng(7), 'classic');
    // An open meadow, to hop forward freely.
    for (let r = 1; r < START_ROW; r++) s.lanes[r] = { kind: 'grass', speed: 0, period: 1, items: [] };
    const rewards: string[] = [];
    for (let i = 0; i < 40 && rewards.length < 3; i++) {
      hop(s, 0);
      if (s.reward) rewards.push(s.reward);
      step(s, HOP_S);
    }
    expect(rewards).toEqual(['freeze', 'shield', 'bigFreeze']);
    expect(s.shield).toBe(true);
    expect(s.freeze).toBeGreaterThan(0);
    // Frozen: the lane clock stands still while time runs.
    const clock = s.clock;
    step(s, 0.5);
    expect(s.clock).toBe(clock);
    // Waiting too long ends the streak.
    for (let t = 0; t < STREAK_WINDOW + 0.1; t += 0.1) step(s, 0.1);
    expect(s.streak).toBe(0);
  });

  it('a hop asked for mid-hop goes off on landing, and only the last one', () => {
    const s = createLevel(2, new Rng(7), 'classic');
    for (let r = 1; r < START_ROW; r++) s.lanes[r] = { kind: 'grass', speed: 0, period: 1, items: [] };
    expect(hop(s, 0)).toBe('move');
    step(s, 0.05);
    expect(hop(s, 1)).toBe('');
    expect(hop(s, 0)).toBe('');
    expect(queuedHop(s)).toBe(-1); // still in the air
    expect(s.row).toBe(START_ROW - 1);
    step(s, HOP_S);
    expect(queuedHop(s)).toBe(0);
    hop(s, 0);
    expect(s.row).toBe(START_ROW - 2);
    expect(queuedHop(s)).toBe(-1);
    // A hit forgets it.
    hop(s, 0);
    s.lanes[s.row] = { kind: 'river', speed: 0, period: 1, items: [] };
    expect(step(s, HOP_S).died).toBe(true);
    expect(queuedHop(s)).toBe(-1);
  });

  it('a shield takes a hit without costing a heart', () => {
    const s = createLevel(1, new Rng(3), 'classic');
    grant(s, 'shield');
    s.row = s.lanes.findIndex((l) => l.kind === 'river');
    s.x = -2;
    const ev = step(s, 0.05);
    expect(ev.died).toBe(true);
    expect(ev.shielded).toBe(true);
    expect(s.lives).toBe(livesFor(1));
    expect(s.shield).toBe(false);
  });

  it('loses on running out of time, or out of lives by hopping blindly', () => {
    const idle = createLevel(2, new Rng(4));
    while (!idle.done) slot(idle, -1);
    expect(idle.lives).toBe(livesFor(2));
    expect(idle.homes).toBe(0);

    const reckless = createLevel(5, new Rng(4));
    while (!reckless.done) slot(reckless, 0);
    expect(reckless.lives).toBe(0);
    expect(reckless.time).toBeLessThan(reckless.limit);
  });
});

describe('crossing game', () => {
  it('names every kind, twist and layout within the length limits, in both languages', () => {
    for (const loc of ['en', 'fr'] as const) {
      _setLocaleForTests(loc);
      for (let seed = 0; seed < 15; seed++) {
        const m = mountGame(crossing, ((seed % 5) + 1) as Difficulty, seed);
        expect(m.variant!.name.length, m.variant!.name).toBeLessThanOrEqual(18);
        expect(m.variant!.blurb!.length, m.variant!.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
    }
    _setLocaleForTests('en');
  });

  it('mounts, counts down and reports score, lives and status', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(crossing, d, 9);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      const s = createLevel(d, new Rng(9));
      expect(m.variant?.id).toBe(s.layout ? `pack-${s.layout.id}` : s.kind);
      expect(m.status).toContain(`0/${homesFor(d)}`);
      m.run(2);
      expect(m.outcome).toBe('');
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
      expect(m.score).toBeGreaterThan(0);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('is won with the arrow keys following the solver', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(crossing, d, 11);
      const s = createLevel(d, new Rng(11)); // the same level, to plan on
      while (!s.done) {
        const plan = route(s.lanes, s.filled, s.row, s.x, s.clock, 30, 2, s.freeze) ?? [-1];
        for (const a of plan) {
          if (a !== -1) {
            m.inst.onKey?.(new KeyboardEvent('keydown', { key: KEYS[a] }));
            m.inst.onKey?.(new KeyboardEvent('keyup', { key: KEYS[a] }));
          }
          slot(s, a);
          for (let j = 0; j < SUBSTEPS && !m.outcome; j++) m.inst.frame?.(SUB);
          if (s.done || (a !== -1 && s.reward)) break;
        }
      }
      expect(m.outcome).toBe('win');
      expect(m.score).toBe(s.score);
      expect(m.score).toBeGreaterThanOrEqual(crossing.stars(d)[0]);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('drops no key press: two quick taps are two hops, at any frame rate', () => {
    for (const fps of [20, 60, 144]) {
      const m = mountGame(crossing, 1, 9);
      const tap = () => {
        m.inst.onKey?.(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
        m.inst.onKey?.(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
      };
      // Left and back up the bank: score only counts forward rows, so finish with one hop up.
      tap();
      m.inst.frame?.(1 / fps);
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
      m.inst.onKey?.(new KeyboardEvent('keyup', { key: 'ArrowUp' }));
      expect(m.score).toBe(0);
      for (let t = 0; t < HOP_S + 0.06; t += 1 / fps) m.inst.frame?.(1 / fps);
      expect(m.score, `${fps} fps`).toBeGreaterThan(0);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('is lost when the clock runs out', () => {
    const m = mountGame(crossing, 1, 3);
    m.run(60);
    expect(m.outcome).toBe('lose');
    m.inst.destroy?.();
    m.root.remove();
  });
});

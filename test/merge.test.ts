import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { _setLocaleForTests } from '../src/core/i18n';
import { kindsAt } from '../src/core/variety';
import { merge } from '../src/games/merge';
import { PACK, PACK_COLS, packAt } from '../src/games/merge/pack';
import {
  aim,
  BLAST,
  CHAIN_TIERS,
  createLevel,
  drop,
  DROP_Y,
  dropsLeft,
  FLOOR,
  floorOf,
  grant,
  insetAt,
  jarWidth,
  KINDS,
  LINE,
  mergePoints,
  overflowFor,
  PEG_R,
  RADII,
  RISE_S,
  rushFor,
  SETTLE_S,
  step,
  targetFor,
  TWISTS,
  twistsFor,
  WIND_S,
  type KindId,
  type LevelOptions,
  type PieceType,
  type State,
} from '../src/games/merge/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;
const W2 = 140;

/**
 * Drop onto the highest piece of the same size, else in a lane by size (small left, big right).
 * Wildcards go on the biggest fruit, bombs on a rock or the small fruit, rocks against the left wall.
 */
function target(s: State): { x: number; y: number } {
  const fruit = s.bodies.filter((b) => b.type === 'fruit');
  if (s.currentType === 'wild') {
    const big = [...fruit].sort((a, b) => b.k - a.k || a.y - b.y)[0];
    if (big) return big;
  }
  if (s.currentType === 'bomb') {
    const rock = s.bodies.filter((b) => b.type === 'rock').sort((a, b) => a.y - b.y)[0];
    const small = fruit.filter((b) => b.k <= 1).sort((a, b) => a.y - b.y)[0];
    const at = rock ?? small;
    if (at) return at;
  }
  if (s.currentType === 'rock') return { x: s.left, y: FLOOR };
  const same = fruit.filter((b) => b.k === s.current).sort((a, b) => a.y - b.y)[0];
  if (same) return same;
  const r = RADII[s.current];
  return { x: s.left + r + ((s.right - s.left - 2 * r) * s.current) / (s.target - 1), y: FLOOR };
}

/** Where to aim: at the target, leaning into the wind by the drift of a piece falling that far. */
function chooseX(s: State): number {
  const { x, y } = target(s);
  if (!s.wind) return x;
  const t = Math.min(1, Math.sqrt((2 * Math.max(0, y - DROP_Y)) / 900));
  return x - 0.5 * s.wind * s.windDir * t * t;
}

function autopilot(d: Difficulty, seed: number, kind?: KindId, opts?: LevelOptions, wait = 0.8) {
  const s = createLevel(d, new Rng(seed), kind, opts);
  let since = wait;
  const powers: string[] = [];
  for (let t = 0; t < 600; t += DT) {
    since += DT;
    if (since >= wait) {
      aim(s, chooseX(s));
      if (drop(s)) since = 0;
    }
    const ev = step(s, DT);
    if (ev.power) powers.push(ev.power);
    if (ev.won) return { s, win: true, powers };
    if (ev.lost) return { s, win: false, powers };
  }
  throw new Error('never ended');
}

/** Put a piece straight into the jar at (x, y). */
function place(s: State, k: number, type: PieceType, x: number, y = FLOOR - RADII[k]) {
  s.bodies.push({ x, y, px: x, py: y, k, type, age: 2 });
}

/** Run the physics for `t` seconds, collecting what happened. */
function settle(s: State, t: number) {
  const out = { merged: 0, blasts: 0, crumbled: 0, powers: [] as string[] };
  for (let x = 0; x < t; x += DT) {
    const ev = step(s, DT);
    out.merged += ev.merged ? 1 : 0;
    out.blasts += ev.blasts.length;
    out.crumbled += ev.crumbled.length;
    if (ev.power) out.powers.push(ev.power);
  }
  return out;
}

const wins = (n: number, play: (seed: number) => { win: boolean }) =>
  Array.from({ length: n }, (_, i) => play(i + 1)).filter((r) => r.win).length;

describe('merge rules', () => {
  it('deals the same kind, twist, jar and pieces from the same seed', () => {
    for (const d of LEVELS)
      for (const seed of [4, 5, 6]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect([a.kind, a.twist, a.layout?.id, a.left, a.line]).toEqual([b.kind, b.twist, b.layout?.id, b.left, b.line]);
        expect(a.bodies).toEqual(b.bodies);
        expect(a.pegs).toEqual(b.pegs);
      }
    const a = createLevel(3, new Rng(4));
    const b = createLevel(3, new Rng(4));
    expect(a.kind).toBe(b.kind);
    // Endless crate: these loops drop more than a level deals.
    a.budget = b.budget = Infinity;
    const seq = (s: State) =>
      Array.from({ length: 20 }, () => {
        const k = `${s.currentType}${s.current}`;
        s.cooldown = 0;
        drop(s);
        return k;
      });
    expect(seq(a)).toEqual(seq(b));
  });

  it('gets harder: a bigger target, a narrower jar, a quicker overflow, higher stars', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(targetFor(d)).toBeGreaterThanOrEqual(targetFor(lo));
      expect(overflowFor(d)).toBeLessThanOrEqual(overflowFor(lo));
      expect(merge.stars(d)[1]).toBeGreaterThan(merge.stars(lo)[1]);
    }
    expect(targetFor(5)).toBe(7);
    expect(jarWidth(5)).toBeLessThan(jarWidth(1));
  });

  it('merges two equal pieces into the next size', () => {
    const s = createLevel(1, new Rng(1), 'classic');
    s.current = s.next = 1;
    s.currentType = s.nextType = 'fruit';
    aim(s, 140);
    drop(s);
    s.cooldown = 0;
    drop(s);
    let merged = false;
    for (let t = 0; t < 3 && !merged; t += DT) merged = step(s, DT).merged;
    expect(merged).toBe(true);
    expect(s.bodies.map((b) => b.k)).toEqual([2]);
    expect(s.score).toBe(mergePoints(2));
  });

  it('settles a pile without jitter', () => {
    const s = createLevel(1, new Rng(2), 'classic');
    const xs = [70, 120, 170, 210, 90, 150, 190];
    for (const [i, x] of xs.entries()) {
      s.current = i % 3;
      s.currentType = 'fruit';
      s.cooldown = 0;
      aim(s, x);
      drop(s);
      for (let t = 0; t < 0.6; t += DT) step(s, DT);
    }
    for (let t = 0; t < 4; t += DT) step(s, DT);
    const before = s.bodies.map((b) => [b.x, b.y]);
    for (let t = 0; t < 1; t += DT) step(s, DT);
    const moved = Math.max(...s.bodies.map((b, i) => Math.hypot(b.x - before[i][0], b.y - before[i][1])));
    expect(moved).toBeLessThan(0.5);
    for (const b of s.bodies) {
      expect(b.y + RADII[b.k]).toBeLessThanOrEqual(FLOOR + 0.01);
      expect(b.x - RADII[b.k]).toBeGreaterThanOrEqual(s.left - 0.01);
    }
  });

  it('reaches the target size with a simple strategy at every level', () => {
    for (const d of LEVELS) {
      const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed * 3 + d));
      expect(runs.filter((r) => r.win).length, `level ${d}`).toBeGreaterThanOrEqual(d >= 4 ? 3 - (d - 4) : 4);
      for (const r of runs.filter((x) => x.win)) expect(r.s.biggest).toBeGreaterThanOrEqual(targetFor(d));
    }
  });

  it('where you drop matters: planned drops clear far more often than random ones from Medium up, and Expert is harder than Hard', () => {
    const N = 40;
    const won = (d: Difficulty, choose: (s: State, r: Rng) => number) =>
      wins(N, (k) => {
        const s = createLevel(d, new Rng(k * 7919));
        const r = new Rng(k * 3 + d);
        let since = 1;
        for (;;) {
          since += DT;
          if (since >= 1) {
            aim(s, choose(s, r));
            if (drop(s)) since = 0;
          }
          const ev = step(s, DT);
          if (ev.won || ev.lost) return { win: ev.won };
        }
      });
    const planned = LEVELS.map((d) => won(d, chooseX));
    const random = LEVELS.map((d) => won(d, (s, r) => s.left + r.next() * (s.right - s.left)));
    for (const d of LEVELS.slice(1)) {
      expect(
        planned[d - 1] - random[d - 1],
        `level ${d}: ${planned[d - 1]} planned, ${random[d - 1]} random of ${N}`,
      ).toBeGreaterThanOrEqual(N * 0.2);
      expect(random[d - 1], `level ${d} random`).toBeLessThanOrEqual(N * 0.5);
    }
    expect(planned[3]).toBeLessThan(planned[2]);
  });

  it('the run ends when the crate is empty and nothing merges any more', () => {
    const s = createLevel(2, new Rng(5), 'classic');
    s.budget = 1;
    expect(dropsLeft(s)).toBe(1);
    expect(drop(s)).toBe(true);
    s.cooldown = 0;
    expect(drop(s)).toBe(false);
    let ev = step(s, DT);
    let t = 0;
    for (; t < 10 && !ev.lost; t += DT) ev = step(s, DT);
    expect(ev.empty).toBe(true);
    expect(t).toBeGreaterThan(SETTLE_S - 0.1);
  });

  it('overflows when pieces pile above the line', () => {
    const s = createLevel(3, new Rng(5), 'classic');
    s.target = RADII.length; // out of reach: only the overflow can end this run
    s.budget = Infinity;
    let lost = false;
    for (let t = 0; t < 120 && !lost; t += DT) {
      // Never merge on purpose: alternate the two ends of the jar with whatever comes.
      aim(s, s.drops % 2 ? s.left : s.right);
      drop(s);
      lost = step(s, DT).lost;
    }
    expect(lost).toBe(true);
    expect(s.bodies.some((b) => b.y - RADII[b.k] < LINE)).toBe(true);
  });
});

describe('merge kinds and special pieces', () => {
  it('deals every kind somewhere, each only from its level up, and a twist only at Expert and Master', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 120; seed++) seen.add(createLevel(5, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    for (let seed = 0; seed < 30; seed++) expect(['classic', 'bombs', 'rainbow', 'pack']).toContain(createLevel(1, new Rng(seed)).kind);
    for (const d of LEVELS)
      for (let seed = 0; seed < 20; seed++) {
        const s = createLevel(d, new Rng(seed));
        expect(d < 4 ? s.twist === null : twistsFor(s.kind).includes(s.twist!), `${d} ${seed}`).toBe(true);
      }
    const twists = new Set<string | null>();
    for (let seed = 0; seed < 60; seed++) twists.add(createLevel(4, new Rng(seed)).twist);
    expect(twists.size).toBe(TWISTS.length);
  });

  it('every kind allowed at a level can be cleared by the simple strategy', () => {
    for (const d of [2, 3, 5] as const)
      for (const { id } of kindsAt(d, KINDS)) {
        const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed * 7 + d, id, { twist: null }));
        expect(runs.filter((r) => r.win).length, `${id} ${d}`).toBeGreaterThanOrEqual(d === 5 ? 2 : 4);
        // Comparable scores: every kind's clears land around the star goals.
        for (const r of runs.filter((x) => x.win)) expect(r.s.score, `${id} ${d}`).toBeGreaterThanOrEqual(merge.stars(d)[0] * 0.6);
      }
  });

  it('every twist can be cleared on top of a kind at Expert', () => {
    for (const twist of TWISTS) {
      const won = wins(6, (seed) => autopilot(4, seed * 5, 'classic', { twist }));
      expect(won, twist).toBeGreaterThanOrEqual(3);
    }
  });

  it('every hand-made jar is well formed and can be cleared', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
    for (const p of PACK) {
      for (const row of p.rows) expect(row, p.id).toMatch(new RegExp(`^[.oR0-5]{${PACK_COLS}}$`));
      const s = createLevel(p.max, new Rng(1), 'pack', { layout: p.id, twist: null });
      expect(s.layout?.id).toBe(p.id);
      // Starting pieces settle inside the jar, below the line, and score nothing.
      expect(s.score).toBe(0);
      expect(s.biggest).toBe(0);
      for (const b of s.bodies) {
        expect(b.y - RADII[b.k], p.id).toBeGreaterThan(s.line);
        expect(b.y + RADII[b.k]).toBeLessThanOrEqual(FLOOR + 0.5);
      }
      const won = wins(6, (seed) => autopilot(p.max, seed, 'pack', { layout: p.id, twist: null }));
      expect(won, p.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('shaped jars pull their walls in, and pieces stay inside them', () => {
    const f = createLevel(3, new Rng(2), 'funnel');
    expect(insetAt(f, FLOOR)).toBeGreaterThan(insetAt(f, LINE));
    const h = createLevel(4, new Rng(2), 'hourglass', { twist: null });
    const mid = (LINE + FLOOR) / 2 + 30;
    expect(insetAt(h, mid)).toBeGreaterThan(insetAt(h, FLOOR));
    expect(insetAt(h, mid)).toBeGreaterThan(insetAt(h, LINE));
    place(f, 2, 'fruit', f.left + 5);
    settle(f, 2);
    for (const b of f.bodies) expect(b.x - RADII[b.k]).toBeGreaterThanOrEqual(f.left + insetAt(f, b.y) - 0.5);
  });

  it('pegs stay put and knock fruit aside', () => {
    const s = createLevel(3, new Rng(2), 'pegs');
    expect(s.pegs.length).toBeGreaterThan(0);
    const pegs = structuredClone(s.pegs);
    const p = s.pegs[0];
    place(s, 1, 'fruit', p.x, p.y - 40);
    settle(s, 2);
    expect(s.pegs).toEqual(pegs);
    for (const b of s.bodies) expect(Math.hypot(b.x - p.x, b.y - p.y)).toBeGreaterThanOrEqual(RADII[b.k] + PEG_R - 0.5);
  });

  it('wind pushes falling fruit and turns every few seconds', () => {
    const s = createLevel(3, new Rng(2), 'windy');
    const dir = s.windDir;
    s.current = 0;
    s.currentType = 'fruit';
    aim(s, W2);
    drop(s);
    settle(s, 0.5);
    expect(Math.sign(s.bodies[0].x - W2)).toBe(dir);
    settle(s, WIND_S);
    expect(s.windDir).toBe(-dir);
  });

  it('a rush runs out of time, and finishing early pays for the seconds left', () => {
    const s = createLevel(3, new Rng(2), 'rush');
    expect(s.clock).toBe(rushFor(3));
    s.target = RADII.length;
    let lost = false;
    for (let t = 0; t < rushFor(3) + 1 && !lost; t += DT) lost = step(s, DT).lost;
    expect(lost).toBe(true);
    const fast = autopilot(3, 3, 'rush');
    const calm = autopilot(3, 3, 'classic');
    expect(fast.win).toBe(true);
    expect(fast.s.clock).toBeGreaterThan(0);
    expect(Number.isFinite(calm.s.clock)).toBe(false);
  });

  it('twists lower the lid, hide the next piece, or bring rocks', () => {
    expect(createLevel(4, new Rng(1), 'classic', { twist: 'lowLid' }).line).toBeGreaterThan(LINE);
    expect(createLevel(4, new Rng(1), 'classic', { twist: 'blind' }).blind).toBe(true);
    expect(createLevel(4, new Rng(1), 'classic', { twist: 'rocks' }).bodies.some((b) => b.type === 'rock')).toBe(true);
    expect(createLevel(4, new Rng(1), 'classic', { twist: 'windy' }).wind).toBeGreaterThan(0);
    expect(twistsFor('windy')).not.toContain('windy');
  });

  it('deals special pieces by kind', () => {
    const types = (k: KindId) => {
      const out = new Set<string>();
      for (let seed = 0; seed < 4; seed++) {
        const s = createLevel(3, new Rng(seed), k);
        s.budget = Infinity;
        for (let i = 0; i < 60; i++) {
          out.add(s.currentType);
          s.cooldown = 0;
          drop(s);
        }
      }
      return out;
    };
    expect(types('rocks').has('rock')).toBe(true);
    expect(types('bombs').has('bomb')).toBe(true);
    expect(types('rainbow').has('wild')).toBe(true);
    expect(types('classic').has('bomb')).toBe(false);
    expect(types('classic').has('rock')).toBe(false);
    expect(createLevel(2, new Rng(1), 'rocks').bodies.filter((b) => b.type === 'rock').length).toBe(2);
    expect(createLevel(2, new Rng(1), 'narrow').right - createLevel(2, new Rng(1), 'narrow').left).toBeLessThan(jarWidth(2));
  });

  it('a wildcard merges with any fruit and grows it a size', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    place(s, 3, 'fruit', 140);
    place(s, 1, 'wild', 140, FLOOR - 2 * RADII[3] - RADII[1] - 1);
    settle(s, 1);
    expect(s.bodies.map((b) => `${b.type}${b.k}`)).toEqual(['fruit4']);
    expect(s.score).toBe(mergePoints(4));
  });

  it('rocks never merge, and crumble next to a merge', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    place(s, 2, 'rock', 80);
    place(s, 2, 'rock', 80 + 2 * RADII[2]);
    settle(s, 1);
    expect(s.bodies.length).toBe(2);
    place(s, 1, 'fruit', 80 + 3 * RADII[2] + RADII[1]);
    place(s, 1, 'fruit', 80 + 3 * RADII[2] + RADII[1], FLOOR - 3 * RADII[1] - 1);
    const out = settle(s, 1);
    expect(out.merged).toBeGreaterThan(0);
    expect(out.crumbled).toBeGreaterThan(0);
    expect(s.bodies.filter((b) => b.type === 'rock').length).toBeLessThan(2);
  });

  it('a bomb clears the small fruit and rocks around it, never the big fruit', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    place(s, 0, 'fruit', 100);
    place(s, 2, 'rock', 140);
    place(s, 5, 'fruit', 140 + RADII[2] + RADII[5]);
    place(s, 1, 'bomb', 120, FLOOR - 60);
    const out = settle(s, 1);
    expect(out.blasts).toBe(1);
    expect(s.bodies.map((b) => `${b.type}${b.k}`)).toEqual(['fruit5']);
    expect(BLAST).toBeGreaterThan(RADII[2] * 2);
  });

  it('a rising floor climbs over time and sinks back with a big merge', () => {
    const s = createLevel(3, new Rng(3), 'rising');
    settle(s, RISE_S * 3 + 0.1);
    const lift = FLOOR - floorOf(s);
    expect(lift).toBeGreaterThan(0);
    place(s, 3, 'fruit', 100, floorOf(s) - RADII[3]);
    place(s, 3, 'fruit', 100 + 2 * RADII[3], floorOf(s) - RADII[3]);
    settle(s, 0.5);
    expect(FLOOR - floorOf(s)).toBeLessThan(lift);
    expect(createLevel(3, new Rng(3), 'classic').lift).toBe(0);
  });

  it('a chain of quick merges hands over a wildcard, then tidies the jar, then grows the small fruit', () => {
    const s = createLevel(4, new Rng(3), 'classic');
    const powers: string[] = [];
    /** Pairs of small fruit, far apart, merging one after another. */
    const pairs = (n: number) => {
      for (let k = 0; k < n; k++) {
        const x = s.left + RADII[0] + k * (4 * RADII[0] + 4);
        place(s, 0, 'fruit', x);
        place(s, 0, 'fruit', x + 2 * RADII[0]);
        powers.push(...settle(s, 0.2).powers);
      }
    };
    pairs(CHAIN_TIERS[0]);
    expect(powers).toEqual(['wild']);
    expect(s.nextType).toBe('wild');
    // The chain goes on: a rock is in the jar when the tidy-up comes.
    s.bodies = [];
    place(s, 2, 'rock', s.right - RADII[2]);
    pairs(CHAIN_TIERS[1] - CHAIN_TIERS[0]);
    expect(powers).toEqual(['wild', 'tidy']);
    expect(s.bodies.length).toBe(0); // the rock and the small fruit popped
    s.bodies = [];
    pairs(CHAIN_TIERS[2] - CHAIN_TIERS[1]);
    expect(powers).toEqual(['wild', 'tidy', 'grow']);
    expect(s.bodies.every((b) => b.k === 2)).toBe(true);
    // A pause ends the chain.
    settle(s, 1.5);
    expect(s.chain).toBe(0);
    grant(s, 'wild');
    expect(s.nextType).toBe('wild');
  });
});

describe('merge game', () => {
  it('names its kind on the start gate (in both languages) and plays until the jar overflows', () => {
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      for (let seed = 0; seed < 30; seed++) {
        const m = mountGame(merge, 4, seed);
        expect(m.variant?.id.split(':')[0]).toBe(createLevel(4, new Rng(seed)).kind);
        expect(m.variant!.name.length).toBeLessThanOrEqual(18);
        expect(m.variant!.blurb!.length, m.variant!.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
    }
    _setLocaleForTests('en');
    const m = mountGame(merge, 2, 5);
    for (let i = 0; i < 400 && !m.outcome; i++) {
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: ' ' }));
      m.run(0.5);
    }
    expect(m.outcome).not.toBe('');
    m.inst.destroy?.();
    m.root.remove();
  });
});

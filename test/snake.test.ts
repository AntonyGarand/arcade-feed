import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { snake } from '../src/games/snake';
import { COLS, makesDeadEnd, packWalls, ROWS, START_ROW } from '../src/games/snake/grid';
import { PACK, packAt } from '../src/games/snake/pack';
import type { Dir } from '../src/kits/gesture/gesture';
import {
  ahead,
  CHAIN_STEPS,
  CHAIN_TIERS,
  createLevel,
  GATE_OPEN,
  GHOST_STEPS,
  goalFor,
  grant,
  KINDS,
  maxSporesFor,
  PELLET_POINTS,
  rotFor,
  solid,
  speedFor,
  step,
  tick,
  turn,
  TWISTS,
  wallsFor,
  type KindId,
  type LevelOpts,
  type State,
} from '../src/games/snake/rules';
import { mountGame } from './support/mount';

const DIRS: Dir[] = [0, 1, 2, 3];
const BORDER = 2 * COLS + 2 * (ROWS - 2);

/** Cells the autopilot keeps off: its body, hazards, every gate, beetles and the rival (and, when wary, next to them). */
function blockedCells(s: State, wary: boolean) {
  const blocked = new Set([...s.body.slice(0, -1), ...s.spores, ...s.gates, ...s.rival]);
  for (const b of s.beetles) {
    blocked.add(b.at);
    if (wary) for (const d of DIRS) blocked.add(ahead(s, d, b.at));
  }
  if (wary && s.rival.length) for (const d of DIRS) blocked.add(ahead(s, d, s.rival[0]));
  return blocked;
}

/** Open cells reachable from `from` (capped). */
function room(s: State, from: number, blocked: Set<number>, cap: number) {
  const seen = new Set([from]);
  const todo = [from];
  while (todo.length && seen.size < cap) {
    const i = todo.pop()!;
    for (const d of DIRS) {
      const j = ahead(s, d, i);
      if (j < 0 || solid(s, j) || blocked.has(j) || seen.has(j)) continue;
      seen.add(j);
      todo.push(j);
    }
  }
  return seen.size;
}

/**
 * First move of a shortest path to the pellet or the golden one around walls and the body, unless
 * that move leads into a pocket smaller than the snake (then the roomiest move), unless it has been
 * circling for a while.
 */
function bfsMove(s: State, careful = s.sinceLast < 120, wary = careful): Dir {
  const blocked = blockedCells(s, wary);
  const first = new Map<number, Dir>();
  const todo: number[] = [];
  for (const d of DIRS) {
    if ((d + 2) % 4 === s.dir) continue;
    const j = ahead(s, d);
    if (j < 0 || solid(s, j) || blocked.has(j) || first.has(j)) continue;
    first.set(j, d);
    todo.push(j);
  }
  if (!todo.length) return wary ? bfsMove(s, careful, false) : s.dir;
  // Stuck circling for long: take the risk.
  const need = careful ? s.body.length + 2 : 0;
  const space = new Map(todo.map((j) => [first.get(j)!, room(s, j, blocked, need)]));
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k];
    const via = first.get(i)!;
    if ((i === s.pellet || i === s.gold) && space.get(via)! >= need) return via;
    for (const d of DIRS) {
      const j = ahead(s, d, i);
      if (j < 0 || solid(s, j) || blocked.has(j) || first.has(j)) continue;
      first.set(j, via);
      todo.push(j);
    }
  }
  return [...space.entries()].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

function autopilot(d: Difficulty, seed: number, opts?: KindId | LevelOpts) {
  const s = createLevel(d, new Rng(seed), opts);
  for (let i = 0; i < 6000; i++) {
    const want = bfsMove(s);
    if (want !== s.dir) turn(s, want);
    const ev = tick(s);
    if (ev.won) return { s, win: true };
    if (ev.dead) return { s, win: false };
  }
  throw new Error(`never ended ${s.kind} ${d} ${seed} pellet ${s.pellet} eaten ${s.eaten}`);
}

const wins = (d: Difficulty, opts: LevelOpts, seeds = 6) =>
  Array.from({ length: seeds }, (_, k) => autopilot(d, k + 1, opts)).filter((r) => r.win).length;

/** At least `need` clears among the first `seeds` (stops as soon as it has them: these loops are the suite's cost). */
function clears(d: Difficulty, opts: LevelOpts, need: number, seeds: number): boolean {
  let won = 0;
  for (let k = 1; k <= seeds && won < need; k++) if (autopilot(d, k, opts).win) won++;
  return won >= need;
}

describe('snake rules', () => {
  it('deals the same map and pellets from the same seed', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 20; seed++) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect(a.kind).toBe(b.kind);
        expect(a.map?.id).toBe(b.map?.id);
        expect(a.twist).toBe(b.twist);
        expect(a.walls).toEqual(b.walls);
        expect(a.gates).toEqual(b.gates);
        expect(a.portals).toEqual(b.portals);
        expect(a.beetles).toEqual(b.beetles);
        expect(a.rival).toEqual(b.rival);
        expect(a.pellet).toBe(b.pellet);
      }
    expect(autopilot(4, 12).s.steps).toBe(autopilot(4, 12).s.steps);
  });

  it('gets harder: more walls, more pellets, faster, quicker rot', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(wallsFor(d)).toBeGreaterThan(wallsFor(lo));
      expect(goalFor(d)).toBeGreaterThan(goalFor(lo));
      expect(speedFor(d)).toBeGreaterThan(speedFor(lo));
      expect(rotFor(d)).toBeLessThan(rotFor(lo));
    }
    expect(createLevel(1, new Rng(1), { kind: 'classic', map: null }).walls.filter(Boolean).length).toBe(BORDER);
    expect(createLevel(5, new Rng(1), { kind: 'classic', map: null }).walls.filter(Boolean).length).toBeGreaterThan(BORDER + 30);
  });

  it('keeps the start lane open and the pellet off walls, gates and the snake', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 40; seed++) {
        const s = createLevel(d, new Rng(seed));
        for (let c = 1; c < COLS - 1; c++) expect(s.walls[START_ROW * COLS + c]).toBe(false);
        expect(s.walls[s.pellet]).toBe(false);
        expect(s.gates).not.toContain(s.pellet);
        expect(s.body).not.toContain(s.pellet);
      }
  });

  it('ignores a turn straight back and moves one cell per step', () => {
    const s = createLevel(1, new Rng(2), { kind: 'classic', map: null });
    const head = s.body[0];
    turn(s, 3); // reverse: ignored
    step(s, 1 / speedFor(1) + 0.001);
    expect(s.body[0]).toBe(head + 1);
    turn(s, 2);
    tick(s);
    expect(s.body[0]).toBe(head + 1 + COLS);
  });

  it('is cleared by a shortest-path player at every level', () => {
    for (const d of LEVELS) {
      const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed, { kind: 'classic', map: null, twist: null }));
      expect(runs.filter((r) => r.win).length, `level ${d}`).toBeGreaterThanOrEqual(d === 5 ? 4 : 5);
      for (const { s } of runs.filter((r) => r.win)) {
        expect(s.eaten).toBe(goalFor(d));
        expect(s.score).toBeGreaterThanOrEqual(goalFor(d) * PELLET_POINTS);
      }
    }
  });

  it('dies on hitting a wall', () => {
    const s = createLevel(1, new Rng(3), { kind: 'classic', map: null });
    s.pellet = -1;
    let dead = false;
    for (let i = 0; i < COLS && !dead; i++) dead = tick(s).dead;
    expect(dead).toBe(true);
  });

  it('deals different kinds, maps and twists across seeds', () => {
    const kinds = new Set<string>();
    const maps = new Set<string>();
    const twists = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const s = createLevel(5, new Rng(seed));
      kinds.add(s.kind);
      if (s.map) maps.add(s.map.id);
      expect(s.twist).not.toBeNull();
      twists.add(s.twist!);
    }
    expect(kinds.size).toBe(KINDS.length);
    expect(maps.size).toBeGreaterThanOrEqual(8);
    expect(twists.size).toBe(TWISTS.length);
    for (let seed = 0; seed < 40; seed++) {
      const s = createLevel(1, new Rng(seed));
      expect(['classic', 'portals']).toContain(s.kind);
      expect(s.twist).toBeNull();
    }
  });

  it('deals every kind allowed at a level, and a shortest-path player can clear each', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const s0 = createLevel(d, new Rng(7), { kind: id, map: null });
        expect(s0.kind).toBe(id);
        for (let c = 1; c < COLS - 1; c++) expect(s0.walls[START_ROW * COLS + c], `${id} lane`).toBe(false);
        expect(wins(d, { kind: id, map: null, twist: null }), `${id} level ${d}`).toBeGreaterThanOrEqual(d === 5 ? 3 : 4);
      }
  });

  it('every kind with every twist can be cleared at Master', () => {
    for (const { id } of KINDS)
      for (const twist of TWISTS) expect(clears(5, { kind: id, map: null, twist }, 2, 6), `${id} + ${twist}`).toBe(true);
  });

  it('hand-made maps are well formed, connected and keep the start lane open', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((m) => m.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(packAt(d).length).toBeGreaterThanOrEqual(3);
    for (const m of PACK) {
      expect(m.rows.length, m.id).toBe(ROWS - 2);
      for (const r of m.rows) expect(r, m.id).toMatch(new RegExp(`^[.#]{${COLS - 2}}$`));
      expect(m.rows[START_ROW - 1], m.id).not.toContain('#');
      expect(m.min).toBeLessThanOrEqual(m.max);
      const walls = packWalls(m);
      const open = walls.flatMap((w, i) => (w ? [] : [i]));
      const seen = new Set([START_ROW * COLS + 3]);
      const todo = [...seen];
      while (todo.length) {
        const i = todo.pop()!;
        for (const j of [i - 1, i + 1, i - COLS, i + COLS].filter((k) => !walls[k] && !seen.has(k))) {
          seen.add(j);
          todo.push(j);
        }
      }
      expect(seen.size, m.id).toBe(open.length);
      // No 1-wide cul-de-sacs: every open cell has at least two ways out.
      expect(makesDeadEnd(walls, open), m.id).toBe(false);
      expect(m.name().length).toBeLessThanOrEqual(18);
    }
  });

  it('every hand-made map can be cleared at the levels it is dealt, with each kind it can host', () => {
    for (const m of PACK) {
      for (const d of [m.min, m.max]) expect(clears(d, { kind: 'classic', map: m.id, twist: null }, 2, 3), `${m.id} level ${d}`).toBe(true);
      // The other kinds and the twists at the hardest level the map is dealt at (tight maps only host the plain kinds).
      const d = m.max;
      const kinds = m.tight
        ? []
        : (['portals', 'runaway', 'mushrooms', 'rot'] as const).filter((k) => kindsAt(d, KINDS).some((o) => o.id === k));
      for (const kind of kinds) expect(clears(d, { kind, map: m.id, twist: null }, 1, 3), `${m.id} ${kind}`).toBe(true);
      for (const twist of d >= 4 ? TWISTS : [])
        expect(clears(d, { kind: 'classic', map: m.id, twist }, 1, 3), `${m.id} + ${twist}`).toBe(true);
    }
    // Tight maps only come with the plain kinds.
    const tight = Array.from({ length: 300 }, (_, seed) => createLevel(5, new Rng(seed))).filter((s) => s.map?.tight);
    expect(tight.length).toBeGreaterThan(0);
    for (const s of tight) expect(['classic', 'maze']).toContain(s.kind);
  });

  it('kinds bring their own twist', () => {
    const p = createLevel(3, new Rng(5), { kind: 'portals', map: null });
    expect(p.portals.length).toBe(4);
    const b = createLevel(5, new Rng(5), { kind: 'beetles', map: null, twist: null });
    expect(b.beetles.length).toBe(3);
    const m = createLevel(3, new Rng(5), { kind: 'maze', map: null });
    expect(m.walls.filter(Boolean).length).toBeGreaterThan(BORDER);
    // A shrinking arena closes in as pellets are eaten.
    expect(autopilot(3, 3, { kind: 'shrink', twist: null }).s.ring).toBe(1);
    expect(autopilot(5, 3, { kind: 'shrink', twist: null }).s.ring).toBe(2);
    // Mushrooms sprout as you eat; gates exist; the rival is on the field.
    expect(autopilot(3, 3, { kind: 'mushrooms', map: null }).s.spores.length).toBeGreaterThan(5);
    for (let seed = 1; seed <= 3; seed++)
      expect(autopilot(5, seed, { kind: 'mushrooms', map: null }).s.spores.length).toBeLessThanOrEqual(maxSporesFor(5));
    expect(createLevel(4, new Rng(3), { kind: 'gates' }).gates.length).toBeGreaterThanOrEqual(6);
    for (let seed = 1; seed < 20; seed++) expect(createLevel(4, new Rng(seed), { kind: 'rival' }).rival.length).toBe(4);
  });

  it('a portal carries the head to its partner, same heading', () => {
    const s = createLevel(3, new Rng(5), { kind: 'portals', map: null });
    const [a, b] = s.portals;
    expect(ahead(s, 1, a - 1)).toBe(b + 1);
    expect(ahead(s, 2, b - COLS)).toBe(a + COLS);
  });

  it('runaway pellets hop away from a close head', () => {
    const s = createLevel(3, new Rng(5), 'runaway');
    let hops = 0;
    for (let i = 0; i < 3000 && s.eaten < s.goal; i++) {
      const want = bfsMove(s);
      if (want !== s.dir) turn(s, want);
      const ev = tick(s);
      if (ev.hopped) hops++;
      if (ev.dead || ev.won) break;
    }
    expect(hops).toBeGreaterThan(0);
  });

  it('a pellet left too long rots into a deadly mushroom', () => {
    const s = createLevel(3, new Rng(2), { kind: 'rot', map: null, twist: null });
    expect(s.rotLeft).toBe(rotFor(3));
    // Put the pellet off the lane, far from the head, and let it run out.
    const at = (START_ROW - 4) * COLS + COLS - 3;
    s.walls[at] = false;
    s.pellet = at;
    s.rotLeft = 1;
    const ev = tick(s);
    expect(ev.dead).toBe(false);
    expect(ev.rotted).toBe(at);
    expect(s.spores).toContain(at);
    expect(s.pellet).not.toBe(at);
    expect(s.rotLeft).toBe(rotFor(3));
    // Driving into a mushroom ends the run.
    const t = createLevel(1, new Rng(1), { kind: 'classic', map: null });
    t.spores.push(t.body[0] + 1);
    expect(tick(t).dead).toBe(true);
  });

  it('gates shut on a timer, never on the snake, and kill when shut', () => {
    // The gates sit off the start lane: they shut when their timer runs out.
    const s = createLevel(4, new Rng(3), { kind: 'gates', map: null, twist: null });
    s.pellet = -1;
    expect(s.gateOpen).toBe(true);
    expect(s.gateIn).toBe(GATE_OPEN);
    s.gateIn = 1;
    expect(tick(s).dead).toBe(false);
    expect(s.gateOpen).toBe(false);
    expect(s.gates.every((i) => s.shut[i] && solid(s, i))).toBe(true);
    // A gate under the snake stays open until the body has left it.
    const t = createLevel(4, new Rng(3), { kind: 'gates', map: null, twist: null });
    t.pellet = -1;
    const g = t.body[0] + 1;
    t.gates = [g];
    t.gateIn = 1;
    tick(t);
    expect(t.gateOpen).toBe(false);
    expect(t.shut[g]).toBe(false);
    for (let i = 0; i < 4; i++) tick(t);
    expect(t.shut[g]).toBe(true);
    // Running into a shut gate ends the run.
    const u = createLevel(4, new Rng(3), { kind: 'gates', map: null, twist: null });
    u.shut[u.body[0] + 1] = true;
    expect(tick(u).dead).toBe(true);
  });

  it('the rival snake chases the pellet and can steal it', () => {
    let stolen = 0;
    for (let seed = 1; seed <= 6 && !stolen; seed++) {
      const s = createLevel(5, new Rng(seed), { kind: 'rival', map: null, twist: null });
      // Stand still in a loop far from the pellet: the rival gets there first.
      for (let i = 0; i < 200 && !stolen; i++) {
        turn(s, s.body[0] % COLS >= COLS - 3 ? 3 : s.body[0] % COLS <= 2 ? 1 : s.dir);
        const ev = tick(s);
        if (ev.dead) break;
        if (ev.stolen) stolen++;
      }
    }
    expect(stolen).toBeGreaterThan(0);
  });

  it('a quick chain unlocks a golden pellet, then slow motion, then ghost', () => {
    const s = createLevel(2, new Rng(4), { kind: 'classic', map: null });
    const perks: string[] = [];
    for (let i = 0; i < 400 && perks.length < 3; i++) {
      // Keep the next pellet right in front of the head so every bite is quick.
      if (s.pellet >= 0 && i % 3 === 0) {
        const j = ahead(s, s.dir);
        if (j >= 0 && !s.walls[j] && !s.body.includes(j)) s.pellet = j;
      }
      const want = bfsMove(s);
      if (want !== s.dir) turn(s, want);
      const ev = tick(s);
      expect(ev.dead).toBe(false);
      if (ev.perk) perks.push(ev.perk);
      if (ev.won) {
        s.eaten = 0;
        s.pellet = -1;
      }
    }
    expect(perks).toEqual(['gold', 'slow', 'ghost']);
    expect(s.chain).toBeGreaterThanOrEqual(CHAIN_TIERS[2]);
  });

  it('a chain breaks after too many steps without a bite', () => {
    const s = createLevel(1, new Rng(2), { kind: 'classic', map: null });
    s.chain = 4;
    s.tier = 1;
    s.pellet = -1;
    s.gold = -1;
    let ended = false;
    for (let i = 0; i <= CHAIN_STEPS && !ended; i++) {
      turn(s, bfsMove(s));
      ended = tick(s).chainEnd;
    }
    expect(ended).toBe(true);
    expect(s.chain).toBe(0);
  });

  it('slow motion slows the steps; a ghost slips through inner walls and squashes beetles', () => {
    const a = createLevel(3, new Rng(1), { kind: 'classic', twist: null });
    const b = createLevel(3, new Rng(1), { kind: 'classic', twist: null });
    grant(b, 'slow');
    step(a, 1);
    step(b, 1);
    expect(b.steps).toBeLessThan(a.steps);

    const s = createLevel(3, new Rng(1), 'beetles');
    grant(s, 'ghost');
    expect(s.ghost).toBe(GHOST_STEPS);
    const head = s.body[0];
    s.walls[head + 1] = true;
    s.beetles = [{ at: head + 2, dir: 0 }];
    s.pellet = -1;
    expect(tick(s).dead).toBe(false);
    const ev = tick(s);
    expect(ev.dead).toBe(false);
    expect(ev.squashed).toBe(head + 2);
    expect(s.beetles.length).toBe(0);
  });
});

describe('snake card', () => {
  it('names the kind of map and its twist on the start gate, short enough in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      const seen = new Set<string>();
      for (const d of [3, 4, 5] as Difficulty[])
        for (let seed = 1; seed <= 60; seed++) {
          const m = mountGame(snake, d, seed);
          expect(m.variant).not.toBeNull();
          const v = m.variant!;
          seen.add(v.id);
          expect(v.name.length, v.name).toBeLessThanOrEqual(18);
          expect((v.blurb ?? '').length, v.blurb).toBeLessThanOrEqual(60);
          m.inst.destroy?.();
          m.root.remove();
        }
      expect(seen.size).toBeGreaterThanOrEqual(8);
    }
    _setLocaleForTests('en');
  });
});

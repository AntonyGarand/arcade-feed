import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { tilt as def } from '../src/games/tilt';
import { DOOR, FLOOR, GATE_R, ICE, MUD, PIT, WALL, type Cell, generate } from '../src/games/tilt/maps';
import { PACK } from '../src/games/tilt/pack';
import {
  BALL_R,
  COMBO_TIERS,
  createLevel,
  finalScore,
  GEM_POINTS,
  gemsLeft,
  gapFor,
  GHOST_S,
  grant,
  KINDS,
  type KindId,
  lightFor,
  LIFE_POINTS,
  livesFor,
  nextPath,
  secPerCellFor,
  slideSpeedFor,
  type State,
  step,
  TIME_BONUS,
  TIME_POINTS,
} from '../src/games/tilt/rules';
import { mountGame } from './support/mount';
const DT = 1 / 60;

const tile = (s: State, x: number, y: number) => (x < 0 || y < 0 || x >= s.cols || y >= s.rows ? WALL : s.tiles[y * s.cols + x]);

/** Can the ball sit at (x, y) with a margin, clear of walls, pits, shut doors, bumpers and sliding walls? */
function safe(s: State, x: number, y: number, blocked: (x: number, y: number) => boolean) {
  const r = BALL_R + 0.07;
  for (let cy = Math.floor(y - r); cy <= Math.floor(y + r); cy++)
    for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
      const t = tile(s, cx, cy);
      if (t === WALL || t === PIT || (t === DOOR && !s.held) || blocked(cx, cy)) return false;
      if (s.bumpers.some((b) => b.x === cx && b.y === cy)) return false;
    }
  return true;
}

function clear(s: State, a: { x: number; y: number }, b: { x: number; y: number }, blocked: (x: number, y: number) => boolean) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1);
  for (let i = 1; i <= n; i++) if (!safe(s, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, blocked)) return false;
  return true;
}

/**
 * Tilt like a careful player: plan the next gem, key or the goal on the grid, aim at the farthest cell
 * of the path in clear sight, and ease off in time to stop there. `sloppy` adds wobble and caution.
 */
function pilot(s: State, sloppy: number, noise: Rng) {
  s.tx = s.ty = 0;
  if (s.falling) return;
  const from: Cell = { x: Math.floor(s.x), y: Math.floor(s.y) };
  const path = nextPath(s, from);
  if (!path.length) return;
  const centre = (c: Cell) => ({ x: c.x + 0.5, y: c.y + 0.5 });
  const walls = (_x: number, y: number) => s.slides.some((sl) => sl.y === y);
  const k = path.findIndex((c) => walls(c.x, c.y));
  if (k >= 0 && Math.abs(path[k].y + 0.5 - s.y) < 1.6) return cross(s, path, k);
  let j = Math.min(1, path.length - 1);
  for (let q = path.length - 1; q > j; q--)
    if (q <= 8 && clear(s, s, centre(path[q]), walls)) {
      j = q;
      break;
    }
  const t = centre(path[j]);
  const dx = t.x - s.x;
  const dy = t.y - s.y;
  const d = Math.hypot(dx, dy);
  const ground = tile(s, from.x, from.y);
  const brake = ground === ICE ? 2.8 : ground === MUD ? 3 : 6;
  const cap = (s.kind === 'pits' || s.kind === 'ice' ? 4.2 : 5.5) * (1 - sloppy * 0.45);
  const v = d < 0.05 ? 0 : Math.min(cap, Math.sqrt(2 * brake * Math.max(0, d - 0.08)) + (j === path.length - 1 ? 0 : 0.5));
  const want = d < 0.05 ? { x: 0, y: 0 } : { x: (dx / d) * v, y: (dy / d) * v };
  let tx = (want.x - s.vx) * 1.4 + (noise.next() - 0.5) * sloppy;
  let ty = (want.y - s.vy) * 1.4 + (noise.next() - 0.5) * sloppy;
  const m = Math.hypot(tx, ty);
  if (m > 1) {
    tx /= m;
    ty /= m;
  }
  s.tx = tx;
  s.ty = ty;
}

/** Slip through a sliding wall: ride along under its gap, then push through while it's lined up. */
function cross(s: State, path: Cell[], k: number) {
  const row = path[k].y;
  const sl = s.slides.find((q) => q.y === row)!;
  const side = k > 0 ? Math.sign(row - Math.floor(s.y)) : Math.sign(path[k + 1]?.y - row || -1);
  const hold = row + 0.5 - side;
  // Ride only over the widest run of columns that is safe on both sides of the wall (pits line some lanes).
  let lo = 0;
  let hi = 0;
  for (let x = sl.x0, run = -1; x <= sl.x1; x++) {
    const ok = x < sl.x1 && tile(s, x, Math.floor(hold)) === 0 && tile(s, x, row + side) === 0;
    if (ok && run < 0) run = x;
    if (!ok && run >= 0) {
      if (x - run > hi - lo) [lo, hi] = [run, x];
      run = -1;
    }
  }
  lo += BALL_R + 0.15;
  hi -= BALL_R + 0.15;
  const gv = sl.dir * sl.speed;
  const mid = sl.at + sl.gap / 2;
  const aim = Math.max(lo, Math.min(hi, mid + gv * 0.15));
  const inside = Math.abs(s.y - (row + 0.5)) < 0.5 + BALL_R;
  const lined = Math.abs(mid - s.x) < sl.gap / 2 - BALL_R - 0.06 && mid > lo - 0.1 && mid < hi + 0.1;
  // Match the gap's pace, but never run at a pit faster than you can stop.
  let vx = (aim === mid + gv * 0.15 ? gv : 0) + (aim - s.x) * 5;
  const space = vx < 0 ? s.x - lo : hi - s.x;
  vx = Math.sign(vx) * Math.min(Math.abs(vx), Math.sqrt(2 * 5 * Math.max(0, space)));
  const safeGap = mid > lo - 0.1 && mid < hi + 0.1;
  const vy = lined || (inside && safeGap) ? side * 3.5 : (hold - s.y) * 5;
  let tx = (vx - s.vx) * 1.4;
  let ty = (vy - s.vy) * 1.4;
  const m = Math.hypot(tx, ty);
  if (m > 1) {
    tx /= m;
    ty /= m;
  }
  s.tx = tx;
  s.ty = ty;
}

function autopilot(d: Difficulty, seed: number, kind?: KindId, source?: string, sloppy = 0) {
  const s = createLevel(d, new Rng(seed), kind, source);
  const noise = new Rng(seed * 7 + 1);
  const falls = { n: 0 };
  for (let f = 0; f * DT < 400; f++) {
    // Every other frame is plenty (planning is most of this suite's time).
    if (f % 2 === 0) pilot(s, sloppy, noise);
    const ev = step(s, DT);
    if (ev.fell) falls.n++;
    if (ev.won) return { s, win: true, falls: falls.n };
    if (ev.over) break;
  }
  return { s, win: false, falls: falls.n };
}

/** An empty walled room (13 × 16) with the ball at (x, y), and all the time in the world. */
function room(x = 6.5, y = 8.5): State {
  const s = createLevel(1, new Rng(1), 'bumpers', 'arcade');
  s.tiles = s.tiles.map((_t, i) =>
    i % s.cols === 0 || i % s.cols === s.cols - 1 || i < s.cols || i >= s.cols * (s.rows - 1) ? WALL : FLOOR,
  );
  Object.assign(s, { gems: [], keys: [], bumpers: [], checks: [], slides: [], x, y, spawn: { x, y }, limit: 999, left: 999 });
  s.goal = { x: 1, y: 1 };
  return s;
}
const put = (s: State, x: number, y: number, t: number) => (s.tiles[y * s.cols + x] = t);
/** Roll for `secs` seconds with a fixed tilt. */
function roll(s: State, tx: number, ty: number, secs: number) {
  const evs = [];
  s.tx = tx;
  s.ty = ty;
  for (let t = 0; t < secs; t += DT) evs.push(step(s, DT));
  return evs;
}

describe('tilt boards', () => {
  it('deals the same board from the same seed, and different ones across seeds', () => {
    const a = createLevel(3, new Rng(42));
    const b = createLevel(3, new Rng(42));
    expect([a.kind, a.map, a.tiles, a.gems, a.keys, a.slides, a.limit]).toEqual([
      b.kind,
      b.map,
      b.tiles,
      b.gems,
      b.keys,
      b.slides,
      b.limit,
    ]);
    const boards = new Set([1, 2, 3, 4, 5, 6].map((k) => createLevel(3, new Rng(42 + k)).tiles.join('')));
    expect(boards.size).toBeGreaterThan(3);
    expect(generate(new Rng(9), 4, 'maze')).toEqual(generate(new Rng(9), 4, 'maze'));
  });

  it('has a hand-made pack of 12+ well-formed boards covering every kind', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((m) => m.id)).size).toBe(PACK.length);
    for (const m of PACK) {
      expect(
        m.rows.every((r) => r.length === m.rows[0].length),
        m.id,
      ).toBe(true);
      const all = m.rows.join('');
      expect([all.split('S').length - 1, all.split('G').length - 1], m.id).toEqual([1, 1]);
      expect(all.split('').filter((c) => c === '*' || c === '+').length, m.id).toBeGreaterThanOrEqual(3);
      expect(m.rows[0] + m.rows.at(-1), m.id).toMatch(/^#+$/);
      expect(m.min).toBeLessThanOrEqual(m.max);
    }
    for (const k of KINDS)
      expect(
        PACK.some((m) => m.kind === k.id),
        k.id,
      ).toBe(true);
    // Master has its own hand-made boards in most kinds.
    expect(new Set(PACK.filter((m) => m.max === 5).map((m) => m.kind)).size).toBeGreaterThanOrEqual(6);
  });

  it('gets harder: fewer balls, a tighter clock, darker, narrower and faster walls, bigger mazes', () => {
    for (const d of LEVELS.slice(1)) {
      const p = (d - 1) as Difficulty;
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor(p));
      expect(secPerCellFor(d)).toBeLessThan(secPerCellFor(p));
      expect(lightFor(d)).toBeLessThan(lightFor(p));
      expect(gapFor(d)).toBeLessThan(gapFor(p));
      expect(slideSpeedFor(d)).toBeGreaterThan(slideSpeedFor(p));
      const size = (x: Difficulty) => {
        const b = generate(new Rng(3), x, 'maze');
        return b.cols * b.rows;
      };
      expect(size(d)).toBeGreaterThanOrEqual(size(p));
    }
    // Master's pit bridges are one cell wide: most of the board is void.
    const b = generate(new Rng(4), 5, 'pits');
    expect(b.tiles.filter((t) => t === FLOOR).length).toBeLessThan(b.cols * b.rows * 0.35);
  });

  it('deals every kind, names it on the gate, and lights only the dark ones', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBe(kindsAt(4, KINDS).length);
    expect(kindsAt(5, KINDS).length).toBeGreaterThanOrEqual(6);
    expect(createLevel(3, new Rng(1), 'dark').light).toBe(lightFor(3));
    expect(createLevel(3, new Rng(1), 'maze').light).toBe(0);
    for (let seed = 0; seed < 12; seed++) {
      const m = mountGame(def, 4, seed);
      expect(m.variant?.id).toBe(createLevel(4, new Rng(seed)).kind);
      expect(m.variant!.name.length).toBeLessThanOrEqual(18);
      expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
      m.inst.destroy?.();
      m.root.remove();
    }
  });
});

describe('tilt physics', () => {
  it('rolls with momentum: ice glides farther, mud holds the ball back', () => {
    const glide = (t: number) => {
      const s = room(1.5, 8.5);
      for (let x = 1; x < 12; x++) put(s, x, 8, t);
      roll(s, 1, 0, 0.35);
      roll(s, 0, 0, 1.5);
      return s.x;
    };
    expect(glide(ICE)).toBeGreaterThan(glide(FLOOR) + 0.3);
    expect(glide(MUD)).toBeLessThan(glide(FLOOR) - 0.3);
    const s = room();
    roll(s, 0, -1, 3);
    expect(s.y).toBeCloseTo(1 + BALL_R, 1);
  });

  it('a pit costs a ball and sends it back to the last checkpoint; the last ball ends the run', () => {
    const s = room(3.5, 8.5);
    put(s, 6, 8, PIT);
    s.checks = [{ x: 4, y: 8, on: false }];
    const evs = roll(s, 1, 0, 0.8);
    expect(evs.some((e) => e.check)).toBe(true);
    expect(evs.some((e) => e.fell)).toBe(true);
    expect(s.lives).toBe(livesFor(1) - 1);
    roll(s, 0, 0, 1);
    expect([s.x, s.y]).toEqual([4.5, 8.5]);
    s.lives = 1;
    const last = roll(s, 1, 0, 0.8);
    expect(last.some((e) => e.over)).toBe(true);
    expect(s.done).toBe('fell');
  });

  it('a door needs a key; a gate lets the ball through one way only', () => {
    const s = room(3.5, 8.5);
    for (let y = 1; y < s.rows - 1; y++) put(s, 6, y, DOOR);
    roll(s, 1, 0, 1.5);
    expect(s.x).toBeLessThan(6);
    s.keys = [{ x: 5.5, y: 8.5, got: false }];
    const evs = roll(s, 1, 0, 1.5);
    expect(evs.some((e) => e.key)).toBe(true);
    expect(evs.some((e) => e.door)).toBe(true);
    expect(s.x).toBeGreaterThan(7);
    const g = room(3.5, 8.5);
    for (let y = 1; y < g.rows - 1; y++) put(g, 6, y, GATE_R);
    roll(g, 1, 0, 1.2);
    expect(g.x).toBeGreaterThan(7);
    roll(g, -1, 0, 2);
    expect(g.x).toBeGreaterThan(7);
  });

  it('bumpers kick, sliding walls block except at their moving gap', () => {
    const s = room(6.5, 10.5);
    s.bumpers = [{ x: 6, y: 8, flash: 0 }];
    const evs = roll(s, 0, -0.3, 1.5);
    expect(evs.some((e) => e.bump)).toBe(true);
    expect(s.y).toBeGreaterThan(9.5);
    const w = room(6.5, 10.5);
    w.slides = [{ y: 8, x0: 1, x1: 12, gap: 1.5, at: 1, dir: 1, speed: 0 }];
    roll(w, 0, -1, 1.5);
    expect(w.y).toBeGreaterThan(9);
    w.slides[0].at = 5.75;
    roll(w, 0, -1, 1.5);
    expect(w.y).toBeLessThan(7);
  });

  it('runs out of time', () => {
    const s = room();
    s.left = 0.5;
    const evs = roll(s, 0, 0, 1);
    expect(evs.some((e) => e.over)).toBe(true);
    expect(s.done).toBe('time');
  });

  it('gems in a row add time, then a ghost ball that floats over pits, then a gem magnet', () => {
    const s = room(1.5, 8.5);
    s.left = 50;
    s.limit = 60;
    s.gems = Array.from({ length: COMBO_TIERS[2] }, (_, i) => ({ x: 2.5 + i * 0.5, y: 8.5, got: false }));
    const powers: string[] = [];
    for (const e of roll(s, 1, 0, 1.5)) if (e.power) powers.push(e.power);
    expect(powers).toEqual(['time', 'ghost', 'magnet']);
    expect(s.left).toBeGreaterThan(50 + TIME_BONUS - 1.6);
    expect(s.ghost).toBeGreaterThan(GHOST_S - 1.6);
    const p = room(3.5, 8.5);
    put(p, 5, 8, PIT);
    grant(p, 'ghost');
    expect(roll(p, 1, 0, 0.5).some((e) => e.fell)).toBe(false);
    const m = room(3.5, 8.5);
    m.gems = [{ x: 5.5, y: 10, got: false }];
    grant(m, 'magnet');
    roll(m, 0, 0, 1.5);
    expect(gemsLeft(m)).toBe(0);
  });
});

describe('tilt is clearable', () => {
  it('every pack board can be cleared at both ends of its range, picking up every gem', () => {
    for (const m of PACK)
      for (const d of new Set([m.min, m.max])) {
        const r = autopilot(d, 5, m.kind, m.id);
        expect(r.win, `${m.id} level ${d}`).toBe(true);
        expect(gemsLeft(r.s), `${m.id} level ${d}`).toBe(0);
      }
  });

  it('every kind of generated board can be cleared at every level it is dealt', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        // One clear is proof enough; try a few boards before giving up.
        const tries = [1, 2, 3].findIndex((k) => autopilot(d, k * 13 + d, id, 'gen').win);
        expect(tries, `${id} level ${d}`).toBeGreaterThanOrEqual(0);
      }
  });

  it('a clean, fast run earns ★★★ at every level; a slow or careless one does not', () => {
    for (const d of LEVELS) {
      const [two, three] = def.stars(d);
      const runs = [1, 2, 3, 4].map((k) => autopilot(d, k * 29 + d));
      const wins = runs.filter((r) => r.win);
      expect(wins.length, `level ${d}`).toBeGreaterThanOrEqual(3);
      expect(Math.max(...wins.map((r) => r.s.score)), `level ${d}`).toBeGreaterThanOrEqual(three);
      // Every gem and no fall, but the clock nearly gone: not three. Fast but no gems: not two.
      const s = createLevel(d, new Rng(d));
      for (const q of s.gems) q.got = true;
      s.left = s.limit * 0.1;
      expect(finalScore(s), `level ${d}`).toBeLessThan(three);
      for (const q of s.gems) q.got = false;
      s.left = s.limit * 0.7;
      expect(finalScore(s), `level ${d}`).toBeLessThan(two);
      expect(GEM_POINTS + TIME_POINTS + LIFE_POINTS * livesFor(d)).toBeGreaterThan(three);
    }
  });

  it('steps up from Easy to Hard: more pits, less clock to spare, and three stars take a quicker run', () => {
    const at = (d: Difficulty) => {
      const boards = kindsAt(1, KINDS).flatMap(({ id }) => [1, 2, 3, 4].map((k) => createLevel(d, new Rng(k), id, 'gen')));
      const pits = boards.reduce((t, s) => t + (s.kind === 'pits' ? 0 : s.tiles.filter((x) => x === PIT).length), 0);
      return { pits, three: def.stars(d)[1] - GEM_POINTS - LIFE_POINTS * livesFor(d), sec: secPerCellFor(d) };
    };
    const [easy, medium, hard] = [at(1), at(2), at(3)];
    expect(easy.pits).toBe(0);
    expect(medium.pits).toBeGreaterThan(20);
    expect(hard.pits).toBeGreaterThan(medium.pits * 1.5);
    expect(medium.sec).toBeLessThan(easy.sec * 0.75);
    expect(hard.sec).toBeLessThan(medium.sec * 0.75);
    // Three stars want this share of the clock left.
    for (const l of [easy, medium]) expect(l.three).toBeGreaterThan(TIME_POINTS * 0.5);
    expect(hard.three).toBeGreaterThan(TIME_POINTS * 0.4);
  });

  it('Easy forgives a wobbly hand; Master does not hand out time', () => {
    const easy = [1, 2, 3, 4].map((k) => autopilot(1, k * 7, undefined, undefined, 1));
    expect(easy.every((r) => r.win)).toBe(true);
    const share = (d: Difficulty) => {
      const runs = [1, 2, 3, 4].map((k) => autopilot(d, k * 11 + d)).filter((r) => r.win);
      return runs.reduce((t, r) => t + r.s.left / r.s.limit, 0) / runs.length;
    };
    expect(share(5)).toBeLessThan(share(1) - 0.2);
  });
});

describe('tilt card', () => {
  it('tilts from the keyboard when mounted, and only claims its keys', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(def, d, 9);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).toMatch(/gem/);
      for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'w', 'a']) {
        expect(m.inst.onKey!(new KeyboardEvent('keydown', { key }))).toBe(true);
        m.run(0.2);
        m.inst.onKey!(new KeyboardEvent('keyup', { key }));
      }
      expect(m.outcome).toBe('');
      expect(m.inst.onKey!(new KeyboardEvent('keydown', { key: 'q' }))).toBe(false);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('runs out the clock when left alone', () => {
    const m = mountGame(def, 5, 3);
    m.run(300);
    expect(m.outcome).toBe('lose');
    m.inst.destroy?.();
    m.root.remove();
  });
});

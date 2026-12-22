/**
 * Tilt: roll a marble through a maze by tilting the board. Pure logic: the physics runs in cell units
 * (a cell is 1 × 1), so boards of any size share one feel; the card scales them to fit.
 */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { Combo } from '../../kits/combo/combo';
import { PACK } from './pack';
import {
  bfs,
  type Board,
  type Cell,
  DOOR,
  GATE_DIRS,
  GATE_D,
  GATE_L,
  GATE_R,
  GATE_U,
  generate,
  ICE,
  type KindId,
  MUD,
  parseMap,
  PIT,
  type Slide,
  WALL,
} from './maps';

export { type KindId } from './maps';

/** Playfield in world units (the board is scaled to fit and centred). */
export const W = 300;
export const H = 400;
/** Ball radius, bumper radius and the goal's catch radius, in cells. */
export const BALL_R = 0.3;
export const BUMPER_R = 0.32;
export const GOAL_R = 0.42;
/** Tilt pull at full tilt (cells/s²), rolling friction (1/s) and top speed (cells/s). */
const ACC = 12;
const FRICTION = 1.3;
const VMAX = 7.5;
/** Ice: less grip and almost no friction. Mud: sluggish and sticky. */
const SURFACE: Record<number, [acc: number, friction: number]> = { [ICE]: [0.5, 0.15], [MUD]: [0.6, 5] };
/** Wall bounce (0: dead, 1: perfect) and a bumper's kick (cells/s). */
const BOUNCE = 0.35;
const BUMP_V = 5.5;
/** Seconds a fall takes before the ball comes back at the last checkpoint. */
export const FALL_S = 0.8;
/** Score: every gem (shared out), the clock left (as a share of the limit) and each ball left. */
export const GEM_POINTS = 500;
export const TIME_POINTS = 400;
export const LIFE_POINTS = 50;
/** Gems in a row (each within the window of the last, without a fall) that fire a power. */
const COMBO_WINDOW = 4;
export const COMBO_TIERS = [3, 5, 8] as const;
const TIER_POWERS = ['time', 'ghost', 'magnet'] as const;
export type Power = (typeof TIER_POWERS)[number];
/** Seconds the clock gains, the ghost floats over pits, and the magnet pulls gems (from this far, in cells). */
export const TIME_BONUS = 5;
export const GHOST_S = 5;
export const MAGNET_S = 10;
const MAGNET_R = 3;

/** Balls per run. */
export const livesFor = (d: Difficulty) => byLevel(d, [5, 4, 3, 3, 3]);
/** Seconds allowed per cell of the planned route, and the slack on top: the clock tightens steeply. */
export const secPerCellFor = (d: Difficulty) => byLevel(d, [0.6, 0.42, 0.3, 0.26, 0.22]);
const slackFor = (d: Difficulty) => byLevel(d, [8, 5, 3, 3, 3]);
/** How far the light reaches in the dark (cells). */
export const lightFor = (d: Difficulty) => byLevel(d, [4.5, 4, 3.4, 3, 2.6]);
/** Sliding walls: gap width (cells) and speed (cells/s). */
export const gapFor = (d: Difficulty) => byLevel(d, [3, 2.5, 2.1, 1.9, 1.7]);
export const slideSpeedFor = (d: Difficulty) => byLevel(d, [1.1, 1.5, 1.9, 2.2, 2.5]);
export const parFor = (d: Difficulty) => byLevel(d, [16, 21, 25, 30, 32]);

/** The kinds of board a level can deal; kinds slower to cross get a little more time per cell. */
export const KINDS = [
  { id: 'maze', weight: 2, pace: 1.12 },
  { id: 'ice', pace: 1.05 },
  { id: 'pits', pace: 1.2 },
  { id: 'slide', pace: 1.2 },
  { id: 'dark', min: 2, pace: 1.55 },
  { id: 'keys', min: 2, pace: 1.55 },
  { id: 'bumpers', pace: 0.92 },
] as const satisfies readonly (Kind & { id: KindId; pace: number })[];

/** A pickup (gem or key), its centre in cells. */
interface Item {
  x: number;
  y: number;
  got: boolean;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The pack map's id, or '' for a generated board. */
  map: string;
  cols: number;
  rows: number;
  /** Tiles, row-major (doors become floor once opened). */
  tiles: number[];
  goal: Cell;
  /** Ball centre and velocity (cells, cells/s). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Tilt, each axis in [-1, 1] (length at most 1). */
  tx: number;
  ty: number;
  gems: Item[];
  keys: Item[];
  /** Keys in hand. */
  held: number;
  checks: (Cell & { on: boolean })[];
  bumpers: (Cell & { flash: number })[];
  slides: Slide[];
  /** Where the ball comes back after a fall. */
  spawn: { x: number; y: number };
  lives: number;
  time: number;
  /** The clock: its full length and what's left. */
  limit: number;
  left: number;
  /** Seconds left of a fall (0: rolling), and the pit it fell in. */
  falling: number;
  fallAt: { x: number; y: number };
  /** Seconds left of the ghost (floats over pits) and the magnet. */
  ghost: number;
  magnet: number;
  combo: Combo;
  score: number;
  /** Light radius (cells) in the dark; 0 when the lights are on. */
  light: number;
  done: '' | 'won' | 'time' | 'fell';
}

export interface StepEvents {
  /** Gems picked up this step, with the combo count after each. */
  gems: { x: number; y: number; count: number }[];
  key: Cell | null;
  door: Cell | null;
  check: Cell | null;
  bump: { x: number; y: number } | null;
  /** Speed into a wall this step (0: none). */
  wall: number;
  fell: boolean;
  respawn: boolean;
  tier: number;
  power: Power | null;
  won: boolean;
  over: boolean;
}

const tileAt = (s: Pick<State, 'cols' | 'rows' | 'tiles'>, x: number, y: number) =>
  x < 0 || y < 0 || x >= s.cols || y >= s.rows ? WALL : s.tiles[y * s.cols + x];

/** Deal a level: the kind, a pack map or a generated board, and the clock for its route. */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, source?: string): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const maps = PACK.filter((m) => m.kind === kind && d >= m.min && d <= m.max);
  const pick =
    source === 'gen' ? null : source ? (PACK.find((m) => m.id === source) ?? null) : maps.length && rng.chance(0.5) ? rng.pick(maps) : null;
  const b: Board = pick ? parseMap(pick.rows) : generate(rng, d, kind);
  for (const sl of b.slides) {
    sl.gap = gapFor(d);
    sl.speed = slideSpeedFor(d) * (0.85 + rng.next() * 0.3);
    sl.at = Math.max(sl.x0, Math.min(sl.x1 - sl.gap, sl.at));
    sl.dir = rng.chance(0.5) ? 1 : -1;
  }
  const c = (q: Cell) => ({ x: q.x + 0.5, y: q.y + 0.5 });
  const s: State = {
    d,
    kind,
    map: pick?.id ?? '',
    cols: b.cols,
    rows: b.rows,
    tiles: b.tiles,
    goal: b.goal,
    ...c(b.start),
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    gems: b.gems.map((q) => ({ ...c(q), got: false })),
    keys: b.keys.map((q) => ({ ...c(q), got: false })),
    held: 0,
    checks: b.checks.map((q) => ({ ...q, on: false })),
    bumpers: b.bumpers.map((q) => ({ ...q, flash: 0 })),
    slides: b.slides,
    spawn: c(b.start),
    lives: livesFor(d),
    time: 0,
    limit: 0,
    left: 0,
    falling: 0,
    fallAt: c(b.start),
    ghost: 0,
    magnet: 0,
    combo: new Combo({ tiers: COMBO_TIERS, window: COMBO_WINDOW }),
    score: 0,
    light: kind === 'dark' ? lightFor(d) : 0,
    done: '',
  };
  const pace = (KINDS.find((k) => k.id === kind)?.pace ?? 1) * (pick?.pace ?? 1);
  // Sliding walls: some waiting for each gap to come round.
  const wait = s.slides.reduce((t, sl) => t + ((sl.x1 - sl.x0 - sl.gap) / sl.speed) * 0.6, 0);
  const route = routeOf(s);
  s.limit = s.left = Math.round((route.cells + route.turns * TURN_CELLS) * secPerCellFor(d) * pace + wait + slackFor(d));
  return s;
}

// ---------------------------------------------------------------------------------------------------
// Routes: which cells the ball can roll between, the next thing worth rolling to, and the whole tour.

/** How far a route may go: through one-way gates, and through doors (with a key in hand). */
interface Reach {
  gates: boolean;
  doors: boolean;
}

/** Can the ball roll from cell a to its neighbour b? */
function canStep(s: State, ax: number, ay: number, bx: number, by: number, r: Reach): boolean {
  const ta = tileAt(s, ax, ay);
  const tb = tileAt(s, bx, by);
  if (tb === WALL || tb === PIT) return false;
  if (s.bumpers.some((q) => q.x === bx && q.y === by)) return false;
  if (tb === DOOR && !(r.doors && s.held > 0)) return false;
  const dx = bx - ax;
  const dy = by - ay;
  for (const [t, ok] of [
    [ta, true],
    [tb, r.gates],
  ] as const)
    if (t >= GATE_R && t <= GATE_D) {
      const [gx, gy] = GATE_DIRS[t - GATE_R];
      if (!ok || gx !== dx || gy !== dy) return false;
    }
  return true;
}

const REACHES: Reach[] = [
  { gates: false, doors: false },
  { gates: false, doors: true },
  { gates: true, doors: true },
];

/**
 * The path (cells, from the ball's cell) to the next target: the nearest gem or key that needs no
 * door or gate, then one past a door, then past a gate; the goal once none is left.
 */
export function nextPath(s: State, from: Cell): Cell[] {
  const items = [...s.gems, ...s.keys].filter((q) => !q.got);
  for (const want of [items, [{ x: s.goal.x + 0.5, y: s.goal.y + 0.5 }]])
    for (const base of REACHES) {
      const { dist, prev } = bfs(s.cols, s.rows, from, (ax, ay, bx, by) => canStep(s, ax, ay, bx, by, base));
      let best = -1;
      for (const q of want) {
        const i = Math.floor(q.y) * s.cols + Math.floor(q.x);
        if (dist[i] >= 0 && (best < 0 || dist[i] < dist[best])) best = i;
      }
      if (best < 0) continue;
      const out: Cell[] = [];
      for (let i = best; i >= 0; i = prev[i]) out.push({ x: i % s.cols, y: Math.floor(i / s.cols) });
      return out.reverse();
    }
  return [];
}

/** Each turn on the route costs about this many cells of rolling (braking and setting off again). */
const TURN_CELLS = 1.2;

/** Cells and turns along the planned tour: every gem and key, then the goal (sets the clock). */
function routeOf(s: State): { cells: number; turns: number } {
  const v: State = { ...s, tiles: s.tiles.slice(), gems: s.gems.map((q) => ({ ...q })), keys: s.keys.map((q) => ({ ...q })) };
  let at: Cell = { x: Math.floor(s.x), y: Math.floor(s.y) };
  let n = 0;
  let turns = 0;
  for (let leg = 0; leg < 40; leg++) {
    const path = nextPath(v, at);
    if (path.length < 2) break;
    for (const c of path) {
      const i = c.y * v.cols + c.x;
      if (v.tiles[i] === DOOR) {
        v.tiles[i] = 0;
        v.held--;
      }
      for (const q of [...v.gems, ...v.keys])
        if (!q.got && Math.floor(q.x) === c.x && Math.floor(q.y) === c.y) {
          q.got = true;
          if (v.keys.includes(q)) v.held++;
        }
    }
    n += path.length - 1;
    for (let i = 2; i < path.length; i++)
      if (path[i].x - path[i - 1].x !== path[i - 1].x - path[i - 2].x || path[i].y - path[i - 1].y !== path[i - 1].y - path[i - 2].y)
        turns++;
    at = path[path.length - 1];
    if (at.x === s.goal.x && at.y === s.goal.y) break;
  }
  return { cells: n, turns };
}

// ---------------------------------------------------------------------------------------------------
// Physics.

/** Push the ball out of the box [ax, bx] × [ay, by]; returns the speed it hit with (0: no contact). */
function pushOut(s: State, ax: number, ay: number, bx: number, by: number, carry = 0): number {
  const px = Math.max(ax, Math.min(bx, s.x));
  const py = Math.max(ay, Math.min(by, s.y));
  let dx = s.x - px;
  let dy = s.y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= BALL_R * BALL_R) return 0;
  let d = Math.sqrt(d2);
  if (d < 1e-6) {
    // The centre is inside: out by the nearest side.
    const sides = [s.x - ax, bx - s.x, s.y - ay, by - s.y];
    const k = sides.indexOf(Math.min(...sides));
    dx = k === 0 ? -1 : k === 1 ? 1 : 0;
    dy = k === 2 ? -1 : k === 3 ? 1 : 0;
    d = -sides[k];
  } else {
    dx /= d;
    dy /= d;
  }
  s.x += dx * (BALL_R - d);
  s.y += dy * (BALL_R - d);
  // Bounce off, relative to the box (a sliding wall carries the ball along).
  const vn = (s.vx - carry) * dx + s.vy * dy;
  if (vn >= 0) return 0;
  s.vx -= (1 + BOUNCE) * vn * dx;
  s.vy -= (1 + BOUNCE) * vn * dy;
  return -vn;
}

/** Is a gate at (cx, cy) shut for a ball centred here (it's past the gate's exit side)? */
function gateShut(t: number, cx: number, cy: number, x: number, y: number) {
  if (t === GATE_R) return x >= cx + 1;
  if (t === GATE_L) return x <= cx;
  if (t === GATE_D) return y >= cy + 1;
  if (t === GATE_U) return y <= cy;
  return false;
}

/** Walls, shut doors and gates, sliding walls and bumpers around the ball. */
function collide(s: State, ev: StepEvents) {
  const x0 = Math.floor(s.x - BALL_R);
  const y0 = Math.floor(s.y - BALL_R);
  for (let cy = y0; cy <= Math.floor(s.y + BALL_R); cy++)
    for (let cx = x0; cx <= Math.floor(s.x + BALL_R); cx++) {
      const t = tileAt(s, cx, cy);
      if (t === DOOR && s.held > 0) {
        const px = Math.max(cx, Math.min(cx + 1, s.x));
        const py = Math.max(cy, Math.min(cy + 1, s.y));
        if ((s.x - px) ** 2 + (s.y - py) ** 2 < (BALL_R + 0.05) ** 2) {
          s.held--;
          s.tiles[cy * s.cols + cx] = 0;
          ev.door = { x: cx, y: cy };
          continue;
        }
      }
      if (t === WALL || t === DOOR || (t >= GATE_R && t <= GATE_D && gateShut(t, cx, cy, s.x, s.y)))
        ev.wall = Math.max(ev.wall, pushOut(s, cx, cy, cx + 1, cy + 1));
    }
  for (const sl of s.slides) {
    if (Math.abs(s.y - (sl.y + 0.5)) > 0.5 + BALL_R) continue;
    const v = sl.dir * sl.speed;
    if (sl.at > sl.x0) pushOut(s, sl.x0, sl.y, sl.at, sl.y + 1, v);
    if (sl.at + sl.gap < sl.x1) pushOut(s, sl.at + sl.gap, sl.y, sl.x1, sl.y + 1, v);
  }
  for (const b of s.bumpers) {
    const dx = s.x - (b.x + 0.5);
    const dy = s.y - (b.y + 0.5);
    const d = Math.hypot(dx, dy);
    if (d >= BALL_R + BUMPER_R || d < 1e-6) continue;
    const nx = dx / d;
    const ny = dy / d;
    s.x = b.x + 0.5 + nx * (BALL_R + BUMPER_R);
    s.y = b.y + 0.5 + ny * (BALL_R + BUMPER_R);
    const vn = s.vx * nx + s.vy * ny;
    // Reflect, then kick off at least at the bumper's speed.
    s.vx -= 2 * Math.min(0, vn) * nx;
    s.vy -= 2 * Math.min(0, vn) * ny;
    const out = s.vx * nx + s.vy * ny;
    if (out < BUMP_V) {
      s.vx += (BUMP_V - out) * nx;
      s.vy += (BUMP_V - out) * ny;
    }
    b.flash = 1;
    ev.bump = { x: b.x + 0.5, y: b.y + 0.5 };
  }
}

/** Turn a combo power on. */
export function grant(s: State, p: Power) {
  if (p === 'time') s.left = Math.min(s.limit, s.left + TIME_BONUS);
  else if (p === 'ghost') s.ghost = GHOST_S;
  else s.magnet = MAGNET_S;
}

/** Points for the gems picked up so far (the board's share of `GEM_POINTS`). */
const gemScore = (s: State) => (s.gems.length ? Math.round((GEM_POINTS * s.gems.filter((q) => q.got).length) / s.gems.length) : GEM_POINTS);

/** The score at the goal: gems, the share of the clock left, and the balls left. */
export const finalScore = (s: State) =>
  gemScore(s) + Math.round(TIME_POINTS * Math.max(0, Math.min(1, s.left / s.limit))) + LIFE_POINTS * s.lives;

/** Advance the game by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    gems: [],
    key: null,
    door: null,
    check: null,
    bump: null,
    wall: 0,
    fell: false,
    respawn: false,
    tier: 0,
    power: null,
    won: false,
    over: false,
  };
  if (s.done) return ev;
  s.time += dt;
  s.left -= dt;
  s.combo.update(dt);
  s.ghost = Math.max(0, s.ghost - dt);
  s.magnet = Math.max(0, s.magnet - dt);
  for (const b of s.bumpers) b.flash = Math.max(0, b.flash - dt * 3);
  for (const sl of s.slides) {
    sl.at += sl.dir * sl.speed * dt;
    if (sl.at < sl.x0 || sl.at + sl.gap > sl.x1) {
      sl.dir = -sl.dir;
      sl.at = Math.max(sl.x0, Math.min(sl.x1 - sl.gap, sl.at));
    }
  }
  if (s.left <= 0) {
    s.left = 0;
    s.done = 'time';
    ev.over = true;
    return ev;
  }
  if (s.falling > 0) {
    s.falling -= dt;
    if (s.falling <= 0) {
      s.falling = 0;
      s.x = s.spawn.x;
      s.y = s.spawn.y;
      ev.respawn = true;
    }
    return ev;
  }

  // Roll: the tilt pulls, the surface grips and drags.
  const [acc, fr] = SURFACE[tileAt(s, Math.floor(s.x), Math.floor(s.y))] ?? [1, FRICTION];
  const tl = Math.hypot(s.tx, s.ty);
  const k = tl > 1 ? 1 / tl : 1;
  s.vx += s.tx * k * ACC * acc * dt;
  s.vy += s.ty * k * ACC * acc * dt;
  const drag = Math.exp(-fr * dt);
  s.vx *= drag;
  s.vy *= drag;
  const v = Math.hypot(s.vx, s.vy);
  if (v > VMAX) {
    s.vx *= VMAX / v;
    s.vy *= VMAX / v;
  }
  const n = 3;
  for (let i = 0; i < n; i++) {
    s.x += (s.vx * dt) / n;
    s.y += (s.vy * dt) / n;
    collide(s, ev);
  }

  // Pickups.
  for (const q of s.gems) {
    if (q.got) continue;
    const d = Math.hypot(q.x - s.x, q.y - s.y);
    if (s.magnet > 0 && d < MAGNET_R && d > 0.01) {
      const m = Math.min(d, 6 * dt) / d;
      q.x += (s.x - q.x) * m;
      q.y += (s.y - q.y) * m;
    }
    if (d < BALL_R + 0.22) {
      q.got = true;
      const tier = s.combo.hit();
      ev.gems.push({ x: q.x, y: q.y, count: s.combo.count });
      if (tier && tier <= TIER_POWERS.length) {
        ev.tier = tier;
        ev.power = TIER_POWERS[tier - 1];
        grant(s, ev.power);
      }
    }
  }
  for (const q of s.keys)
    if (!q.got && Math.hypot(q.x - s.x, q.y - s.y) < BALL_R + 0.25) {
      q.got = true;
      s.held++;
      ev.key = { x: q.x, y: q.y };
    }
  const cx = Math.floor(s.x);
  const cy = Math.floor(s.y);
  for (const c of s.checks)
    if (!c.on && c.x === cx && c.y === cy) {
      c.on = true;
      s.spawn = { x: cx + 0.5, y: cy + 0.5 };
      ev.check = c;
    }
  s.score = gemScore(s);

  // The goal hole, then the pits.
  if (Math.hypot(s.x - s.goal.x - 0.5, s.y - s.goal.y - 0.5) < GOAL_R) {
    s.done = 'won';
    s.score = finalScore(s);
    ev.won = true;
    return ev;
  }
  if (tileAt(s, cx, cy) === PIT && s.ghost <= 0) {
    s.combo.break();
    s.lives--;
    s.falling = FALL_S;
    s.fallAt = { x: cx + 0.5, y: cy + 0.5 };
    s.vx = s.vy = 0;
    ev.fell = true;
    if (s.lives <= 0) {
      s.done = 'fell';
      ev.over = true;
    }
  }
  return ev;
}

/** Gems left to pick up. */
export const gemsLeft = (s: State) => s.gems.filter((q) => !q.got).length;

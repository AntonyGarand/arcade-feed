import type { Difficulty } from '../../core/types';
import type { Kind } from '../../core/variety';

/** Playfield in world units, seen from above: the tee at the bottom, the cup near the top. */
export const W = 300;
export const H = 400;
/** Thickness of the border walls. */
export const WALL = 10;
export const BALL_R = 5.5;
export const CUP_R = 8;
const MIN_SPEED = 30;
const MAX_SPEED = 440;
/** Rolling resistance: a constant part and a part growing with speed (much stronger in sand). */
const ROLL = 70;
const DRAG = 0.7;
const SAND_ROLL = 420;
const SAND_DRAG = 2.4;
/** Over the cup slower than this, the ball drops in. */
export const SINK_SPEED = 170;
const STOP_SPEED = 4;
const BOUNCE = 0.75;
/** Bumpers kick the ball back a little harder than it came. */
const BUMPER_KICK = 1.1;
/** Keyboard aim (radians/s: slow for a fine nudge, then fast once held) and power (per second) speeds. */
const TURN_FINE = 0.35;
const TURN_SPEED = 1.6;
/** Seconds an aim key is held before it speeds up. */
const TURN_RAMP = 0.4;
const POWER_SPEED = 0.7;
/** Points per stroke left under the limit when the ball drops (plus one share for holing out). */
export const STROKE_POINTS = 100;
/** Grid step (world units) of the reachability map. */
const GRID = 5;
/** Physics runs in fixed sub-steps, so a putt rolls the same at any frame rate. */
const TICK = 1 / 120;

export const COIN_POINTS = 20;
const COIN_R = 6;
/** Speed a boost pad adds to a ball rolling along its arrow. */
const BOOST_KICK = 170;
export const PAD = 28;
/** Impacts harder than this count as a trick (bumpers kick from a gentler touch). */
const TRICK_WALL = 60;
const TRICK_BUMPER = 20;
/** Tricks in one putt (bank shots, bumpers, coins, boosts) that unlock a boon for the rest of the hole. */
export const TRICK_TIERS = [3, 5, 8] as const;
/** What each trick milestone unlocks: the full aim guide, a magnet cup, then a free putt. */
const BOONS = ['guide', 'magnet', 'free'] as const;
export type Boon = (typeof BOONS)[number];

/** The kinds of hole a level can deal (`designed`: a hand-built hole from the pack). */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'pinball' },
  { id: 'gates', min: 2 },
  { id: 'speedway' },
  { id: 'lakes', min: 3 },
  { id: 'windmill', min: 2 },
  { id: 'hills', min: 3 },
  { id: 'portals', min: 3 },
  { id: 'island', min: 4 },
  { id: 'designed', weight: 2 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['wind', 'fast', 'tiny', 'fog'] as const;
export type TwistId = (typeof TWISTS)[number];
/** From this level up, every hole gets a twist. */
export const TWIST_FROM: Difficulty = 4;
/** Steepest a slope (plus wind) may pull, as a share of the rolling resistance: a resting ball never creeps. */
const SLOPE_CAP = 0.8;
export const PORTAL_R = 10;
const ARM_R = 4;

/** Something the ball bounces off: a block, a round bumper or an angled rail (a thick segment). */
export type Wall =
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'disc'; x: number; y: number; r: number }
  | { kind: 'seg'; x1: number; y1: number; x2: number; y2: number; r: number };

export interface Zone {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

/** A gate sliding to and fro across a band's gap (it never fills more than half of it). */
interface Gate {
  y: number;
  /** The gap it slides in. */
  lo: number;
  hi: number;
  w: number;
  speed: number;
  phase: number;
}
const GATE_H = 10;

/** A boost pad: a ball rolling along its arrow gets a kick. */
interface Pad extends Zone {
  /** Arrow direction (radians). */
  dir: number;
}

interface Coin extends Point {
  taken: boolean;
}

/** A windmill: a bar turning about its hub, `arm` long each side. */
interface Spinner extends Point {
  arm: number;
  /** Radians per second. */
  speed: number;
  phase: number;
}

/** A tilted patch of green: a rolling ball is pulled by (ax, ay) per second². */
interface Slope extends Zone {
  ax: number;
  ay: number;
}

/** Two linked holes in the green: a ball rolling into one comes out of the other, at the same speed. */
interface Portal {
  a: Point;
  b: Point;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-built hole (pack id) for a `designed` kind, else ''. */
  hole: string;
  /** The modifier stacked on the kind (Expert and Master), or null. */
  twist: TwistId | null;
  walls: Wall[];
  sand: Zone[];
  water: Zone[];
  gates: Gate[];
  pads: Pad[];
  coins: Coin[];
  spinners: Spinner[];
  slopes: Slope[];
  portals: Portal[];
  /** Wind: a steady pull on the rolling ball (per second²). */
  wind: Point;
  /** Rolling resistance multiplier (fast greens roll further). */
  friction: number;
  /** The cup's radius and the fastest a ball may roll over it and still drop. */
  cupR: number;
  sink: number;
  /** The aim guide shows only a short stretch (fog). */
  fog: boolean;
  /** The portal pair the ball just came through (-1: none), so it doesn't bounce straight back. */
  warpLock: number;
  /** Seconds since the hole started (moving gates). */
  t: number;
  /** The pad the ball is on (-1: none), so a pad kicks once per pass. */
  onPad: number;
  /** Tricks in the current putt, and trick milestones reached this hole. */
  tricks: number;
  tier: number;
  /** Boons unlocked: the aim guide shows the whole roll, the cup pulls harder, free putts left. */
  guide: boolean;
  magnet: boolean;
  free: number;
  tee: Point;
  cup: Point;
  bx: number;
  by: number;
  vx: number;
  vy: number;
  /** Where the last putt started (a splash puts the ball back here). */
  rest: Point;
  rolling: boolean;
  /** Time not yet simulated (less than one tick). */
  acc: number;
  /** Aim direction (radians, screen space) and power 0–1. */
  aim: number;
  power: number;
  /** Keyboard keys held: turn −1/0/1, power −1/0/1. */
  turn: number;
  pump: number;
  /** How long the current aim key has been held. */
  turnT: number;
  strokes: number;
  par: number;
  limit: number;
  score: number;
  done: boolean;
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const inZone = (z: Zone, x: number, y: number) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
/** Distance from a point to a zone (0 inside). */
export const zoneDist = (z: Zone, x: number, y: number) => Math.hypot(x - clamp(x, z.x, z.x + z.w), y - clamp(y, z.y, z.y + z.h));

/** The nearest point of a wall's core to (x, y), and how far the wall reaches beyond it. */
function nearest(w: Wall, x: number, y: number): { px: number; py: number; rad: number } {
  switch (w.kind) {
    case 'rect':
      return { px: clamp(x, w.x, w.x + w.w), py: clamp(y, w.y, w.y + w.h), rad: 0 };
    case 'disc':
      return { px: w.x, py: w.y, rad: w.r };
    case 'seg': {
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const t = clamp(((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      return { px: w.x1 + dx * t, py: w.y1 + dy * t, rad: w.r };
    }
  }
}

/** Gap between a point and a wall's surface (negative inside). */
export function clearance(w: Wall, x: number, y: number): number {
  const { px, py, rad } = nearest(w, x, y);
  const d = Math.hypot(x - px, y - py);
  if (w.kind === 'rect' && d === 0) return -Math.min(x - w.x, w.x + w.w - x, y - w.y, w.y + w.h - y);
  return d - rad;
}

/** Can a resting ball sit here: clear of every wall and out of the water? */
export const open = (s: Pick<State, 'walls' | 'water'>, x: number, y: number, margin = 0.5) =>
  s.walls.every((w) => far(w, x, y, BALL_R + margin) || clearance(w, x, y) > BALL_R + margin) && !s.water.some((z) => inZone(z, x, y));

const COLS = Math.ceil(W / GRID);
const ROWS = Math.ceil(H / GRID);

/**
 * Walking distance (world units, around walls and water) from every grid cell to the cup; Infinity
 * where the cup can't be reached. Generation uses it to guarantee a playable hole.
 */
export function distanceField(s: Pick<State, 'walls' | 'water' | 'cup' | 'portals'>): Float64Array {
  const dist = new Float64Array(COLS * ROWS).fill(Infinity);
  const free = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) free[r * COLS + c] = open(s, (c + 0.5) * GRID, (r + 0.5) * GRID) ? 1 : 0;
  // A portal links the cells around one end to the other end's centre (both ways).
  const link = new Map<number, number[]>();
  const around = (p: Point) => {
    const out: number[] = [];
    for (let dy = -PORTAL_R; dy <= PORTAL_R; dy += GRID / 2)
      for (let dx = -PORTAL_R; dx <= PORTAL_R; dx += GRID / 2) if (Math.hypot(dx, dy) < PORTAL_R - 2) out.push(cellOf(p.x + dx, p.y + dy));
    return out;
  };
  for (const p of s.portals)
    for (const [from, to] of [
      [p.a, p.b],
      [p.b, p.a],
    ])
      for (const k of around(from)) link.set(k, [...(link.get(k) ?? []), cellOf(to.x, to.y)]);
  const start = cellOf(s.cup.x, s.cup.y);
  dist[start] = 0;
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    const c = k % COLS;
    const r = (k - c) / COLS;
    for (const n of link.get(k) ?? [])
      if (free[n] && dist[n] === Infinity) {
        dist[n] = dist[k] + GRID;
        queue.push(n);
      }
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = c + dc;
      const nr = r + dr;
      const n = nr * COLS + nc;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || !free[n] || dist[n] !== Infinity) continue;
      dist[n] = dist[k] + GRID;
      queue.push(n);
    }
  }
  return dist;
}

const cellOf = (x: number, y: number) => clamp(Math.floor(y / GRID), 0, ROWS - 1) * COLS + clamp(Math.floor(x / GRID), 0, COLS - 1);
/** The distance field's value at a point (a ball resting against a wall reads its open neighbours). */
export function fieldAt(f: Float64Array, x: number, y: number): number {
  let best = f[cellOf(x, y)];
  if (best < Infinity) return best;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) best = Math.min(best, f[cellOf(x + dx * GRID, y + dy * GRID)] + Math.hypot(dx, dy) * GRID);
  return best;
}

/** Where a gate sits at time `t`, as a block. */
export function gateRect(g: Gate, t: number): Wall & { kind: 'rect' } {
  const k = 0.5 + 0.5 * Math.sin(t * g.speed + g.phase);
  return { kind: 'rect', x: g.lo + (g.hi - g.lo - g.w) * k, y: g.y - GATE_H / 2, w: g.w, h: GATE_H };
}

/** Where a windmill's bar sits at time `t`, as a rail. */
export function spinnerSeg(p: Spinner, t: number): Wall & { kind: 'seg' } {
  const a = p.phase + p.speed * t;
  const dx = Math.cos(a) * p.arm;
  const dy = Math.sin(a) * p.arm;
  return { kind: 'seg', x1: p.x - dx, y1: p.y - dy, x2: p.x + dx, y2: p.y + dy, r: ARM_R };
}

/** Is (x, y) within `m` of the strip a gate sweeps, or of a windmill's circle? */
export const nearGate = (s: Pick<State, 'gates' | 'spinners'>, x: number, y: number, m: number) =>
  s.gates.some((g) => x > g.lo - m && x < g.hi + m && Math.abs(y - g.y) < GATE_H / 2 + m) ||
  s.spinners.some((p) => Math.hypot(x - p.x, y - p.y) < p.arm + ARM_R + m);

/** The pull of the slope under (x, y) plus the wind, capped so a resting ball never creeps. */
function pullAt(s: State, x: number, y: number): Point {
  let ax = s.wind.x;
  let ay = s.wind.y;
  for (const z of s.slopes)
    if (inZone(z, x, y)) {
      ax += z.ax;
      ay += z.ay;
      break;
    }
  const m = Math.hypot(ax, ay);
  const cap = ROLL * s.friction * SLOPE_CAP;
  return m > cap ? { x: (ax * cap) / m, y: (ay * cap) / m } : { x: ax, y: ay };
}

/** Point the aim straight at the cup (at the start and after every putt). */
export function aimAtCup(s: State) {
  s.aim = Math.atan2(s.cup.y - s.by, s.cup.x - s.bx);
}

/** Set the aim from a pointer drag: direction and power. */
export function setAim(s: State, aim: number, power: number) {
  if (s.rolling || s.done) return;
  s.aim = aim;
  s.power = clamp(power, 0, 1);
}

/** Putt the ball with the current aim and power. */
export function putt(s: State): boolean {
  if (s.rolling || s.done) return false;
  const v = MIN_SPEED + s.power * (MAX_SPEED - MIN_SPEED);
  if (s.free > 0) s.free--;
  else s.strokes++;
  s.tricks = 0;
  s.rest = { x: s.bx, y: s.by };
  s.vx = Math.cos(s.aim) * v;
  s.vy = Math.sin(s.aim) * v;
  s.rolling = true;
  s.acc = 0;
  return true;
}

export interface StepEvents {
  /** The ball hit something this step (how hard, for feedback). */
  bump: number;
  /** Into the water: a penalty stroke, back to where the putt started. */
  splash: boolean;
  /** The ball came to rest (not in the cup). */
  stopped: boolean;
  /** Tricks scored this step (bank shots, bumpers, coins, boosts). */
  tricks: number;
  /** Coins picked up and boost pads ridden this step. */
  coins: Point[];
  boosts: Point[];
  /** Portal ends the ball went in and came out of this step (pairs: in, out). */
  warps: Point[];
  /** A trick milestone reached this step (1-based) and the boon it unlocked; 0 / null for none. */
  tier: number;
  unlocked: Boon | null;
  cleared: boolean;
  over: boolean;
}

/** Quick test: a point is more than `m` away from a wall (outside its bounding box, grown by `m`). */
function far(w: Wall, x: number, y: number, m = BALL_R + 1): boolean {
  switch (w.kind) {
    case 'rect':
      return x < w.x - m || x > w.x + w.w + m || y < w.y - m || y > w.y + w.h + m;
    case 'disc':
      return Math.abs(x - w.x) > w.r + m || Math.abs(y - w.y) > w.r + m;
    case 'seg':
      return (
        x < Math.min(w.x1, w.x2) - w.r - m ||
        x > Math.max(w.x1, w.x2) + w.r + m ||
        y < Math.min(w.y1, w.y2) - w.r - m ||
        y > Math.max(w.y1, w.y2) + w.r + m
      );
  }
}

/** Push the ball out of a wall it overlaps and bounce it off. Returns the impact speed. */
function collide(s: State, w: Wall): number {
  if (far(w, s.bx, s.by)) return 0;
  const { px, py, rad } = nearest(w, s.bx, s.by);
  let dx = s.bx - px;
  let dy = s.by - py;
  let d = Math.hypot(dx, dy);
  if (d - rad >= BALL_R) return 0;
  if (d === 0 && w.kind === 'rect') {
    // Centre inside a block: leave by the nearest side.
    const sides = [s.bx - w.x, w.x + w.w - s.bx, s.by - w.y, w.y + w.h - s.by];
    const m = sides.indexOf(Math.min(...sides));
    [dx, dy] = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ][m];
    d = -sides[m];
  } else if (d === 0) {
    dx = 0;
    dy = -1;
  } else {
    dx /= d;
    dy /= d;
  }
  const push = BALL_R + rad - d;
  s.bx += dx * push;
  s.by += dy * push;
  const vn = s.vx * dx + s.vy * dy;
  if (vn >= 0) return 0;
  const e = w.kind === 'disc' ? BUMPER_KICK : BOUNCE;
  s.vx -= (1 + e) * vn * dx;
  s.vy -= (1 + e) * vn * dy;
  return -vn;
}

/** Advance by `dt` seconds: keyboard aim while waiting, the rolling ball otherwise. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    bump: 0,
    splash: false,
    stopped: false,
    tricks: 0,
    coins: [],
    boosts: [],
    warps: [],
    tier: 0,
    unlocked: null,
    cleared: false,
    over: false,
  };
  if (s.done) return ev;
  if (!s.rolling) {
    s.t += dt;
    s.turnT = s.turn ? s.turnT + dt : 0;
    s.aim += s.turn * (s.turnT < TURN_RAMP ? TURN_FINE : TURN_SPEED) * dt;
    s.power = clamp(s.power + s.pump * POWER_SPEED * dt, 0, 1);
    // A gate sliding into a resting ball nudges it off the band.
    for (const g of s.gates) {
      if (clearance(gateRect(g, s.t), s.bx, s.by) >= BALL_R) continue;
      s.by = s.by < g.y ? g.y - GATE_H / 2 - BALL_R - 0.5 : g.y + GATE_H / 2 + BALL_R + 0.5;
    }
    // So does a windmill's arm sweeping into it (out above or below its circle).
    for (const p of s.spinners) {
      if (clearance(spinnerSeg(p, s.t), s.bx, s.by) >= BALL_R) continue;
      const reach = p.arm + ARM_R + BALL_R + 1;
      s.by = s.by < p.y ? p.y - reach : p.y + reach;
    }
    return ev;
  }
  const h = TICK;
  const pull = s.magnet ? 2.2 : 1;
  for (s.acc += dt; s.acc >= h; s.acc -= h) {
    s.t += h;
    const sp = Math.hypot(s.vx, s.vy);
    const sand = s.sand.some((z) => inZone(z, s.bx, s.by));
    const slow = (sand ? SAND_ROLL + SAND_DRAG * sp : (ROLL + DRAG * sp) * s.friction) * h;
    const k = sp > 0 ? Math.max(0, sp - slow) / sp : 0;
    s.vx *= k;
    s.vy *= k;
    // Slopes and wind bend a rolling ball.
    if (s.slopes.length || s.wind.x || s.wind.y) {
      const a = pullAt(s, s.bx, s.by);
      s.vx += a.x * h;
      s.vy += a.y * h;
    }
    // The cup's lip draws a slow ball in (from further away with the magnet).
    const cx = s.cup.x - s.bx;
    const cy = s.cup.y - s.by;
    const cd = Math.hypot(cx, cy);
    if (cd < (s.cupR + BALL_R) * pull && cd > 0.01) {
      s.vx += (cx / cd) * 500 * pull * h;
      s.vy += (cy / cd) * 500 * pull * h;
    }
    s.bx += s.vx * h;
    s.by += s.vy * h;
    for (const w of s.walls) {
      const hit = collide(s, w);
      ev.bump = Math.max(ev.bump, hit);
      if (hit > (w.kind === 'disc' ? TRICK_BUMPER : TRICK_WALL)) trick(s, ev);
    }
    for (const g of s.gates) {
      const hit = collide(s, gateRect(g, s.t));
      ev.bump = Math.max(ev.bump, hit);
      if (hit > TRICK_WALL) trick(s, ev);
    }
    for (const p of s.spinners) {
      const hit = collide(s, spinnerSeg(p, s.t));
      ev.bump = Math.max(ev.bump, hit);
      if (hit > TRICK_WALL) trick(s, ev);
    }
    // Portals: in at one end, out of the other at the same speed (a trick); not back until clear of both.
    if (s.portals.length) {
      const lock = s.portals[s.warpLock];
      if (lock && [lock.a, lock.b].every((p) => Math.hypot(p.x - s.bx, p.y - s.by) > PORTAL_R + BALL_R)) s.warpLock = -1;
      for (let i = 0; i < s.portals.length && s.warpLock < 0; i++) {
        const { a, b } = s.portals[i];
        const into = Math.hypot(a.x - s.bx, a.y - s.by) < PORTAL_R - 2 ? a : Math.hypot(b.x - s.bx, b.y - s.by) < PORTAL_R - 2 ? b : null;
        if (!into) continue;
        const out = into === a ? b : a;
        ev.warps.push({ x: into.x, y: into.y }, { x: out.x, y: out.y });
        s.bx = out.x;
        s.by = out.y;
        s.warpLock = i;
        trick(s, ev);
      }
    }
    // Boost pads kick a ball rolling along their arrow, once per pass.
    const pad = s.pads.findIndex((p) => inZone(p, s.bx, s.by));
    if (pad >= 0 && pad !== s.onPad) {
      const p = s.pads[pad];
      const ux = Math.cos(p.dir);
      const uy = Math.sin(p.dir);
      if (s.vx * ux + s.vy * uy >= 0) {
        s.vx += ux * BOOST_KICK;
        s.vy += uy * BOOST_KICK;
        ev.boosts.push({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
        trick(s, ev);
      }
    }
    s.onPad = pad;
    for (const c of s.coins) {
      if (c.taken || Math.hypot(c.x - s.bx, c.y - s.by) > COIN_R + BALL_R) continue;
      c.taken = true;
      ev.coins.push({ x: c.x, y: c.y });
      trick(s, ev);
    }
    const v = Math.hypot(s.vx, s.vy);
    if (v > MAX_SPEED) {
      s.vx *= MAX_SPEED / v;
      s.vy *= MAX_SPEED / v;
    }
    if (Math.hypot(s.cup.x - s.bx, s.cup.y - s.by) < s.cupR - 1 + (s.magnet ? 3 : 0) && v < s.sink * (s.magnet ? 1.4 : 1)) {
      s.bx = s.cup.x;
      s.by = s.cup.y;
      s.rolling = false;
      s.done = true;
      s.score = scoreOf(s);
      ev.cleared = true;
      return ev;
    }
    if (s.water.some((z) => inZone(z, s.bx, s.by))) {
      ev.splash = true;
      s.strokes++;
      s.bx = s.rest.x;
      s.by = s.rest.y;
      break;
    }
    if (v < STOP_SPEED) break;
  }
  if (ev.splash || Math.hypot(s.vx, s.vy) < STOP_SPEED) {
    s.vx = s.vy = 0;
    s.rolling = false;
    s.onPad = -1;
    ev.stopped = true;
    if (s.strokes >= s.limit) {
      s.done = true;
      ev.over = true;
    } else aimAtCup(s);
  }
  return ev;
}

/** Final score: strokes left under the limit (one share for holing out), plus the coins. */
export const scoreOf = (s: State) => STROKE_POINTS * (s.limit - s.strokes + 1) + COIN_POINTS * s.coins.filter((c) => c.taken).length;

/** One more trick in this putt; a new milestone unlocks the next boon for the rest of the hole. */
function trick(s: State, ev: StepEvents) {
  s.tricks++;
  ev.tricks++;
  if (s.tier >= TRICK_TIERS.length || s.tricks < TRICK_TIERS[s.tier]) return;
  const boon = BOONS[s.tier++];
  grantBoon(s, boon);
  ev.tier = s.tier;
  ev.unlocked = boon;
}

/** Turn a boon on: the whole roll in the aim guide, a magnet cup, or one free putt. */
export function grantBoon(s: State, b: Boon) {
  if (b === 'guide') s.guide = true;
  else if (b === 'magnet') s.magnet = true;
  else s.free++;
}

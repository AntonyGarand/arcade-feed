import { byLevel, type Difficulty } from '../../core/types';
import type { Kind } from '../../core/variety';
import { Combo } from '../../kits/combo/combo';

/** Playfield in world units: anchors near the top, the critter waiting on the floor. */
export const W = 300;
export const H = 400;
export const SWEET_R = 10;
export const STAR_R = 9;
export const SPIKE_R = 11;
export const BUBBLE_R = 21;
export const SPRINKLE_R = 6;
/** How far a magnet sweet pulls pickups in from. */
export const MAGNET_R = 48;
/** Height of the critter's mouth, and how close the sweet must come to it. */
export const CRIT_Y = 350;
const CATCH = 22;
/** The critter's mouth grows this much once a feast is unlocked. */
const FEAST = 1.6;
/** Links per rope in the drawn (Verlet) chain. */
export const LINKS = 8;
/** Frame rate the generator plays its plan at (the test replays it the same way). */
export const FPS = 60;
const SUB = 1 / 120;
const G = 640;
const LIFT = 320;
const AIR = 0.9995;
const FLOAT_DAMP = 0.96;
/** Speed (world units/s) one puff of the blower adds to the sweet. */
const PUFF_V = 170;
/** How close to the blower a tap must land. */
export const PUFF_TAP = 38;
export const STAR_PTS = 100;
export const DELIVER_PTS = 50;
/** A sprinkle's base worth (times the chain multiplier). */
export const SPRINKLE_PTS = 10;
/** Seconds between two pickups before the chain breaks. */
export const CHAIN_S = 1.6;
/**
 * Pickups in a chain that unlock an event: a magnet (pickups fly to the sweet), a golden sweet
 * (the delivery counts double), then a feast (the critter's mouth grows).
 */
export const CHAIN_TIERS = [3, 5, 8] as const;
/**
 * Quick-clear bonus, timed from the first cut (reading the level is free): full within the plan's time plus
 * a grace, then draining. It's what tells a sure hand (★★★) from a hesitant one with every star (★★).
 */
export const SPEED_PTS = 100;
/** Seconds past the plan's time before the speed bonus starts to drain, and points it loses per second. */
const graceFor = (d: Difficulty) => byLevel(d, [1.7, 1.6, 1.6, 1.6, 1.6]);
const decayFor = (d: Difficulty) => byLevel(d, [30, 32, 35, 38, 40]);

/** The kinds of level Snip deals. */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'bubble', min: 2 },
  { id: 'breeze' },
  { id: 'pacer' },
  { id: 'puffer', min: 2 },
  { id: 'saws', min: 3 },
  { id: 'rail', min: 3 },
  { id: 'blink', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['gust', 'restless', 'tiny', 'spikes', 'saw', 'zap'] as const;
export type TwistId = (typeof TWISTS)[number];

export interface Pt {
  x: number;
  y: number;
}

/** One step of a plan: wait `wait` frames after the previous action (or the start), then cut rope `rope` (−1: pop, −2: puff). */
export interface Action {
  wait: number;
  rope: number;
}

/** An anchor sliding on a horizontal rail once the level is live: x = bx + amp·sin(w·clock + ph). */
interface Rail {
  bx: number;
  amp: number;
  w: number;
  ph: number;
}

export interface Anchor extends Pt {
  len: number;
  rail?: Rail;
}

/** A pacing critter: x = cx + amp·sin(w·clock + ph). */
export interface Pace {
  cx: number;
  amp: number;
  w: number;
  ph: number;
}

/** A saw blade sliding along a track: (bx, by) + (dx, dy)·sin(w·clock + ph). */
export interface Saw extends Pt {
  bx: number;
  by: number;
  dx: number;
  dy: number;
  w: number;
  ph: number;
}

/** A zapper: deadly while on, harmless while off (on when sin(w·clock + ph) > 0). */
export interface Zap extends Pt {
  w: number;
  ph: number;
  on: boolean;
}

/** A blower on a side wall: a tap pushes the sweet across (dir +1: to the right). */
interface Puff {
  y: number;
  dir: 1 | -1;
}

export const sawAt = (w: Saw, t: number): Pt => {
  const k = Math.sin(w.w * t + w.ph);
  return { x: w.bx + w.dx * k, y: w.by + w.dy * k };
};
const zapOn = (z: Zap, t: number) => Math.sin(z.w * t + z.ph) > 0;
const railX = (r: Rail, t: number) => r.bx + r.amp * Math.sin(r.w * t + r.ph);
/** The wall the blower sits on. */
export const puffX = (p: Puff) => (p.dir > 0 ? 0 : W);

/** Everything a level is dealt from. */
export interface Layout {
  d: Difficulty;
  kind: KindId;
  twist: TwistId | null;
  /** Id of the hand-made puzzle ('' for a generated level). */
  puzzle: string;
  anchors: Anchor[];
  /** Sideways push on the sweet (world units/s², + is right). */
  wind: number;
  pace: Pace | null;
  saws: Saw[];
  zaps: Zap[];
  puff: Puff | null;
  puffs: number;
  /** Catch radius factor (a tiny mouth is smaller). */
  mouth: number;
  sprinkles: Pt[];
  /** The sweet at rest under its ropes. */
  start: Pt;
  bubble: Pt | null;
  /** Critter's x (its mouth is at CRIT_Y), NaN until placed. */
  critter: number;
  stars: Pt[];
  spikes: Pt[];
  plan: Action[];
}

export interface Rope {
  ax: number;
  ay: number;
  len: number;
  cut: boolean;
  /** Link that was cut (the anchor keeps the links before it). */
  seg: number;
  rail: Rail | null;
  /** Chain nodes (anchor first) and their previous positions. */
  nx: number[];
  ny: number[];
  ox: number[];
  oy: number[];
}

interface Bubble extends Pt {
  held: boolean;
  popped: boolean;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  twist: TwistId | null;
  puzzle: string;
  ropes: Rope[];
  wind: number;
  pace: Pace | null;
  saws: Saw[];
  zaps: Zap[];
  puff: Puff | null;
  /** Puffs left in the blower. */
  puffs: number;
  mouth: number;
  sprinkles: (Pt & { got: boolean })[];
  /** Seconds since the first action (pacing critters, saws, rails and zappers run on it). */
  clock: number;
  live: boolean;
  /** Pickups (stars and sprinkles) in a row, each within `CHAIN_S` of the last. */
  chain: Combo;
  /** Highest chain milestone reached this run: 1 magnet, 2 golden sweet, 3 feast. */
  power: number;
  /** Sweet position and previous position (Verlet). */
  x: number;
  y: number;
  ox: number;
  oy: number;
  bubble: Bubble | null;
  stars: (Pt & { got: boolean })[];
  spikes: Pt[];
  critter: Pt | null;
  got: number;
  score: number;
  time: number;
  acc: number;
  phase: 'play' | 'won' | 'lost';
  why: '' | 'spike' | 'out';
  /** The generator's solution, and the time (s) a quick clear takes from the first cut. */
  plan: Action[];
  par: number;
  /** Speed bonus lost per second past `par`. */
  decay: number;
  /** Simulate the drawn chains (off in the generator). */
  chains: boolean;
}

export interface StepEvents {
  /** Stars picked up this step (indices). */
  stars: number[];
  /** Sprinkles picked up this step (indices). */
  sprinkles: number[];
  /** Chain milestone reached this step (1-based), 0 for none. */
  tier: number;
  captured: boolean;
  won: boolean;
  lost: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function build(l: Layout, chains: boolean): State {
  const ropes = l.anchors.map((a): Rope => {
    const nx: number[] = [];
    const ny: number[] = [];
    for (let i = 0; i <= LINKS; i++) {
      nx.push(a.x + ((l.start.x - a.x) * i) / LINKS);
      ny.push(a.y + ((l.start.y - a.y) * i) / LINKS);
    }
    return { ax: a.x, ay: a.y, len: a.len, cut: false, seg: -1, rail: a.rail ?? null, nx, ny, ox: nx.slice(), oy: ny.slice() };
  });
  const s: State = {
    d: l.d,
    kind: l.kind,
    twist: l.twist,
    puzzle: l.puzzle,
    ropes,
    wind: l.wind,
    pace: l.pace && { ...l.pace },
    saws: l.saws.map((w) => ({ ...w, ...sawAt(w, 0) })),
    zaps: l.zaps.map((z) => ({ ...z, on: zapOn(z, 0) })),
    puff: l.puff,
    puffs: l.puffs,
    mouth: l.mouth,
    sprinkles: l.sprinkles.map((p) => ({ ...p, got: false })),
    clock: 0,
    live: false,
    chain: new Combo({ window: CHAIN_S, tiers: CHAIN_TIERS }),
    power: 0,
    x: l.start.x,
    y: l.start.y,
    ox: l.start.x,
    oy: l.start.y,
    bubble: l.bubble ? { ...l.bubble, held: false, popped: false } : null,
    stars: l.stars.map((p) => ({ ...p, got: false })),
    spikes: l.spikes,
    critter: Number.isNaN(l.critter) ? null : { x: l.pace ? paceX(l.pace, 0) : l.critter, y: CRIT_Y },
    got: 0,
    score: 0,
    time: 0,
    acc: 0,
    phase: 'play',
    why: '',
    plan: l.plan,
    par: l.plan.slice(1).reduce((t, a) => t + a.wait, 0) / FPS + graceFor(l.d),
    decay: decayFor(l.d),
    chains,
  };
  // Let the chains sag into place before the first frame.
  if (chains) for (let i = 0; i < 90; i++) chainStep(s);
  return s;
}

/** Keep the sweet within reach of every rope still attached. */
function constrain(s: State) {
  for (let it = 0; it < 4; it++)
    for (const r of s.ropes) {
      if (r.cut) continue;
      const dx = s.x - r.ax;
      const dy = s.y - r.ay;
      const d = Math.hypot(dx, dy);
      if (d > r.len) {
        s.x = r.ax + (dx / d) * r.len;
        s.y = r.ay + (dy / d) * r.len;
      }
    }
}

/** Where the sweet comes to rest under its ropes (and the wind), damped. */
export function restPoint(s: State): Pt {
  for (let i = 0; i < 480; i++) {
    const vx = (s.x - s.ox) * 0.9;
    const vy = (s.y - s.oy) * 0.9;
    s.ox = s.x;
    s.oy = s.y;
    s.x += vx + s.wind * SUB * SUB;
    s.y += vy + G * SUB * SUB;
    constrain(s);
  }
  return { x: s.x, y: s.y };
}

/** One Verlet step of the drawn chains: pinned to the anchor, and to the sweet until cut. */
function chainStep(s: State) {
  for (const r of s.ropes) {
    const rest = r.len / LINKS;
    for (let i = 1; i <= LINKS; i++) {
      const vx = (r.nx[i] - r.ox[i]) * 0.98;
      const vy = (r.ny[i] - r.oy[i]) * 0.98;
      r.ox[i] = r.nx[i];
      r.oy[i] = r.ny[i];
      r.nx[i] += vx;
      r.ny[i] += vy + G * SUB * SUB;
    }
    for (let it = 0; it < 6; it++) {
      r.nx[0] = r.ax;
      r.ny[0] = r.ay;
      if (!r.cut) {
        r.nx[LINKS] = s.x;
        r.ny[LINKS] = s.y;
      }
      for (let i = 0; i < LINKS; i++) {
        if (r.cut && i === r.seg) continue;
        const dx = r.nx[i + 1] - r.nx[i];
        const dy = r.ny[i + 1] - r.ny[i];
        const d = Math.hypot(dx, dy);
        if (d <= rest || d === 0) continue;
        const a = i === 0 ? 0 : 1;
        const b = !r.cut && i + 1 === LINKS ? 0 : 1;
        if (!a && !b) continue;
        const k = (d - rest) / d / (a + b);
        r.nx[i] += dx * k * a;
        r.ny[i] += dy * k * a;
        r.nx[i + 1] -= dx * k * b;
        r.ny[i + 1] -= dy * k * b;
      }
    }
    r.nx[0] = r.ax;
    r.ny[0] = r.ay;
  }
}

const paceX = (p: Pace, t: number) => p.cx + p.amp * Math.sin(p.w * t + p.ph);

/** One pickup touched (or pulled in by the magnet)? Moves it towards a magnet sweet. */
function reach(s: State, p: Pt, r: number): boolean {
  const d = Math.hypot(s.x - p.x, s.y - p.y);
  if (d < r + SWEET_R) return true;
  if (s.power >= 1 && d < MAGNET_R + r) {
    const k = Math.min(1, (360 * SUB) / d);
    p.x += (s.x - p.x) * k;
    p.y += (s.y - p.y) * k;
  }
  return false;
}

/** Count a pickup in the chain; a milestone grants its power. */
function chained(s: State, ev: StepEvents) {
  const t = s.chain.hit();
  if (t) {
    s.power = Math.max(s.power, t);
    ev.tier = t;
  }
}

function sub(s: State, ev: StepEvents) {
  if (s.live) {
    s.clock += SUB;
    s.chain.update(SUB);
    if (s.pace && s.critter) s.critter.x = paceX(s.pace, s.clock);
    for (const r of s.ropes) if (r.rail) r.ax = railX(r.rail, s.clock);
  }
  for (const w of s.saws) Object.assign(w, sawAt(w, s.clock));
  for (const z of s.zaps) z.on = zapOn(z, s.clock);
  const b = s.bubble && !s.bubble.popped ? s.bubble : null;
  const floating = !!b?.held;
  const k = floating ? FLOAT_DAMP : AIR;
  const vx = (s.x - s.ox) * k;
  const vy = (s.y - s.oy) * k;
  s.ox = s.x;
  s.oy = s.y;
  s.x += vx;
  s.x += s.wind * SUB * SUB;
  s.y += vy + (floating ? -LIFT : G) * SUB * SUB;
  constrain(s);
  if (s.chains) chainStep(s);
  if (b) {
    if (b.held) {
      b.x = s.x;
      b.y = s.y;
    } else if (Math.hypot(s.x - b.x, s.y - b.y) < BUBBLE_R) {
      b.held = true;
      ev.captured = true;
      s.oy = s.y - (s.y - s.oy) * 0.3;
    }
  }
  for (const [i, st] of s.stars.entries())
    if (!st.got && reach(s, st, STAR_R)) {
      st.got = true;
      s.got++;
      s.score += STAR_PTS;
      ev.stars.push(i);
      chained(s, ev);
    }
  for (const [i, sp] of s.sprinkles.entries())
    if (!sp.got && reach(s, sp, SPRINKLE_R)) {
      sp.got = true;
      chained(s, ev);
      s.score += SPRINKLE_PTS * s.chain.mult;
      ev.sprinkles.push(i);
    }
  for (const sp of [...s.spikes, ...s.saws, ...s.zaps.filter((z) => z.on)])
    if (Math.hypot(s.x - sp.x, s.y - sp.y) < SPIKE_R + SWEET_R - 2) {
      s.phase = 'lost';
      s.why = 'spike';
      ev.lost = true;
      return;
    }
  if (s.critter && Math.hypot(s.x - s.critter.x, s.y - s.critter.y) < catchR(s)) {
    s.phase = 'won';
    s.score += deliverPts(s) + speedBonus(s);
    ev.won = true;
    return;
  }
  if (s.x < -2 * SWEET_R || s.x > W + 2 * SWEET_R || s.y > H + 2 * SWEET_R || s.y < -3 * SWEET_R) {
    s.phase = 'lost';
    s.why = 'out';
    ev.lost = true;
  }
}

/** How close the sweet must come to the critter's mouth (smaller for a tiny mouth, wider after a feast). */
export const catchR = (s: State) => CATCH * s.mouth * (s.power >= 3 ? FEAST : 1);
/** The delivery's worth (double with a golden sweet). */
const deliverPts = (s: State) => DELIVER_PTS * (s.power >= 2 ? 2 : 1);

const speedBonus = (s: State) => clamp(Math.round(SPEED_PTS - s.decay * Math.max(0, s.clock - s.par)), 0, SPEED_PTS);

/** Advance by `dt` seconds in fixed sub-steps (the same path at any frame rate). */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = { stars: [], sprinkles: [], tier: 0, captured: false, won: false, lost: false };
  if (s.phase !== 'play') return ev;
  s.time += dt;
  s.acc += dt;
  while (s.acc >= SUB - 1e-9 && s.phase === 'play') {
    s.acc -= SUB;
    sub(s, ev);
  }
  return ev;
}

/** Cut rope `i` (at link `seg`, the middle by default). */
export function cut(s: State, i: number, seg = LINKS / 2): boolean {
  const r = s.ropes[i];
  if (!r || r.cut || s.phase !== 'play') return false;
  r.cut = true;
  s.live = true;
  r.seg = clamp(Math.floor(seg), 0, LINKS - 1);
  return true;
}

/** Pop the bubble carrying the sweet. */
export function pop(s: State): boolean {
  const b = s.bubble;
  if (!b || b.popped || !b.held || s.phase !== 'play') return false;
  b.popped = true;
  return true;
}

/** Pop a bubble tapped at (x, y), carrying the sweet or not. */
export function popAt(s: State, x: number, y: number): boolean {
  const b = s.bubble;
  if (!b || b.popped || s.phase !== 'play' || Math.hypot(x - b.x, y - b.y) > BUBBLE_R + 8) return false;
  b.popped = true;
  return true;
}

/** Puff the blower: the sweet gets a push across the field. */
export function puff(s: State): boolean {
  if (!s.puff || s.puffs <= 0 || s.phase !== 'play') return false;
  s.puffs--;
  s.live = true;
  s.ox -= PUFF_V * s.puff.dir * SUB;
  return true;
}

/** Puff the blower if (x, y) is a tap on it. */
export const puffAt = (s: State, x: number, y: number): boolean =>
  !!s.puff && Math.hypot(x - puffX(s.puff), y - s.puff.y) <= PUFF_TAP && puff(s);

export const act = (s: State, a: Action) => (a.rope === -1 ? pop(s) : a.rope === -2 ? puff(s) : cut(s, a.rope));

const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): number => {
  const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (!den) return -1;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
};

/** A swipe from (x0, y0) to (x1, y1): cuts every rope it crosses. Returns the cuts and where they happened. */
export function swipe(s: State, x0: number, y0: number, x1: number, y1: number): (Pt & { rope: number })[] {
  const out: (Pt & { rope: number })[] = [];
  if (s.phase !== 'play') return out;
  for (const [i, r] of s.ropes.entries()) {
    if (r.cut) continue;
    for (let j = 0; j < LINKS; j++) {
      const t = cross(x0, y0, x1, y1, r.nx[j], r.ny[j], r.nx[j + 1], r.ny[j + 1]);
      if (t < 0) continue;
      cut(s, i, j);
      out.push({ rope: i, x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
      break;
    }
  }
  return out;
}

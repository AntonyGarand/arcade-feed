import { byLevel, type Difficulty } from '../../core/types';
import type { KindId, TwistId } from './level';

/** Playfield in world units, side view: the sling on the left, the forts on the right. */
export const W = 300;
export const H = 400;
export const GROUND = 360;
/** Where the pouch rests (and stones leave from). */
export const SLING = { x: 54, y: 302 };
export const STONE_R = 7;
/** The view leaves out the empty sky above this world height (high lobs get an arrow at the top edge). */
export const VIEW_TOP = 70;
/** Gravity on Earth, and on the moon (a moon level). */
export const GRAVITY = 500;
export const MOON_GRAVITY = 370;
const MIN_SPEED = 140;
const MAX_SPEED = 430;
/** Aim limits (radians above the horizon). */
const MIN_ANGLE = -0.5;
const MAX_ANGLE = 1.45;
const TURN_SPEED = 0.8;
const PULL_SPEED = 0.6;

/** Physics runs in fixed sub-steps, so a shot plays the same at any frame rate. */
const TICK = 1 / 120;
const ITERATIONS = 10;
/** Penetration left alone (keeps resting contacts warm), and how much of the rest is fixed per pass. */
const SLOP = 0.3;
const PUSH = 0.6;
/** Contacts are made this far before touching, so resting stacks never lose touch. */
const MARGIN = 0.5;
/** Below this approach speed, nothing bounces. */
const BOUNCE_V = 40;
/** A body slower than this for SLEEP_S falls asleep (frozen, solid) until something moving touches it. */
const SLEEP_V = 6;
const SLEEP_S = 0.35;
const WAKE_V = 12;
/** Sideways push on a box whose centre hangs past what holds it up: it slides off and drops. */
const TIP = 600;
/** Speed change from one hit that pops a blob. */
const POP_V = 75;
/** A shot gives up after this long, even if something is still twitching. */
const MAX_FLIGHT = 8;

export const TARGET_POINTS = 100;
export const SHOT_BONUS = 150;

export type Mat = 'wood' | 'stone' | 'ice' | 'tnt' | 'blob' | 'shot' | 'ground';
/** Per material: density, friction, bounce, the hit speed change that costs a hit point (0 = unbreakable), hit points and points. */
const MATS = {
  wood: { density: 1, friction: 0.6, bounce: 0.1, tough: 130, hp: 1, points: 10 },
  stone: { density: 2.6, friction: 0.7, bounce: 0.05, tough: 120, hp: 2, points: 25 },
  /** Brittle and slippery: shatters on a light knock. */
  ice: { density: 0.8, friction: 0.3, bounce: 0.05, tough: 85, hp: 1, points: 5 },
  /** Dynamite: blows up (and everything near it) on a solid knock. */
  tnt: { density: 0.9, friction: 0.6, bounce: 0.1, tough: 85, hp: 1, points: 30 },
  blob: { density: 0.7, friction: 0.5, bounce: 0.35, tough: 0, hp: 1, points: TARGET_POINTS },
  shot: { density: 3, friction: 0.5, bounce: 0.25, tough: 0, hp: 1, points: 0 },
  ground: { density: 0, friction: 0.8, bounce: 0.1, tough: 0, hp: 1, points: 0 },
} satisfies Record<Mat, Record<string, number>>;

export interface Body {
  id: number;
  ball: boolean;
  mat: Mat;
  /** Centre, velocity, half extents (a ball has hw = hh = r). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  hw: number;
  hh: number;
  inv: number;
  hp: number;
  awake: boolean;
  /** Seconds spent slower than SLEEP_V. */
  idle: number;
  /** Rolling angle (drawing only). */
  spin: number;
  dead: boolean;
  /**
   * Drifting on a fixed loop: a blob hovering in the sky (pops at any touch), or a rock gate sliding
   * up and down in front of the forts (never breaks, never falls).
   */
  hover?: { x: number; y: number; ax: number; ay: number; ph: number; sp: number };
  /** A blob in a helmet: the first pop only knocks the helmet off. */
  helm?: boolean;
  /** A blob that just lost its helmet can't pop again until this time (`State.t`). */
  guard?: number;
  /** A stone that blows up on its first hard touch, or splits in three at the top of its arc. */
  boom?: boolean;
  split?: boolean;
}

/** Things smashed by one stone (blobs and blocks) that unlock a reward for the next shots. */
export const CHAIN_TIERS = [5, 10, 15] as const;
export type Reward = 'boom' | 'stone' | 'split';
const REWARDS: readonly Reward[] = ['boom', 'stone', 'split'];
/** Blast reach (world units) of dynamite and an explosive stone. */
export const BLAST_R = 50;
const BLAST_V = 420;

export const shotsFor = (d: Difficulty) => byLevel(d, SHOTS);
export const targetsFor = (d: Difficulty) => byLevel(d, TARGETS);
const SHOTS = [3, 4, 5, 7, 8] as const;
const TARGETS = [2, 3, 4, 5, 6] as const;
/** Seconds of flight the aim guide shows. */
const previewFor = (d: Difficulty) => byLevel(d, [0.5, 0.45, 0.4, 0.34, 0.28]);
/** Points for knocking a helmet off. */
export const HELM_POINTS = 25;

export interface State {
  d: Difficulty;
  kind: KindId;
  /** A second modifier stacked on the kind (Expert and Master), and the hand-made fort dealt, if any. */
  twist: TwistId | null;
  pack: string | null;
  /** Downward pull, and the wind's sideways push on stones in flight (world units/s², + is right). */
  grav: number;
  wind: number;
  /** The aim guide is hidden (blind twist). */
  blind: boolean;
  bodies: Body[];
  nextId: number;
  shots: number;
  used: number;
  score: number;
  /** Blobs still standing. */
  targets: number;
  /** Aim: angle above the horizon, pull 0–1; keyboard keys held (−1/0/1). */
  angle: number;
  power: number;
  turn: number;
  pull: number;
  phase: 'aim' | 'flight' | 'done';
  /** The stone in flight (its body id), or −1. */
  shot: number;
  /** Seconds since the shot, and unspent physics time. */
  flight: number;
  acc: number;
  /** Last tick's impulses per touching pair (normal, friction), to start the solver from: stacks rest still. */
  warm: Map<number, [number, number]>;
  /** Seconds since the level started (hovering blobs). */
  t: number;
  /** Things the stone in flight has smashed so far, and the chain milestones it reached. */
  chain: number;
  tier: number;
  /** Rewards waiting for the next stone. */
  boomNext: boolean;
  splitNext: boolean;
}

interface Hit {
  x: number;
  y: number;
  mat: Mat;
  points: number;
}

export interface StepEvents {
  /** Blobs popped and blocks broken or lost this frame (with the points they earned). */
  popped: Hit[];
  broken: Hit[];
  /** Hard knocks (for sparks and shake): where, and the speed change. */
  bumps: { x: number; y: number; v: number }[];
  /** A cracked stone block (first hit). */
  cracked: Hit[];
  /** Spent stones cleared away when the world settled. */
  crumbled: Hit[];
  /** Explosions (dynamite or an explosive stone). */
  blasts: { x: number; y: number }[];
  /** A stone split in three, where. */
  split: { x: number; y: number } | null;
  /** Chain milestones reached this frame (1-based), with what each unlocked. */
  rewards: { tier: number; reward: Reward }[];
  /** The world settled and the next stone is ready. */
  ready: boolean;
  cleared: boolean;
  over: boolean;
  /** Points for the stones left (on a clear). */
  bonus: number;
}

export function add(s: State, ball: boolean, mat: Mat, x: number, y: number, hw: number, hh: number): Body {
  const m = MATS[mat];
  const mass = (ball ? Math.PI * hw * hw : 4 * hw * hh) * m.density;
  const b: Body = {
    id: s.nextId++,
    ball,
    mat,
    x,
    y,
    vx: 0,
    vy: 0,
    hw,
    hh,
    inv: mass ? 1 / mass : 0,
    hp: m.hp,
    awake: false,
    idle: 0,
    spin: 0,
    dead: false,
  };
  s.bodies.push(b);
  return b;
}

/** Hovering blobs drift on their loop. */
function hover(s: State) {
  for (const b of s.bodies) {
    const h = b.hover;
    if (!h || b.dead) continue;
    b.x = h.x + Math.sin(s.t * h.sp + h.ph) * h.ax;
    b.y = h.y + Math.sin(s.t * h.sp * 1.7 + h.ph) * h.ay;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const speedOf = (power: number) => MIN_SPEED + power * (MAX_SPEED - MIN_SPEED);

/** Set the aim (pointer drag): direction and pull, clamped. */
export function setAim(s: State, angle: number, power: number) {
  if (s.phase !== 'aim') return;
  s.angle = clamp(angle, MIN_ANGLE, MAX_ANGLE);
  s.power = clamp(power, 0, 1);
}

/** Let the stone fly. */
export function fire(s: State): boolean {
  if (s.phase !== 'aim' || s.used >= s.shots) return false;
  const v = speedOf(s.power);
  const b = add(s, true, 'shot', SLING.x, SLING.y, STONE_R, STONE_R);
  b.awake = true;
  b.vx = Math.cos(s.angle) * v;
  b.vy = -Math.sin(s.angle) * v;
  b.boom = s.boomNext;
  b.split = s.splitNext;
  s.boomNext = s.splitNext = false;
  s.shot = b.id;
  s.used++;
  s.phase = 'flight';
  s.flight = 0;
  s.chain = s.tier = 0;
  return true;
}

/** The first stretch of the flight, for the dotted guide. */
export function aimPath(s: State): { x: number; y: number }[] {
  const v = speedOf(s.power);
  const vx = Math.cos(s.angle) * v;
  const vy = -Math.sin(s.angle) * v;
  const pts: { x: number; y: number }[] = [];
  if (s.blind) return pts;
  for (let t = 0.04; t <= previewFor(s.d); t += 0.035)
    pts.push({ x: SLING.x + vx * t + (s.wind * t * t) / 2, y: SLING.y + vy * t + (s.grav * t * t) / 2 });
  return pts;
}

export const stoneOf = (s: State) => s.bodies.find((b) => b.id === s.shot);

interface Contact {
  a: Body;
  b: Body;
  /** Normal from a to b, penetration, contact x (for what holds a box up). */
  nx: number;
  ny: number;
  pen: number;
  px: number;
  /** Half the width of a flat contact (box on box). */
  span: number;
  ia: number;
  ib: number;
  bounce: number;
  mu: number;
  /** Approach speed before solving (what does the damage). */
  hit: number;
  pn: number;
  pt: number;
}

/** Normal (a → b), penetration and contact x of two bodies, or null if apart (by more than MARGIN). */
function collide(a: Body, b: Body): { nx: number; ny: number; pen: number; px: number; span: number } | null {
  if (a.ball && b.ball) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const pen = a.hw + b.hw - d;
    if (pen < -MARGIN) return null;
    const nx = d > 1e-6 ? dx / d : 0;
    const ny = d > 1e-6 ? dy / d : 1;
    return { nx, ny, pen, px: a.x + nx * a.hw, span: 0 };
  }
  if (a.ball || b.ball) {
    const [c, r] = a.ball ? [a, b] : [b, a];
    const qx = clamp(c.x, r.x - r.hw, r.x + r.hw);
    const qy = clamp(c.y, r.y - r.hh, r.y + r.hh);
    let dx = c.x - qx;
    let dy = c.y - qy;
    let d = Math.hypot(dx, dy);
    let pen: number;
    if (d > 1e-6) pen = c.hw - d;
    else {
      // Centre inside the box: out through the nearest side.
      const ox = r.hw - Math.abs(c.x - r.x);
      const oy = r.hh - Math.abs(c.y - r.y);
      if (ox < oy) [dx, dy] = [Math.sign(c.x - r.x) || 1, 0];
      else [dx, dy] = [0, Math.sign(c.y - r.y) || -1];
      d = 1;
      pen = c.hw + Math.min(ox, oy);
    }
    if (pen < -MARGIN) return null;
    // Normal from the box to the ball; flip if a is the ball.
    const k = a.ball ? -1 : 1;
    return { nx: (k * dx) / d, ny: (k * dy) / d, pen, px: qx, span: 0 };
  }
  const ox = a.hw + b.hw - Math.abs(b.x - a.x);
  const oy = a.hh + b.hh - Math.abs(b.y - a.y);
  if (ox < -MARGIN || oy < -MARGIN || (ox < 0 && oy < 0)) return null;
  const l = Math.max(a.x - a.hw, b.x - b.hw);
  const r = Math.min(a.x + a.hw, b.x + b.hw);
  if (oy <= ox) return { nx: 0, ny: b.y > a.y ? 1 : -1, pen: oy, px: (l + r) / 2, span: Math.max(0, (r - l) / 2) };
  return { nx: b.x > a.x ? 1 : -1, ny: 0, pen: ox, px: (l + r) / 2, span: 0 };
}

const moving = (b: Body) => b.awake && Math.hypot(b.vx, b.vy) > WAKE_V;
const dynamic = (b: Body) => b.awake && b.inv > 0;

function wake(b: Body) {
  if (b.inv > 0 && !b.dead) Object.assign(b, { awake: true, idle: 0 });
}

/** Wake everything touching `b` (it broke or left). */
function wakeAround(s: State, b: Body) {
  for (const o of s.bodies) if (o !== b && !o.awake && collide(o, b)) wake(o);
}

/**
 * A blob is hit hard enough to pop: a helmet takes the first one (and a moment's grace, so one
 * impact can't cost both), then it pops.
 */
function hurt(s: State, b: Body, ev: StepEvents) {
  if (b.dead || (b.guard ?? 0) > s.t) return;
  if (b.helm) {
    // The helmet soaks up the blow: the blob only rocks.
    b.helm = false;
    b.guard = s.t + 0.3;
    b.vx *= 0.3;
    b.vy *= 0.3;
    s.score += HELM_POINTS;
    ev.cracked.push({ x: b.x, y: b.y, mat: b.mat, points: HELM_POINTS });
    return;
  }
  remove(s, b, ev, 'popped');
}

/** Take a body out of play, scoring it. */
function remove(s: State, b: Body, ev: StepEvents, list: 'popped' | 'broken') {
  if (b.dead) return;
  b.dead = true;
  const points = MATS[b.mat].points;
  s.score += points;
  if (b.mat === 'blob') s.targets--;
  ev[list].push({ x: b.x, y: b.y, mat: b.mat, points });
  wakeAround(s, b);
  if (s.phase === 'flight') chainUp(s, ev);
}

/** One more thing smashed by this stone: past a milestone, the next stones get a reward. */
function chainUp(s: State, ev: StepEvents) {
  s.chain++;
  while (s.tier < CHAIN_TIERS.length && s.chain >= CHAIN_TIERS[s.tier]) {
    const reward = REWARDS[s.tier++];
    grant(s, reward);
    ev.rewards.push({ tier: s.tier, reward });
  }
}

/** Hand out a reward: an explosive next stone, a stone more, or a next stone that splits in three. */
export function grant(s: State, r: Reward) {
  if (r === 'boom') s.boomNext = true;
  else if (r === 'stone') s.shots++;
  else s.splitNext = true;
}

/**
 * An explosion at (x, y): pops blobs and breaks light blocks near it, cracks stone, sets off other
 * dynamite (queued in `fuse`) and throws everything else outwards.
 */
function blast(s: State, x: number, y: number, ev: StepEvents, fuse: Body[]) {
  ev.blasts.push({ x, y });
  for (const o of s.bodies) {
    if (o.dead || o.mat === 'ground' || o.mat === 'shot') continue;
    const dx = o.x - x;
    const dy = o.y - y;
    const len = Math.hypot(dx, dy) || 1;
    const k = 1 - Math.max(0, len - Math.min(o.hw, o.hh)) / BLAST_R;
    if (k <= 0) continue;
    if (o.mat === 'tnt') {
      if (!fuse.includes(o)) fuse.push(o);
      continue;
    }
    if (o.mat === 'blob' && (k > 0.3 || o.hover)) hurt(s, o, ev);
    else if ((o.mat === 'wood' || o.mat === 'ice') && k > 0.4) remove(s, o, ev, 'broken');
    else if (o.mat === 'stone' && k > 0.55) {
      if (--o.hp <= 0) remove(s, o, ev, 'broken');
      else ev.cracked.push({ x: o.x, y: o.y, mat: o.mat, points: 0 });
    }
    if (o.dead || !o.inv) continue;
    wake(o);
    o.vx += (dx / len) * BLAST_V * k;
    o.vy += (dy / len) * BLAST_V * k - 120 * k;
  }
}

/** One fixed physics tick. */
function tick(s: State, ev: StepEvents) {
  const h = TICK;
  s.t += h;
  hover(s);
  const bodies = s.bodies;
  for (const b of bodies)
    if (dynamic(b)) {
      b.vy += s.grav * h;
      if (b.mat === 'shot') b.vx += s.wind * h;
    }
  /** Dynamite (and explosive stones) going off this tick. */
  const fuse: Body[] = [];

  // Contacts (pairs where something moves); moving bodies wake what they touch.
  const contacts: Contact[] = [];
  const lo = new Map<Body, number>();
  const hi = new Map<Body, number>();
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (!dynamic(a) && !dynamic(b)) continue;
      if (Math.abs(a.x - b.x) > a.hw + b.hw + MARGIN || Math.abs(a.y - b.y) > a.hh + b.hh + MARGIN) continue;
      const c = collide(a, b);
      if (!c) continue;
      if (!a.awake && moving(b)) wake(a);
      if (!b.awake && moving(a)) wake(b);
      const ma = MATS[a.mat];
      const mb = MATS[b.mat];
      const ia = dynamic(a) ? a.inv : 0;
      const ib = dynamic(b) ? b.inv : 0;
      const vn = (b.vx - a.vx) * c.nx + (b.vy - a.vy) * c.ny;
      const e = Math.max(ma.bounce, mb.bounce);
      contacts.push({
        a,
        b,
        ...c,
        ia,
        ib,
        bounce: c.pen < 0 ? c.pen / h : vn < -BOUNCE_V ? -e * vn : 0,
        mu: Math.sqrt(ma.friction * mb.friction),
        hit: c.pen < 0 ? 0 : Math.max(0, -vn),
        pn: c.pen < 0 ? 0 : (s.warm.get(a.id * 4096 + b.id)?.[0] ?? 0),
        pt: c.pen < 0 ? 0 : (s.warm.get(a.id * 4096 + b.id)?.[1] ?? 0),
      });
      // What holds a box up: contacts below it, as an x span.
      for (const [top, ny] of [
        [a, -c.ny],
        [b, c.ny],
      ] as const)
        if (!top.ball && ny < -0.7 && c.pen > -MARGIN) {
          lo.set(top, Math.min(lo.get(top) ?? Infinity, c.px - c.span));
          hi.set(top, Math.max(hi.get(top) ?? -Infinity, c.px + c.span));
        }
    }
  }

  // Sequential impulses, warm-started: normal (no pulling) then friction (within the cone).
  for (const c of contacts) {
    const jx = c.pn * c.nx - c.pt * c.ny;
    const jy = c.pn * c.ny + c.pt * c.nx;
    c.a.vx -= jx * c.ia;
    c.a.vy -= jy * c.ia;
    c.b.vx += jx * c.ib;
    c.b.vy += jy * c.ib;
  }
  for (let it = 0; it < ITERATIONS; it++)
    for (const c of contacts) {
      const k = c.ia + c.ib;
      if (!k) continue;
      const { a, b, nx, ny } = c;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      const old = c.pn;
      c.pn = Math.max(0, old + (c.bounce - vn) / k);
      let j = c.pn - old;
      a.vx -= j * nx * c.ia;
      a.vy -= j * ny * c.ia;
      b.vx += j * nx * c.ib;
      b.vy += j * ny * c.ib;
      const vt = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
      const oldT = c.pt;
      c.pt = clamp(oldT - vt / k, -c.mu * c.pn, c.mu * c.pn);
      j = c.pt - oldT;
      a.vx -= j * -ny * c.ia;
      a.vy -= j * nx * c.ia;
      b.vx += j * -ny * c.ib;
      b.vy += j * nx * c.ib;
    }

  // Boxes hanging past their support slide off it.
  for (const [b, l] of lo) {
    const r = hi.get(b) ?? l;
    if (!dynamic(b)) continue;
    // (Under SLEEP_V per tick, so a box wedged against a neighbour can still fall asleep.)
    if (b.x < l - 0.5) b.vx -= TIP * h;
    else if (b.x > r + 0.5) b.vx += TIP * h;
  }

  s.warm = new Map(contacts.map((c) => [c.a.id * 4096 + c.b.id, [c.pn, c.pt]]));

  // Damage: each body's share of the impact speed (by mass), so resting loads never break anything.
  // Blobs pop softer under low gravity, where everything falls slower.
  const popV = POP_V * Math.sqrt(s.grav / GRAVITY);
  for (const c of contacts)
    for (const [body, inv] of [
      [c.a, c.ia],
      [c.b, c.ib],
    ] as const) {
      // A hovering blob pops at any real touch; an explosive stone goes off at its first.
      if (body.hover && body.mat === 'blob' && !body.dead && c.hit > 30) {
        hurt(s, body, ev);
        continue;
      }
      if (body.boom && c.hit > 40 && !fuse.includes(body)) {
        fuse.push(body);
        continue;
      }
      // Blobs are soft: being squashed (the whole impulse, loads included) pops them too.
      const dv = !inv ? 0 : body.mat === 'blob' ? Math.max(c.pn * inv, (c.hit * inv) / (c.ia + c.ib)) : (c.hit * inv) / (c.ia + c.ib);
      if (body.dead || !dv) continue;
      if (dv > 90) ev.bumps.push({ x: c.px, y: body.y, v: dv });
      const m = MATS[body.mat];
      if (body.mat === 'blob' && dv > popV) hurt(s, body, ev);
      else if (m.tough && dv > m.tough) {
        body.hp--;
        if (body.mat === 'tnt') fuse.push(body);
        else if (body.hp <= 0) remove(s, body, ev, 'broken');
        else ev.cracked.push({ x: body.x, y: body.y, mat: body.mat, points: 0 });
      }
    }

  // Explosions, each one maybe setting off more dynamite.
  for (let i = 0; i < fuse.length; i++) {
    const b = fuse[i];
    if (b.dead) continue;
    if (b.mat === 'shot') b.dead = true;
    else remove(s, b, ev, 'broken');
    blast(s, b.x, b.y, ev, fuse);
  }

  // A splitting stone breaks in three at the top of its arc.
  for (const b of bodies)
    if (b.split && !b.dead && b.vy >= 0) {
      b.split = false;
      ev.split = { x: b.x, y: b.y };
      for (const da of [-0.22, 0.22]) {
        const v = Math.hypot(b.vx, b.vy);
        const a = Math.atan2(b.vy, b.vx) + da;
        const o = add(s, true, 'shot', b.x, b.y, STONE_R * 0.8, STONE_R * 0.8);
        Object.assign(o, { awake: true, vx: Math.cos(a) * v, vy: Math.sin(a) * v });
      }
    }

  for (const b of bodies)
    if (dynamic(b)) {
      b.x += b.vx * h;
      b.y += b.vy * h;
      if (b.ball) b.spin += (b.vx * h) / b.hw;
    }

  // Push overlapping pairs apart (positions only, so nothing gains speed).
  for (let pass = 0; pass < 2; pass++)
    for (const c of contacts) {
      const k = c.ia + c.ib;
      if (!k || c.a.dead || c.b.dead) continue;
      const q = collide(c.a, c.b);
      if (!q || q.pen <= SLOP) continue;
      const p = ((q.pen - SLOP) * PUSH) / k;
      c.a.x -= q.nx * p * c.ia;
      c.a.y -= q.ny * p * c.ia;
      c.b.x += q.nx * p * c.ib;
      c.b.y += q.ny * p * c.ib;
    }

  // Rolling balls slow down on whatever they roll on.
  for (const c of contacts) for (const body of [c.a, c.b]) if (body.ball && dynamic(body) && Math.abs(c.ny) > 0.7) body.vx *= 1 - 1.5 * h;

  for (const b of bodies) {
    if (b.dead || !dynamic(b)) continue;
    if (b.y > H + 40 || b.x < -40 || b.x > W + 40) {
      if (b.mat === 'shot') b.dead = true;
      else remove(s, b, ev, b.mat === 'blob' ? 'popped' : 'broken');
      continue;
    }
    if (Math.hypot(b.vx, b.vy) < SLEEP_V) b.idle += h;
    else b.idle = 0;
    if (b.idle > SLEEP_S) Object.assign(b, { awake: false, vx: 0, vy: 0 });
  }
  if (bodies.some((b) => b.dead)) s.bodies = bodies.filter((b) => !b.dead);
}

/** Advance by `dt` seconds: the aim keys, then the physics in fixed ticks while a stone is out. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    popped: [],
    broken: [],
    bumps: [],
    cracked: [],
    crumbled: [],
    blasts: [],
    split: null,
    rewards: [],
    ready: false,
    cleared: false,
    over: false,
    bonus: 0,
  };
  if (s.phase === 'aim') {
    s.t += dt;
    hover(s);
    s.angle = clamp(s.angle + s.turn * TURN_SPEED * dt, MIN_ANGLE, MAX_ANGLE);
    s.power = clamp(s.power + s.pull * PULL_SPEED * dt, 0, 1);
    return ev;
  }
  if (s.phase === 'done') return ev;
  s.acc += dt;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    s.flight += TICK;
    tick(s, ev);
    if (s.targets <= 0) {
      ev.bonus = (s.shots - s.used) * SHOT_BONUS;
      s.score += ev.bonus;
      s.phase = 'done';
      ev.cleared = true;
      return ev;
    }
    if (s.flight > MAX_FLIGHT || !s.bodies.some((b) => b.awake && b.inv > 0)) {
      // Spent stones crumble away, unless something rests on them.
      for (const b of s.bodies)
        if (b.mat === 'shot' && !s.bodies.some((o) => o.inv && o !== b && o.y < b.y && collide(o, b))) {
          b.dead = true;
          ev.crumbled.push({ x: b.x, y: b.y, mat: b.mat, points: 0 });
        }
      s.bodies = s.bodies.filter((b) => !b.dead);
      s.acc = 0;
      s.shot = -1;
      ev.over = s.used >= s.shots;
      ev.ready = !ev.over;
      s.phase = ev.over ? 'done' : 'aim';
      return ev;
    }
  }
  return ev;
}

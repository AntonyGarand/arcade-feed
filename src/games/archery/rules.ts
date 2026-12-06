import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { PACK, type PackRange } from './pack';

/** Playfield in world units: side view, the archer on the left, targets to the right. */
export const W = 300;
export const H = 400;
export const GROUND = 356;
/** Where arrows leave the bow. */
export const BOW = { x: 40, y: 292 };
export const ARROW_LEN = 26;
const GRAVITY = 260;
/** Gravity with the "heavy arrows" twist. */
const HEAVY = 310;
const MIN_SPEED = 170;
const MAX_SPEED = 410;
/** Aim limits (radians above the horizon). */
export const MIN_ANGLE = -0.3;
export const MAX_ANGLE = 1.25;
/** Keyboard aim and draw speeds, per second. */
const TURN_SPEED = 0.7;
const PULL_SPEED = 0.55;
/** Seconds the result stays on screen before the next arrow. */
const SHOW_S = 1.1;
/** Ring scores, centre first; each ring is a fifth of the radius. */
export const RINGS = [10, 8, 6, 4, 2] as const;
/** Wind shown to the player in steps of this many units/s². */
export const WIND_STEP = 10;

export const arrowsFor = (d: Difficulty) => byLevel(d, [5, 6, 6, 6, 6]);
/** Points needed to clear: an average per arrow. */
export const goalFor = (d: Difficulty) => Math.round(arrowsFor(d) * byLevel(d, [5, 5.5, 6, 6.35, 6.7]));
const targetCount = (d: Difficulty) => byLevel(d, [1, 2, 3, 3, 4]);
const radiusFor = (d: Difficulty) => byLevel(d, [30, 25, 19, 16, 14]);
/** Nearest a target stands (they spread from here to the far end). */
const nearFor = (d: Difficulty) => byLevel(d, [140, 150, 165, 175, 185]);
const FAR = 285;
/** The smallest face any twist or hand-made range can shrink a target to. */
const MIN_R = 11;
/** Wind range (units/s², either way). */
const windFor = (d: Difficulty) =>
  byLevel(d, [
    [0, 30],
    [25, 80],
    [50, 130],
    [70, 165],
    [80, 180],
  ] as const);
/** How far up and down moving targets bob (0 = still), and how many of them move. */
const bobFor = (d: Difficulty) => byLevel(d, [0, 18, 32, 42, 52]);
const movingCount = (d: Difficulty) => byLevel(d, [0, 1, 1, 2, 3]);
/** How far rail targets slide either way. */
const slideFor = (d: Difficulty) => byLevel(d, [20, 24, 30, 36, 42]);
/** Seconds to loose each arrow when there's a shot clock. */
export const clockFor = (d: Difficulty) => byLevel(d, [6, 5.5, 5, 4, 3.5]);
/** Seconds of flight the aim guide shows (gravity only, no wind). */
export const previewFor = (d: Difficulty) => byLevel(d, [0.42, 0.32, 0.22, 0.16, 0.12]);

/** The kinds of range a level can deal (`pack` deals a hand-made range from `pack.ts`). */
export const KINDS = [
  { id: 'range', weight: 2 },
  { id: 'pack', weight: 2 },
  { id: 'balloons' },
  { id: 'wall', min: 2 },
  { id: 'gusty', min: 2 },
  { id: 'sliding', min: 2 },
  { id: 'carnival', min: 3 },
  { id: 'canopy', min: 3 },
  { id: 'quickdraw', min: 3 },
  { id: 'pendulum', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['gusts', 'clock', 'small', 'bobbing', 'heavy'] as const;
export type TwistId = (typeof TWISTS)[number];
/** The level that starts adding a twist. */
const TWIST_FROM = 4;

/** Good shots in a row (a ring worth at least this) build the streak. */
export const STREAK_MIN = 6;
/** Streak lengths that unlock a reward: a wind guide, then double points, then a bonus arrow. */
export const STREAK_TIERS = [2, 3, 5] as const;
export type Reward = 'guide' | 'double' | 'extra';
const REWARDS: readonly Reward[] = ['guide', 'double', 'extra'];
/** Most bonus arrows a level can give. */
const MAX_EXTRA = 1;
/** Points for popping a balloon on the way (doubled by the streak's double points). */
export const BALLOON_PTS = 2;
export const BALLOON_R = 9;
/** How much longer the streak's wind guide is than the plain guide. */
const GUIDE_X = 2.4;
/** Balloons rise from the ground up to here, then start over. */
const SKY_TOP = 60;

/** A balloon drifting up through the range: pop it on the way for bonus points. */
interface Balloon {
  x: number;
  /** Height at time 0; it rises `rise` units/s, wrapping from the top back to the ground. */
  y0: number;
  rise: number;
  /** Palette index. */
  c: number;
  popped: boolean;
}

/** A wooden palisade between the archer and the targets: arrows that hit it are lost. */
interface Wall {
  x: number;
  w: number;
  top: number;
}

/** An overhang (branches, a roof): arrows flying above `y` between `x0` and `x1` are lost. */
interface Roof {
  x0: number;
  x1: number;
  y: number;
}

/** Gusts: the wind swells and drops around its base on a slow wave. */
interface Gust {
  amp: number;
  freq: number;
  phase: number;
}

interface Target {
  /** Rest position of the face's centre. */
  x: number;
  y: number;
  r: number;
  /** Bob: `amp` units up and down at `freq` rad/s from `phase`. */
  amp: number;
  freq: number;
  phase: number;
  /** Rail: slides `sx` units left and right (at `freq`, out of step with the bob). */
  sx: number;
  /** Pendulum: hangs on a rope this long (0: none), swinging up to `swing` radians. */
  rope: number;
  swing: number;
}

/** An arrow at rest: stuck in a target (moves with it) or in the ground. */
interface Stuck {
  /** Target index, or -1 for the ground (or the palisade, the roof). */
  t: number;
  /** Ground position, or offset from the target's centre. */
  x: number;
  y: number;
  a: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-made range (kind `pack`), or null. */
  layout: string | null;
  twist: TwistId | null;
  targets: Target[];
  balloons: Balloon[];
  wall: Wall | null;
  roof: Roof | null;
  gust: Gust | null;
  grav: number;
  /** Seconds to loose each arrow (0: no shot clock), and what's left for this one. */
  clock: number;
  left: number;
  /** Wind per arrow (units/s², positive = towards the targets), with a spare one for a bonus arrow. */
  winds: number[];
  arrows: number;
  /** Arrows shot so far (the next one is `shot`). */
  shot: number;
  goal: number;
  score: number;
  /** Points per arrow shot. */
  hits: number[];
  /** Aim: angle above the horizon, draw 0–1. */
  angle: number;
  power: number;
  /** Keyboard keys held: angle −1/0/1 and draw −1/0/1. */
  turn: number;
  pull: number;
  phase: 'aim' | 'flight' | 'show' | 'done';
  /** Arrow in flight: tip and velocity. */
  ax: number;
  ay: number;
  vx: number;
  vy: number;
  /** Clock (targets move with it) and the result display timer. */
  time: number;
  wait: number;
  stuck: Stuck[];
  /** Good shots in a row, and the rewards it reached (index into `STREAK_TIERS`). */
  streak: number;
  tier: number;
  /** Bonus arrows given so far. */
  extra: number;
}

const still = (x: number, y: number, r: number): Target => ({ x, y, r, amp: 0, freq: 0, phase: 0, sx: 0, rope: 0, swing: 0 });

/** Start a target moving: a seeded speed and phase. */
function setMotion(t: Target, d: Difficulty, rng: Rng) {
  t.freq = 1.2 + rng.next() * 0.9 + Math.max(0, d - 3) * 0.15;
  t.phase = rng.next() * Math.PI * 2;
}

/** A pendulum's speed follows its rope (a long rope swings slowly), a little faster at the top levels. */
const ropeFreq = (rope: number, d: Difficulty) => Math.sqrt(GRAVITY / rope) * (0.85 + d * 0.05);

/** A hand-made range from the pack, scaled to the level. */
function packRange(d: Difficulty, rng: Rng, p: PackRange) {
  const r = radiusFor(d);
  const targets = p.targets.map((pt) => {
    const t = still(pt.x, pt.y, Math.max(MIN_R, Math.round(r * (pt.size ?? 1))));
    if (pt.bob || pt.slide || pt.rope) setMotion(t, d, rng);
    // A designed bob or slide grows a little with the level.
    const grow = 0.85 + d * 0.08;
    if (pt.bob) t.amp = Math.round(pt.bob * grow);
    if (pt.slide) t.sx = Math.round(pt.slide * grow);
    if (pt.rope) {
      t.rope = pt.rope;
      t.swing = 0.18 + d * 0.035;
      t.freq = ropeFreq(pt.rope, d);
    }
    return t;
  });
  const wall: Wall | null = p.wall ? { x: p.wall.x, w: 9, top: p.wall.top } : null;
  const roof: Roof | null = p.roof ? { ...p.roof } : null;
  const balloons = (p.balloons ?? []).map((x, i) => balloon(x, rng, i));
  return { targets, wall, roof, balloons, gusty: !!p.gusts };
}

/** A balloon at column `x`; the `i`-th of a designed column starts higher, so they climb as a ladder. */
function balloon(x: number, rng: Rng, i = -1): Balloon {
  return {
    x: Math.round(x),
    y0: i < 0 ? rng.int(SKY_TOP + 20, GROUND - 20) : GROUND - 20 - ((i * 65 + rng.int(0, 20)) % (GROUND - 40 - SKY_TOP)),
    rise: rng.int(14, 26),
    c: rng.pick([0, 2, 4, 5, 6]),
    popped: false,
  };
}

/**
 * A procedural range. Lessons from the hand-made ones: alternate near and far targets so every arrow
 * needs a new aim, keep consecutive targets at clearly different heights, and keep one obstacle idea.
 */
function procRange(d: Difficulty, rng: Rng, kind: KindId) {
  const n = targetCount(d);
  const r = radiusFor(d);
  // A palisade stands between the archer and the targets: lob over it (taller at the top levels).
  const wall: Wall | null =
    kind === 'wall'
      ? {
          x: rng.int(92, 112),
          w: 9,
          top: GROUND - rng.int(byLevel(d, [70, 75, 85, 95, 100]), byLevel(d, [100, 105, 110, 118, 124])),
        }
      : null;
  // Low branches over the range: shoot flat under them (lower at the top levels).
  const roof: Roof | null =
    kind === 'canopy'
      ? { x0: rng.int(105, 135), x1: W, y: rng.int(byLevel(d, [165, 170, 175, 185, 195]), byLevel(d, [190, 195, 200, 208, 215])) }
      : null;
  const near = nearFor(d);
  const yLo = roof ? roof.y + r + 24 : 110;
  const yHi = wall ? Math.min(GROUND - r - 30, wall.top) : GROUND - r - 30;
  // Distance bands, near to far, shot in a near/far zigzag.
  const xs = Array.from({ length: n }, (_, i) => {
    const lo = near + (i * (FAR - near)) / n;
    const hi = near + ((i + 1) * (FAR - near)) / n;
    return Math.round(lo + rng.next() * (hi - lo));
  });
  const order: number[] = [];
  for (let i = 0, j = n - 1; i <= j; i++, j--) {
    order.push(i);
    if (j !== i) order.push(j);
  }
  if (rng.chance(0.5)) order.reverse();
  const gap = Math.min(50, (yHi - yLo) / 2);
  const targets: Target[] = [];
  let prev = -999;
  for (const i of order) {
    let y = rng.int(yLo, yHi);
    for (let k = 0; k < 8 && Math.abs(y - prev) < gap; k++) y = rng.int(yLo, yHi);
    prev = y;
    targets.push(still(xs[i], y, r));
  }
  if (kind !== 'sliding' && kind !== 'pendulum') {
    // Bobbing targets: every one on a carnival range, a few from Medium up elsewhere.
    const carnival = kind === 'carnival';
    let bob = carnival ? Math.max(30, bobFor(d)) : bobFor(d);
    if (roof) bob = Math.min(bob, Math.floor((GROUND - r - 20 - yLo) / 2));
    const moving = rng.shuffle([...targets]).slice(0, carnival ? n : movingCount(d));
    for (const t of moving) {
      if (!bob) break;
      t.amp = bob;
      // A bobbing target never dips behind the palisade or up into the branches.
      t.y = Math.max((roof ? yLo : 70) + bob, Math.min((wall ? wall.top : GROUND - r - 20) - bob, t.y));
      setMotion(t, d, rng);
    }
  }
  if (kind === 'sliding') {
    const sx = slideFor(d);
    const xLo = Math.max(130, near - 40) + sx;
    for (const t of targets) {
      t.sx = sx;
      t.x = Math.max(xLo, Math.min(292 - sx, t.x));
      setMotion(t, d, rng);
      t.freq *= 0.7;
    }
  }
  if (kind === 'pendulum') {
    for (const t of targets) {
      t.rope = rng.int(90, 150);
      t.y = Math.max(t.rope + 45, Math.min(GROUND - r - 30, t.y));
      t.swing = 0.2 + d * 0.03;
      t.x = Math.max(near, Math.min(292 - Math.round(t.rope * Math.sin(t.swing)), t.x));
      setMotion(t, d, rng);
      t.freq = ropeFreq(t.rope, d);
    }
  }
  // Balloons drift up through the range: a whole bunch, or a stray one on a classic range from Hard up.
  const nb = kind === 'balloons' ? 3 : kind === 'range' && d >= 3 ? 1 : 0;
  const balloons = Array.from({ length: nb }, (_, i) => balloon(90 + ((i + 0.2 + rng.next() * 0.6) * (FAR - 115)) / nb, rng));
  return { targets, wall, roof, balloons, gusty: kind === 'gusty' };
}

/** Twists that would repeat (or fight) the kind are left out. */
function twistsFor(kind: KindId, gusty: boolean): TwistId[] {
  return TWISTS.filter(
    (t) =>
      !(t === 'gusts' && gusty) &&
      !(t === 'clock' && kind === 'quickdraw') &&
      !(t === 'bobbing' && (kind === 'carnival' || kind === 'pendulum')),
  );
}

/** Deal a range: the kind (or a hand-made range), targets, the wind for every arrow, and a twist at the top levels. */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, layoutId?: string, twistId?: TwistId | null): State {
  const kind: KindId = layoutId ? 'pack' : (kindId ?? dealKind(rng, d, KINDS).id);
  let layout: PackRange | null = null;
  if (kind === 'pack') {
    const fit = PACK.filter((p) => d >= p.min && d <= p.max);
    layout = (layoutId ? PACK.find((p) => p.id === layoutId) : null) ?? rng.pick(fit);
  }
  const range = layout ? packRange(d, rng, layout) : procRange(d, rng, kind);
  const { targets, wall, roof, balloons } = range;
  const dealt = d >= TWIST_FROM ? rng.pick(twistsFor(kind, range.gusty)) : null;
  const twist = twistId === undefined ? dealt : twistId;
  if (twist === 'small') for (const t of targets) t.r = Math.max(MIN_R, Math.round(t.r * 0.85));
  if (twist === 'bobbing')
    for (const t of targets.filter((x) => !x.amp && !x.rope)) {
      t.amp = 26;
      const lo = roof ? roof.y + t.r + 24 : 70;
      const hi = wall ? Math.min(wall.top, GROUND - t.r - 20) : GROUND - t.r - 20;
      t.y = Math.max(lo + t.amp, Math.min(hi - t.amp, t.y));
      if (!t.sx) setMotion(t, d, rng);
    }
  const gusty = range.gusty || twist === 'gusts';
  const [wlo, whi] = windFor(d);
  // Gusts swell and drop around a gentler base wind; lobs over a palisade fly long, so its wind is milder.
  const base = (range.gusty ? 0.6 : twist === 'gusts' ? 0.75 : 1) * (wall ? 0.75 : 1);
  const arrows = arrowsFor(d);
  const winds = Array.from({ length: arrows + MAX_EXTRA }, () =>
    Math.round((wlo + rng.next() * (whi - wlo)) * base * (rng.chance(0.5) ? 1 : -1)),
  );
  const gust: Gust | null = gusty ? { amp: Math.max(40, whi * 0.6), freq: 1.1 + rng.next() * 0.6, phase: rng.next() * Math.PI * 2 } : null;
  const clock = kind === 'quickdraw' ? clockFor(d) : twist === 'clock' ? clockFor(d) + 1 : 0;
  return {
    d,
    kind,
    layout: layout?.id ?? null,
    twist,
    targets,
    balloons,
    wall,
    roof,
    gust,
    grav: twist === 'heavy' ? HEAVY : GRAVITY,
    clock,
    left: clock,
    winds,
    arrows,
    shot: 0,
    goal: goalFor(d),
    score: 0,
    hits: [],
    angle: 0.35,
    power: 0.6,
    turn: 0,
    pull: 0,
    phase: 'aim',
    ax: BOW.x,
    ay: BOW.y,
    vx: 0,
    vy: 0,
    time: 0,
    wait: 0,
    stuck: [],
    streak: 0,
    tier: 0,
    extra: 0,
  };
}

/** The hand-made range a state was dealt from, if any. */
export const layoutOf = (s: State) => PACK.find((p) => p.id === s.layout) ?? null;
/** The target the current arrow must hit: they take turns. */
export const current = (s: State) => Math.min(s.shot, s.arrows - 1) % s.targets.length;
/** The wind right now: the arrow's own, and with gusts it swells and drops around it. */
export function wind(s: State, time = s.time): number {
  const w = s.winds[Math.min(s.shot, s.arrows - 1)];
  return s.gust ? Math.round(w + s.gust.amp * Math.sin(s.gust.freq * time + s.gust.phase)) : w;
}
/** A pendulum's angle at a time. */
const swingAt = (t: Target, time: number) => t.swing * Math.sin(t.freq * time + t.phase);
/** A target's centre at a time: bobbing, sliding on its rail or swinging on its rope. */
export function targetX(s: State, t: Target, time = s.time): number {
  if (t.rope) return t.x + t.rope * Math.sin(swingAt(t, time));
  return t.sx ? t.x + t.sx * Math.sin(t.freq * time + t.phase + 1.7) : t.x;
}
export function targetY(s: State, t: Target, time = s.time): number {
  if (t.rope) return t.y - t.rope * (1 - Math.cos(swingAt(t, time)));
  return t.y + t.amp * Math.sin(t.freq * time + t.phase);
}
/** A balloon's height at a time (rising, wrapping back down to the ground). */
export function balloonY(b: Balloon, time: number): number {
  const span = GROUND - 10 - SKY_TOP;
  const k = (((GROUND - 10 - b.y0 + b.rise * time) % span) + span) % span;
  return GROUND - 10 - k;
}
const tierAt = (n: number) => STREAK_TIERS.filter((t) => n >= t).length;
/** Points multiplier from the streak: double points from its second reward on. */
export const mult = (s: State) => (s.tier >= 2 ? 2 : 1);
/** Is the streak's wind guide on? */
export const guided = (s: State) => s.tier >= 1;
const speedOf = (power: number) => MIN_SPEED + power * (MAX_SPEED - MIN_SPEED);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Set the aim (pointer drag): direction and draw, clamped. */
export function setAim(s: State, angle: number, power: number) {
  if (s.phase !== 'aim') return;
  s.angle = clamp(angle, MIN_ANGLE, MAX_ANGLE);
  s.power = clamp(power, 0, 1);
}

/** Loose the arrow. */
export function shoot(s: State): boolean {
  if (s.phase !== 'aim') return false;
  const v = speedOf(s.power);
  s.phase = 'flight';
  s.ax = BOW.x + Math.cos(s.angle) * ARROW_LEN;
  s.ay = BOW.y - Math.sin(s.angle) * ARROW_LEN;
  s.vx = Math.cos(s.angle) * v;
  s.vy = -Math.sin(s.angle) * v;
  return true;
}

/**
 * The first stretch of the arrow's path, for the aim guide: gravity only (the wind isn't shown), or, with
 * the streak's wind guide, a longer stretch that bends with the wind blowing right now.
 */
export function aimPath(s: State): { x: number; y: number }[] {
  const v = speedOf(s.power);
  const pts = [];
  const x0 = BOW.x + Math.cos(s.angle) * ARROW_LEN;
  const y0 = BOW.y - Math.sin(s.angle) * ARROW_LEN;
  const w = guided(s) ? wind(s) : 0;
  const len = previewFor(s.d) * (guided(s) ? GUIDE_X : 1);
  for (let t = 0; t <= len; t += 0.03)
    pts.push({ x: x0 + Math.cos(s.angle) * v * t + (w * t * t) / 2, y: y0 - Math.sin(s.angle) * v * t + (s.grav * t * t) / 2 });
  return pts;
}

/** Points for crossing a target's face `dy` from its centre (0 = outside the face). */
export function ringScore(dy: number, r: number): number {
  const k = Math.floor((Math.abs(dy) / r) * RINGS.length);
  return k < RINGS.length ? RINGS[k] : 0;
}

export interface StepEvents {
  /** The arrow came to rest: `points` scored (0 for a miss), stuck at (x, y). */
  landed: boolean;
  points: number;
  /** The ring it hit (10 to 2, 0 for a miss), before the streak's double points. */
  ring: number;
  x: number;
  y: number;
  /** The arrow struck the palisade or the roof. */
  blocked: boolean;
  /** The shot clock ran out: the arrow is lost. */
  timeout: boolean;
  /** Balloons popped this step (centres, points scored). */
  pops: { x: number; y: number; points: number }[];
  /** Streak length after this step (0: broken or none). */
  streak: number;
  /** A streak reward reached this step (1-based tier) and what it unlocked; 0 / null for none. */
  tier: number;
  unlocked: Reward | null;
  /** The next arrow is ready (the wind changed). */
  next: boolean;
  cleared: boolean;
  over: boolean;
}

/** Count one good shot (or balloon) into the streak; a milestone unlocks the next reward. */
function good(s: State, ev: StepEvents) {
  s.streak++;
  ev.streak = s.streak;
  const t = tierAt(s.streak);
  if (t <= s.tier) return;
  s.tier = t;
  ev.tier = t;
  ev.unlocked = REWARDS[t - 1];
  if (ev.unlocked === 'extra' && s.extra < MAX_EXTRA) {
    s.extra++;
    s.arrows++;
  }
}

/** A shot that didn't make a good ring: the streak and its rewards are gone. */
function breakStreak(s: State, ev: StepEvents) {
  s.streak = s.tier = 0;
  ev.streak = 0;
}

/** The most points still possible: every balloon popped and every arrow left in the bullseye. */
function reach(s: State): number {
  const bal = s.balloons.filter((b) => !b.popped).length;
  let n = s.streak;
  let extra = s.extra;
  let pts = bal * BALLOON_PTS * 2;
  for (let left = s.arrows - s.shot; left > 0; left--) {
    pts += RINGS[0] * (tierAt(n) >= 2 ? 2 : 1);
    n++;
    if (tierAt(n) >= 3 && extra < MAX_EXTRA) {
      extra++;
      left++;
    }
  }
  return pts;
}

/** After an arrow: wait, then the next arrow or the end (lost early once the goal is out of reach). */
function settle(s: State, ev: StepEvents) {
  s.shot++;
  const left = s.arrows - s.shot;
  if (!left) {
    s.phase = 'done';
    if (s.score >= s.goal) ev.cleared = true;
    else ev.over = true;
  } else if (s.score + reach(s) < s.goal) {
    s.phase = 'done';
    ev.over = true;
  } else {
    s.phase = 'show';
    s.wait = SHOW_S;
  }
}

/** An arrow lost without scoring (ground, palisade, roof, shot clock). */
function lost(s: State, ev: StepEvents, x: number, y: number, more: Partial<StepEvents> = {}) {
  s.hits.push(0);
  breakStreak(s, ev);
  Object.assign(ev, { landed: true, points: 0, x, y }, more);
  settle(s, ev);
}

/** Advance by `dt` seconds: the aim keys and shot clock, the targets, the arrow in flight. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    landed: false,
    points: 0,
    ring: 0,
    x: 0,
    y: 0,
    blocked: false,
    timeout: false,
    pops: [],
    streak: s.streak,
    tier: 0,
    unlocked: null,
    next: false,
    cleared: false,
    over: false,
  };
  s.time += dt;
  if (s.phase === 'aim') {
    s.angle = clamp(s.angle + s.turn * TURN_SPEED * dt, MIN_ANGLE, MAX_ANGLE);
    s.power = clamp(s.power + s.pull * PULL_SPEED * dt, 0, 1);
    if (s.clock) {
      s.left -= dt;
      if (s.left <= 0) {
        s.left = 0;
        lost(s, ev, BOW.x + 20, BOW.y - 40, { timeout: true });
      }
    }
    return ev;
  }
  if (s.phase === 'show') {
    s.wait -= dt;
    if (s.wait <= 0) {
      s.phase = 'aim';
      s.left = s.clock;
      ev.next = true;
    }
    return ev;
  }
  if (s.phase === 'done') return ev;

  const n = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy) * dt) / 3));
  const h = dt / n;
  const ti = current(s);
  const t = s.targets[ti];
  for (let i = 0; i < n; i++) {
    const px = s.ax;
    const py = s.ay;
    const was = s.time - dt + h * i;
    const now = was + h;
    s.vx += wind(s, now) * h;
    s.vy += s.grav * h;
    s.ax += s.vx * h;
    s.ay += s.vy * h;
    const a = Math.atan2(s.vy, s.vx);
    // Balloons on the way pop, and the arrow flies on.
    for (const b of s.balloons) {
      if (b.popped) continue;
      const by = balloonY(b, now);
      if (Math.hypot(s.ax - b.x, s.ay - by) > BALLOON_R + 2) continue;
      b.popped = true;
      const pts = BALLOON_PTS * mult(s);
      s.score += pts;
      ev.pops.push({ x: b.x, y: by, points: pts });
    }
    // The palisade stops any arrow that meets it below its top.
    const wl = s.wall;
    if (wl && px < wl.x + wl.w && s.ax >= wl.x && s.ay > wl.top) {
      const x = clamp(s.ax, wl.x, wl.x + wl.w);
      s.stuck.push({ t: -1, x, y: s.ay, a });
      lost(s, ev, x, s.ay, { blocked: true });
      return ev;
    }
    // The roof stops any arrow that flies up into it.
    const rf = s.roof;
    if (rf && s.ax >= rf.x0 && s.ax <= rf.x1 && s.ay < rf.y) {
      s.stuck.push({ t: -1, x: s.ax, y: rf.y, a });
      lost(s, ev, s.ax, rf.y, { blocked: true });
      return ev;
    }
    // Crossing the current target's face (front to back), wherever it has moved to.
    const tx0 = targetX(s, t, was);
    const tx1 = targetX(s, t, now);
    if (px < tx0 && s.ax >= tx1) {
      const f = (tx0 - px) / (s.ax - tx1 + (tx0 - px) || 1);
      const y = py + (s.ay - py) * f;
      const dy = y - targetY(s, t, now);
      const ring = ringScore(dy, t.r);
      if (ring) {
        const pts = ring * mult(s);
        s.stuck.push({ t: ti, x: 0, y: dy, a });
        s.score += pts;
        s.hits.push(pts);
        if (ring >= STREAK_MIN) good(s, ev);
        else breakStreak(s, ev);
        Object.assign(ev, { landed: true, points: pts, ring, x: tx1, y });
        settle(s, ev);
        return ev;
      }
    }
    const out = s.ax > W + 40 || s.ax < -40;
    if (s.ay >= GROUND || out) {
      if (!out) {
        s.ay = GROUND;
        s.stuck.push({ t: -1, x: s.ax, y: GROUND, a });
      }
      lost(s, ev, clamp(s.ax, 10, W - 10), Math.min(s.ay, GROUND));
      return ev;
    }
  }
  return ev;
}

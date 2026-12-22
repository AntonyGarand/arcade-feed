import type { Rng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { dealKind } from '../../core/variety';
import {
  BAR_GAP,
  BARREL,
  BIRD_H,
  birdX,
  buildTrack,
  type Coin,
  COIN_R,
  dealTwist,
  DIVE_S,
  DUCK_H,
  GRAVITY,
  JUMP,
  KINDS,
  type KindId,
  livesFor,
  LOW_BIRD,
  type Obstacle,
  PH,
  PW,
  speedAt,
  SPRING,
  SWIPE_DUCK_S,
  type TwistId,
} from './track';

/** Letting go of jump early cuts the climb to `CUT`. */
const CUT = 240;
/** Ducking in the air slams you down at this speed. */
const SLAM = 700;
/** A fresh hop lower than this is undone by a duck. */
const HOP_UNDO = 40;
const INVULNERABLE_S = 1.3;
/** Falling this far into a pit costs a heart. */
const PIT_DEPTH = 46;
/** Seconds a duck lasts once under a tunnel's roof (refreshed while under it). */
const TUNNEL_HOLD = 0.25;

/** Clean passes in a row that fire a combo event (tier 1 at 5…). */
export const COMBO_TIERS = [5, 10, 16, 24, 32] as const;
/** What a combo milestone unlocks: a coin magnet, a shield, an unstoppable dash, then more of them. */
export type Power = 'magnet' | 'shield' | 'dash' | 'dashShield' | 'all';
const TIER_POWERS: readonly Power[] = ['magnet', 'shield', 'dash', 'dashShield', 'all'];
export const MAGNET_S = 7;
export const DASH_S = 4;
/** Coins this close to the runner's middle fly in while the magnet runs. */
export const MAGNET_R = 26;

/** A jump pressed this long before landing still counts: it goes off as you touch down. */
export const BUFFER_S = 0.1;
/**
 * Close calls: a jump over a crate or a pit taken off this near its edge (seconds of running) pays up to
 * `CLOSE_POINTS`, so a perfect run can still be bettered. Early, safe jumps pay nothing.
 */
export const CLOSE_S = 0.13;
export const CLOSE_POINTS = 10;

export const COIN_POINTS = 10;
export const LIFE_BONUS = 100;

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The twist stacked on the kind (Expert and Master), and the hand-made sections spliced in. */
  twist: TwistId | null;
  sections: string[];
  /** Speed multiplier of this kind of run. */
  pace: number;
  length: number;
  obstacles: Obstacle[];
  coins: Coin[];
  /** Track x of the runner's centre. */
  x: number;
  /** Feet height above the ground (negative inside a pit), and vertical speed (up is positive). */
  y: number;
  vy: number;
  grounded: boolean;
  /** Jump button held (a release cuts the jump short). */
  holding: boolean;
  /** Feet height at the last take-off (a duck right after it cancels the hop). */
  jumpY: number;
  /** Track x of the last take-off, and seconds left of a jump pressed just before landing. */
  jumpX: number;
  buffer: number;
  /** ↓ held, or seconds left of a swiped duck. */
  duckKey: boolean;
  duckTime: number;
  /** Fell into a pit: no control until the respawn. */
  falling: boolean;
  /** Index of the pit being fallen into. */
  pit: number;
  lives: number;
  invulnerable: number;
  collected: number;
  score: number;
  time: number;
  /** Launched by a spring: letting go of jump doesn't cut this flight. */
  sprung: boolean;
  /** Clean passes in a row: obstacles cleared without a bump, and whole coin groups. */
  combo: number;
  best: number;
  /** Combo milestones reached by the current combo. */
  tier: number;
  /** Seconds of magnet and dash left, and shield charges. */
  magnet: number;
  dash: number;
  shield: number;
}

const speedOf = (s: State) => speedAt(s.d, s.x, s.pace);
/** Birds and barrels move along the track; everything else stays put. */
const moving = (o: Obstacle) => o.kind === 'bird' || o.kind === 'barrel';

/**
 * Deal a run: its kind (and twist from Expert up), then the track, all from the seed. Tests can force
 * both.
 */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, twistId?: TwistId | null): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const twist = twistId !== undefined ? twistId : dealTwist(d, rng, kind);
  return {
    d,
    kind,
    twist,
    ...buildTrack(d, rng, kind, twist),
    x: 0,
    y: 0,
    vy: 0,
    grounded: true,
    holding: false,
    jumpY: 0,
    jumpX: 0,
    buffer: 0,
    duckKey: false,
    duckTime: 0,
    falling: false,
    pit: -1,
    lives: livesFor(d),
    invulnerable: 0,
    collected: 0,
    score: 0,
    time: 0,
    sprung: false,
    combo: 0,
    best: 0,
    tier: 0,
    magnet: 0,
    dash: 0,
    shield: 0,
  };
}

/** Press jump (tap, Space, ↑): jumps if on the ground, or right after landing if that's a moment away. */
export function press(s: State) {
  s.holding = true;
  if (s.falling) return;
  if (!s.grounded) {
    s.buffer = BUFFER_S;
    return;
  }
  s.vy = JUMP;
  s.jumpY = s.y;
  s.jumpX = s.x;
  s.grounded = false;
  s.duckTime = 0;
  s.buffer = 0;
}

/** Let go of jump: a rising jump is cut short (not a spring's launch). */
export function release(s: State) {
  s.holding = false;
  if (!s.grounded && !s.sprung && s.vy > CUT) s.vy = CUT;
}

/**
 * Swipe down: duck for a moment (and drop at once if in the air). A swipe starts with a press, which
 * jumps: ducking while that hop is still low cancels it, so a swipe never lifts you into a bar.
 */
export function duck(s: State) {
  s.duckTime = SWIPE_DUCK_S;
  s.buffer = 0;
  if (!s.grounded && !s.falling && !s.sprung && s.vy > 0 && s.y - s.jumpY < HOP_UNDO) {
    s.y = s.jumpY;
    s.vy = 0;
    s.grounded = true;
  }
}

export const ducking = (s: State) => !s.falling && (s.duckKey || s.duckTime > 0);
export const heightOf = (s: State) => (ducking(s) ? DUCK_H : PH);
export const progress = (s: State) => Math.min(1, s.x / s.length);

/** The pit right under the whole feet span, if any. */
const pitUnder = (s: State, left: number, right: number) =>
  s.obstacles.findIndex((o) => o.kind === 'pit' && o.x <= left && o.x + o.w >= right);

/**
 * Top of the surface under the feet span, for feet at height `feet`: a block top you're above, the
 * ground (if any part of the feet is over it, or always while dashing), or -∞ over a pit. A block
 * you ran into is no floor.
 */
function supportAt(s: State, left: number, right: number, feet: number): number {
  let top = s.dash <= 0 && pitUnder(s, left, right) >= 0 ? -Infinity : 0;
  for (const o of s.obstacles)
    if (o.kind === 'block' && !o.smashed && o.x < right && o.x + o.w > left && o.h <= feet + 2) top = Math.max(top, o.h);
  return top;
}

/** Whether obstacle `o` overlaps the runner's box right now. */
function touches(s: State, o: Obstacle, left: number, right: number): boolean {
  if (o.smashed) return false;
  const top = s.y + heightOf(s);
  if (moving(o)) {
    const bx = birdX(o, s.x);
    const tall = o.kind === 'barrel' ? BARREL : BIRD_H;
    return bx - o.w / 2 < right - 2 && bx + o.w / 2 > left + 2 && o.h < top - 2 && o.h + tall > s.y + 2;
  }
  if (!(o.x < right - 2 && o.x + o.w > left + 2)) return false;
  if (o.kind === 'block') return s.y < o.h - 3;
  return (o.kind === 'bar' || o.kind === 'tunnel') && top > BAR_GAP;
}

/** Whether the runner is past obstacle `o`. */
const passed = (s: State, o: Obstacle) => (moving(o) ? birdX(o, s.x) + o.w / 2 < s.x - PW / 2 : o.x + o.w < s.x - PW / 2);

export interface StepEvents {
  coin: boolean;
  hurt: boolean;
  /** A shield took a bump instead of a heart. */
  shielded: boolean;
  landed: boolean;
  /** A spring launched you. */
  sprung: boolean;
  /** A diving bird dropped low this step. */
  dived: boolean;
  /** Points for a close call passed this step (0: none). */
  close: number;
  /** The combo grew this step (a clean pass or a whole coin group). */
  combo: boolean;
  /** A combo milestone reached this step (1-based), and what it unlocked; 0 for none. */
  tier: number;
  unlocked: Power | null;
  /** Crates and birds a dash smashed this step (track x, height). */
  smashed: { x: number; y: number }[];
  won: boolean;
  over: boolean;
}

/** Turn a combo power on. */
export function grant(s: State, p: Power) {
  if (p === 'magnet' || p === 'all') s.magnet = MAGNET_S;
  if (p === 'shield' || p === 'dashShield' || p === 'all') s.shield = Math.min(2, s.shield + 1);
  if (p === 'dash' || p === 'dashShield' || p === 'all') s.dash = DASH_S;
}

/** Points for how late the jump over crate or pit `o` was (0 if it wasn't jumped, or in good time). */
function closeCall(s: State, o: Obstacle, v: number): number {
  if ((o.kind !== 'block' && o.kind !== 'pit') || o.roof || o.chasm || s.sprung || s.dash > 0 || s.jumpX >= o.x) return 0;
  const gap = (o.x - s.jumpX - PW / 2) / v;
  return gap > CLOSE_S ? 0 : Math.round(CLOSE_POINTS * Math.min(1, 1.25 - (1.25 * Math.max(0, gap)) / CLOSE_S));
}

/** One more clean pass: count it, and fire a milestone's power. */
function addCombo(s: State, ev: StepEvents) {
  s.combo++;
  s.best = Math.max(s.best, s.combo);
  ev.combo = true;
  if (s.tier < COMBO_TIERS.length && s.combo >= COMBO_TIERS[s.tier]) {
    const p = TIER_POWERS[s.tier];
    s.tier++;
    grant(s, p);
    ev.tier = s.tier;
    ev.unlocked = p;
  }
}

/** A bump: a shield charge takes it, else a heart and the combo. True when the run is over. */
function bump(s: State, ev: StepEvents): boolean {
  s.invulnerable = INVULNERABLE_S;
  if (s.shield > 0) {
    s.shield--;
    ev.shielded = true;
    return false;
  }
  s.lives--;
  s.combo = s.tier = 0;
  ev.hurt = true;
  if (s.lives > 0) return false;
  ev.over = true;
  return true;
}

/** Advance the game by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    coin: false,
    hurt: false,
    shielded: false,
    landed: false,
    sprung: false,
    dived: false,
    close: 0,
    combo: false,
    tier: 0,
    unlocked: null,
    smashed: [],
    won: false,
    over: false,
  };
  if (s.x >= s.length || s.lives <= 0) return ev;
  s.time += dt;
  s.invulnerable = Math.max(0, s.invulnerable - dt);
  s.duckTime = Math.max(0, s.duckTime - dt);
  s.magnet = Math.max(0, s.magnet - dt);
  s.buffer = Math.max(0, s.buffer - dt);
  const v = speedOf(s);
  const before = s.y;
  s.x += v * dt;
  const left = s.x - PW / 2;
  const right = s.x + PW / 2;
  // A dash never runs out over a hole: it carries you to the far side.
  if (s.dash > 0) {
    const overPit = s.obstacles.some((o) => o.kind === 'pit' && o.x < right && o.x + o.w > left);
    s.dash = Math.max(overPit ? 0.05 : 0, s.dash - dt);
  }

  if (s.falling) {
    s.vy -= GRAVITY * dt;
    s.y += s.vy * dt;
    // Stay inside the pit: the far wall stops you.
    const pit = s.obstacles[s.pit];
    s.x = Math.min(s.x, pit.x + pit.w - PW / 2);
    return s.y < -PIT_DEPTH ? respawn(s, ev) : ev;
  }

  // Under a tunnel's roof, a duck holds.
  if (ducking(s) && s.obstacles.some((o) => o.kind === 'tunnel' && o.x < right && o.x + o.w > left))
    s.duckTime = Math.max(s.duckTime, TUNNEL_HOLD);

  // Ducking in the air slams you down.
  if (!s.grounded && ducking(s) && s.vy > -SLAM) s.vy = -SLAM;
  s.vy -= GRAVITY * dt;
  s.y += s.vy * dt;
  const floor = supportAt(s, left, right, before);
  if (s.y <= floor) {
    if (!s.grounded) ev.landed = true;
    s.y = floor;
    s.vy = 0;
    s.grounded = true;
    s.sprung = false;
  } else {
    s.grounded = false;
    if (s.y < 0) {
      // Over a pit, below the rim: falling in.
      s.falling = true;
      s.pit = pitUnder(s, left, right);
      s.obstacles[s.pit].done = true;
      return ev;
    }
  }

  // A jump pressed just before landing goes off now (a tap already let go is a short hop).
  if (s.grounded && s.buffer > 0 && !ducking(s)) {
    const held = s.holding;
    press(s);
    if (!held) release(s);
  }

  // A spring under you on the ground launches you high.
  if (s.grounded && s.y === 0)
    for (const o of s.obstacles)
      if (o.kind === 'spring' && s.x >= o.x + o.w / 2 && left < o.x + o.w) {
        s.vy = SPRING;
        s.grounded = false;
        s.sprung = true;
        s.duckTime = 0;
        ev.sprung = true;
      }

  // Divers drop from high to low as they close in.
  for (const o of s.obstacles)
    if (o.dive && !o.dived && birdX(o, s.x) - s.x < v * (1 - (o.k ?? 0)) * DIVE_S) {
      o.dived = true;
      o.h = LOW_BIRD;
      ev.dived = true;
    }

  // Bumps: the side of a block, a bar or a tunnel at head height, a bird. A dash smashes through.
  for (const o of s.obstacles) {
    if (!touches(s, o, left, right)) continue;
    if (s.dash > 0) {
      if (o.kind === 'block' || moving(o)) {
        o.smashed = true;
        ev.smashed.push(moving(o) ? { x: birdX(o, s.x), y: o.h + BIRD_H / 2 } : { x: o.x + o.w / 2, y: o.h / 2 });
      }
      continue;
    }
    if (s.invulnerable) continue;
    o.done = true;
    if (bump(s, ev)) return ev;
    break;
  }

  // Obstacles left behind cleanly grow the combo.
  for (const o of s.obstacles) {
    if (o.done || o.kind === 'spring' || !passed(s, o)) continue;
    o.done = true;
    const close = closeCall(s, o, v);
    s.score += close;
    ev.close += close;
    addCombo(s, ev);
  }

  const mid = s.y + heightOf(s) / 2;
  for (const c of s.coins) {
    if (c.taken) continue;
    const near = s.magnet > 0 && Math.hypot(c.x - s.x, c.y - mid) < MAGNET_R;
    if (!near && (c.x < left - COIN_R || c.x > right + COIN_R || c.y + COIN_R <= s.y || c.y - COIN_R >= s.y + heightOf(s))) continue;
    c.taken = true;
    s.collected++;
    s.score += COIN_POINTS;
    ev.coin = true;
    // A whole group taken: one more for the combo.
    if (s.coins.every((o) => o.g !== c.g || o.taken)) addCombo(s, ev);
  }

  if (s.x >= s.length) {
    s.score += s.lives * LIFE_BONUS;
    ev.won = true;
  }
  return ev;
}

/** A heart (or a shield) for the pit; back on the ground just past it, safe for a moment. */
function respawn(s: State, ev: StepEvents): StepEvents {
  if (bump(s, ev)) return ev;
  const pit = s.obstacles[s.pit];
  s.x = pit.x + pit.w + PW;
  s.y = 0;
  s.vy = 0;
  s.falling = false;
  s.grounded = true;
  s.sprung = false;
  return ev;
}

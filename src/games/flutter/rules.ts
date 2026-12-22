import type { Rng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { dealKind } from '../../core/variety';
import {
  BIRD_R,
  type Bird,
  breath,
  buildCourse,
  COIN_R,
  COL_W,
  type Column,
  type Draft,
  dealTwist,
  FLAP,
  FLYER_R,
  FX,
  GRAVITY,
  GROUND,
  KINDS,
  type KindId,
  livesFor,
  MID,
  openings,
  PICKUP_R,
  type Pickup,
  RUSH_K,
  type Span,
  TRAIL,
  type TwistId,
} from './course';

const INVULNERABLE_S = 1.6;

export const GATE_POINTS = 10;
export const PICKUP_POINTS = 25;
export const COIN_POINTS = PICKUP_POINTS / TRAIL;
export const LIFE_BONUS = 50;

/** Combo counts (clean gates, perfect centres, pickups, in a row without a crash) that unlock a power. */
export const COMBO_TIERS = [6, 12, 20, 30] as const;
/** What each milestone unlocks: a shield bubble, a pickup magnet, slow motion, then all three. */
export type Power = 'shield' | 'magnet' | 'slow' | 'super';
const TIER_POWERS: readonly Power[] = ['shield', 'magnet', 'slow', 'super'];
export const MAGNET_S = 6;
export const SLOW_S = 5;
/** Pickups this close start flying to the flyer while the magnet runs. */
export const MAGNET_R = 42;
/** Scroll speed factor while slow motion runs. */
const SLOW_K = 0.6;
/** A pass this close to the gap's centre (fraction of the gap) is perfect and counts double. */
const PERFECT = 0.16;

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The twist stacked on the kind (Expert and Master), and the hand-made sequences spliced in. */
  twist: TwistId | null;
  chunks: string[];
  gap: number;
  speed: number;
  cols: Column[];
  pickups: Pickup[];
  drafts: Draft[];
  birds: Bird[];
  /** Rushes of tailwind: the scroll speeds up through them. */
  rushes: Span[];
  /** Rock walls between the columns (cave). */
  cave: boolean;
  /** Track distance scrolled so far. */
  dist: number;
  y: number;
  vy: number;
  /** Held in place until the first flap. */
  started: boolean;
  time: number;
  /** Seconds flown since the first flap. */
  flight: number;
  passed: number;
  goal: number;
  lives: number;
  invulnerable: number;
  /** Stars and full coin trails picked (a trail counts once all its coins are in). */
  got: number;
  coins: number;
  score: number;
  /** Gates passed right through the middle. */
  perfects: number;
  /** Clean flight in a row: gates (perfect ones count 2) and pickups since the last crash. */
  combo: number;
  best: number;
  /** Combo milestones reached (index into `COMBO_TIERS`). */
  tier: number;
  shield: boolean;
  magnet: number;
  slow: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Deal a level: its kind (and twist from Expert up), then the course, all from the seed. Tests can force both. */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, twistId?: TwistId | null): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const twist = twistId !== undefined ? twistId : dealTwist(d, rng, kind);
  const course = buildCourse(d, rng, kind, twist);
  return {
    d,
    kind,
    twist,
    ...course,
    cave: kind === 'cave',
    dist: 0,
    y: MID,
    vy: 0,
    started: false,
    time: 0,
    flight: 0,
    passed: 0,
    goal: course.cols.length,
    lives: livesFor(d),
    invulnerable: 0,
    got: 0,
    coins: 0,
    score: 0,
    perfects: 0,
    combo: 0,
    best: 0,
    tier: 0,
    shield: false,
    magnet: 0,
    slow: 0,
  };
}

/** Flap (tap, Space, ↑): starts the run on the first one. */
export function flap(s: State) {
  s.started = true;
  s.vy = -FLAP;
}

/** Turn a power on (a combo milestone). */
export function grant(s: State, p: Power) {
  if (p === 'shield' || p === 'super') s.shield = true;
  if (p === 'magnet' || p === 'super') s.magnet = MAGNET_S;
  if (p === 'slow' || p === 'super') s.slow = SLOW_S;
}

/** Does the flyer at height `y` touch column `c` (its solid parts)? */
function hitsColumn(s: State, c: Column, y: number): boolean {
  const left = c.x - s.dist;
  const nx = clamp(FX, left, left + COL_W);
  if (Math.abs(nx - FX) >= FLYER_R) return false;
  const r = Math.sqrt(FLYER_R * FLYER_R - (nx - FX) ** 2) - 1;
  return !openings(c).some(([m, h]) => y - r >= m - h / 2 && y + r <= m + h / 2);
}

/** How far off the middle of the nearest opening height `y` is, as a share of its height. */
const offCentre = (c: Column, y: number) => Math.min(...openings(c).map(([m, h]) => Math.abs(y - m) / h));

/** Extra room the cave walls leave above and below the gaps between two columns. */
const caveSlack = (c: Column) => 24 + c.gap * 0.15;

/**
 * The cave's ceiling and floor at track x (between two columns: a straight slope from one gap to the
 * next, with some slack), or null where there's no wall (before the first column, past the last, and
 * inside a column, which has its own lips).
 */
export function caveAt(s: State, x: number): [top: number, bottom: number] | null {
  if (!s.cave) return null;
  for (let i = 1; i < s.cols.length; i++) {
    const a = s.cols[i - 1];
    const b = s.cols[i];
    const x0 = a.x + COL_W;
    if (x < x0) return null;
    if (x > b.x) continue;
    const f = (x - x0) / (b.x - x0);
    const sa = caveSlack(a);
    const sb = caveSlack(b);
    const top = a.gy - a.gap / 2 - sa + (b.gy - b.gap / 2 - sb - (a.gy - a.gap / 2 - sa)) * f;
    const bottom = a.gy + a.gap / 2 + sa + (b.gy + b.gap / 2 + sb - (a.gy + a.gap / 2 + sa)) * f;
    return [top, bottom];
  }
  return null;
}

function hitsCave(s: State): boolean {
  if (!s.cave) return false;
  for (const dx of [-FLYER_R * 0.7, 0, FLYER_R * 0.7]) {
    const w = caveAt(s, s.dist + FX + dx);
    if (!w) continue;
    const r = Math.sqrt(FLYER_R * FLYER_R - dx * dx) - 1;
    if (s.y - r < w[0] || s.y + r > w[1]) return true;
  }
  return false;
}

/** The column the flyer is in or about to meet (for respawns and the autopilot). */
export const nextColumn = (s: State): Column | undefined => s.cols.find((c) => c.x - s.dist + COL_W > FX - FLYER_R);

export interface StepEvents {
  passed: boolean;
  /** The gate just passed was right through the middle. */
  perfect: boolean;
  /** A star or a whole coin trail picked up this step. */
  picked: boolean;
  /** Coins picked up this step. */
  coins: number;
  hurt: boolean;
  /** A bird was hit this step (it scatters). */
  bird: { x: number; y: number } | null;
  /** The shield took a hit this step instead of a heart. */
  shielded: boolean;
  /** Combo milestone reached this step (1-based) and what it unlocked; 0 for none. */
  tier: number;
  unlocked: Power | null;
  /** The combo was broken by a crash this step, after this many. */
  broke: number;
  won: boolean;
  over: boolean;
}

/** Count `n` towards the combo; unlock a power at each milestone. */
function addCombo(s: State, n: number, ev: StepEvents) {
  s.combo += n;
  s.best = Math.max(s.best, s.combo);
  while (s.tier < COMBO_TIERS.length && s.combo >= COMBO_TIERS[s.tier]) {
    const p = TIER_POWERS[s.tier++];
    grant(s, p);
    ev.tier = s.tier;
    ev.unlocked = p;
  }
}

/** Advance the game by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    passed: false,
    perfect: false,
    picked: false,
    coins: 0,
    hurt: false,
    bird: null,
    shielded: false,
    tier: 0,
    unlocked: null,
    broke: 0,
    won: false,
    over: false,
  };
  if (s.passed >= s.goal || s.lives <= 0) return ev;
  s.time += dt;
  if (!s.started) {
    // Hover gently until the first flap.
    s.y = MID + Math.sin(s.time * 4) * 6;
    return ev;
  }
  s.flight += dt;
  s.invulnerable = Math.max(0, s.invulnerable - dt);
  s.magnet = Math.max(0, s.magnet - dt);
  s.slow = Math.max(0, s.slow - dt);
  const rush = s.rushes.some((r) => s.dist + FX >= r.x0 && s.dist + FX <= r.x1);
  s.dist += s.speed * (s.slow > 0 ? SLOW_K : 1) * (rush ? RUSH_K : 1) * dt;
  let g = GRAVITY;
  const at = s.dist + FX;
  for (const w of s.drafts) if (at >= w.x0 && at <= w.x1) g += w.force;
  // The mean of the speeds before and after: a flap climbs the same at any frame rate.
  const vy = s.vy;
  s.vy = clamp(s.vy + g * dt, -FLAP * 1.2, 420);
  s.y += ((vy + s.vy) / 2) * dt;
  if (s.y < FLYER_R) {
    s.y = FLYER_R;
    s.vy = Math.max(0, s.vy);
  }

  // Sliding gates glide up and down; their stars ride along.
  for (const c of s.cols) {
    if (c.amp) c.gy = c.gy0 + c.amp * Math.sin(s.flight * 1.5 + c.phase);
    if (c.pulse) c.h = breath(c, s.flight);
  }
  for (const b of s.birds) if (!b.gone) b.y = b.y0 + b.amp * Math.sin(s.flight * 2.6 + b.phase);

  for (const p of s.pickups) {
    if (p.taken) continue;
    if (p.col >= 0) p.y = s.cols[p.col].gy + p.off;
    let sx = p.x - s.dist;
    if (s.magnet > 0 && (p.pulled || (sx > FX - 20 && Math.hypot(sx - FX, p.y - s.y) < MAGNET_R))) {
      // The magnet reels it in.
      p.pulled = true;
      p.col = -1;
      const d = Math.hypot(sx - FX, p.y - s.y) || 1;
      const k = Math.min(1, (360 * dt) / d);
      p.x += (FX - sx) * k;
      p.y += (s.y - p.y) * k;
      sx = p.x - s.dist;
    }
    if (Math.hypot(sx - FX, p.y - s.y) < (p.coin ? COIN_R : PICKUP_R) + FLYER_R) {
      p.taken = true;
      if (p.coin) {
        s.coins++;
        s.score += COIN_POINTS;
        ev.coins++;
        // A whole trail counts like a star, and twice towards the combo.
        if (s.coins % TRAIL === 0) {
          s.got++;
          ev.picked = true;
          addCombo(s, 2, ev);
        }
      } else {
        s.got++;
        s.score += PICKUP_POINTS;
        ev.picked = true;
        addCombo(s, 1, ev);
      }
    }
  }

  // How far from the centre the flyer flies through each gap it's in.
  for (const c of s.cols) {
    const left = c.x - s.dist;
    if (left < FX + FLYER_R && left + COL_W > FX - FLYER_R) c.dev = Math.max(c.dev, offCentre(c, s.y));
  }

  let hit = s.y + FLYER_R >= GROUND;
  if (!s.invulnerable) {
    hit ||= s.cols.some((c) => hitsColumn(s, c, s.y)) || hitsCave(s);
    const bird = s.birds.find((b) => !b.gone && Math.hypot(b.x - s.dist - FX, b.y - s.y) < BIRD_R + FLYER_R - 2) ?? null;
    if (bird) {
      bird.gone = true;
      ev.bird = { x: bird.x - s.dist, y: bird.y };
      hit = true;
    }
  }
  if (hit && !s.invulnerable && s.shield) {
    // The shield pops instead of a heart; the combo lives on.
    s.shield = false;
    ev.shielded = true;
    s.invulnerable = INVULNERABLE_S * 0.6;
    if (s.y + FLYER_R >= GROUND) s.vy = -FLAP;
  } else if (hit && !s.invulnerable) {
    s.lives--;
    ev.hurt = true;
    if (s.combo >= 2) ev.broke = s.combo;
    s.combo = s.tier = 0;
    if (s.lives <= 0) {
      ev.over = true;
      return ev;
    }
    // Back into the nearest gap, safe for a moment.
    s.invulnerable = INVULNERABLE_S;
    const c = nextColumn(s);
    s.y = c ? openings(c)[0][0] : s.y;
    s.vy = -FLAP * 0.5;
  } else if (hit && s.y + FLYER_R >= GROUND) {
    // Blinking: the ground bounces you back up.
    s.y = GROUND - FLYER_R;
    s.vy = -FLAP;
  }

  const passed = s.cols.filter((c) => c.x - s.dist + COL_W < FX - FLYER_R).length;
  if (passed > s.passed) {
    for (let i = s.passed; i < passed; i++) {
      const perfect = s.cols[i].dev <= PERFECT;
      ev.perfect ||= perfect;
      if (perfect && !ev.hurt) s.perfects++;
      if (!ev.hurt) addCombo(s, perfect ? 2 : 1, ev);
    }
    s.score += (passed - s.passed) * GATE_POINTS;
    s.passed = passed;
    ev.passed = true;
    if (passed >= s.goal) {
      s.score += s.lives * LIFE_BONUS;
      ev.won = true;
    }
  }
  return ev;
}

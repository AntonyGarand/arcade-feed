import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import type { Kind } from '../../core/variety';
import { type ChunkGate, chunksAt, parseChunk } from './pack';

/** Playfield in world units (the canvas scales it to the card). */
export const W = 300;
export const H = 400;
/** Top of the ground strip: touching it is a hit. */
export const GROUND = H - 26;
/** The flyer stays at this x; the columns scroll past it. */
export const FX = 84;
export const FLYER_R = 10;
export const COL_W = 46;
export const PICKUP_R = 8;
export const COIN_R = 5;
export const BIRD_R = 9;
export const GRAVITY = 900;
/** Upward speed a flap sets. */
export const FLAP = 270;
/** Slowest sustained climb we count on (a flap every ~0.2 s), for fair gap placement. */
const CLIMB = 160;
/** Columns keep this far from the ceiling and the ground. */
const EDGE = 34;
/** Where the flyer hovers before the first flap. */
export const MID = (EDGE + GROUND) / 2;
/** The first column starts this far right of the flyer (a calm start). */
const LEAD = 270;
/** Coins in one trail; a whole trail is worth one star. */
export const TRAIL = 5;
/** Scroll speed factor in a rush of tailwind. */
export const RUSH_K = 1.35;
/** How fast a breathing gate opens and closes (radians per second), and its opening range (share of its gap). */
const PULSE_W = 2.6;
const PULSE_LO = 0.75;
const PULSE_HI = 1.05;

/** Gates to pass. */
export const gatesFor = (d: Difficulty) => byLevel(d, [12, 18, 24, 30, 36]);
/** Opening height of each gap. */
export const gapFor = (d: Difficulty) => byLevel(d, [150, 128, 110, 100, 94]);
/** Scroll speed, world units per second. */
export const speedFor = (d: Difficulty) => byLevel(d, [105, 122, 142, 150, 160]);
/** Most a gap's centre moves from one column to the next. */
export const swingFor = (d: Difficulty) => byLevel(d, [50, 90, 125, 150, 170]);
/** Distance from one column to the next. */
export const spacingFor = (d: Difficulty) => byLevel(d, [210, 194, 180, 174, 168]);
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 2, 1, 1]);
/** Bonus stars (or coin trails) on offer (one in every third gap or so). */
export const pickupsFor = (d: Difficulty) => Math.floor(gatesFor(d) / 3);
/** Hand-made sequences spliced into the course. */
const chunksFor = (d: Difficulty) => byLevel(d, [1, 1, 2, 2, 3]);

/** The kinds of flight a level can deal. */
export const KINDS = [
  { id: 'meadow', weight: 2 },
  { id: 'trails' },
  { id: 'cave' },
  { id: 'sliding', min: 2 },
  { id: 'windy', min: 2 },
  { id: 'forks', min: 2 },
  { id: 'flock', min: 3 },
  { id: 'pulse', min: 3 },
  { id: 'rush', min: 3 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master; never the kind's own trick. */
export const TWISTS = ['gusts', 'birds', 'slide', 'pulse', 'rush', 'forks', 'narrow'] as const;
export type TwistId = (typeof TWISTS)[number];
const SAME: Partial<Record<TwistId, KindId>> = {
  gusts: 'windy',
  birds: 'flock',
  slide: 'sliding',
  pulse: 'pulse',
  rush: 'rush',
  forks: 'forks',
};
/** Twists that fit in a cave (no birds, forks or breathing gates between rock walls). */
const CAVE_OK: ReadonlySet<TwistId> = new Set(['gusts', 'slide', 'rush', 'narrow']);

/** The twist for a level: none below Expert. */
export function dealTwist(d: Difficulty, rng: Rng, kind: KindId): TwistId | null {
  if (d < 4) return null;
  return rng.pick(TWISTS.filter((t) => SAME[t] !== kind && (kind !== 'cave' || CAVE_OK.has(t)) && !(kind === 'trails' && t === 'slide')));
}

export interface Column {
  /** Left edge, in track units (screen x = x - dist). */
  x: number;
  /** Centre of the opening right now. */
  gy: number;
  /** Centre it swings around (sliding gates), and how far / at what phase. */
  gy0: number;
  amp: number;
  phase: number;
  /** Opening height of this gap, and right now (a breathing gate opens and closes). */
  gap: number;
  h: number;
  pulse: boolean;
  /** A forked gate has two openings this far apart (centre to centre), around `gy`; 0 for one. */
  fork: number;
  /** Furthest the flyer strayed from the centre while inside (for a perfect pass). */
  dev: number;
}

/** A star (one in a gap) or a coin (in a trail between gaps). */
export interface Pickup {
  /** Centre, in track units. */
  x: number;
  y: number;
  coin: boolean;
  /** Column it rides with (sliding gates), or -1, at `off` from its centre. */
  col: number;
  off: number;
  taken: boolean;
  /** Pulled in by the magnet. */
  pulled: boolean;
}

/** An updraft (force < 0) or a downdraft between two columns. */
export interface Draft {
  x0: number;
  x1: number;
  force: number;
}

/** A bird hovering between columns, bobbing up and down. */
export interface Bird {
  x: number;
  y0: number;
  y: number;
  amp: number;
  phase: number;
  /** Struck and scattered. */
  gone: boolean;
}

/** A stretch of track (a rush of tailwind). */
export interface Span {
  x0: number;
  x1: number;
}

/** The openings of a column right now: centre and height of each. */
export function openings(c: Column): [centre: number, height: number][] {
  return c.fork
    ? [
        [c.gy - c.fork / 2, c.h],
        [c.gy + c.fork / 2, c.h],
      ]
    : [[c.gy, c.h]];
}

/** A breathing gate's opening at time `t` of the flight. */
export const breath = (c: Column, t: number) =>
  c.pulse ? c.gap * (PULSE_LO + (PULSE_HI - PULSE_LO) * (0.5 + 0.5 * Math.sin(t * PULSE_W + c.phase))) : c.gap;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The trick each kind is about, kept when a gate is dealt two. */
const OWN: Partial<Record<KindId, 'slide' | 'pulse' | 'fork'>> = { sliding: 'slide', pulse: 'pulse', forks: 'fork' };

const blank = (): ChunkGate => ({
  move: 0,
  star: false,
  slide: false,
  pulse: false,
  fork: false,
  narrow: false,
  bird: false,
  draft: 0,
  rush: false,
});

/** Plan each gate: hand-made chunks spliced in, then the kind's and the twist's pieces on top. */
function plan(d: Difficulty, rng: Rng, kind: KindId, twist: TwistId | null) {
  const goal = gatesFor(d);
  const gates = Array.from({ length: goal }, blank);
  const hand = new Array<boolean>(goal).fill(false);
  const chunks: string[] = [];
  for (const c of rng.shuffle(chunksAt(d).slice()).slice(0, chunksFor(d))) {
    const seq = parseChunk(c);
    for (let tries = 0; tries < 20; tries++) {
      const at = rng.int(2, goal - seq.length);
      // Leave a free gate between two chunks.
      if (hand.slice(at - 1, at + seq.length + 1).some(Boolean)) continue;
      seq.forEach((g, k) => {
        gates[at + k] = g;
        hand[at + k] = true;
      });
      chunks.push(c.id);
      break;
    }
  }
  const odds = (k: KindId, t: TwistId, p: number, q: number) => (kind === k ? p : twist === t ? q : 0);
  for (let i = 1; i < goal; i++) {
    const g = gates[i];
    g.slide ||= kind === 'sliding' || rng.chance(odds('sliding', 'slide', 0, 0.4));
    g.pulse ||= rng.chance(odds('pulse', 'pulse', 0.7, 0.35));
    g.fork ||= rng.chance(odds('forks', 'forks', 0.45, 0.25));
    g.rush ||= rng.chance(odds('rush', 'rush', 0.5, 0.3));
    if (!g.draft && rng.chance(odds('windy', 'gusts', 0.65, 0.4))) g.draft = 2;
    g.bird ||= i >= 2 && twist === 'birds' && rng.chance(0.25);
    if (kind === 'cave') g.fork = g.pulse = g.bird = false;
    // One trick per gate (the kind's own first): a gate never both slides and breathes, say.
    const tricks = (['slide', 'pulse', 'fork'] as const).filter((t) => g[t]);
    const keep = tricks.find((t) => OWN[kind] === t) ?? tricks[0];
    for (const t of tricks) g[t] = t === keep;
    // A sliding gate never sits in a rush either.
    if (g.slide && g.rush) {
      if (kind === 'sliding') g.rush = false;
      else g.slide = false;
    }
    // Coin trails are laid out once: their gates stay put.
    if (kind === 'trails') g.slide = false;
    // Never two forks in a row: the gate after one is a breather.
    if (gates[i - 1].fork) g.fork = false;
  }
  if (kind === 'flock')
    for (const i of rng.shuffle(gates.slice(2).map((_, k) => k + 2)).slice(0, Math.floor(goal / 4))) gates[i].bird = true;
  return { gates, hand, chunks };
}

/**
 * Lay out the course: every column's gap (each reachable from the last at the level's speed), pickups,
 * drafts, birds and rushes, all from the seed.
 */
export function buildCourse(d: Difficulty, rng: Rng, kind: KindId, twist: TwistId | null) {
  const { gates, hand, chunks } = plan(d, rng, kind, twist);
  const goal = gates.length;
  const gap0 = gapFor(d) * (twist === 'narrow' ? 0.92 : 1);
  const speed = speedFor(d);
  const spacing = spacingFor(d);
  const cave = kind === 'cave';
  const cols: Column[] = [];
  let gy = MID + rng.int(-20, 20);
  /** Swing allowed for the next gate: a breather after a fork or a big move. */
  let calm = 1;
  for (let i = 0; i < goal; i++) {
    const p = gates[i];
    // Time between leaving one column and entering the next: what bounds a fair change of height.
    const free = (spacing - COL_W - 2 * FLYER_R) / (speed * (p.rush ? RUSH_K : 1));
    // The cave narrows from roomy to tight; other kinds keep one gap height.
    const g = cave ? Math.round(gap0 * (1.2 - (0.3 * i) / Math.max(1, goal - 1))) : Math.round(gap0 * (p.narrow ? 0.88 : 1));
    const open = p.fork ? Math.round(g * 0.85) : g;
    const fork = p.fork ? Math.round(open + Math.max(40, g * 0.45)) : 0;
    const swing = swingFor(d) * (cave ? 0.5 : p.slide ? 0.6 : 1) * calm;
    const up = Math.min(swing, CLIMB * free + g * 0.15);
    // A drop counts on most of a free fall, not all of it: nobody falls frame-perfectly.
    const down = Math.min(swing, 0.42 * GRAVITY * free * free + g * 0.15);
    const amp = p.slide && i ? Math.round(open * (0.2 + rng.next() * 0.08)) : 0;
    const half = (fork + open * (p.pulse ? PULSE_HI : 1)) / 2;
    const lo = EDGE + half + amp;
    const hi = GROUND - EDGE - half - amp;
    let go = 0;
    if (i) {
      // Hand-made gates move as drawn; others swing up or down by a seeded amount, bouncing off the limits.
      go = hand[i] ? (p.move < 0 ? p.move * up : p.move * down) : rng.chance(0.5) ? -rng.next() * up : rng.next() * down;
      const next = gy + go;
      gy = next < lo || next > hi ? clamp(gy + clamp(-go * 0.6, -up, down), lo, hi) : next;
    }
    gy = clamp(gy, lo, hi);
    calm = p.fork ? 0.25 : Math.abs(go) > 0.75 * swingFor(d) ? 0.6 : 1;
    const phase = rng.next() * Math.PI * 2;
    cols.push({
      x: FX + LEAD + i * spacing,
      gy: gy + amp * Math.sin(phase),
      gy0: gy,
      amp,
      phase,
      gap: open,
      h: open,
      pulse: p.pulse,
      fork,
      dev: 0,
    });
  }
  for (const c of cols) c.h = breath(c, 0);

  // Stars (or coin trails leading into the gap): the hand-made `*` gates first, then a seeded choice, never the first.
  const marked = cols.map((_, i) => i).filter((i) => i > 0 && gates[i].star);
  const rest = rng.shuffle(cols.slice(1).map((_, i) => i + 1)).filter((i) => !gates[i].star);
  const pickups: Pickup[] = [];
  for (const i of [...marked, ...rest].slice(0, pickupsFor(d))) {
    const c = cols[i];
    const side = rng.chance(0.5) ? -1 : 1;
    if (kind === 'trails') {
      // An arc of coins from the previous gap to this one (its nearer opening if it forks), bowed off the straight path.
      const p = cols[i - 1];
      const x0 = p.x + COL_W + FLYER_R;
      const x1 = c.x + COL_W / 2;
      const to = c.gy0 + (c.fork / 2) * (c.gy0 > p.gy0 ? -1 : 1);
      const bow = side * Math.min(p.gap, c.gap) * (c.fork ? 0.15 : 0.28 + rng.next() * 0.08);
      for (let k = 0; k < TRAIL; k++) {
        const f = (k + 0.5) / TRAIL;
        const y = p.gy0 + (to - p.gy0) * f + bow * Math.sin(Math.PI * f) * (k === TRAIL - 1 ? 1.6 : 1);
        pickups.push({ x: x0 + (x1 - x0) * f, y: clamp(y, EDGE, GROUND - EDGE), coin: true, col: -1, off: 0, taken: false, pulled: false });
      }
    } else {
      // Off-centre, to tempt a risk; in a fork, in the opening further from the last gate.
      const far = c.gy0 > cols[i - 1].gy0 ? 1 : -1;
      const off = c.fork ? (far * c.fork) / 2 : side * c.gap * (c.pulse ? 0.2 : 0.24 + rng.next() * 0.1);
      pickups.push({ x: c.x + COL_W / 2, y: c.gy + off, coin: false, col: i, off, taken: false, pulled: false });
    }
  }

  // Drafts lift before a higher gap and push down before a lower one; rushes of tailwind speed you up.
  const drafts: Draft[] = [];
  const rushes: Span[] = [];
  const birds: Bird[] = [];
  for (let i = 1; i < goal; i++) {
    const a = cols[i - 1];
    const b = cols[i];
    const p = gates[i];
    if (p.rush) rushes.push({ x0: a.x + COL_W, x1: b.x + COL_W });
    if (p.draft) {
      const rise = b.gy0 - a.gy0;
      const upward = p.draft === 2 ? (Math.abs(rise) < 15 ? rng.chance(0.5) : rise < 0) : p.draft < 0;
      drafts.push({ x0: a.x + COL_W, x1: b.x, force: upward ? -(280 + rng.int(0, 100)) : 200 + rng.int(0, 100) });
    }
    if (p.bird) {
      // Just off the line from one gap to the next, bobbing into it.
      const g = Math.min(a.gap, b.gap);
      // Far enough off the line that a steady flight between the two gaps clears its bob.
      const amp = Math.round(g * 0.18);
      const above = Math.min(a.gy0, b.gy0) - g * 0.45 - Math.max(a.fork, b.fork) / 2;
      const below = Math.max(a.gy0, b.gy0) + g * 0.45 + Math.max(a.fork, b.fork) / 2;
      const room = EDGE + amp + BIRD_R;
      const y0 = above - room > GROUND - room - below ? above : below;
      if (y0 < room || y0 > GROUND - room) continue;
      const phase = rng.next() * Math.PI * 2;
      birds.push({ x: (a.x + COL_W + b.x) / 2, y0, y: y0 + amp * Math.sin(phase), amp, phase, gone: false });
    }
  }
  return { cols, pickups, drafts, birds, rushes, chunks, gap: gap0, speed };
}

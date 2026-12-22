/** Building a field: rock pieces, the ring and hand-made layouts, storm rocks, and the wrap-around geometry. */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';

import { cells, type Flow, type Layout, PACK } from './pack';

/** Playfield in world units; everything wraps around its edges. */
export const W = 300;
export const H = 400;
export const SHIP_R = 8;
/** Rock radius and points by size (1 small, 2 medium, 3 big, 4 the mother rock). */
export const ROCK_R = [0, 9, 17, 30, 46] as const;
export const POINTS = [0, 100, 50, 20, 40] as const;
/** Iron rocks take two hits per piece and score half as much again. */
export const IRON_PAY = 1.5;
/** Hits a mother rock takes before it splits into three big ones. */
export const MOTHER_HP = 6;
/** Seeker rocks: how hard they steer at the ship (units/s²). */
export const SEEK = 34;
export interface Rock {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 4 mother, 3 big, 2 medium, 1 small. */
  size: number;
  /** Outline: one radius factor per vertex (irregular polygon). */
  shape: number[];
  rot: number;
  spin: number;
  /** Iron rock: each piece takes two hits. */
  iron: boolean;
  /** Crystal rock: splits in three instead of two. */
  crystal: boolean;
  /** Seeker rock: steers at the ship. */
  seek: boolean;
  /** Hits left (2 for a fresh iron piece, more for the mother rock), out of `max`. */
  hp: number;
  max: number;
}

export type Trait = Partial<Pick<Rock, 'iron' | 'crystal' | 'seek'>>;

export interface Mine {
  x: number;
  y: number;
  /** Phase of its blink. */
  ph: number;
}

/** A rock on its way in (storm): it shows up at the edge when its timer runs out. */
export interface Incoming {
  t: number;
  rock: Rock;
}

/** Wrapped difference b − a along an axis of length `size`, in [−size/2, size/2). */
export const wrapD = (a: number, b: number, size: number) => ((((b - a + size / 2) % size) + size) % size) - size / 2;
export const wrap = (v: number, size: number) => ((v % size) + size) % size;
/** Wrapped distance between two points of the field. */
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(wrapD(ax, bx, W), wrapD(ay, by, H));
/** Smallest signed angle from a to b. */
export const angleTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function makeRock(rng: Rng, x: number, y: number, size: number, dir: number, speed: number, t: Trait = {}): Rock {
  const n = size > 3 ? rng.int(13, 16) : rng.int(9, 12);
  const shape: number[] = [];
  for (let i = 0; i < n; i++) shape.push(0.72 + rng.next() * 0.34);
  const hp = size > 3 ? MOTHER_HP : t.iron ? 2 : 1;
  return {
    x,
    y,
    vx: Math.sin(dir) * speed,
    vy: -Math.cos(dir) * speed,
    size,
    shape,
    rot: rng.next() * Math.PI * 2,
    spin: (rng.next() - 0.5) * Math.max(0.4, 4 - size) * 0.9,
    iron: !!t.iron,
    crystal: !!t.crystal,
    seek: !!t.seek,
    hp,
    max: hp,
  };
}

/** Pieces a rock splits into: three for crystal and the mother rock, two otherwise, none when small. */
export const splitsOf = (r: Pick<Rock, 'size' | 'crystal'>) => (r.size <= 1 ? 0 : r.crystal || r.size > 3 ? 3 : 2);

/** Points a rock and all of its pieces are worth (combo pay aside). */
export function family(r: Pick<Rock, 'size' | 'crystal' | 'iron'>): number {
  const own = Math.round(POINTS[r.size] * (r.iron ? IRON_PAY : 1));
  const kids = splitsOf(r);
  return own + (kids ? kids * family({ size: r.size - 1, crystal: r.crystal, iron: r.iron }) : 0);
}
/** One big plain rock and all its pieces. */
export const BIG = family({ size: 3, crystal: false, iron: false });

/**
 * Rocks in a ring around (never on) the centre, heading sideways so none starts on a collision course:
 * each its own way, or all circling the same way (`orbit`), which turns the ring into a moving wall.
 */
export function ring(rng: Rng, n: number, size: number, sp: number, from: number, to: number, t: Trait = {}, orbit = false): Rock[] {
  const rocks: Rock[] = [];
  const turn0 = rng.next() * Math.PI * 2;
  const way = rng.chance(0.5) ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const at = turn0 + (i * Math.PI * 2) / n + (rng.next() - 0.5) * 0.6;
    const d = from + rng.next() * (to - from);
    const x = wrap(W / 2 + Math.sin(at) * d, W);
    const y = wrap(H / 2 - Math.cos(at) * d, H);
    const side = rng.chance(0.5) ? 1 : -1;
    const dir = at + (orbit ? way : side) * (Math.PI / 2 + (rng.next() - 0.5) * 0.8);
    rocks.push(makeRock(rng, x, y, size, dir, sp * (0.8 + rng.next() * 0.4), t));
  }
  return rocks;
}

/** A spot at least `min` from the centre and `gap` from every spot in `taken`. */
export function spot(rng: Rng, min: number, gap: number, taken: { x: number; y: number }[]) {
  for (let i = 0; ; i++) {
    const p = { x: 20 + rng.next() * (W - 40), y: 24 + rng.next() * (H - 48) };
    if (i > 200) return p;
    if (dist(p.x, p.y, W / 2, H / 2) < min) continue;
    if (taken.some((q) => dist(p.x, p.y, q.x, q.y) < gap)) continue;
    return p;
  }
}

/** Heading for a hand-made field's rock at (x, y) under its flow. */
function flowDir(rng: Rng, flow: Flow, x: number, y: number): number {
  const at = Math.atan2(x - W / 2, -(y - H / 2));
  const wobble = (rng.next() - 0.5) * 0.5;
  switch (flow) {
    case 'orbit':
      return at + Math.PI / 2 + wobble;
    case 'counter':
      return at - Math.PI / 2 + wobble;
    case 'rows':
      // Rows above the ship slide one way, rows below it the other.
      return (y < H / 2 ? Math.PI / 2 : -Math.PI / 2) + wobble * 0.4;
    case 'cols':
      return (x < W / 2 ? 0 : Math.PI) + wobble * 0.4;
    case 'side':
      return at + (rng.chance(0.5) ? 1 : -1) * (Math.PI / 2 + wobble);
    default:
      return rng.next() * Math.PI * 2;
  }
}

/** Deal a hand-made field: its pieces, plus `+` rocks in a seeded order until it is worth about `target`. */
export function packField(rng: Rng, l: Layout, sp: number, target: number) {
  const rocks: Rock[] = [];
  const mines: Mine[] = [];
  let well: { x: number; y: number } | null = null;
  const spare: { x: number; y: number }[] = [];
  const k = l.flow === 'still' ? 0.55 : 1;
  for (const c of cells(l, W, H)) {
    // A little jitter so the same map never lines up quite the same.
    const x = c.x + (rng.next() - 0.5) * 6;
    const y = c.y + (rng.next() - 0.5) * 6;
    const v = sp * k * (0.85 + rng.next() * 0.3);
    const dir = flowDir(rng, l.flow, x, y);
    if (c.ch === '+') spare.push({ x, y });
    else if (c.ch === '*') mines.push({ x, y, ph: rng.next() * Math.PI * 2 });
    else if (c.ch === '@') well = { x, y };
    else if (c.ch === 'M') rocks.push(makeRock(rng, x, y, 4, dir, sp * 0.4));
    else if (c.ch === 'o' || c.ch === 's') rocks.push(makeRock(rng, x, y, 2, dir, v * 1.1, { seek: c.ch === 's' }));
    else rocks.push(makeRock(rng, x, y, 3, dir, v, { iron: c.ch === 'I', crystal: c.ch === 'C' }));
  }
  let worth = rocks.reduce((t, r) => t + family(r), 0);
  for (const p of rng.shuffle(spare)) {
    if (worth >= target - BIG / 2) break;
    rocks.push(makeRock(rng, p.x, p.y, 3, flowDir(rng, l.flow, p.x, p.y), sp * k * (0.85 + rng.next() * 0.3)));
    worth += BIG;
  }
  return { rocks, mines, well };
}

/** The hand-made fields that suit level `d`. */
export const layoutsAt = (d: Difficulty) => PACK.filter((l) => d >= l.min && d <= l.max);

/** A storm rock: at a seeded spot on an edge, heading into the field. */
export function edgeRock(rng: Rng, sp: number): Rock {
  const top = rng.chance(0.5);
  const x = top ? rng.next() * W : 0;
  const y = top ? 0 : rng.next() * H;
  const dir = (top ? Math.PI : Math.PI / 2) + (rng.next() - 0.5) * 1.4;
  return makeRock(rng, x, y, 3, dir, sp * (0.9 + rng.next() * 0.3));
}

/** Seconds between two storm rocks. */
export const stormGap = (d: Difficulty) => byLevel(d, [5, 5, 4, 3.5, 3]);

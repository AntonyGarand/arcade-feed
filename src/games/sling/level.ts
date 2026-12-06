/** Dealing a level: the kind of fort, then huts, perches and hovering blobs, all from the seed. */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { blobCount, CELL_H, CELL_W, type Fort, isBlob, PACK, pieces, rowsOf } from './pack';
import { add, type Body, GRAVITY, GROUND, type Mat, MOON_GRAVITY, shotsFor, type State, targetsFor, W } from './rules';

/** The kinds of fort a level can deal. */
export const KINDS = [
  { id: 'village', weight: 2 },
  { id: 'frozen' },
  { id: 'sky' },
  { id: 'tower', min: 2 },
  { id: 'powder', min: 2 },
  /** Low gravity: stones fly far and slow, forts topple lazily. */
  { id: 'moon', min: 3 },
  /** A steady wind bends every stone. */
  { id: 'windy', min: 2 },
  /** Helmets on half the blobs: each one takes two pops. */
  { id: 'armored', min: 3 },
  /** A rock gate slides up and down in front of the forts: time the shot. */
  { id: 'gate', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['wind', 'helmets', 'blind'] as const;
export type TwistId = (typeof TWISTS)[number];
/** Kinds that already play the twist (it isn't stacked on them). */
const SAME: Partial<Record<TwistId, KindId>> = { wind: 'windy', helmets: 'armored' };

/** Kinds that can be built from a hand-made fort (the rest shape their own forts), and how often. */
const PACKED: ReadonlySet<KindId> = new Set(['village', 'frozen', 'moon', 'windy', 'armored', 'gate']);
const PACK_ODDS = 0.4;

/** Hand-made forts that fit level `d`: their blob count can match the level's. */
export const packAt = (d: Difficulty): Fort[] =>
  PACK.filter((f) => {
    const { need, spare } = blobCount(f);
    const n = targetsFor(d);
    return d >= f.min && d <= f.max && need <= n && n <= need + spare;
  });

/** A box by its left edge and bottom; returns its top. */
const box = (s: State, x: number, bottom: number, w: number, h: number, mat: Mat) => {
  add(s, false, mat, x + w / 2, bottom - h / 2, w / 2, h / 2);
  return bottom - h;
};
const BLOB_R = 8.5;
const blob = (s: State, cx: number, bottom: number) => {
  add(s, true, 'blob', cx, bottom - BLOB_R, BLOB_R, BLOB_R);
  s.targets++;
};

/** Building blocks of a fort, sized in world units. */
const POST_W = 8;
const POST_H = 28;
const PLANK_H = 8;
const CUBE = 16;

/**
 * A hut of `floors` stacked rooms (two posts and a roof each), a blob sheltered in the rooms listed in
 * `inside`, maybe one on the roof. The top `stone` floors are built of stone: heavy lids that crush
 * what they fall on.
 */
function hut(s: State, x: number, ground: number, w: number, floors: number, inside: boolean[], roof: boolean, stone: number, look: Look) {
  let base = ground;
  for (let f = 0; f < floors; f++) {
    const mat: Mat = f >= floors - stone ? 'stone' : look.wood;
    // Dynamite posts hold up the ground floor of a powder hut.
    const post: Mat = f === 0 && look.tnt ? 'tnt' : mat;
    box(s, x, base, POST_W, POST_H, post);
    box(s, x + w - POST_W, base, POST_W, POST_H, post);
    if (inside[f]) blob(s, x + w / 2, base);
    base = box(s, x, base - POST_H, w, PLANK_H, mat);
  }
  if (roof) blob(s, x + w / 2, base);
}

/** A column of cubes with a blob on top. */
function perch(s: State, x: number, ground: number, n: number, stone: boolean, look: Look) {
  let base = ground;
  for (let i = 0; i < n; i++) base = box(s, x, base, CUBE, CUBE, i === 0 && look.tnt ? 'tnt' : stone && i === 0 ? 'stone' : look.wood);
  blob(s, x + CUBE / 2, base);
}

/** What a kind builds with: the light material, and whether dynamite holds the forts up. */
interface Look {
  wood: Mat;
  tnt: boolean;
}

/** One fort plan: what it needs and how wide it is. */
interface Plan {
  w: number;
  build: (s: State, x: number, ground: number) => void;
}

/**
 * Forts for a level: huts (taller and stonier with the level) and perches, `n` blobs in all. A tower
 * level stacks one tall hut instead; frozen forts are ice; powder forts stand on dynamite.
 */
function plans(d: Difficulty, rng: Rng, kind: KindId, n: number): Plan[] {
  const out: Plan[] = [];
  let left = n;
  const tower = kind === 'tower';
  const huts = tower ? 1 : byLevel(d, [1, 1, 2, 2, 2]);
  const floorsMax = tower ? byLevel(d, [2, 3, 4, 4, 5]) : byLevel(d, [1, 2, 2, 3, 3]);
  // Sky and moon forts are lighter: the hovering blobs, or the slow falls (that hit softer), are the
  // hard part.
  const stoneMax = Math.max(0, byLevel(d, [0, 0, 1, 1, 2]) - (kind === 'sky' || kind === 'moon' ? 1 : 0));
  const look: Look = { wood: kind === 'frozen' ? 'ice' : 'wood', tnt: false };
  for (let i = 0; i < huts && left > 0; i++) {
    const floors = tower ? floorsMax : rng.int(Math.max(1, floorsMax - 1), floorsMax);
    const w = tower ? rng.int(42, 48) : rng.int(36, 44);
    // Powder: the first hut stands on dynamite.
    const hl: Look = { ...look, tnt: kind === 'powder' && i === 0 };
    const inside = Array.from({ length: floors }, () => false);
    let blobs = 0;
    for (let f = 0; f < floors && left - blobs > 1; f++)
      if (f === 0 || tower || rng.chance(0.6)) {
        inside[f] = true;
        blobs++;
      }
    const roof = left - blobs > (huts - i - 1) * 2 ? true : rng.chance(0.4);
    if (roof) blobs++;
    const stone = Math.min(floors - 1, stoneMax ? rng.int(stoneMax - 1, stoneMax) : 0);
    left -= blobs;
    out.push({ w, build: (st, x, g) => hut(st, x, g, w, floors, inside, roof, stone, hl) });
  }
  while (left > 0) {
    const h = rng.int(1, byLevel(d, [1, 2, 3, 4, 4]));
    const stone = d >= 3 && rng.chance(0.5);
    const pl: Look = { ...look, tnt: kind === 'powder' && rng.chance(0.5) };
    left--;
    out.push({ w: CUBE, build: (st, x, g) => perch(st, x, g, h, stone, pl) });
  }
  return rng.shuffle(out);
}

/** Materials of the pack's characters (either case). */
const PACK_MATS: Record<string, Mat> = { w: 'wood', s: 'stone', i: 'ice', t: 'tnt', '#': 'ground', '=': 'ground' };

/**
 * Build a hand-made fort on the right of the field, keeping the optional blobs (in a seeded order)
 * only until the level's count is met. Frozen forts turn their wood to ice.
 */
function buildFort(s: State, rng: Rng, f: Fort, kind: KindId, n: number) {
  const rows = rowsOf(f);
  const w = rows[0].length * CELL_W;
  const x0 = Math.round(Math.max(PACK_LO, FORT_LO + (FORT_HI - FORT_LO - w) / 2));
  const top = GROUND - rows.length * CELL_H;
  const ps = pieces(f);
  const { need } = blobCount(f);
  const extra = new Set(rng.shuffle(ps.filter((p) => p.ch === 'q')).slice(0, n - need));
  for (const p of ps) {
    const cx = x0 + (p.x + p.w / 2) * CELL_W;
    if (isBlob(p.ch)) {
      if (p.ch === 'q' && !extra.has(p)) continue;
      const bottom = top + (p.y + 1) * CELL_H;
      if (p.ch === 'h') hoverAt(s, rng, cx, bottom - BLOB_R, 3, 8);
      else {
        blob(s, cx, bottom);
        if (p.ch === 'a') s.bodies[s.bodies.length - 1].helm = true;
      }
      continue;
    }
    let mat = PACK_MATS[p.ch.toLowerCase()];
    if (kind === 'frozen' && mat === 'wood') mat = 'ice';
    box(s, x0 + p.x * CELL_W, top + (p.y + p.h) * CELL_H, p.w * CELL_W, p.h * CELL_H, mat);
  }
}

/** A blob held up by its wings at (x, y): never falls, never sleeps, only pops. */
function hoverAt(s: State, rng: Rng, x: number, y: number, ax: number, ay: number): Body {
  const b = add(s, true, 'blob', x, y, BLOB_R, BLOB_R);
  b.inv = 0;
  b.hover = { x, y, ax: rng.int(ax, ax + 10), ay: rng.int(ay, ay + 6), ph: rng.next() * Math.PI * 2, sp: 0.9 + rng.next() * 0.6 };
  s.targets++;
  return b;
}

/**
 * Where forts may stand (world x). Generated forts keep a lane behind the boulder clear, or the first
 * one would hide from every shot; hand-made ones are centred and may reach a little closer.
 */
const FORT_LO = 146;
const PACK_LO = 136;
const FORT_HI = W - 8;
/** The rock gate: where it slides, and how fast. */
export const GATE_X = 123;

/** Put helmets on `n` blobs that have none yet (hovering ones included). */
function helmets(s: State, rng: Rng, n: number) {
  for (const b of rng.shuffle(s.bodies.filter((o) => o.mat === 'blob' && !o.helm)).slice(0, n)) b.helm = true;
}

/** Wind by level, as a share of gravity (a windy kind or the wind twist); either way, ±20%. */
const windFor = (d: Difficulty, rng: Rng, grav: number) =>
  (rng.chance(0.5) ? -1 : 1) * grav * byLevel(d, [0.05, 0.06, 0.08, 0.09, 0.1]) * (0.8 + rng.next() * 0.4);

/**
 * Deal a level: the kind, a twist at Expert and Master, then the forts (hand-made or generated) side
 * by side on the right, everything at rest, the first stone ready.
 */
/**
 * `kindId` forces a kind; `packId` forces a hand-made fort (`null`: always a generated one).
 */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, packId?: string | null): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const twist: TwistId | null = d >= 4 ? rng.pick(TWISTS.filter((t) => SAME[t] !== kind)) : null;
  const fits = packAt(d);
  const fort = packId
    ? PACK.find((f) => f.id === packId)!
    : packId === undefined && PACKED.has(kind) && fits.length && rng.chance(PACK_ODDS)
      ? rng.pick(fits)
      : null;
  const grav = kind === 'moon' ? MOON_GRAVITY : GRAVITY;
  const s: State = {
    d,
    kind,
    twist,
    pack: fort?.id ?? null,
    grav,
    wind: kind === 'windy' || twist === 'wind' ? windFor(d, rng, grav) : 0,
    blind: twist === 'blind',
    bodies: [],
    nextId: 0,
    shots: shotsFor(d),
    used: 0,
    score: 0,
    targets: 0,
    angle: 0.55,
    power: 0.7,
    turn: 0,
    pull: 0,
    phase: 'aim',
    shot: -1,
    flight: 0,
    acc: 0,
    warm: new Map(),
    t: 0,
    chain: 0,
    tier: 0,
    boomNext: false,
    splitNext: false,
  };
  // The ground: one static slab, wider than the field.
  add(s, false, 'ground', W / 2, GROUND + 60, W * 2, 60);
  // A boulder in front of the forts from Medium up: flat shots stop there, lob over it.
  const rock = byLevel(d, [0, 46, 52, 56, 60]);
  if (rock) box(s, rng.int(82, 92), GROUND, rng.int(16, 22), rock + rng.int(0, 6), 'ground');
  if (fort) buildFort(s, rng, fort, kind, targetsFor(d));
  else buildForts(s, rng, d, kind);
  if (kind === 'armored') helmets(s, rng, Math.ceil(s.targets / 2));
  if (twist === 'helmets') helmets(s, rng, 2);
  if (kind === 'gate') {
    // A rock slab sliding up and down between the boulder and the forts.
    const g = add(s, false, 'ground', GATE_X, GROUND - 120, 5, byLevel(d, [26, 28, 30, 34, 38]));
    g.hover = { x: GATE_X, y: GROUND - 120, ax: 0, ay: 58, ph: rng.next() * Math.PI * 2, sp: 0.7 + rng.next() * 0.4 };
  }
  return s;
}

/** Generated forts: huts and perches side by side, maybe on ledges, and hovering blobs for a sky level. */
function buildForts(s: State, rng: Rng, d: Difficulty, kind: KindId) {
  // Sky: some blobs hover above the forts instead of hiding in them.
  const floaters = kind === 'sky' ? byLevel(d, [1, 1, 2, 2, 3]) : 0;
  const forts = plans(d, rng, kind, targetsFor(d) - floaters);
  const span = forts.reduce((a, p) => a + p.w, 0);
  const lo = FORT_LO;
  const hi = FORT_HI;
  const room = Math.max(0, hi - lo - span);
  // Gaps between forts: 10 units each (less when crowded), plus a seeded share of what's left.
  const gap = Math.min(10, room / (forts.length + 1));
  const spare = room - gap * forts.length;
  const cuts = forts.map(() => 0.4 + rng.next());
  const total = cuts.reduce((a, c) => a + c, 0) + 0.4;
  let x = lo + (spare * 0.4) / total;
  const ledge = byLevel(d, [0, 0.3, 0.45, 0.6, 0.7]);
  for (const [i, p] of forts.entries()) {
    // Some forts stand on a rock ledge (solid, part of the ground).
    let base = GROUND;
    if (rng.chance(ledge)) base = box(s, Math.round(x) - 4, GROUND, p.w + 8, rng.int(1, 3) * 12, 'ground');
    p.build(s, Math.round(x), base);
    x += p.w + gap + (spare * cuts[i]) / total;
  }
  // Each one hovers over the lowest of a few spots, low enough for a stone to reach.
  const topNear = (px: number) =>
    Math.min(GROUND, ...s.bodies.filter((b) => b.inv > 0 && Math.abs(b.x - px) < b.hw + 30).map((b) => b.y - b.hh));
  for (let i = 0; i < floaters; i++) {
    const xs = Array.from({ length: 5 }, () => 160 + ((i + rng.next()) * 110) / floaters);
    const hx = xs.reduce((a, cx) => (topNear(cx) > topNear(a) ? cx : a));
    const ay = rng.int(6, 12);
    const hy = Math.max(140, Math.min(GROUND - 120, topNear(hx) - 26 - ay) - rng.int(0, 20));
    hoverAt(s, rng, hx, hy, 4, ay);
  }
}

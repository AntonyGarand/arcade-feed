/** Slice's tuning by level, kinds and twists, its pieces, and dealing a whole run of throws from the seed. */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind as LevelKind } from '../../core/variety';
import { PACK, type Pattern } from './pack';

export const W = 300;
export const H = 400;
/** Hearts per run: three, two at Master. */
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 3, 2]);
/** A giant melon: how many cuts it takes. */
export const GIANT_HP = 5;

/** Fruits thrown in a run. */
export const fruitsFor = (d: Difficulty) => byLevel(d, [14, 22, 30, 38, 46]);
/** Of those, fruits with a hard rind that need two cuts. */
export const toughFor = (d: Difficulty) => byLevel(d, [0, 2, 5, 8, 11]);
/** Fruit radius. */
const radiusFor = (d: Difficulty) => byLevel(d, [29, 26, 23, 21, 19]);
/** Gravity: higher levels throw faster arcs. */
const gravityFor = (d: Difficulty) => byLevel(d, [400, 450, 500, 560, 620]);
/** Fruits per wave. */
const waveFor = (d: Difficulty) =>
  byLevel(d, [
    [1, 2],
    [1, 3],
    [2, 4],
    [2, 5],
    [3, 6],
  ] as const);
/** Seconds between waves. */
const gapFor = (d: Difficulty) =>
  byLevel(d, [
    [2.4, 3],
    [2, 2.5],
    [1.7, 2.2],
    [1.5, 1.9],
    [1.3, 1.7],
  ] as const);
/** Chance a wave brings a bomb (from the second wave on). */
const bombFor = (d: Difficulty) => byLevel(d, [0, 0.35, 0.55, 0.7, 0.8]);
/** Chance a wave comes as a salvo (one after the other) rather than a volley. */
const salvoFor = (d: Difficulty) => byLevel(d, [0.15, 0.25, 0.4, 0.5, 0.6]);
/** From Expert up a bomb ends the run; below, it costs a heart. */
export const bombEnds = (d: Difficulty) => d >= 4;

/**
 * What flies: plain `fruit`, a `tough` one that needs two cuts, a `bomb`, a small `gold` fruit worth
 * a lot, a `frost` fruit that slows time, `bonus` fruit from a frenzy, a `splitter` that bursts into
 * two `seed`s, a `giant` melon that takes many cuts, and `poison` fruit that costs a heart when cut.
 * Only fruit, tough, splitters, seeds and giants must be sliced; the others leave without a penalty.
 */
export type PieceKind = 'fruit' | 'tough' | 'bomb' | 'gold' | 'frost' | 'bonus' | 'splitter' | 'seed' | 'giant' | 'poison';
/** Must this piece be sliced (missing it costs a heart)? */
export const required = (k: PieceKind) => k === 'fruit' || k === 'tough' || k === 'splitter' || k === 'seed' || k === 'giant';
/** Must this piece never be sliced? */
export const harmful = (k: PieceKind) => k === 'bomb' || k === 'poison';

/** The kinds of level a run can deal; `pack` throws a hand-made pattern from `pack.ts`. */
export const KINDS = [
  { id: 'toss', weight: 2 },
  { id: 'pack', weight: 2 },
  { id: 'rain' },
  { id: 'festival' },
  { id: 'volley', min: 2 },
  { id: 'bombs', min: 2 },
  { id: 'splitter', min: 2 },
  { id: 'windy', min: 2 },
  { id: 'sides', min: 3 },
  { id: 'giant', min: 3 },
  { id: 'poison', min: 4 },
] as const satisfies readonly LevelKind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['fast', 'small', 'blink', 'bombs', 'rind', 'quick'] as const;
export type TwistId = (typeof TWISTS)[number];
export const twistsFor = (kind: KindId): TwistId[] => TWISTS.filter((t) => !(t === 'bombs' && (kind === 'bombs' || kind === 'poison')));

interface Throw {
  t: number;
  kind: PieceKind;
  /** Palette colour and glyph (they pair). */
  k: number;
  x: number;
  /** Where it starts (below the field, above it for rain, off a side). */
  y0: number;
  vx: number;
  vy: number;
  spin: number;
}

export interface Piece extends Throw {
  y: number;
  r: number;
  rot: number;
  /** Cuts left (2 for a tough fruit, more for a giant). */
  hp: number;
  /** Time of the last cut (-1 = none). */
  hitAt: number;
}

/** A sideways wind on everything in the air: strength (units/s²) swinging with time. */
interface Wind {
  amp: number;
  phase: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-made pattern (pack kind), or null. */
  pattern: Pattern | null;
  /** The second modifier at Expert and Master, or null. */
  twist: TwistId | null;
  r: number;
  g: number;
  wind: Wind | null;
  schedule: Throw[];
  next: number;
  live: Piece[];
  time: number;
  lives: number;
  maxLives: number;
  score: number;
  /** Fruits sliced (and fruits thrown in all). */
  sliced: number;
  total: number;
  bestChain: number;
  chain: number;
  /** How far the blade has travelled since it was pressed (it dulls: see `STROKE_MAX`). */
  stroke: number;
  chainT: number;
  /** Blade position and whether it is pressed. */
  bx: number;
  by: number;
  down: boolean;
  /** Seconds the blade stays sharp. */
  hot: number;
  /** Blade travel since the last step, and its segments (ax, ay, bx, by…). */
  travel: number;
  segs: number[];
  /** Keyboard direction held. */
  kx: number;
  ky: number;
  done: boolean;
  /** Slices in a row without a miss or a bomb (a 3+ fruit stroke counts double), and milestones reached. */
  streak: number;
  tier: number;
  /** Seconds of slow motion and double points left; bombs the shield will defuse. */
  slow: number;
  double: number;
  shield: number;
  /** For frenzy waves and seeds (they depend on play). */
  rng: Rng;
}

/** Colours / glyphs: gold is the accent (p1), frost p6, tough fruit p8; fruit gets the rest. */
export const FRUIT_K = [1, 2, 3, 4, 6] as const;
const TOUGH_K = 7;
const FROST_K = 5;
const GOLD_K = 0;
/** First throw, after a short breath (it lands no sooner than 3 s in, even with the fast twist). */
const FIRST_S = 1.2;

/** A piece's radius from the level's fruit radius. */
export const sizeOf = (r: number, kind: PieceKind) =>
  r * (kind === 'gold' ? 0.72 : kind === 'bomb' || kind === 'bonus' ? 0.88 : kind === 'seed' ? 0.6 : kind === 'giant' ? 1.7 : 1);

/** Velocity for a throw from (x0, y0) that peaks at apexY and leaves past the bottom edge at x1. */
export function arc(g: number, x0: number, y0: number, x1: number, apexY: number, r: number) {
  const up = Math.sqrt((2 * Math.max(0, y0 - apexY)) / g);
  const down = Math.sqrt((2 * (H + r - apexY)) / g);
  return { vx: (x1 - x0) / (up + down), vy: -g * up };
}

/** Where a throw is `tau` seconds after it starts. */
const posAt = (z: Throw, g: number, tau: number) => [z.x + z.vx * tau, z.y0 + z.vy * tau + (g * tau * tau) / 2] as const;

/** Seconds that two throws spend close together inside the field (a bomb shadowing a fruit). */
function shadow(a: Throw, b: Throw, g: number, r: number): number {
  const STEP = 0.05;
  let close = 0;
  for (let t = Math.max(a.t, b.t); t < Math.max(a.t, b.t) + 5; t += STEP) {
    const [ax, ay] = posAt(a, g, t - a.t);
    const [bx, by] = posAt(b, g, t - b.t);
    if (ay > H + r && t > a.t + 0.2) break;
    if (ay < H && ay > 0 && Math.hypot(ax - bx, ay - by) < r * 2.6) close += STEP;
  }
  return close;
}

interface Spot {
  x0: number;
  y0: number;
  x1: number;
  apex: number;
}

/** Where a throw of this level kind starts, peaks and ends (wave 0 is always a calm toss from below). */
function spot(kind: KindId, rng: Rng, wave: number, r: number): Spot {
  if (kind === 'rain' && wave > 0) {
    const x0 = rng.int(30, W - 30);
    return { x0, y0: -r, x1: Math.max(30, Math.min(W - 30, x0 + rng.int(-50, 50))), apex: -r };
  }
  if (kind === 'sides' && wave > 0) {
    const left = rng.chance(0.5);
    return {
      x0: left ? -r : W + r,
      y0: rng.int(H * 0.55, H * 0.8),
      x1: left ? rng.int(W * 0.55, W - 30) : rng.int(30, W * 0.45),
      apex: rng.int(60, 150),
    };
  }
  return { x0: rng.int(40, W - 40), y0: H + r, x1: rng.int(30, W - 30), apex: wave === 0 ? rng.int(45, 75) : rng.int(60, 170) };
}

/** Where a pattern's piece at column `c` flies, by the wave's style mark. */
function patternSpot(style: string, c: number, rng: Rng, r: number): Spot {
  const x = (c + 0.5) * 30;
  const clampX = (v: number) => Math.max(30, Math.min(W - 30, v));
  if (style === 'v') return { x0: x, y0: -r, x1: clampX(x + rng.int(-20, 20)), apex: -r };
  if (style === '>' || style === '<') {
    const left = style === '>';
    return { x0: left ? -r : W + r, y0: rng.int(H * 0.6, H * 0.8), x1: clampX(x), apex: rng.int(70, 140) };
  }
  if (style === 'x') return { x0: clampX(x), y0: H + r, x1: clampX(W - x), apex: rng.int(70, 140) };
  return { x0: clampX(x), y0: H + r, x1: clampX(x + rng.int(-25, 25)), apex: rng.int(60, 130) };
}

const PIECES: Record<string, PieceKind> = { f: 'fruit', t: 'tough', b: 'bomb', g: 'gold', i: 'frost' };

/** The hand-made patterns that suit level `d`. */
export const patternsAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

/**
 * Deal the whole run of throws from the seed (they don't depend on how you play): a kind (a
 * hand-made pattern for `pack`), a twist at Expert and Master, the waves, then bombs kept clear of
 * the fruit and the specials. `opts` pins the twist or the pattern.
 */
export function createLevel(
  d: Difficulty,
  rng: Rng,
  kindId?: KindId,
  opts: { twist?: TwistId | null | undefined; pattern?: string | undefined } = {},
): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const fits = patternsAt(d);
  const pinned = PACK.find((p) => p.id === opts.pattern);
  const pattern = kind === 'pack' ? (pinned ?? (fits.length ? rng.pick(fits) : PACK[0])) : null;
  const twist = opts.twist !== undefined ? opts.twist : d >= 4 ? rng.pick(twistsFor(kind)) : null;
  const r = Math.round(radiusFor(d) * (twist === 'small' ? 0.88 : 1));
  // Rain falls from rest, so it gets a lighter pull to stay catchable.
  const g = gravityFor(d) * (kind === 'rain' ? 0.35 : 1) * (twist === 'fast' ? 1.15 : 1);
  const total = fruitsFor(d);
  const [wLo, wHi] = waveFor(d);
  const [gLo, gHi] = gapFor(d);
  const gap = () => (gLo + rng.next() * (gHi - gLo)) * (twist === 'quick' ? 0.85 : 1);
  const schedule: Throw[] = [];
  const toss = (t: number, sort: PieceKind, k: number, at: Spot): Throw => {
    const { vx, vy } = arc(g, at.x0, at.y0, at.x1, at.apex, sizeOf(r, sort));
    return { t, kind: sort, k, x: at.x0, y0: at.y0, vx, vy, spin: (rng.next() - 0.5) * 6 };
  };
  const fruitK = () => rng.pick(FRUIT_K);
  const waves: number[] = [];
  /** Bombs to place once every fruit is dealt: (time, wave, spot or null for the kind's own). */
  const bombAt: [number, number, Spot | null][] = [];
  let t = FIRST_S;
  if (pattern) {
    // The pattern's waves in a loop until the level's fruit are all dealt (the first fruit alone, calm).
    let made = 0;
    for (let wave = 0; made < total; wave++) {
      waves.push(t);
      const line = wave === 0 ? '| ....f.....' : pattern.waves[(wave - 1) % pattern.waves.length];
      const style = line[0];
      const cells = line.slice(2);
      let i = 0;
      for (let c = 0; c < cells.length; c++) {
        const sort = PIECES[cells[c]];
        if (!sort) continue;
        const at = wave === 0 ? spot('toss', rng, 0, r) : patternSpot(style, c, rng, r);
        const when = t + (style === ':' ? i++ * 0.3 : rng.next() * 0.12);
        if (sort === 'bomb') {
          if (d >= 2) bombAt.push([when, wave, at]);
        } else if (required(sort)) {
          if (made >= total) continue;
          schedule.push(toss(when, sort, sort === 'tough' ? TOUGH_K : fruitK(), at));
          made++;
        } else schedule.push(toss(when, sort, sort === 'frost' ? FROST_K : GOLD_K, at));
      }
      t += gap();
    }
    // As many tough fruit as the level calls for (never the first few).
    const fruit = schedule.filter((z) => required(z.kind));
    const tough = fruit.filter((z) => z.kind === 'tough');
    for (const z of tough.slice(toughFor(d))) Object.assign(z, { kind: 'fruit', k: fruitK() });
    for (const z of rng.shuffle(fruit.slice(3).filter((q) => q.kind === 'fruit')).slice(0, Math.max(0, toughFor(d) - tough.length)))
      Object.assign(z, { kind: 'tough', k: TOUGH_K });
  } else {
    // Which fruit get the hard rind (never the first few).
    const order = [...Array(total).keys()].slice(3);
    const tough = new Set(rng.shuffle(order).slice(0, toughFor(d)));
    const bombChance = (kind === 'bombs' ? 0.85 : kind === 'festival' ? bombFor(d) * 0.6 : bombFor(d)) + (twist === 'bombs' ? 0.15 : 0);
    const maxBombs = kind === 'bombs' || twist === 'bombs' ? (d >= 4 ? 3 : 2) : 1;
    let made = 0;
    for (let wave = 0; made < total; wave++) {
      waves.push(t);
      // A calm opening: one high, slow fruit first. Volleys come bigger and all at once, with longer breaths.
      const volley = kind === 'volley' && wave > 0;
      const size = wave === 0 ? 1 : Math.min(total - made, volley ? wHi + 1 : rng.int(wLo, wHi));
      const salvo = !volley && size > 1 && (kind === 'rain' || rng.chance(salvoFor(d)));
      // A volley fans out from a single launcher.
      const launcher = spot(kind, rng, wave, r);
      for (let i = 0; i < size; i++) {
        const at = volley
          ? { ...launcher, x1: 30 + ((W - 60) * (i + rng.next() * 0.6)) / size, apex: rng.int(70, 150) }
          : spot(kind, rng, wave, r);
        const sort: PieceKind = tough.has(made) ? 'tough' : 'fruit';
        const when = t + (volley ? i * 0.08 : salvo ? i * (kind === 'rain' ? 0.4 : 0.3) : rng.next() * 0.15);
        schedule.push(toss(when, sort, sort === 'tough' ? TOUGH_K : fruitK(), at));
        made++;
      }
      const bombs = wave > 0 && rng.chance(bombChance) ? (d === 5 && kind !== 'bombs' && rng.chance(0.3) ? 2 : rng.int(1, maxBombs)) : 0;
      for (let b = 0; b < bombs; b++) bombAt.push([t + 0.1 + rng.next() * 0.3, wave, null]);
      t += gap() * (volley ? (2 * (wHi + 1)) / (wLo + wHi) : 1);
    }
  }
  // Kind twists on the dealt fruit: splitters, giant melons (high, slow and early in a wave).
  const plain = () => schedule.filter((z, i) => z.kind === 'fruit' && i > 2);
  if (kind === 'splitter') for (const z of rng.shuffle(plain()).slice(0, Math.round(total / 4))) z.kind = 'splitter';
  if (kind === 'giant')
    for (const z of rng.shuffle(plain()).slice(0, byLevel(d, [1, 1, 2, 2, 3]))) {
      const at = { x0: rng.int(80, W - 80), y0: H + sizeOf(r, 'giant'), x1: rng.int(80, W - 80), apex: rng.int(50, 80) };
      Object.assign(z, toss(z.t, 'giant', fruitK(), at));
    }
  // Bombs keep apart from the fruit in the air with them, so every fruit can be sliced clear of them.
  const fruit = schedule.slice();
  for (const [bt, wave, at] of bombAt) {
    let best: Throw | null = null;
    let worst = Infinity;
    for (let tries = 0; tries < 12 && worst > 0; tries++) {
      const z = toss(at ? bt + tries * 0.05 : bt, 'bomb', 0, at ?? spot(kind, rng, wave, r));
      const near = fruit.reduce((m, f) => Math.max(m, shadow(f, z, g, r * (f.kind === 'giant' ? 1.7 : 1))), 0);
      if (near < worst) [best, worst] = [z, near];
    }
    // A bomb that would hug a fruit for long is left out; poison fruit stand in for most bombs in the poison kind.
    if (best && worst < 0.3) schedule.push(kind === 'poison' && rng.chance(0.6) ? { ...best, kind: 'poison', k: fruitK() } : best);
  }
  // Specials ride along with later waves: gold fruit (flung high) and frost fruit.
  if (!pattern) {
    const golds = kind === 'festival' ? 3 : 1;
    const frosts = kind === 'festival' ? 2 : d >= 2 ? 1 : 0;
    for (let i = 0; i < golds + frosts; i++) {
      const sort: PieceKind = i < golds ? 'gold' : 'frost';
      const at = spot(kind, rng, 1, r);
      if (sort === 'gold' && at.apex > 0) at.apex = rng.int(40, 80);
      const wt = waves[rng.int(1, Math.max(1, waves.length - 2))] ?? waves[0];
      schedule.push(toss(wt + 0.25 + rng.next() * 0.3, sort, sort === 'frost' ? FROST_K : GOLD_K, at));
    }
  }
  schedule.sort((a, b) => a.t - b.t);
  const lives = livesFor(d);
  return {
    d,
    kind,
    pattern,
    twist,
    r,
    g,
    wind: kind === 'windy' ? { amp: byLevel(d, [0, 70, 90, 110, 130]), phase: rng.next() * Math.PI * 2 } : null,
    schedule,
    next: 0,
    live: [],
    time: 0,
    lives,
    maxLives: lives,
    score: 0,
    sliced: 0,
    total,
    bestChain: 0,
    chain: 0,
    stroke: 0,
    chainT: 0,
    bx: W / 2,
    by: H / 2,
    down: false,
    hot: 0,
    travel: 0,
    segs: [],
    kx: 0,
    ky: 0,
    done: false,
    streak: 0,
    tier: 0,
    slow: 0,
    double: 0,
    shield: 0,
    rng,
  };
}

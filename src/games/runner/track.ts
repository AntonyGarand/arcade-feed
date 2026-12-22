import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import type { Kind } from '../../core/variety';
import { parseSection, type SectionPiece, sectionsAt } from './pack';

/** Playfield in world units (the canvas scales it to the card). */
export const W = 260;
export const H = 310;
/** Screen height of the running surface. */
export const GROUND = 250;
/** The runner stays at this screen x; the track scrolls past. */
export const RX = 58;
/** Runner box: width, standing and ducking heights. */
export const PW = 18;
export const PH = 30;
export const DUCK_H = 15;
/** Overhead bars leave this much room above the ground: enough to duck under, not to stand. */
export const BAR_GAP = 21;
export const COIN_R = 6;
export const GRAVITY = 1900;
/** Take-off speed of a jump. */
export const JUMP = 640;
/** A swipe down keeps you ducked this long (a held ↓ for as long as it's held). */
export const SWIPE_DUCK_S = 0.6;
/** A spring pad's launch speed (much higher than a jump), and its width. */
export const SPRING = 860;
export const SPRING_W = 22;
/** Seconds a spring launch stays above the ground. */
const SPRING_AIR = (2 * SPRING) / GRAVITY;
/** Bird box: width and height. Low birds fly at `LOW_BIRD` (jump them), high ones at `BAR_GAP` (duck them). */
const BIRD_W = 18;
export const BIRD_H = 12;
export const LOW_BIRD = 4;
/** A barrel rolling at you: its size. */
export const BARREL = 16;
/** A diving bird drops from high to low when it's this many seconds from reaching you. */
export const DIVE_S = 0.8;
/** Coins in a group (an arc over an obstacle, or a line under a bar). */
const GROUP = 5;

/** Track length to run (faster kinds run a longer track in the same time). */
export const lengthFor = (d: Difficulty) => byLevel(d, [5200, 7000, 8600, 10000, 11400]);
/** Running speed at the start; it climbs by `RAMP` by the finish line. */
export const speedFor = (d: Difficulty) => byLevel(d, [175, 205, 232, 252, 272]);
const RAMP = 0.3;
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 2, 2, 1]);
/** Reaction time we allow between landing and the next obstacle, in seconds. */
const reactFor = (d: Difficulty) => byLevel(d, [0.45, 0.42, 0.4, 0.38, 0.36]);
/** Extra room between obstacles, in seconds of running (less is denser). */
export const slackFor = (d: Difficulty) => byLevel(d, [0.8, 0.55, 0.38, 0.25, 0.15]);
/** Coin groups on offer. */
const groupsFor = (d: Difficulty) => byLevel(d, [8, 9, 10, 11, 12]);
export const coinsFor = (d: Difficulty) => groupsFor(d) * GROUP;
/** Hand-made sections spliced into a run. */
const sectionsFor = (d: Difficulty) => byLevel(d, [1, 1, 2, 2, 3]);

/** The kinds of run a level can deal. */
export const KINDS = [
  { id: 'city', weight: 2 },
  { id: 'woods' },
  { id: 'springs', min: 2 },
  { id: 'sprint', min: 2 },
  { id: 'rolling', min: 2 },
  { id: 'underpass', min: 3 },
  { id: 'rooftops', min: 3 },
  { id: 'divers', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master; never the kind's own trick. */
export const TWISTS = ['birds', 'barrels', 'bars', 'springs', 'dense', 'fast'] as const;
export type TwistId = (typeof TWISTS)[number];
const SAME: Partial<Record<TwistId, KindId>> = { birds: 'woods', barrels: 'rolling', springs: 'springs', fast: 'sprint' };

/** The twist for a level: none below Expert. */
export function dealTwist(d: Difficulty, rng: Rng, kind: KindId): TwistId | null {
  return d < 4 ? null : rng.pick(TWISTS.filter((t) => SAME[t] !== kind));
}

/**
 * A piece of track: a crate (`block`; a wide `roof` to run along), a hole (`pit`; a wide chasm after
 * a spring), a hanging `bar`, a long low `tunnel` (stay ducked), a `spring` pad that launches you
 * high, a `bird` flying along (a diver drops from high to low), or a `barrel` rolling at you.
 */
type Piece = 'block' | 'pit' | 'bar' | 'tunnel' | 'spring' | 'bird' | 'barrel' | 'roofs';

/** City obstacles by level: more pits and overhead bars as it climbs. Bars from the start: hopping all the way must not work. */
const cityPieces = (d: Difficulty): Piece[] =>
  byLevel<Piece[]>(d, [
    ['block', 'block', 'pit', 'bar'],
    ['block', 'block', 'pit', 'bar'],
    ['block', 'pit', 'bar'],
    ['block', 'pit', 'pit', 'bar'],
    ['block', 'pit', 'bar', 'bar', 'pit'],
  ]);

/** What each kind of run (and its twist) throws at you. */
function piecesFor(kind: KindId, d: Difficulty, twist: TwistId | null): Piece[] {
  const base = ((): Piece[] => {
    switch (kind) {
      case 'woods':
        return d === 1 ? ['block', 'pit', 'bird', 'bar'] : ['block', 'pit', 'bird', 'bird'];
      case 'springs':
        return [...cityPieces(d).filter((p) => p !== 'bar'), 'spring', 'spring'];
      case 'underpass':
        return d >= 4 ? ['block', 'pit', 'bar', 'tunnel', 'tunnel'] : ['block', 'block', 'bar', 'tunnel', 'tunnel'];
      case 'sprint':
        return ['block', 'block', 'pit'];
      case 'rolling':
        return ['block', 'pit', 'barrel', 'barrel'];
      case 'rooftops':
        return ['roofs', 'roofs', 'block', 'pit'];
      case 'divers':
        return ['block', 'pit', 'bird', 'bird', 'bar'];
      default:
        return cityPieces(d);
    }
  })();
  const extra: Partial<Record<TwistId, Piece[]>> = {
    birds: ['bird', 'bird'],
    barrels: ['barrel', 'barrel'],
    bars: kind === 'underpass' ? ['tunnel'] : ['bar', 'bar'],
    springs: ['spring'],
  };
  return [...base, ...((twist && extra[twist]) ?? [])];
}
/** A sprint runs a fifth faster (on a track a fifth longer); a fast twist a little more. */
const paceOf = (kind: KindId, twist: TwistId | null) => (kind === 'sprint' ? 1.2 : 1) * (twist === 'fast' ? 1.12 : 1);

export interface Obstacle {
  kind: Exclude<Piece, 'roofs'>;
  /** Track x of the left edge, and width. A bird or barrel is here when the runner meets it (see `birdX`). */
  x: number;
  w: number;
  /** Block height; a bird's flying height (its bottom). 0 otherwise. */
  h: number;
  /** Birds and barrels: their own speed along the run, as a share of yours (birds fly your way, slower; barrels roll at you). */
  k?: number;
  /** A pit too wide to jump: the spring before it clears it. */
  chasm?: boolean;
  /** A rooftop (a wide crate to run along), and a pit between two of them. */
  roof?: boolean;
  gap?: boolean;
  /** A diving bird (and whether it has dived yet). */
  dive?: boolean;
  dived?: boolean;
  /** Passed (counted for the combo, or spoiled by a bump). */
  done?: boolean;
  /** Smashed by a dash (crates, birds): gone. */
  smashed?: boolean;
}

export interface Coin {
  x: number;
  /** Height above the ground. */
  y: number;
  taken: boolean;
  /** Group index: taking a whole group counts for the combo. */
  g: number;
}

/** Running speed at track position `x`: it ramps up along the run (`pace` for faster kinds). */
export const speedAt = (d: Difficulty, x: number, pace = 1) => speedFor(d) * pace * (1 + (RAMP * Math.max(0, x)) / (lengthFor(d) * pace));
/** Track x of a bird's (or barrel's) centre when the runner's centre is at `x`: it meets you right over its slot. */
export const birdX = (o: Obstacle, x: number) => o.x + o.w / 2 + (x - o.x - o.w / 2) * (o.k ?? 0);

/** Seconds a full jump stays above height `h`. */
const airAbove = (h: number) => (2 * Math.sqrt(Math.max(0, JUMP * JUMP - 2 * GRAVITY * h))) / GRAVITY;
/** Seconds from a take-off at height `from` until the feet come back down to height `to`. */
const airFrom = (from: number, to: number) => (JUMP + Math.sqrt(Math.max(0, JUMP * JUMP - 2 * GRAVITY * (to - from)))) / GRAVITY;
/** Highest point of a full jump. */
const APEX = (JUMP * JUMP) / (2 * GRAVITY);
/** Seconds from take-off to the top of a full jump. */
export const APEX_S = JUMP / GRAVITY;

/** The generator's own pieces, as section codes (sizes picked at random within the fair range). */
const CODE: Record<Exclude<Piece, 'roofs'>, string> = { block: 'b', pit: 'q', bar: '=', tunnel: 'T', spring: 'S', bird: 'B', barrel: 'o' };

/**
 * Lay out a run: obstacles and coins along the track, all from the seed, with the hand-made sections
 * spliced in. Every obstacle is checked against the jump at the speed you'll be running when you reach
 * it, with room to land and react; a chasm against the spring launch before it; a gap between two
 * roofs against a jump from the first.
 */
export function buildTrack(d: Difficulty, rng: Rng, kind: KindId, twist: TwistId | null) {
  const pace = paceOf(kind, twist);
  const length = Math.round(lengthFor(d) * pace);
  const pool = piecesFor(kind, d, twist);
  const speed = (x: number) => speedAt(d, x, pace);
  const slack = slackFor(d) * (twist === 'dense' ? 0.5 : 1);
  /** Room to land, see the next obstacle and react, at the speed by then (`tight`: no slack). */
  const room = (x: number, tight = false) => speed(x) * (2 * APEX_S + reactFor(d) + (tight ? 0 : slack * (0.4 + rng.next())));
  const obstacles: Obstacle[] = [];
  /** Height of the last roof laid (for the gap after it and the roof after that). */
  let roofH = 0;

  /**
   * Lay one piece at `x`; returns where it ends. `joined`: it starts right against the piece before;
   * `next`: the piece right against it, if any.
   */
  function lay(code: string, x: number, joined: boolean, next: string): number {
    const v = speed(x);
    const push = (o: Obstacle) => {
      o.w = Math.round(o.w);
      obstacles.push(o);
      return o.x + o.w;
    };
    switch (code) {
      case 'S': {
        // A spring pad, then a chasm too wide to jump that its launch clears with room to spare.
        obstacles.push({ kind: 'spring', x, w: SPRING_W, h: 0 });
        const cx = x + SPRING_W + 6;
        const reach = Math.floor(-SPRING_W / 2 - 6 + 0.85 * v * SPRING_AIR - PW / 2);
        const jumpable = airAbove(0) * v * 0.8 - PW;
        const cw = Math.min(reach, Math.round(Math.max(jumpable + 8, reach * (0.8 + rng.next() * 0.12))));
        return push({ kind: 'pit', x: cx, w: cw, h: 0, chasm: true }) + speed(cx) * SPRING_AIR * 0.25;
      }
      case 'b':
      case 'c':
      case 'C': {
        const top = byLevel(d, [34, 44, 54, 62, 70]);
        const h = code === 'c' ? rng.int(18, 28) : code === 'C' ? rng.int(top - 8, top) : rng.int(18, top);
        // The runner must clear the block's top with its whole width while above it.
        const most = airAbove(h + 6) * v * 0.8 - PW;
        return push({ kind: 'block', x, w: Math.max(14, Math.min(rng.int(16, byLevel(d, [30, 44, 56, 68, 80])), most)), h });
      }
      case 'R': {
        // A rooftop: right past a gap, a little higher or lower than the last one.
        const h = joined && obstacles.at(-1)?.gap ? Math.max(22, Math.min(46, roofH + rng.int(-16, 16))) : rng.int(22, 38);
        roofH = h;
        // Long enough to land, run a stretch and leap again at the speed by then.
        return push({ kind: 'block', x, w: v * (0.65 + rng.next() * 0.25), h, roof: true });
      }
      case 'q':
      case 'p':
      case 'P': {
        // A full jump crosses it with a fifth of its flight to spare; off a roof, a jump from the
        // roof's height to the next roof (or the ground) a quarter.
        const from = joined && obstacles.at(-1)?.roof ? roofH : 0;
        const most = from ? airFrom(from, next === 'R' ? Math.min(46, from + 16) : 0) * v * 0.75 - PW : airAbove(0) * v * 0.8 - PW;
        const lo = byLevel(d, [40, 46, 56, 64, 72]);
        const hi = byLevel(d, [60, 84, 110, 130, 150]);
        const w = code === 'p' ? rng.int(lo, (lo + hi) >> 1) : code === 'P' ? most * 0.95 : rng.int(lo, hi);
        return push({ kind: 'pit', x, w: Math.min(w, most), h: 0, gap: !!from });
      }
      case '=':
        // A bar is ducked under: passing it must fit inside one swiped duck.
        return push({ kind: 'bar', x, w: Math.min(rng.int(30, byLevel(d, [40, 56, 80, 95, 110])), (SWIPE_DUCK_S - 0.2) * v - PW), h: 0 });
      case 'T':
        // Long: a duck started before it lasts as long as you stay under its roof.
        return push({ kind: 'tunnel', x, w: rng.int(110, byLevel(d, [150, 170, 200, 230, 260])), h: 0 });
      case 'o':
        // A barrel rolling at you: it meets you over its slot, closing faster than a crate.
        return push({ kind: 'barrel', x, w: BARREL, h: 0, k: -(0.25 + rng.next() * 0.2) });
      default: {
        // A bird flying your way, slower: low ones are jumped, high ones (Hard and up) ducked; a diver
        // starts high and drops low as it closes in. It closes in slower than a crate, so both fit inside
        // a full jump or a swiped duck.
        const dive = code === 'd' || (code === 'B' && kind === 'divers' && rng.chance(0.6));
        const high = code === '^' || dive || (code === 'B' && d >= 3 && rng.chance(0.5));
        const o: Obstacle = { kind: 'bird', x, w: BIRD_W, h: high ? BAR_GAP : LOW_BIRD, k: 0.2 + rng.next() * 0.2 };
        if (dive) o.dive = true;
        return push(o);
      }
    }
  }

  /** Lay a run of pieces from `x`, spaced as marked; returns where the next piece may start. */
  function layRun(run: SectionPiece[], x0: number): number {
    let x = x0;
    run.forEach(({ piece, after }, k) => {
      const end = lay(piece, x, k > 0 && run[k - 1].after === 'none', after === 'none' ? (run[k + 1]?.piece ?? '') : '');
      x = after === 'none' ? end : end + room(end, after === 'tight');
    });
    return x;
  }

  const sections = rng.shuffle(sectionsAt(d).slice()).slice(0, sectionsFor(d));
  const at = sections.map((_, k) => length * (0.15 + (0.65 * (k + 0.5)) / sections.length));
  const spliced: string[] = [];
  let x = 700 * pace; // a calm start: the first obstacle is a few seconds away
  let last: Piece | '' = '';
  while (x < length - 300 * pace) {
    if (spliced.length < sections.length && x >= at[spliced.length]) {
      const sec = sections[spliced.length];
      spliced.push(sec.id);
      x = layRun(parseSection(sec), x);
      continue;
    }
    let piece = rng.pick(pool);
    if (piece === last && piece !== 'block' && rng.chance(0.5)) piece = 'block';
    last = piece;
    if (piece === 'roofs') x = layRun(parseSection({ id: '', min: 1, max: 5, pieces: rng.chance(0.5) ? 'R+p+R' : 'R+p+R+p+R' }), x);
    else x = layRun([{ piece: CODE[piece], after: 'normal' }], x);
  }

  const coins: Coin[] = [];
  // No coins on a spring's flight (it flies itself, so they'd be free), between two roofs, or past the
  // finish line (a section can run past it).
  const spots = obstacles
    .map((_, i) => i)
    .filter(
      (i) => obstacles[i].kind !== 'spring' && !obstacles[i].chasm && !obstacles[i].gap && obstacles[i].x + obstacles[i].w < length - 60,
    );
  const slots = rng.shuffle(spots).slice(0, groupsFor(d));
  slots.forEach((i, g) => {
    const o = obstacles[i];
    const v = speed(o.x);
    const mid = o.x + o.w / 2;
    for (let k = 0; k < GROUP; k++) {
      const t = (k - (GROUP - 1) / 2) * 0.1;
      if (o.kind === 'bar' || o.kind === 'tunnel' || (o.kind === 'bird' && o.h === BAR_GAP && !o.dive))
        // Under a bar, a tunnel or a high bird: a low line.
        coins.push({ x: o.x + (o.w * (k + 0.5)) / GROUP, y: 8, taken: false, g });
      // Along a roof: a line on top, past where the hop up lands and before the leap off its end.
      else if (o.roof) coins.push({ x: o.x + o.w * (0.3 + (0.35 * (k + 0.5)) / GROUP), y: o.h + 8, taken: false, g });
      // Elsewhere: along a full jump whose top is over the obstacle.
      else coins.push({ x: mid + v * t, y: APEX - 0.5 * GRAVITY * t * t + PH / 2, taken: false, g });
    }
  });
  // Groups the obstacles can't hold (short tracks, many springs): a low coin road on the calm start.
  for (let i = slots.length; i < groupsFor(d); i++)
    for (let k = 0; k < GROUP; k++) coins.push({ x: 90 + (i - slots.length) * 72 + k * 16, y: 10, taken: false, g: i });
  coins.sort((a, b) => a.x - b.x);
  return { pace, length, obstacles, coins, sections: spliced };
}

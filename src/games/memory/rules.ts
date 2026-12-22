import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { holesOf, SHAPES, type Shape } from './pack';

/** Points per lit tile found, for a round without a wrong tap, and per second left on a round's clock. */
export const TILE_POINTS = 10;
export const PERFECT_POINTS = 50;
export const SPEED_POINTS = 10;
/** A golden tile found: extra points and seconds on the round's clock. */
export const GOLD_POINTS = 15;
export const GOLD_S = 1;
export const LIVES = 3;
/** The round banner before the tiles light up. */
export const INTRO_S = 0.7;
/** The cheer after a round, and the reveal of the missed tiles after the clock ran out. */
const GOOD_S = 0.8;
const LATE_S = 1.4;
/** Moving grids: how long the board takes to slide, turn or flip, once the tiles go dark. */
export const MOVE_S = 0.6;
/** Sequenced rounds (flicker, trail): tiles light one after another, this far apart, each for a moment. */
const gapFor = (d: Difficulty) => byLevel(d, [0.32, 0.3, 0.27, 0.24, 0.22]);
const onFor = (d: Difficulty) => byLevel(d, [0.7, 0.62, 0.56, 0.5, 0.45]);

/**
 * Correct tiles in a row (a wrong tile or a timeout ends it) unlock: extra seconds on the clock,
 * then a longer look at the next round, then a heart back, then double points per tile.
 */
export const STREAK_TIERS = [6, 12, 20, 32] as const;
export type Power = 'time' | 'look' | 'heart' | 'double';
const POWERS: readonly Power[] = ['time', 'look', 'heart', 'double'];
export const TIME_BONUS = 2;
export const LOOK = 1.5;

export type KindId = 'classic' | 'shapes' | 'shift' | 'decoys' | 'flicker' | 'quick' | 'mirror' | 'trail' | 'spin';
export const KINDS: readonly (Kind & { id: KindId })[] = [
  { id: 'classic', weight: 1.2 },
  { id: 'shapes', weight: 1.2 },
  { id: 'shift', min: 2 },
  { id: 'decoys', min: 2 },
  { id: 'mirror', min: 2 },
  { id: 'flicker', min: 3 },
  { id: 'trail', min: 3 },
  { id: 'quick' },
  { id: 'spin', min: 4 },
];

/** A second modifier stacked on the kind at the top levels. */
export type TwistId = 'quick' | 'decoys' | 'slide' | 'flip';
const TWISTS: readonly TwistId[] = ['quick', 'decoys', 'slide', 'flip'];
/** Lowest level that stacks a twist on every kind. */
export const TWIST_MIN: Difficulty = 4;
/** Kinds on a full square grid that stays put: only these can take a moving twist. */
const STILL_SQUARE: ReadonlySet<KindId> = new Set(['classic', 'decoys', 'flicker', 'quick', 'trail']);

/** The twists that make sense on top of a kind. */
export function twistsFor(kind: KindId): TwistId[] {
  return TWISTS.filter((t) => (t === 'quick' ? kind !== 'quick' : t === 'decoys' ? kind !== 'decoys' : STILL_SQUARE.has(kind)));
}

/** Quick looks show the tiles for this share of the usual time. */
const QUICK = 0.7;

/** Tiles per side of the square grid. */
export const sideFor = (d: Difficulty) => byLevel(d, [4, 5, 5, 6, 6]);
/** Rounds to clear; each one lights one tile more than the last. */
export const roundsFor = (d: Difficulty) => byLevel(d, [4, 5, 6, 6, 6]);
/**
 * Lit tiles in the first round. The last round tops out at 11 tiles: past about 9, almost nobody holds
 * them all after one look, so a Master clear leans on the hearts, not on superhuman recall.
 */
const startFor = (d: Difficulty) => byLevel(d, [3, 4, 4, 5, 6]);
/** Lit tiles in round `r` (1-based). */
export const tilesIn = (d: Difficulty, r: number) => startFor(d) + r - 1;
/** Seconds the tiles stay lit in the first round, and how much longer in each one after (it lights one more tile). */
export const showFor = (d: Difficulty) => byLevel(d, [1.6, 1.4, 1.25, 1.15, 1.05]);
export const SHOW_MORE = 0.08;
/** Seconds on the clock to tap `k` tiles back once they go dark. */
const limitFor = (d: Difficulty, k: number) => byLevel(d, [2, 2, 1.8, 1.6, 1.4]) + byLevel(d, [0.8, 0.75, 0.7, 0.65, 0.6]) * k;
/** Golden tiles in round `r`: one from the second round on. */
const goldsIn = (r: number) => (r >= 2 ? 1 : 0);
/** Seconds per tile of a run good for two stars (one round may be missed), and for three. */
const twoTap = (d: Difficulty) => byLevel(d, [1, 0.9, 0.8, 0.7, 0.65]);
export const threeTap = (d: Difficulty) => byLevel(d, [0.55, 0.5, 0.45, 0.42, 0.4]);

/** How the board moves once the tiles go dark: slide one step (wrapping), turn a quarter, or flip over. */
export type Move = { type: 'slide'; dir: number } | { type: 'turn'; dir: 1 | -1 } | { type: 'flip'; dir: 0 | 1 };

type Phase = 'intro' | 'show' | 'move' | 'input' | 'good' | 'late' | 'done';

export interface State {
  d: Difficulty;
  kind: KindId;
  twist: TwistId | null;
  /** The hand-made shape of an odd grid, if one was dealt. */
  shape: string | null;
  /** Tiles per side; tile `i` is at column `i % side`, row `floor(i / side)`. */
  side: number;
  /** Tiles cut out of the grid's shape (never lit, can't be tapped). */
  hole: boolean[];
  rounds: number;
  /** 1-based. */
  round: number;
  /** The lit tiles of every round (where they light up), its golden ones and decoys, dealt up front so the seed decides the whole level. */
  patterns: number[][];
  golds: number[][];
  decoys: number[][];
  /** The order each round's tiles light up in (sequenced rounds show it; a trail is tapped back in it). */
  flicks: number[][];
  /** How the board moves each round after the show (null: it stays put). */
  moves: (Move | null)[];
  /** Sequenced rounds: seconds between two tiles lighting up, and how long each stays lit. */
  gap: number;
  on: number;
  /** This round: which tiles are lit (where they are now), golden, decoys, found, and tapped wrong. */
  lit: boolean[];
  gold: boolean[];
  decoy: boolean[];
  found: boolean[];
  miss: boolean[];
  /** This round's tiles in the order they lit up, where they are now. */
  order: number[];
  /** Lit tiles still to find this round. */
  left: number;
  phase: Phase;
  /** Seconds into the current phase. */
  t: number;
  /** How long this round's tiles show. */
  show: number;
  /** This round's clock (seconds), once the tiles go dark. */
  limit: number;
  /** Seconds banked for the next round's clock, and the next round's longer look. */
  bank: number;
  look: number;
  /** Wrong taps this round. */
  slips: number;
  lives: number;
  /** Correct tiles in a row, the milestone reached, and the power the last tap unlocked. */
  streak: number;
  tier: number;
  unlocked: Power | null;
  score: number;
  /** Each finished round: true if every tile was found, false if its clock ran out. */
  cleared: boolean[];
  /** Bonuses of the last round cleared, for the game to show. */
  perfect: number;
  speed: number;
}

/** The tile one step over in direction `dir`, wrapping around the grid. */
export function slide(side: number, i: number, dir: number): number {
  const c = i % side;
  const r = Math.floor(i / side);
  const dc = dir === 1 ? 1 : dir === 3 ? -1 : 0;
  const dr = dir === 2 ? 1 : dir === 0 ? -1 : 0;
  return ((r + dr + side) % side) * side + ((c + dc + side) % side);
}

/** Where tile `i` lands when the board makes move `m`. */
export function moveTile(side: number, i: number, m: Move): number {
  const c = i % side;
  const r = Math.floor(i / side);
  const e = side - 1;
  if (m.type === 'slide') return slide(side, i, m.dir);
  if (m.type === 'turn') return m.dir === 1 ? c * side + (e - r) : (e - c) * side + r;
  return m.dir === 0 ? r * side + (e - c) : (e - r) * side + c;
}

/** Kinds whose tiles light one after another. */
export const sequenced = (kind: KindId) => kind === 'flicker' || kind === 'trail';

/** When tile `order` (its place in the round's light-up order) is lit during a sequenced show. */
export const flickAt = (s: Pick<State, 'gap'>, order: number) => order * s.gap;

/** How long round `r`'s tiles show: longer for sequenced rounds, and after a longer-look reward. */
function showLen(s: State, r: number) {
  const show = showFor(s.d) + (r - 1) * SHOW_MORE;
  const base = sequenced(s.kind)
    ? Math.max(show, flickAt(s, s.patterns[r - 1].length - 1) + s.on)
    : show * (s.kind === 'quick' || s.twist === 'quick' ? QUICK : 1);
  return base * s.look;
}

/** Light round `r`'s pattern. */
function deal(s: State, r: number) {
  const n = s.side * s.side;
  s.round = r;
  const mark = (list: number[]) => {
    const a = new Array<boolean>(n).fill(false);
    for (const i of list) a[i] = true;
    return a;
  };
  s.lit = mark(s.patterns[r - 1]);
  s.gold = mark(s.golds[r - 1]);
  s.decoy = mark(s.decoys[r - 1]);
  s.order = [...s.flicks[r - 1]];
  s.found = new Array<boolean>(n).fill(false);
  s.miss = new Array<boolean>(n).fill(false);
  s.left = s.patterns[r - 1].length;
  s.limit = limitFor(s.d, s.left) + s.bank;
  s.bank = 0;
  s.show = showLen(s, r);
  s.look = 1;
  s.slips = 0;
  s.phase = 'intro';
  s.t = 0;
}

/** The tiles an odd grid needs to keep for level `d`: twice its biggest round. */
const needFor = (d: Difficulty) => 2 * tilesIn(d, roundsFor(d));

/** Does a hand-made shape suit level `d` (square, and enough tiles)? */
export const fits = (shape: Shape, d: Difficulty) =>
  holesOf(shape).filter((h) => !h).length >= needFor(d) && shape.art.every((row) => row.length === shape.art.length);

/** The hand-made shapes that can be dealt at level `d`. */
export const shapesAt = (d: Difficulty) => SHAPES.filter((p) => d >= p.min && d <= p.max && fits(p, d));

/**
 * A generated odd grid one size up: the corners cut off (an octagon), then a few holes punched in a
 * four-way mirror pattern (the hand-made shapes read best when symmetric), keeping enough tiles.
 */
function carve(d: Difficulty, rng: Rng, side: number): boolean[] {
  const hole = new Array<boolean>(side * side).fill(false);
  const m = (side - 1) / 2;
  const cut = m + (side >= 6 ? 1 : 1.5);
  for (let i = 0; i < side * side; i++) if (Math.abs((i % side) - m) + Math.abs(Math.floor(i / side) - m) > cut) hole[i] = true;
  const e = side - 1;
  const orbit = (i: number) => {
    const c = i % side;
    const r = Math.floor(i / side);
    return [...new Set([r * side + c, r * side + e - c, (e - r) * side + c, (e - r) * side + e - c])];
  };
  const punches = rng.int(1, 3);
  for (let p = 0; p < punches; p++) {
    const tiles = [...hole.keys()].filter((i) => !hole[i]);
    const o = orbit(rng.pick(tiles));
    if (tiles.length - o.length >= needFor(d)) for (const i of o) hole[i] = true;
  }
  return hole;
}

/** A path of `k` tiles through side-by-side neighbours (a randomised depth-first walk). */
function trailPath(rng: Rng, side: number, hole: boolean[], k: number): number[] {
  const tiles = [...hole.keys()].filter((i) => !hole[i]);
  const near = (i: number) =>
    [0, 1, 2, 3]
      .filter((dir) => (dir === 1 ? i % side < side - 1 : dir === 3 ? i % side > 0 : dir === 0 ? i >= side : i < side * (side - 1)))
      .map((dir) => slide(side, i, dir))
      .filter((j) => !hole[j]);
  let best: number[] = [];
  for (let tries = 0; tries < 20; tries++) {
    const path = [rng.pick(tiles)];
    const on = new Set(path);
    let budget = 400;
    const walk = (): boolean => {
      if (path.length >= k) return true;
      if (budget-- <= 0) return false;
      for (const j of rng.shuffle(near(path[path.length - 1]))) {
        if (on.has(j)) continue;
        path.push(j);
        on.add(j);
        if (walk()) return true;
        path.pop();
        on.delete(j);
      }
      return false;
    };
    if (walk()) return path;
    if (path.length > best.length) best = [...path];
  }
  return best;
}

/** A random move of a type. */
function randomMove(rng: Rng, type: Move['type']): Move {
  if (type === 'slide') return { type, dir: rng.int(0, 3) };
  if (type === 'turn') return { type, dir: rng.chance(0.5) ? 1 : -1 };
  return { type, dir: rng.chance(0.5) ? 0 : 1 };
}

const MOVE_OF: Partial<Record<KindId | TwistId, Move['type']>> = {
  shift: 'slide',
  slide: 'slide',
  mirror: 'flip',
  flip: 'flip',
  spin: 'turn',
};

export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, twistId?: TwistId | null): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const twist = twistId !== undefined ? twistId : d >= TWIST_MIN ? rng.pick(twistsFor(kind)) : null;
  let side = sideFor(d);
  let hole = new Array<boolean>(side * side).fill(false);
  let shape: string | null = null;
  if (kind === 'shapes') {
    const pack = shapesAt(d);
    if (pack.length && rng.chance(0.6)) {
      const p = rng.pick(pack);
      shape = p.id;
      side = p.art.length;
      hole = holesOf(p);
    } else {
      side = sideFor(d) + 1;
      hole = carve(d, rng, side);
    }
  }
  return dealRounds(d, rng, kind, twist, side, hole, shape);
}

/** A level on a hand-made shape (tests deal every one). */
export function createOnShape(d: Difficulty, rng: Rng, shape: Shape): State {
  return dealRounds(d, rng, 'shapes', null, shape.art.length, holesOf(shape), shape.id);
}

function dealRounds(
  d: Difficulty,
  rng: Rng,
  kind: KindId,
  twist: TwistId | null,
  side: number,
  hole: boolean[],
  shape: string | null,
): State {
  const rounds = roundsFor(d);
  const tiles = [...Array(side * side).keys()].filter((i) => !hole[i]);
  const patterns: number[][] = [];
  const golds: number[][] = [];
  const flicks: number[][] = [];
  const decoys: number[][] = [];
  const moves: (Move | null)[] = [];
  const moveType = MOVE_OF[kind] ?? (twist ? MOVE_OF[twist] : undefined);
  for (let r = 1; r <= rounds; r++) {
    const k = tilesIn(d, r);
    const extra = kind === 'decoys' || twist === 'decoys' ? Math.max(1, Math.floor(k / 3)) : 0;
    const lit = kind === 'trail' ? trailPath(rng, side, hole, k) : rng.shuffle([...tiles]).slice(0, k);
    const rest = rng.shuffle(tiles.filter((i) => !lit.includes(i)));
    patterns.push([...lit].sort((a, b) => a - b));
    flicks.push(lit);
    decoys.push(rest.slice(0, extra).sort((a, b) => a - b));
    golds.push(lit.slice(0, goldsIn(r)).sort((a, b) => a - b));
    moves.push(moveType ? randomMove(rng, moveType) : null);
  }
  const quick = twist === 'quick' ? QUICK : 1;
  const s: State = {
    d,
    kind,
    twist,
    shape,
    side,
    hole,
    rounds,
    round: 1,
    patterns,
    golds,
    flicks,
    decoys,
    moves,
    gap: gapFor(d) * quick,
    on: onFor(d) * quick,
    lit: [],
    gold: [],
    decoy: [],
    found: [],
    miss: [],
    order: [],
    left: 0,
    phase: 'intro',
    t: 0,
    show: 0,
    limit: 0,
    bank: 0,
    look: 1,
    slips: 0,
    lives: LIVES,
    streak: 0,
    tier: 0,
    unlocked: null,
    score: 0,
    cleared: [],
    perfect: 0,
    speed: 0,
  };
  deal(s, 1);
  return s;
}

/** Speed bonus for a round cleared with `left` seconds on its clock. */
const speedBonus = (left: number) => Math.floor(Math.max(0, left) * SPEED_POINTS);

/** Every tile of the level. */
export function tileCount(d: Difficulty): number {
  let n = 0;
  for (let r = 1; r <= roundsFor(d); r++) n += tilesIn(d, r);
  return n;
}

/**
 * Score of a run with no wrong tap that taps each tile `tap` seconds after the previous one (or the
 * tiles going dark), finding the usual golden tiles (one a round from the second). With `streak`,
 * the unbroken streak's rewards count too (the extra seconds, the heart paid as points, double tiles).
 */
function scoreAt(d: Difficulty, tap: number, perfectRounds = roundsFor(d), streak = true): number {
  let total = perfectRounds * PERFECT_POINTS;
  let run = 0;
  for (let r = 1; r <= roundsFor(d); r++) {
    const k = tilesIn(d, r);
    const golds = goldsIn(r);
    let bonus = 0;
    for (let t = 0; t < k; t++) {
      run++;
      total += TILE_POINTS * (streak && run > STREAK_TIERS[3] ? 2 : 1);
      if (streak && run === STREAK_TIERS[0]) bonus += TIME_BONUS;
      if (streak && run === STREAK_TIERS[2]) total += PERFECT_POINTS;
    }
    total += speedBonus(limitFor(d, k) + golds * GOLD_S + bonus - k * tap) + golds * GOLD_POINTS;
  }
  return total;
}

/** Score thresholds for two stars (a steady run that may miss a round) and three (a fast, perfect streak). */
export const goals = (d: Difficulty): [number, number] => [scoreAt(d, twoTap(d), roundsFor(d) - 1, false), scoreAt(d, threeTap(d))];

/** Roughly how long a run takes, tapping a tile every `tap` seconds. */
export function runSeconds(d: Difficulty, tap = 0.7): number {
  let total = 0;
  for (let r = 1; r <= roundsFor(d); r++) total += INTRO_S + showFor(d) + (r - 1) * SHOW_MORE + tilesIn(d, r) * tap + GOOD_S;
  return total;
}

/** Seconds left on the round's clock (the full clock until the tiles go dark and the board settles). */
export function clockLeft(s: State): number {
  if (s.phase === 'input') return Math.max(0, s.limit - s.t);
  return s.phase === 'intro' || s.phase === 'show' || s.phase === 'move' ? s.limit : 0;
}

/** Turn on a streak power (also used by tests). 'double' needs nothing: tiles score double from then on. */
export function grant(s: State, p: Power) {
  if (p === 'time') {
    if (s.phase === 'input' && s.left > 0) s.limit += TIME_BONUS;
    else s.bank += TIME_BONUS;
  } else if (p === 'look') s.look = LOOK;
  else if (p === 'heart') {
    if (s.lives < LIVES) s.lives++;
    else s.score += PERFECT_POINTS;
  }
}

/** Points for the next tile found: double once the streak reached its top tier. */
export const tilePoints = (s: State) => TILE_POINTS * (s.tier >= STREAK_TIERS.length ? 2 : 1);

export type PressResult = '' | 'hit' | 'round' | 'win' | 'slip' | 'lose';

function slip(s: State): PressResult {
  s.slips++;
  s.lives--;
  s.streak = s.tier = 0;
  if (s.lives > 0) return 'slip';
  s.phase = 'done';
  return 'lose';
}

/**
 * Tap tile `i` while the tiles are dark. Holes, tiles already found or already tapped wrong are
 * ignored. On a trail, a lit tile tapped out of turn is a slip too (but stays to be found).
 */
export function press(s: State, i: number): PressResult {
  s.unlocked = null;
  if (s.phase !== 'input' || i < 0 || i >= s.lit.length || s.hole[i] || s.found[i] || s.miss[i]) return '';
  if (!s.lit[i]) {
    s.miss[i] = true;
    return slip(s);
  }
  if (s.kind === 'trail' && s.order.find((k) => !s.found[k]) !== i) return slip(s);
  s.found[i] = true;
  s.left--;
  s.score += tilePoints(s);
  if (s.gold[i]) {
    s.score += GOLD_POINTS;
    s.limit += GOLD_S;
  }
  s.streak++;
  if (s.tier < STREAK_TIERS.length && s.streak >= STREAK_TIERS[s.tier]) {
    s.unlocked = POWERS[s.tier++];
    grant(s, s.unlocked);
  }
  if (s.left > 0) return 'hit';
  s.perfect = s.slips ? 0 : PERFECT_POINTS;
  s.speed = speedBonus(s.limit - s.t);
  s.score += s.perfect + s.speed;
  s.cleared.push(true);
  s.t = 0;
  if (s.round >= s.rounds) {
    s.phase = 'done';
    return 'win';
  }
  s.phase = 'good';
  return 'round';
}

export interface StepEvents {
  /** The phase changed (the tiles lit up, went dark, the board moved, a new round began…). */
  phase: boolean;
  /**
   * The clock ran out: 'late' costs a heart and moves on to the next round, 'lose' was the last heart,
   * 'win' was the last round (with a heart to spare).
   */
  late: '' | 'late' | 'lose' | 'win';
}

/** Move the round's tiles with the board. */
function moveTiles(s: State) {
  const m = s.moves[s.round - 1];
  if (!m) return;
  const move = (a: boolean[]) => {
    const out = new Array<boolean>(a.length).fill(false);
    for (let i = 0; i < a.length; i++) if (a[i]) out[moveTile(s.side, i, m)] = true;
    return out;
  };
  s.lit = move(s.lit);
  s.gold = move(s.gold);
  s.order = s.order.map((i) => moveTile(s.side, i, m));
}

/** Advance by `dt` seconds: the banner, the lit tiles, the move, the round's clock and the pauses between rounds. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = { phase: false, late: '' };
  if (s.phase === 'done') return ev;
  s.t += dt;
  const to = (p: Phase) => {
    s.phase = p;
    s.t = 0;
    ev.phase = true;
  };
  switch (s.phase) {
    case 'intro':
      if (s.t >= INTRO_S) to('show');
      break;
    case 'show':
      if (s.t >= s.show) to(s.moves[s.round - 1] ? 'move' : 'input');
      break;
    case 'move':
      if (s.t >= MOVE_S) {
        moveTiles(s);
        to('input');
      }
      break;
    case 'input':
      if (s.t >= s.limit) {
        s.lives--;
        s.streak = s.tier = 0;
        s.cleared.push(false);
        if (s.lives <= 0) {
          to('done');
          ev.late = 'lose';
        } else if (s.round >= s.rounds) {
          to('done');
          ev.late = 'win';
        } else {
          to('late');
          ev.late = 'late';
        }
      }
      break;
    case 'good':
      if (s.t >= GOOD_S) {
        deal(s, s.round + 1);
        ev.phase = true;
      }
      break;
    case 'late':
      if (s.t >= LATE_S) {
        deal(s, s.round + 1);
        ev.phase = true;
      }
      break;
  }
  return ev;
}

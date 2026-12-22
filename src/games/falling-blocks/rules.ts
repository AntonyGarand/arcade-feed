import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { PACK, packAt, type Layout } from './pack';

export const COLS = 10;
export const ROWS = 20;
/** Cell value of a garbage block (pieces leave 0–6). */
export const GARBAGE = 7;
/** Cell value of a bomb in the rubble: clearing its row blows up the rows next to it too. */
export const BOMB = 8;
/** Shape index of the bomb piece (a combo reward): where it lands, it blasts three rows away. */
export const BOMB_PIECE = 7;
/** Points per row blown up by a bomb. */
export const BLAST_POINTS = 150;
/** Clears in a row that fire a combo event: slow fall, a bomb piece, two bomb pieces. */
export const COMBO_TIERS = [3, 6, 10] as const;
export type Reward = 'slow' | 'bomb' | 'bombs';
const REWARDS: readonly Reward[] = ['slow', 'bomb', 'bombs'];
/** Pieces that fall at half speed after a slow-fall reward. */
const SLOW_PIECES = 8;
/** Bonus per earlier clear in the same combo. */
const COMBO_POINTS = 50;

/** The kinds of level: what the rubble looks like and how the board fights back. */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'well' },
  { id: 'dig' },
  { id: 'pack', weight: 2 },
  { id: 'rising', min: 2 },
  { id: 'bombs', min: 2 },
  { id: 'speed', min: 3 },
  { id: 'heavy', min: 3 },
  { id: 'fog', min: 3 },
  { id: 'siege', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['fog', 'fast', 'blind', 'deep', 'heavy'] as const;
export type TwistId = (typeof TWISTS)[number];
/** Twists that would repeat the kind, or that a kind can't take. */
const CLASH: Partial<Record<KindId, readonly TwistId[]>> = {
  fog: ['fog'],
  heavy: ['heavy'],
  speed: ['fast'],
  pack: ['deep'],
  dig: ['deep'],
  rising: ['deep'],
  siege: ['deep'],
};
/** The twists that can stack on a kind. */
export const twistsFor = (kind: KindId) => TWISTS.filter((t) => !CLASH[kind]?.includes(t));

/** Rising rubble: a new row pushes up from the bottom every this many pieces. */
export const riseFor = (d: Difficulty) => byLevel(d, [9, 8, 7, 6, 5]);
/** Siege: seconds between rows of rubble pushing up (each line cleared buys some time back). */
export const siegeFor = (d: Difficulty) => byLevel(d, [12, 10, 8, 6.5, 5]);
/** Seconds of siege time each cleared line gives back. */
const SIEGE_BACK = 1.5;
/** Seconds a grounded piece waits before it locks (each move or turn restarts it, a few times). */
const lockFor = (d: Difficulty) => byLevel(d, [0.5, 0.5, 0.45, 0.4, 0.34]);
const resetsFor = (d: Difficulty) => byLevel(d, [15, 15, 12, 10, 8]);
/** Points for clearing 1 to 5 lines at once (only a five-cell bar can clear five). */
export const LINE_POINTS = [0, 100, 300, 500, 800, 1100] as const;
/** Dig levels: seconds to dig out `rows` rows of rubble. */
export const digClockFor = (d: Difficulty, rows: number) => 30 + rows * byLevel(d, [20, 19, 18, 16, 15]);

export const goalFor = (d: Difficulty) => byLevel(d, [6, 10, 14, 17, 20]);
/** Dig levels: points for digging out with the whole clock left (the time left pays its share of them). */
export const digBonusFor = (d: Difficulty) => goalFor(d) * byLevel(d, [210, 210, 250, 260, 260]);
export const garbageFor = (d: Difficulty) => byLevel(d, [2, 5, 7, 9, 10]);
/** Seconds per row of fall. */
export const gravityFor = (d: Difficulty) => byLevel(d, [0.8, 0.55, 0.38, 0.24, 0.15]);
/** Fog: how many cells from the top of each column stay visible. */
export const FOG_DEPTH = 2;
/** Extra rows of rubble under the "deep" twist. */
const DEEP_ROWS = 2;

/** Cells of a shape in its spawn orientation inside an n×n box: `#` filled. */
const shape = (...rows: string[]) => ({
  n: rows.length,
  cells: rows.flatMap((r, y) => [...r].flatMap((ch, x): [number, number][] => (ch === '#' ? [[x, y]] : []))),
});

/** The seven four-cell shapes, the bomb (one cell) and five five-cell shapes for heavy levels. */
const SHAPES: { n: number; cells: [number, number][] }[] = [
  shape('....', '####', '....', '....'), // bar
  shape('##', '##'), // square
  shape('.#.', '###', '...'), // tee
  shape('.##', '##.', '...'), // step right
  shape('##.', '.##', '...'), // step left
  shape('#..', '###', '...'), // hook left
  shape('..#', '###', '...'), // hook right
  shape('#'), // bomb
  shape('##.', '##.', '#..'), // P
  shape('##.', '##.', '.#.'), // mirrored P
  shape('...#', '####', '....', '....'), // long hook right
  shape('#...', '####', '....', '....'), // long hook left
  shape('.....', '.....', '#####', '.....', '.....'), // long bar
];
/** Shape indices of the five-cell pieces. */
export const PENTAS = [8, 9, 10, 11, 12] as const;
/** Colour (0–6) a piece leaves in the grid: five-cell pieces reuse the seven piece colours. */
export const tint = (k: number) => (k < 7 ? k : (k - PENTAS[0]) % 7);

/** Cells of shape `k` turned `rot` quarter turns clockwise. */
export function shapeCells(k: number, rot: number): [number, number][] {
  const { n, cells } = SHAPES[k];
  let out = cells;
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) out = out.map(([x, y]) => [n - 1 - y, x]);
  return out;
}

export interface Piece {
  k: number;
  rot: number;
  x: number;
  y: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The second modifier (Expert and Master), or null. */
  twist: TwistId | null;
  /** The hand-made board of a pack level. */
  layout: Layout | null;
  /** Row-major, -1 = empty. */
  grid: number[];
  piece: Piece;
  /** Upcoming shapes (refilled one shuffled bag at a time). */
  queue: number[];
  lines: number;
  /** Lines to clear, or (dig levels) rows of rubble at the start. */
  goal: number;
  /** Dig levels: cleared when no rubble is left, lost when the `clock` (seconds left of `clock0`) runs out first. */
  dig: boolean;
  clock: number;
  clock0: number;
  score: number;
  gravity: number;
  fall: number;
  lock: number;
  resets: number;
  lockS: number;
  maxResets: number;
  rng: Rng;
  /** Lines cleared by consecutive clearing locks (a lock that clears nothing ends it), clearing locks in it, milestones reached. */
  combo: number;
  clears: number;
  tier: number;
  /** Pieces left that fall at half speed. */
  slow: number;
  /** Pieces locked so far (rising rubble comes every `rise` of them; 0: never). */
  pieces: number;
  rise: number;
  /** Siege: seconds between rising rows (0: none) and seconds left until the next. */
  siege: number;
  siegeLeft: number;
  /** Only the top of each column shows. */
  fog: boolean;
  /** Five-cell pieces join the bag. */
  heavy: boolean;
  /** The next piece is hidden. */
  blind: boolean;
}

export function fits(s: State, p: Piece): boolean {
  for (const [cx, cy] of shapeCells(p.k, p.rot)) {
    const x = p.x + cx;
    const y = p.y + cy;
    if (x < 0 || x >= COLS || y >= ROWS) return false;
    if (y >= 0 && s.grid[y * COLS + x] >= 0) return false;
  }
  return true;
}

/** A shuffled bag: the seven, plus three five-cell pieces on heavy levels. */
function bag(s: State): number[] {
  const out = [0, 1, 2, 3, 4, 5, 6];
  if (s.heavy) out.push(...s.rng.shuffle([...PENTAS]).slice(0, 3));
  return s.rng.shuffle(out);
}

function nextShape(s: State): number {
  if (s.queue.length < 2) s.queue.push(...bag(s));
  return s.queue.shift()!;
}

/** Put the next piece at the top. False when it doesn't fit (top-out). */
function spawn(s: State): boolean {
  const k = nextShape(s);
  s.piece = { k, rot: 0, x: k === 1 || k === BOMB_PIECE ? 4 : 3, y: 0 };
  s.fall = 0;
  s.lock = 0;
  s.resets = 0;
  return fits(s, s.piece);
}

/** A row of rubble with a hole (or two, when `ragged`), and a bomb in it now and then. */
function rubbleRow(rng: Rng, hole: number, ragged: boolean, bomb: number): number[] {
  const holes = new Set([hole]);
  if (ragged && rng.chance(0.5)) holes.add(rng.int(0, COLS - 1));
  const row: number[] = Array.from({ length: COLS }, (_, c) => (holes.has(c) ? -1 : GARBAGE));
  if (rng.chance(bomb)) {
    const at = rng.pick(row.flatMap((v, c) => (v >= 0 ? [c] : [])));
    row[at] = BOMB;
  }
  return row;
}

/** Odds of a bomb in each row of rubble, by kind. */
const bombOdds = (d: Difficulty, kind: KindId) => (kind === 'bombs' ? 0.5 : d >= 4 ? 0.12 : 0);

/** Is cell `i` part of the rubble (garbage or a bomb)? */
const isRubble = (v: number) => v === GARBAGE || v === BOMB;

/** Rows that still hold rubble. */
export const rubbleLeft = (s: State) => {
  let n = 0;
  for (let r = 0; r < ROWS; r++) if (s.grid.slice(r * COLS, r * COLS + COLS).some(isRubble)) n++;
  return n;
};

/** Progress towards the goal: lines cleared, or rubble rows dug out on dig levels. */
export const progress = (s: State) => (s.dig ? s.goal - rubbleLeft(s) : s.lines);

/** Fog: does cell `i` show? Only the top few cells of each column do. */
export function shown(s: State, i: number): boolean {
  if (!s.fog) return true;
  const c = i % COLS;
  let top = 0;
  while (top < ROWS && s.grid[top * COLS + c] < 0) top++;
  return Math.floor(i / COLS) < top + FOG_DEPTH;
}

/**
 * Rubble for a level: `rows` rows from the floor up, each with a hole or two. Dig rubble snakes: each
 * row's hole sits within two columns of the one under it, a winding channel to dig down (as the
 * hand-made "tunnel" and "staircase" boards do), with a stray second hole now and then.
 */
function rubble(grid: number[], rng: Rng, d: Difficulty, kind: KindId, rows: number, from = ROWS) {
  let well = rng.int(0, COLS - 1);
  let hole = rng.int(0, COLS - 1);
  for (let i = 1; i <= rows; i++) {
    const r = from - i;
    if (i % 3 === 1) well = rng.int(0, COLS - 1);
    let row: number[];
    if (kind === 'well') row = rubbleRow(rng, well, false, bombOdds(d, kind));
    else if (kind === 'dig') {
      hole = Math.min(COLS - 1, Math.max(0, hole + rng.int(-2, 2)));
      row = rubbleRow(rng, hole, d >= 3 && i > 3, bombOdds(d, kind));
    }
    // Higher garbage gets ragged: a second hole now and then.
    else row = rubbleRow(rng, rng.int(0, COLS - 1), i > 4, bombOdds(d, kind));
    for (let c = 0; c < COLS; c++) grid[r * COLS + c] = row[c];
  }
}

export interface LevelOptions {
  /** Force the twist (null: none); by default Expert and Master deal one. */
  twist?: TwistId | null;
  /** Force a pack layout by id (pack levels). */
  layout?: string;
}

/**
 * Deal a level: its kind (and twist at Expert and Master), rubble at the bottom (procedural, or a
 * hand-made pack board) and the first piece.
 */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, opts: LevelOptions = {}): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const layout = kind === 'pack' ? (PACK.find((p) => p.id === opts.layout) ?? rng.pick(packAt(d).length ? packAt(d) : PACK)) : null;
  const twist = opts.twist !== undefined ? opts.twist : d >= 4 ? rng.pick(twistsFor(kind)) : null;
  const grid: number[] = Array(COLS * ROWS).fill(-1);
  const deep = twist === 'deep' ? DEEP_ROWS : 0;
  if (layout) {
    layout.rows.forEach((line, j) => {
      const r = ROWS - layout.rows.length + j;
      for (let c = 0; c < COLS; c++) grid[r * COLS + c] = line[c] === '#' ? GARBAGE : line[c] === '*' ? BOMB : -1;
    });
  } else {
    // Rising rubble and sieges start lower: more comes up. Dig levels start deeper.
    const base = garbageFor(d);
    const rows = kind === 'rising' || kind === 'siege' ? Math.max(1, base - 3) : kind === 'dig' ? base + byLevel(d, [3, 1, 1, 0, 0]) : base;
    rubble(grid, rng, d, kind, rows + deep);
  }
  const dig = kind === 'dig' || kind === 'pack';
  const fast = twist === 'fast';
  const s: State = {
    d,
    kind,
    twist,
    layout,
    grid,
    piece: { k: 0, rot: 0, x: 3, y: 0 },
    queue: [],
    lines: 0,
    goal: goalFor(d),
    dig,
    clock: 0,
    clock0: 0,
    score: 0,
    // Speed-up starts slower and gets faster with every line.
    gravity: gravityFor(d) * (kind === 'speed' ? 1.5 : 1) * (fast ? 0.7 : 1),
    fall: 0,
    lock: 0,
    resets: 0,
    lockS: lockFor(d) * (fast ? 0.8 : 1),
    maxResets: resetsFor(d),
    rng,
    combo: 0,
    clears: 0,
    tier: 0,
    slow: 0,
    pieces: 0,
    rise: kind === 'rising' ? riseFor(d) : 0,
    siege: kind === 'siege' ? siegeFor(d) : 0,
    siegeLeft: kind === 'siege' ? siegeFor(d) : 0,
    fog: kind === 'fog' || twist === 'fog',
    heavy: kind === 'heavy' || twist === 'heavy',
    blind: twist === 'blind',
  };
  // Dig goals count the rubble rows.
  if (dig) {
    s.goal = rubbleLeft(s);
    s.clock = s.clock0 = digClockFor(d, s.goal);
  }
  spawn(s);
  return s;
}

const grounded = (s: State) => !fits(s, { ...s.piece, y: s.piece.y + 1 });

function touched(s: State) {
  if (grounded(s) && s.resets < s.maxResets) {
    s.lock = 0;
    s.resets++;
  }
}

export function move(s: State, dx: number): boolean {
  const p = { ...s.piece, x: s.piece.x + dx };
  if (!fits(s, p)) return false;
  s.piece = p;
  touched(s);
  return true;
}

/** Turn a quarter clockwise (dir 1) or counter-clockwise (-1), nudging sideways or up if blocked. */
export function rotate(s: State, dir: 1 | -1): boolean {
  for (const [dx, dy] of [
    [0, 0],
    [-1, 0],
    [1, 0],
    [-2, 0],
    [2, 0],
    [0, -1],
  ]) {
    const p = { ...s.piece, rot: (s.piece.rot + dir + 4) % 4, x: s.piece.x + dx, y: s.piece.y + dy };
    if (fits(s, p)) {
      s.piece = p;
      touched(s);
      return true;
    }
  }
  return false;
}

/** Rows the piece would fall before landing. */
export function dropDistance(s: State): number {
  let n = 0;
  while (fits(s, { ...s.piece, y: s.piece.y + n + 1 })) n++;
  return n;
}

export interface StepEvents {
  locked: boolean;
  /** Full rows cleared by the lock (indices before the clear). */
  cleared: number[];
  /** Rows blown up by bombs (indices before the clear; not in `cleared`). */
  blasted: number[];
  /** Where a bomb went off (a bomb piece, or a bomb cell in a cleared row). */
  booms: { x: number; y: number }[];
  /** Combo milestone reached by this lock (1-based, 0: none) and its reward. */
  tier: number;
  reward: Reward | null;
  /** A row of rubble rose from the bottom. */
  rose: boolean;
  /** Dig levels: the bonus for the seconds left on the clock. */
  bonus: number;
  /** Points for the rows cleared and blasted. */
  pts: number;
  won: boolean;
  over: boolean;
}

const none = (): StepEvents => ({
  locked: false,
  cleared: [],
  blasted: [],
  booms: [],
  tier: 0,
  reward: null,
  rose: false,
  bonus: 0,
  pts: 0,
  won: false,
  over: false,
});

const filled = (s: State, r: number) => s.grid.slice(r * COLS, r * COLS + COLS).some((v) => v >= 0);

/** Give a combo reward: slow fall, or bomb pieces next in line. */
export function grant(s: State, r: Reward) {
  if (r === 'slow') s.slow = SLOW_PIECES;
  else s.queue.unshift(...(r === 'bomb' ? [BOMB_PIECE] : [BOMB_PIECE, BOMB_PIECE]));
}

/** Push a row of rubble up from the bottom. False if the stack spills over the top. */
function rise(s: State): boolean {
  const spill = filled(s, 0);
  s.grid.splice(0, COLS);
  s.grid.push(...rubbleRow(s.rng, s.rng.int(0, COLS - 1), false, bombOdds(s.d, s.kind)));
  // A piece in the air rides up with the stack rather than sinking into it.
  if (!fits(s, s.piece) && fits(s, { ...s.piece, y: s.piece.y - 1 })) s.piece = { ...s.piece, y: s.piece.y - 1 };
  return !spill;
}

/** Fix the piece in place (or set off a bomb piece), clear full rows and blasts, count the combo, check the goal and bring the next piece. */
function lockPiece(s: State): StepEvents {
  const ev = none();
  ev.locked = true;
  let above = false;
  const blast = new Set<number>();
  if (s.piece.k === BOMB_PIECE) {
    // A bomb piece blows up its own row and the two under it.
    const y = Math.max(0, s.piece.y);
    ev.booms.push({ x: s.piece.x, y });
    for (let r = y; r < Math.min(ROWS, y + 3); r++) if (filled(s, r)) blast.add(r);
  } else
    for (const [cx, cy] of shapeCells(s.piece.k, s.piece.rot)) {
      const y = s.piece.y + cy;
      if (y < 0) above = true;
      else s.grid[y * COLS + s.piece.x + cx] = tint(s.piece.k);
    }
  for (let r = 0; r < ROWS; r++) {
    let full = true;
    for (let c = 0; c < COLS && full; c++) full = s.grid[r * COLS + c] >= 0;
    if (!full) continue;
    ev.cleared.push(r);
    // A bomb in a full row takes the rows next to it along.
    const b = s.grid.slice(r * COLS, r * COLS + COLS).indexOf(BOMB);
    if (b >= 0) {
      ev.booms.push({ x: b, y: r });
      for (const n of [r - 1, r + 1]) if (n >= 0 && n < ROWS && filled(s, n)) blast.add(n);
    }
  }
  for (const r of ev.cleared) blast.delete(r);
  ev.blasted = [...blast].sort((a, b) => a - b);
  const gone = new Set([...ev.cleared, ...ev.blasted]);
  const before = rubbleLeft(s);
  if (gone.size) {
    const keep = s.grid.filter((_, i) => !gone.has(Math.floor(i / COLS)));
    s.grid = [...Array<number>(gone.size * COLS).fill(-1), ...keep];
  }
  s.lines += gone.size;
  // Dig levels pay for rubble only (and the time left), so that stacking other lines never beats digging.
  if (!s.dig || rubbleLeft(s) < before) {
    ev.pts = LINE_POINTS[Math.min(5, ev.cleared.length)] + ev.blasted.length * BLAST_POINTS + COMBO_POINTS * s.clears;
    s.score += ev.pts;
  }
  // Combo: lines from locks that clear one after the other.
  if (gone.size) {
    s.clears++;
    s.combo += gone.size;
    if (s.tier < COMBO_TIERS.length && s.combo >= COMBO_TIERS[s.tier]) {
      ev.reward = REWARDS[s.tier];
      ev.tier = ++s.tier;
      grant(s, ev.reward);
    }
    if (s.kind === 'speed') s.gravity = Math.max(gravityFor(s.d) * 0.6, s.gravity * 0.93 ** gone.size);
    if (s.siege) s.siegeLeft = Math.min(s.siege, s.siegeLeft + SIEGE_BACK * gone.size);
  } else s.combo = s.clears = s.tier = 0;
  s.pieces++;
  if (s.slow > 0) s.slow--;
  if (s.dig ? rubbleLeft(s) === 0 : s.lines >= s.goal) {
    ev.won = true;
    if (s.dig) {
      ev.bonus = Math.round((Math.max(0, s.clock) / s.clock0) * digBonusFor(s.d));
      s.score += ev.bonus;
    }
  } else if (above) ev.over = true;
  else {
    if (s.rise && s.pieces % s.rise === 0) {
      ev.rose = true;
      if (!rise(s)) ev.over = true;
    }
    if (!ev.over && !spawn(s)) ev.over = true;
  }
  return ev;
}

/** One row down (soft drop): a point per row (none on dig levels, where time pays). Locks if it can't. */
export function softDrop(s: State): StepEvents {
  if (move0(s, 1)) {
    if (!s.dig) s.score += 1;
    s.fall = 0;
    return none();
  }
  return lockPiece(s);
}

/** Straight down and lock: two points per row (none on dig levels). */
export function hardDrop(s: State): StepEvents {
  const n = dropDistance(s);
  s.piece = { ...s.piece, y: s.piece.y + n };
  if (!s.dig) s.score += 2 * n;
  return lockPiece(s);
}

function move0(s: State, dy: number): boolean {
  const p = { ...s.piece, y: s.piece.y + dy };
  if (!fits(s, p)) return false;
  s.piece = p;
  return true;
}

/** Siege clock: when it runs out a row of rubble pushes up. */
export function siegeTick(s: State, dt: number): StepEvents {
  const ev = none();
  if (!s.siege) return ev;
  s.siegeLeft -= dt;
  if (s.siegeLeft > 0) return ev;
  s.siegeLeft += s.siege;
  ev.rose = true;
  if (!rise(s)) ev.over = true;
  return ev;
}

/** Gravity, lock delay, the siege clock and the dig clock. */
export function step(s: State, dt: number): StepEvents {
  if (s.dig) {
    s.clock -= dt;
    if (s.clock <= 0) {
      s.clock = 0;
      return { ...none(), over: true };
    }
  }
  const sieged = siegeTick(s, dt);
  if (sieged.rose) return sieged;
  if (grounded(s)) {
    s.lock += dt;
    if (s.lock >= s.lockS) return lockPiece(s);
    return none();
  }
  s.fall += dt;
  const g = s.gravity * (s.slow > 0 ? 2 : 1);
  while (s.fall >= g) {
    s.fall -= g;
    if (!move0(s, 1)) break;
  }
  return none();
}

import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { boardsFor } from './pack';

/** Rows of the well (the stick enters from above row 0). */
export const ROWS = 13;
/** Columns of a normal well, and of a narrow one. */
export const WIDE = 6;
const NARROW = 5;
/** Cell value of a wildcard gem: it counts as any colour in a line. */
export const WILD = 8;
/** Cell value of a bomb gem: where it lands, it blasts the 3×3 around it. */
export const BOMB = 9;
/** Gems in a stick, top to bottom. */
export const STICK = 3;
/** Gems in a line that clear. */
const RUN = 3;
/** Points per gem cleared (times the cascade step), per gem cracked open, per gem blasted. */
export const GEM_POINTS = 10;
export const CRACK_POINTS = 15;
export const BLAST_POINTS = 15;
/** Bonus per earlier clearing stick in the same combo. */
const COMBO_POINTS = 20;
/** Gems cleared by sticks in a row that fire a combo event: slow time, a bomb gem, a rainbow stick. */
export const COMBO_TIERS = [9, 18, 30] as const;
/** A cascade this deep (clears in one drop) puts a wild gem in the next stick. */
export const CASCADE_WILD = 3;
export type Reward = 'slow' | 'bomb' | 'rainbow' | 'wild';
const REWARDS: readonly Reward[] = ['slow', 'bomb', 'rainbow'];
/** Sticks that fall at half speed after a slow-time reward. */
const SLOW_STICKS = 6;
/** Gravity gets a step faster every this many gems cleared, down to `FLOOR` of the start. */
const SPEED_EVERY = 6;
const SPEED_STEP = 0.94;
const FLOOR = 0.45;
/** Seconds a grounded stick waits before it locks (each move or cycle restarts it, a few times). */
const LOCK_S = 0.45;
const MAX_RESETS = 12;

/** The kinds of level: the start board and how the well fights back. */
export const KINDS = [
  { id: 'rubble', weight: 2 },
  { id: 'scatter' },
  { id: 'wild' },
  { id: 'rising', min: 2 },
  { id: 'locked', min: 2 },
  { id: 'narrow', min: 2 },
  { id: 'colours', min: 3 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** Gems to clear. */
export const goalFor = (d: Difficulty) => byLevel(d, [24, 36, 50, 66, 90]);
/** Gem colours in play (one more on an extra-colour level). */
export const coloursFor = (d: Difficulty) => byLevel(d, [4, 4, 5, 5, 6]);
/** Seconds per row of fall at the start. */
export const gravityFor = (d: Difficulty) => byLevel(d, [0.85, 0.62, 0.46, 0.34, 0.24]);
/** Rows of generated rubble at the bottom. */
const rubbleFor = (d: Difficulty) => byLevel(d, [2, 3, 4, 4, 5]);
/** Rising garbage: a new row pushes up every this many sticks. */
export const riseFor = (d: Difficulty) => byLevel(d, [9, 8, 8, 7, 7]);
/** Share of the rubble that starts locked on a locked level. */
const lockedFor = (d: Difficulty) => byLevel(d, [0.25, 0.3, 0.35, 0.4, 0.45]);
/** Odds a stick carries a wild gem, and a bomb gem, on a wild level. */
const wildOdds = (d: Difficulty) => byLevel(d, [0.3, 0.26, 0.22, 0.2, 0.18]);
const bombOdds = (d: Difficulty) => byLevel(d, [0.1, 0.09, 0.08, 0.07, 0.06]);

/** The grid of a well: row-major cells (-1 empty, 0–5 colours, WILD, BOMB) and lock marks. */
export interface Board {
  cols: number;
  cells: number[];
  /** 1: a locked gem (a first clear cracks it open, a second clears it). */
  lock: number[];
}

interface Stick {
  x: number;
  /** Row of the bottom gem (the other two are above it). */
  y: number;
  /** Gems top to bottom. */
  gems: number[];
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** Id of the pack board on a rubble level. */
  board: string;
  b: Board;
  colours: number;
  stick: Stick;
  /** Upcoming sticks (the first one shows as "next"). */
  queue: number[][];
  cleared: number;
  goal: number;
  score: number;
  gravity: number;
  fall: number;
  lock: number;
  resets: number;
  rng: Rng;
  /** Gems cleared by consecutive clearing sticks, clearing sticks in it, milestones reached. */
  combo: number;
  clears: number;
  tier: number;
  /** Sticks left at half speed. */
  slow: number;
  sticks: number;
  /** Sticks per rising row (0: never). */
  rise: number;
}

const at = (b: Board, x: number, y: number) => (x < 0 || x >= b.cols || y < 0 || y >= ROWS ? -2 : b.cells[y * b.cols + x]);

/** Whether colour `c` fits gem `v` in a line (wilds fit any colour). */
const fitsColour = (v: number, c: number) => v === c || v === WILD;

/** All gems in a line of three or more (rows, columns, diagonals), as cell indices. */
export function findRuns(b: Board, colours: number): Set<number> {
  const out = new Set<number>();
  const dirs = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < b.cols; x++) {
      const v = at(b, x, y);
      if (v < 0 || v === BOMB) continue;
      for (const [dx, dy] of dirs)
        for (let c = 0; c < colours; c++) {
          if (!fitsColour(v, c) || fitsColour(at(b, x - dx, y - dy), c)) continue;
          let n = 0;
          let real = 0;
          while (fitsColour(at(b, x + dx * n, y + dy * n), c)) {
            if (at(b, x + dx * n, y + dy * n) === c) real++;
            n++;
          }
          if (n >= RUN && real > 0) for (let i = 0; i < n; i++) out.add((y + dy * i) * b.cols + x + dx * i);
        }
    }
  return out;
}

/** Let every gem fall to rest. */
export function settle(b: Board) {
  for (let x = 0; x < b.cols; x++) {
    let to = ROWS - 1;
    for (let y = ROWS - 1; y >= 0; y--) {
      const i = y * b.cols + x;
      if (b.cells[i] < 0) continue;
      const j = to * b.cols + x;
      if (j !== i) {
        b.cells[j] = b.cells[i];
        b.lock[j] = b.lock[i];
        b.cells[i] = -1;
        b.lock[i] = 0;
      }
      to--;
    }
  }
}

/** One step of a cascade: the gems that went (and their colours), the ones cracked open. */
interface Wave {
  gone: { i: number; v: number }[];
  cracked: number[];
}

export interface Resolved {
  waves: Wave[];
  /** Gems blasted by bombs before the matching started. */
  blasted: { i: number; v: number }[];
  booms: number[];
  points: number;
  removed: number;
}

/**
 * Settle a board after a stick lands: bombs go off, then lines clear (locked gems crack open instead),
 * the gems above fall, and any new lines clear again, a cascade step at a time.
 */
export function resolve(b: Board, colours: number): Resolved {
  const r: Resolved = { waves: [], blasted: [], booms: [], points: 0, removed: 0 };
  for (let i = 0; i < b.cells.length; i++) {
    if (b.cells[i] !== BOMB) continue;
    r.booms.push(i);
    const bx = i % b.cols;
    const by = Math.floor(i / b.cols);
    for (let y = by - 1; y <= by + 1; y++)
      for (let x = bx - 1; x <= bx + 1; x++) {
        const v = at(b, x, y);
        if (v < 0) continue;
        const j = y * b.cols + x;
        if (v !== BOMB) r.blasted.push({ i: j, v });
        b.cells[j] = -1;
        b.lock[j] = 0;
      }
  }
  r.points += r.blasted.length * BLAST_POINTS;
  r.removed += r.blasted.length;
  if (r.booms.length) settle(b);
  for (let chain = 1; chain <= 30; chain++) {
    const runs = findRuns(b, colours);
    if (!runs.size) break;
    const wave: Wave = { gone: [], cracked: [] };
    for (const i of runs)
      if (b.lock[i]) {
        b.lock[i] = 0;
        wave.cracked.push(i);
      } else {
        wave.gone.push({ i, v: b.cells[i] });
        b.cells[i] = -1;
      }
    r.points += (wave.gone.length * GEM_POINTS + wave.cracked.length * CRACK_POINTS) * chain;
    r.removed += wave.gone.length;
    r.waves.push(wave);
    settle(b);
    // Cracked gems that didn't move would match again at once: only clearing something carries on.
    if (!wave.gone.length) break;
  }
  return r;
}

/** A gem of a random colour that doesn't make a line where it sits (among the gems already placed). */
function safeGem(b: Board, x: number, y: number, colours: number, rng: Rng): number {
  const order = rng.shuffle([...Array(colours).keys()]);
  for (const c of order) {
    b.cells[y * b.cols + x] = c;
    if (!findRuns(b, colours).has(y * b.cols + x)) return c;
  }
  return order[0];
}

/** Generated rubble: columns of uneven height (taller at the sides), no line ready-made. */
function scatter(b: Board, rows: number, colours: number, rng: Rng, locked: number) {
  for (let x = 0; x < b.cols; x++) {
    // Taller at the sides, lower under the spawn so the first sticks have room to fall.
    const edge = x === 0 || x === b.cols - 1 ? 1 : x === spawnX(b) ? -1 : 0;
    const h = Math.max(1, Math.min(ROWS - 6, rows + edge + rng.int(-1, 1)));
    for (let y = ROWS - 1; y >= ROWS - h; y--) {
      b.cells[y * b.cols + x] = safeGem(b, x, y, colours, rng);
      if (rng.chance(locked)) b.lock[y * b.cols + x] = 1;
    }
  }
}

/** A hand-made board from the pack, its letters dealt to shuffled colours. */
function fromPack(b: Board, rows: readonly string[], colours: number, rng: Rng) {
  const tint = rng.shuffle([...Array(colours).keys()]);
  const top = ROWS - rows.length;
  rows.forEach((line, r) => {
    for (let x = 0; x < b.cols; x++) {
      const ch = line[x] ?? '.';
      const i = (top + r) * b.cols + x;
      if (ch === '*') b.cells[i] = WILD;
      else if (/[a-f]/i.test(ch)) {
        b.cells[i] = tint[ch.toLowerCase().charCodeAt(0) - 97];
        b.lock[i] = ch === ch.toUpperCase() ? 1 : 0;
      }
    }
  });
}

/** A stick of random colours, never three of a kind. */
function newStick(s: State): number[] {
  for (;;) {
    const gems = Array.from({ length: STICK }, () => s.rng.int(0, s.colours - 1));
    if (s.kind === 'wild') {
      if (s.rng.chance(bombOdds(s.d))) gems[1] = BOMB;
      else if (s.rng.chance(wildOdds(s.d))) gems[s.rng.int(0, STICK - 1)] = WILD;
    }
    if (!(gems[0] === gems[1] && gems[1] === gems[2])) return gems;
  }
}

export const spawnX = (b: Board) => Math.floor(b.cols / 2);

/** Free for a stick at (x, y): inside the walls, and on empty cells (above the well is open). */
export function fits(s: State, x: number, y: number): boolean {
  if (x < 0 || x >= s.b.cols || y >= ROWS) return false;
  for (let k = 0; k < STICK; k++) if (y - k >= 0 && s.b.cells[(y - k) * s.b.cols + x] >= 0) return false;
  return true;
}

/** Bring the next stick in from above. False when its column is blocked at the top (overflow). */
function spawn(s: State): boolean {
  while (s.queue.length < 2) s.queue.push(newStick(s));
  s.stick = { x: spawnX(s.b), y: 0, gems: s.queue.shift()! };
  s.queue.push(newStick(s));
  s.fall = 0;
  s.lock = 0;
  s.resets = 0;
  return fits(s, s.stick.x, 0);
}

/** Deal a level: its kind, the start board and the first stick. */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const cols = kind === 'narrow' ? NARROW : WIDE;
  const colours = Math.min(7, coloursFor(d) + (kind === 'colours' ? 1 : 0));
  const b: Board = { cols, cells: Array(cols * ROWS).fill(-1), lock: Array(cols * ROWS).fill(0) };
  let board = '';
  if (kind === 'rubble') {
    const pick = rng.pick(boardsFor(d));
    board = pick.id;
    fromPack(b, pick.rows, colours, rng);
  } else {
    // Rising garbage starts low (more comes up); a narrow well has less room.
    const rows = Math.max(1, rubbleFor(d) - (kind === 'rising' ? 2 : kind === 'narrow' ? 1 : 0));
    scatter(b, rows, colours, rng, kind === 'locked' ? lockedFor(d) : 0);
  }
  const s: State = {
    d,
    kind,
    board,
    b,
    colours,
    stick: { x: 0, y: 0, gems: [] },
    queue: [],
    cleared: 0,
    goal: goalFor(d),
    score: 0,
    // An extra colour is harder to line up: it falls a little slower.
    gravity: gravityFor(d) * (kind === 'colours' ? 1.15 : 1),
    fall: 0,
    lock: 0,
    resets: 0,
    rng,
    combo: 0,
    clears: 0,
    tier: 0,
    slow: 0,
    sticks: 0,
    rise: kind === 'rising' ? riseFor(d) : 0,
  };
  spawn(s);
  return s;
}

const grounded = (s: State) => !fits(s, s.stick.x, s.stick.y + 1);

function touched(s: State) {
  if (grounded(s) && s.resets < MAX_RESETS) {
    s.lock = 0;
    s.resets++;
  }
}

export function move(s: State, dx: number): boolean {
  if (!fits(s, s.stick.x + dx, s.stick.y)) return false;
  s.stick.x += dx;
  touched(s);
  return true;
}

/** Cycle the gems: the bottom one goes to the top (dir 1), or the top one to the bottom (-1). */
export function cycle(s: State, dir: 1 | -1 = 1) {
  const g = s.stick.gems;
  if (dir === 1) g.unshift(g.pop()!);
  else g.push(g.shift()!);
  touched(s);
}

export function dropDistance(s: State): number {
  let n = 0;
  while (fits(s, s.stick.x, s.stick.y + n + 1)) n++;
  return n;
}

export interface StepEvents {
  locked: boolean;
  /** Where the stick's gems landed (cell indices, top to bottom; -1 for gems left above the well). */
  landed: number[];
  res: Resolved | null;
  /** Combo milestone reached (1-based, 0: none) and the rewards earned by this lock. */
  tier: number;
  rewards: Reward[];
  rose: boolean;
  won: boolean;
  over: boolean;
}

const none = (): StepEvents => ({ locked: false, landed: [], res: null, tier: 0, rewards: [], rose: false, won: false, over: false });

/** Give a reward: slow time, or special gems in the next stick. */
export function grant(s: State, r: Reward) {
  const next = s.queue[0];
  if (r === 'slow') s.slow = SLOW_STICKS;
  else if (r === 'bomb') next[1] = BOMB;
  else if (r === 'rainbow') next.fill(WILD);
  else if (next.every((v) => v !== WILD)) next[STICK - 1] = WILD;
}

/** Push a row of garbage up from the bottom. False if a gem spills over the top. */
function rise(s: State): boolean {
  const { b } = s;
  const spill = b.cells.slice(0, b.cols).some((v) => v >= 0);
  b.cells.splice(0, b.cols);
  b.lock.splice(0, b.cols);
  b.cells.push(...Array<number>(b.cols).fill(-1));
  b.lock.push(...Array<number>(b.cols).fill(0));
  for (let x = 0; x < b.cols; x++) b.cells[(ROWS - 1) * b.cols + x] = safeGem(b, x, ROWS - 1, s.colours, s.rng);
  // The stick in flight moves up with the stack if it has to.
  while (s.stick.y > 0 && !fits(s, s.stick.x, s.stick.y)) s.stick.y--;
  return !spill;
}

function lockStick(s: State): StepEvents {
  const ev = none();
  ev.locked = true;
  const { b, stick } = s;
  let above = false;
  stick.gems.forEach((v, k) => {
    const y = stick.y - (STICK - 1 - k);
    if (y < 0) {
      above = true;
      ev.landed.push(-1);
    } else {
      b.cells[y * b.cols + stick.x] = v;
      b.lock[y * b.cols + stick.x] = 0;
      ev.landed.push(y * b.cols + stick.x);
    }
  });
  const res = resolve(b, s.colours);
  ev.res = res;
  s.score += res.points;
  s.cleared += res.removed;
  if (res.removed) {
    s.score += COMBO_POINTS * s.clears;
    s.clears++;
    s.combo += res.removed;
    if (s.tier < COMBO_TIERS.length && s.combo >= COMBO_TIERS[s.tier]) {
      ev.rewards.push(REWARDS[s.tier]);
      ev.tier = ++s.tier;
    }
    // The fall speeds up with every few gems cleared.
    const steps = Math.floor(s.cleared / SPEED_EVERY) - Math.floor((s.cleared - res.removed) / SPEED_EVERY);
    s.gravity = Math.max(gravityFor(s.d) * FLOOR, s.gravity * SPEED_STEP ** steps);
  } else s.combo = s.clears = s.tier = 0;
  if (res.waves.length >= CASCADE_WILD) ev.rewards.push('wild');
  s.sticks++;
  if (s.slow > 0) s.slow--;
  if (s.cleared >= s.goal) {
    ev.won = true;
    return ev;
  }
  // A stick that couldn't fit below the top: the well overflows.
  if (above) ev.over = true;
  if (!ev.over && s.rise && s.sticks % s.rise === 0) {
    ev.rose = true;
    if (!rise(s)) ev.over = true;
  }
  if (!ev.over && !spawn(s)) ev.over = true;
  if (!ev.over) for (const r of ev.rewards) grant(s, r);
  return ev;
}

/** One row down: a point per row. Locks if it can't. */
export function softDrop(s: State): StepEvents {
  if (fits(s, s.stick.x, s.stick.y + 1)) {
    s.stick.y++;
    s.score += 1;
    s.fall = 0;
    return none();
  }
  return lockStick(s);
}

/** Straight down and lock: two points per row. */
export function hardDrop(s: State): StepEvents {
  const n = dropDistance(s);
  s.stick.y += n;
  s.score += 2 * n;
  return lockStick(s);
}

/** Seconds per row right now (twice as slow under slow time). */
export const fallRate = (s: State) => s.gravity * (s.slow > 0 ? 2 : 1);

/** Gravity and lock delay. */
export function step(s: State, dt: number): StepEvents {
  if (grounded(s)) {
    s.lock += dt;
    return s.lock >= LOCK_S ? lockStick(s) : none();
  }
  s.fall += dt;
  const g = fallRate(s);
  while (s.fall >= g && !grounded(s)) {
    s.fall -= g;
    s.stick.y++;
  }
  return none();
}

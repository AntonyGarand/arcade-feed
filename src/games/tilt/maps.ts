/**
 * Tilt's boards: tiles, the reader for the hand-made pack (see pack.ts) and the generators that
 * deal a fresh board of each kind. Pure: every random choice comes from the rng passed in.
 */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';

/** Tiles. Gates let the ball through in one direction only (the arrow's). */
export const FLOOR = 0;
export const WALL = 1;
export const PIT = 2;
export const ICE = 3;
export const MUD = 4;
export const DOOR = 5;
export const GATE_R = 6;
export const GATE_L = 7;
export const GATE_U = 8;
export const GATE_D = 9;
/** Direction a gate lets the ball through, by tile (index − GATE_R). */
export const GATE_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, -1],
  [0, 1],
];

export type KindId = 'maze' | 'ice' | 'pits' | 'slide' | 'dark' | 'keys' | 'bumpers';

export interface Cell {
  x: number;
  y: number;
}

/** A sliding wall: row `y` is solid from `x0` to `x1` except a gap of `gap` cells starting at `at`. */
export interface Slide {
  y: number;
  x0: number;
  x1: number;
  gap: number;
  at: number;
  dir: number;
  speed: number;
}

export interface Board {
  cols: number;
  rows: number;
  tiles: number[];
  start: Cell;
  goal: Cell;
  gems: Cell[];
  keys: Cell[];
  bumpers: Cell[];
  checks: Cell[];
  slides: Slide[];
}

const TILE_OF: Record<string, number> = {
  '#': WALL,
  o: PIT,
  '~': ICE,
  '+': ICE,
  '%': MUD,
  D: DOOR,
  '>': GATE_R,
  '<': GATE_L,
  '^': GATE_U,
  v: GATE_D,
};

/** Read a pack map into a board (slides get their pace from the level later). */
export function parseMap(rows: readonly string[]): Board {
  const b = empty(rows[0].length, rows.length, FLOOR);
  for (let y = 0; y < b.rows; y++) {
    let run: Slide | null = null;
    for (let x = 0; x < b.cols; x++) {
      const ch = rows[y][x] ?? '#';
      b.tiles[y * b.cols + x] = TILE_OF[ch] ?? FLOOR;
      const at = { x, y };
      if (ch === 'S') b.start = at;
      else if (ch === 'G') b.goal = at;
      else if (ch === '*' || ch === '+') b.gems.push(at);
      else if (ch === 'k') b.keys.push(at);
      else if (ch === 'B') b.bumpers.push(at);
      else if (ch === 'C') b.checks.push(at);
      if (ch === '=' || ch === '_') {
        run ??= { y, x0: x, x1: x + 1, gap: 0, at: -1, dir: 1, speed: 1 };
        run.x1 = x + 1;
        if (ch === '_') {
          if (run.at < 0) run.at = x;
          run.gap++;
        }
      } else if (run) {
        b.slides.push(run);
        run = null;
      }
    }
    if (run) b.slides.push(run);
  }
  return b;
}

function empty(cols: number, rows: number, fill: number): Board {
  const tiles = new Array<number>(cols * rows).fill(fill);
  for (let x = 0; x < cols; x++) tiles[x] = tiles[(rows - 1) * cols + x] = WALL;
  for (let y = 0; y < rows; y++) tiles[y * cols] = tiles[y * cols + cols - 1] = WALL;
  return { cols, rows, tiles, start: { x: 1, y: rows - 2 }, goal: { x: 1, y: 1 }, gems: [], keys: [], bumpers: [], checks: [], slides: [] };
}

const at = (b: Board, x: number, y: number) => (x < 0 || y < 0 || x >= b.cols || y >= b.rows ? WALL : b.tiles[y * b.cols + x]);
const set = (b: Board, x: number, y: number, t: number) => (b.tiles[y * b.cols + x] = t);
/** Can the ball roll on this tile (floor, ice or mud)? */
const open = (t: number) => t === FLOOR || t === ICE || t === MUD;
const N4: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Breadth-first distances (in cells) from `from` over the steps `can(ax, ay, bx, by)` allows; -1 for
 * unreachable cells. `prev` holds each cell's parent index for path walks.
 */
export function bfs(cols: number, rows: number, from: Cell, can: (ax: number, ay: number, bx: number, by: number) => boolean) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const prev = new Int32Array(cols * rows).fill(-1);
  const q = [from.y * cols + from.x];
  dist[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    const ax = i % cols;
    const ay = (i - ax) / cols;
    for (const [dx, dy] of N4) {
      const bx = ax + dx;
      const by = ay + dy;
      if (bx < 0 || by < 0 || bx >= cols || by >= rows) continue;
      const j = by * cols + bx;
      if (dist[j] >= 0 || !can(ax, ay, bx, by)) continue;
      dist[j] = dist[i] + 1;
      prev[j] = i;
      q.push(j);
    }
  }
  return { dist, prev };
}

/** Cells reachable on open tiles (doors open, gates either way), and their distances from `from`. */
const flood = (b: Board, from: Cell) => bfs(b.cols, b.rows, from, (_ax, _ay, bx, by) => at(b, bx, by) !== WALL && at(b, bx, by) !== PIT);

/** The cells of the shortest open path from `a` to `b`. */
function pathOf(b: Board, a: Cell, z: Cell): Cell[] {
  const { prev, dist } = flood(b, a);
  const out: Cell[] = [];
  let i = z.y * b.cols + z.x;
  if (dist[i] < 0) return out;
  while (i >= 0) {
    out.push({ x: i % b.cols, y: Math.floor(i / b.cols) });
    i = prev[i];
  }
  return out.reverse();
}

const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;
const taken = (b: Board, c: Cell) => [b.start, b.goal, ...b.gems, ...b.keys, ...b.bumpers, ...b.checks].some((q) => same(q, c));

/** Open cells with exactly one open neighbour. */
const deadEnds = (b: Board) =>
  cellsWhere(b, (x, y) => open(at(b, x, y)) && N4.filter(([dx, dy]) => at(b, x + dx, y + dy) !== WALL).length === 1);

function cellsWhere(b: Board, ok: (x: number, y: number) => boolean): Cell[] {
  const out: Cell[] = [];
  for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) if (ok(x, y)) out.push({ x, y });
  return out;
}

/** Scatter `n` gems in short trails (up to three in a row) on reachable open cells. */
function placeGems(b: Board, rng: Rng, n: number) {
  const { dist } = flood(b, b.start);
  const free = (c: Cell) => open(at(b, c.x, c.y)) && dist[c.y * b.cols + c.x] > 1 && !taken(b, c) && !b.slides.some((s) => s.y === c.y);
  for (let tries = 0; b.gems.length < n && tries < 400; tries++) {
    const all = cellsWhere(b, (x, y) => free({ x, y }));
    if (!all.length) return;
    let c = rng.pick(all);
    const len = Math.min(n - b.gems.length, rng.int(1, 3));
    for (let i = 0; i < len; i++) {
      b.gems.push(c);
      const next = rng.shuffle(N4.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy }))).find(free);
      if (!next) break;
      c = next;
    }
  }
}

/** A perfect maze on a `cw` × `ch` lattice, with a share of its dead ends knocked through (loops). */
function carve(rng: Rng, cw: number, ch: number, braid: number): Board {
  const b = empty(cw * 2 + 1, ch * 2 + 1, WALL);
  const seen = new Uint8Array(cw * ch);
  const stack: Cell[] = [{ x: rng.int(0, cw - 1), y: ch - 1 }];
  seen[stack[0].y * cw + stack[0].x] = 1;
  set(b, stack[0].x * 2 + 1, stack[0].y * 2 + 1, FLOOR);
  while (stack.length) {
    const c = stack[stack.length - 1];
    const next = rng
      .shuffle(N4.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })))
      .find((q) => q.x >= 0 && q.y >= 0 && q.x < cw && q.y < ch && !seen[q.y * cw + q.x]);
    if (!next) {
      stack.pop();
      continue;
    }
    seen[next.y * cw + next.x] = 1;
    set(b, next.x * 2 + 1, next.y * 2 + 1, FLOOR);
    set(b, c.x + next.x + 1, c.y + next.y + 1, FLOOR);
    stack.push(next);
  }
  for (const e of deadEnds(b)) {
    if (!rng.chance(braid)) continue;
    const walls = N4.filter(([dx, dy]) => {
      const x = e.x + dx * 2;
      const y = e.y + dy * 2;
      return x > 0 && y > 0 && x < b.cols - 1 && y < b.rows - 1 && at(b, e.x + dx, e.y + dy) === WALL;
    });
    if (walls.length) {
      const [dx, dy] = rng.pick(walls);
      set(b, e.x + dx, e.y + dy, FLOOR);
    }
  }
  b.start = { x: rng.int(0, cw - 1) * 2 + 1, y: b.rows - 2 };
  const { dist } = flood(b, b.start);
  let far = 0;
  dist.forEach((d, i) => {
    if (d > dist[far]) far = i;
  });
  b.goal = { x: far % b.cols, y: Math.floor(far / b.cols) };
  return b;
}

/** Lattice size of generated mazes. */
const mazeW = (d: Difficulty) => byLevel(d, [5, 6, 7, 7, 7]);
const mazeH = (d: Difficulty) => byLevel(d, [6, 7, 9, 9, 10]);
/** Gems on a generated board. */
const gemsFor = (d: Difficulty) => byLevel(d, [5, 6, 7, 8, 9]);
/** Open-room size (ice rink, bumper room, pit field). */
const roomW = (d: Difficulty) => byLevel(d, [11, 12, 13, 13, 13]);
const roomH = (d: Difficulty) => byLevel(d, [14, 15, 16, 17, 18]);

/** A classic, dark or keyed maze. */
function genMaze(rng: Rng, d: Difficulty, kind: KindId): Board {
  const b = carve(rng, mazeW(d), mazeH(d), kind === 'keys' ? 0 : kind === 'dark' ? 0.25 : 0.4);
  if (kind === 'keys') addLocks(b, rng, d);
  // Pits at the end of some dead ends: overshoot a junction and you're in.
  const pits = kind === 'maze' ? byLevel(d, [0, 2, 4, 5, 6]) : kind === 'dark' ? byLevel(d, [0, 1, 2, 3, 3]) : byLevel(d, [0, 0, 1, 1, 2]);
  for (const e of rng.shuffle(deadEnds(b).filter((c) => !taken(b, c))).slice(0, pits)) set(b, e.x, e.y, PIT);
  placeGems(b, rng, gemsFor(d));
  return b;
}

/** Doors across the main path, each with its key before it; one-way gates further along. */
function addLocks(b: Board, rng: Rng, d: Difficulty) {
  const path = pathOf(b, b.start, b.goal);
  const doors = byLevel(d, [1, 1, 2, 2, 2]);
  const corridor = (c: Cell) =>
    (open(at(b, c.x - 1, c.y)) && open(at(b, c.x + 1, c.y)) && at(b, c.x, c.y - 1) === WALL && at(b, c.x, c.y + 1) === WALL) ||
    (open(at(b, c.x, c.y - 1)) && open(at(b, c.x, c.y + 1)) && at(b, c.x - 1, c.y) === WALL && at(b, c.x + 1, c.y) === WALL);
  for (let k = 0; k < doors; k++) {
    const lo = Math.floor((path.length * (k + 1)) / (doors + 2));
    const spot = path.slice(lo, lo + 6).find((c) => corridor(c) && at(b, c.x, c.y) === FLOOR);
    if (!spot) continue;
    // The key goes in the part reachable with this door (and the next ones) still shut, far from it.
    set(b, spot.x, spot.y, DOOR);
    const thisShut = bfs(b.cols, b.rows, b.start, (_ax, _ay, x, y) => open(at(b, x, y)) || (at(b, x, y) === DOOR && !same(spot, { x, y })));
    const allShut = bfs(b.cols, b.rows, b.start, (_ax, _ay, x, y) => open(at(b, x, y)));
    const fromDoor = flood(b, spot).dist;
    const free = (x: number, y: number) => at(b, x, y) === FLOOR && !taken(b, { x, y });
    let spots = cellsWhere(b, (x, y) => thisShut.dist[y * b.cols + x] > 0 && allShut.dist[y * b.cols + x] < 0 && free(x, y));
    if (!spots.length) spots = cellsWhere(b, (x, y) => allShut.dist[y * b.cols + x] > 0 && free(x, y));
    if (!spots.length) {
      set(b, spot.x, spot.y, FLOOR);
      continue;
    }
    spots.sort((p, q) => fromDoor[q.y * b.cols + q.x] - fromDoor[p.y * b.cols + p.x]);
    b.keys.push(rng.pick(spots.slice(0, 3)));
  }
  // One-way gates on straight stretches of the way to the goal (past the last door).
  const gates = byLevel(d, [0, 1, 1, 2, 2]);
  const lastDoor = Math.max(0, ...path.map((c, i) => (at(b, c.x, c.y) === DOOR ? i : 0)));
  const cand = path.slice(lastDoor + 2, -2).filter((c, i, arr) => corridor(c) && at(b, c.x, c.y) === FLOOR && i > 0 && i < arr.length - 1);
  for (const c of rng.shuffle(cand).slice(0, gates)) {
    const i = path.findIndex((q) => same(q, c));
    const dx = path[i + 1].x - c.x;
    const dy = path[i + 1].y - c.y;
    set(b, c.x, c.y, dx > 0 ? GATE_R : dx < 0 ? GATE_L : dy < 0 ? GATE_U : GATE_D);
  }
}

/** A winding bridge over a pit field, `w` cells wide (at Master its crossings are one cell wide), with gem spurs off its sides. */
function genPits(rng: Rng, d: Difficulty): Board {
  const b = empty(roomW(d), roomH(d), PIT);
  const w = byLevel(d, [3, 3, 2, 2, 2]);
  const lay = (x: number, y: number, wide = w) => {
    for (let i = 0; i < wide; i++)
      for (let j = 0; j < wide; j++) {
        const cx = Math.min(b.cols - 2, x + i - Math.floor((wide - 1) / 2));
        const cy = Math.min(b.rows - 2, y + j - Math.floor((wide - 1) / 2));
        if (cx > 0 && cy > 0) set(b, cx, cy, FLOOR);
      }
  };
  let x = rng.int(2, b.cols - 3);
  let y = b.rows - 2;
  b.start = { x, y };
  const turns: Cell[] = [];
  lay(x, y);
  while (y > 1) {
    let nx = rng.int(1 + Math.floor(w / 2), b.cols - 2 - Math.floor(w / 2));
    if (Math.abs(nx - x) < 2) nx = x < b.cols / 2 ? Math.min(b.cols - 2, x + 3) : Math.max(1, x - 3);
    for (; x !== nx; x += Math.sign(nx - x)) lay(x, y, d === 5 ? 1 : w);
    lay(x, y);
    turns.push({ x, y });
    const up = Math.min(y - 1, rng.int(2, 3));
    for (let i = 0; i < up; i++) lay(x, --y);
  }
  b.goal = { x, y: 1 };
  set(b, x, 1, FLOOR);
  const path = pathOf(b, b.start, b.goal);
  b.checks.push(path[Math.floor(path.length / 2)]);
  // Gems: on the path and at the tips of short spurs.
  const spurs = byLevel(d, [1, 2, 2, 3, 3]);
  for (const t of rng.shuffle(turns.slice()).slice(0, spurs)) {
    const dir = t.x < b.cols / 2 ? 1 : -1;
    const sx = t.x + dir * (w + 1);
    if (sx <= 0 || sx >= b.cols - 1 || at(b, sx, t.y) !== PIT) continue;
    for (let cx = t.x; cx !== sx + dir; cx += dir) set(b, cx, t.y, FLOOR);
    if (!taken(b, { x: sx, y: t.y })) b.gems.push({ x: sx, y: t.y });
  }
  placeGems(b, rng, gemsFor(d));
  return b;
}

/** Lanes split by sliding walls, each with a moving gap to slip through; pits line the lanes later on. */
function genSlide(rng: Rng, d: Difficulty): Board {
  const walls = byLevel(d, [3, 4, 4, 5, 6]);
  const cols = byLevel(d, [11, 11, 13, 13, 13]);
  const b = empty(cols, 3 + walls * 3 + 1, FLOOR);
  const edgePits = byLevel(d, [0, 0.35, 0.7, 0.7, 0.8]);
  for (let k = 0; k < walls; k++) {
    const y = 3 + k * 3;
    b.slides.push({ y, x0: 1, x1: cols - 1, gap: 2, at: rng.int(1, cols - 4), dir: rng.chance(0.5) ? 1 : -1, speed: 1 });
    for (const ly of [y + 1, y + 2]) for (const x of [1, cols - 2]) if (ly < b.rows - 2 && rng.chance(edgePits)) set(b, x, ly, PIT);
  }
  b.start = { x: Math.floor(cols / 2), y: b.rows - 2 };
  set(b, b.start.x, b.start.y, FLOOR);
  b.goal = { x: rng.int(2, cols - 3), y: 1 };
  if (walls >= 4) b.checks.push({ x: Math.floor(cols / 2), y: 3 + Math.floor(walls / 2) * 3 + 2 });
  placeGems(b, rng, gemsFor(d));
  return b;
}

/** An open room: an ice rink with islands, or a bumper room with mud; pits from Medium up. */
function genRoom(rng: Rng, d: Difficulty, kind: KindId): Board {
  for (let tries = 0; ; tries++) {
    const ice = kind === 'ice';
    const b = empty(roomW(d), roomH(d), ice ? ICE : FLOOR);
    b.start = { x: Math.floor(b.cols / 2), y: b.rows - 2 };
    b.goal = { x: rng.int(2, b.cols - 3), y: 1 };
    const near = (c: Cell, q: Cell, r: number) => Math.abs(c.x - q.x) <= r && Math.abs(c.y - q.y) <= r;
    const inner = cellsWhere(b, (x, y) => x > 0 && y > 0 && x < b.cols - 1 && y < b.rows - 1);
    const fresh = (c: Cell) => !near(c, b.start, 1) && !near(c, b.goal, 1) && at(b, c.x, c.y) !== WALL && !taken(b, c);
    const pits = Math.max(0, byLevel(d, [0, 0.04, 0.08, 0.1, 0.12]) - tries * 0.01);
    for (const c of inner) {
      if (!fresh(c)) continue;
      const r = rng.next();
      if (r < 0.06) set(b, c.x, c.y, WALL);
      else if (r < 0.06 + pits) set(b, c.x, c.y, PIT);
      else if (r < 0.1 + pits && !ice) set(b, c.x, c.y, MUD);
    }
    if (ice) for (const c of inner) if (c.y === b.rows - 2 || c.y === 1) set(b, c.x, c.y, rng.chance(0.5) ? FLOOR : MUD);
    if (kind === 'bumpers')
      for (let y = 3; y < b.rows - 3; y += 3)
        for (let x = 2 + (y % 2); x < b.cols - 2; x += 3)
          if (rng.chance(0.7) && fresh({ x, y }) && at(b, x, y) === FLOOR) b.bumpers.push({ x, y });
    set(b, b.start.x, b.start.y, FLOOR);
    set(b, b.goal.x, b.goal.y, FLOOR);
    const path = pathOf(b, b.start, b.goal);
    if (!path.length && tries < 30) continue;
    if (pits > 0 && path.length) b.checks.push(path[Math.floor(path.length / 2)]);
    placeGems(b, rng, gemsFor(d));
    return b;
  }
}

/** A fresh board of `kind` for level `d`. */
export function generate(rng: Rng, d: Difficulty, kind: KindId): Board {
  switch (kind) {
    case 'pits':
      return genPits(rng, d);
    case 'slide':
      return genSlide(rng, d);
    case 'ice':
    case 'bumpers':
      return genRoom(rng, d, kind);
    default:
      return genMaze(rng, d, kind);
  }
}

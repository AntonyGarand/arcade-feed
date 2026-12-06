import type { Rng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { PACK, type MapDef } from './pack';
import type { KindId } from './rules';

/**
 * Bastion maps: reading the ASCII art of the pack, walking its roads, and generating fresh maps.
 * Cells are indexes into a 9 × 12 grid, row by row.
 */
export const COLS = 9;
export const ROWS = 12;

export interface Level {
  id: string;
  rows: string[];
  /** Build spots (cell indexes), entrances, the keep. */
  spots: number[];
  entrances: number[];
  exit: number;
  /** Does the road have gates (shifting maps)? */
  gated: boolean;
  /** Routes per gate state (0: `a` open, 1: `b` open) per entrance, as cell lists from entrance to keep. */
  routes: number[][][];
}

const cellOf = (c: number, r: number) => r * COLS + c;
export const colOf = (i: number) => i % COLS;
export const rowOf = (i: number) => Math.floor(i / COLS);

const ch = (rows: readonly string[], i: number) => rows[rowOf(i)]?.[colOf(i)] ?? '#';
const NB = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Is cell `i` walkable road with the gates in state `gate`? */
function isRoad(rows: readonly string[], i: number, gate: number) {
  const c = ch(rows, i);
  return c === '=' || c === 'S' || c === 'E' || (c === 'a' && gate === 0) || (c === 'b' && gate === 1);
}

/** Shortest walk along the road from `from` to `to` (cell list), or null. */
function walk(rows: readonly string[], from: number, to: number, gate: number): number[] | null {
  const prev = new Map<number, number>([[from, -1]]);
  const todo = [from];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k];
    if (i === to) {
      const out: number[] = [];
      for (let j = i; j >= 0; j = prev.get(j)!) out.push(j);
      return out.reverse();
    }
    for (const [dx, dy] of NB) {
      const c = colOf(i) + dx;
      const r = rowOf(i) + dy;
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
      const j = cellOf(c, r);
      if (prev.has(j) || !isRoad(rows, j, gate)) continue;
      prev.set(j, i);
      todo.push(j);
    }
  }
  return null;
}

/** Read a map's ASCII art. Throws on a map whose road doesn't lead every entrance to the keep. */
export function parseMap(id: string, rows: readonly string[]): Level {
  const spots: number[] = [];
  const entrances: number[] = [];
  let exit = -1;
  let gated = false;
  for (let i = 0; i < COLS * ROWS; i++) {
    const c = ch(rows, i);
    if (c === 'o') spots.push(i);
    else if (c === 'S') entrances.push(i);
    else if (c === 'E') exit = i;
    else if (c === 'a' || c === 'b') gated = true;
  }
  const routes = (gated ? [0, 1] : [0]).map((gate) =>
    entrances.map((e) => {
      const r = walk(rows, e, exit, gate);
      if (!r) throw new Error(`map ${id}: no road from ${e} (gate ${gate})`);
      return r;
    }),
  );
  return { id, rows: [...rows], spots, entrances, exit, gated, routes };
}

/**
 * A fresh map: a road snaking down from the top edge to the keep on the bottom row, in horizontal
 * runs two rows apart, with build spots scattered along it.
 */
export function generateMap(rng: Rng): Level {
  const grid = Array.from({ length: ROWS }, () => Array<string>(COLS).fill('.'));
  let c = rng.int(1, COLS - 2);
  grid[0][c] = 'S';
  let r = 0;
  /** Lay road straight down `n` cells from row `from`; returns the row it ends on. */
  const down = (from: number, n: number) => {
    const to = Math.min(ROWS - 1, from + n);
    for (let y = from + 1; y <= to; y++) grid[y][c] = '=';
    return to;
  };
  r = down(r, rng.int(1, 2));
  let left = c > COLS / 2;
  while (r < ROWS - 4) {
    const to = left ? rng.int(1, 2) : rng.int(COLS - 3, COLS - 2);
    while (c !== to) {
      c += to > c ? 1 : -1;
      grid[r][c] = '=';
    }
    left = !left;
    r = down(r, 3);
  }
  down(r, ROWS - 1 - r);
  grid[ROWS - 1][c] = 'E';
  // Build spots: grass next to the road (diagonals too), not packed side by side.
  const near: number[] = [];
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      if (grid[y][x] !== '.') continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ('=S'.includes(grid[y + dy]?.[x + dx] ?? '.')) n++;
      if (n >= 2) near.push(cellOf(x, y));
    }
  let placed = 0;
  for (const i of rng.shuffle(near)) {
    if (placed >= 14) break;
    const x = colOf(i);
    const y = rowOf(i);
    if (grid[y][x - 1] === 'o' || grid[y][x + 1] === 'o' || grid[y - 1]?.[x] === 'o' || grid[y + 1]?.[x] === 'o') continue;
    grid[y][x] = 'o';
    placed++;
  }
  // A few rocks and trees on the empty grass.
  for (let k = 0; k < 6; k++) {
    const x = rng.int(0, COLS - 1);
    const y = rng.int(0, ROWS - 1);
    if (grid[y][x] === '.') grid[y][x] = rng.pick(['^', '*']);
  }
  return parseMap(
    'generated',
    grid.map((row) => row.join('')),
  );
}

/** Maps from the pack that fit a kind at a level. */
export function mapsFor(kind: KindId, d: Difficulty): MapDef[] {
  return PACK.filter((m) => {
    if (d < m.min || d > m.max) return false;
    const twin = m.rows.join('').split('S').length - 1 === 2;
    const gated = /[ab]/.test(m.rows.join(''));
    if (kind === 'twin') return twin;
    if (kind === 'shift') return gated;
    if (twin || gated) return false;
    // Flyers need a long enough flight line to be shot down.
    const at = (c: string) => m.rows.findIndex((row) => row.includes(c));
    const [sy, ey] = [at('S'), at('E')];
    const flight = Math.hypot(m.rows[sy].indexOf('S') - m.rows[ey].indexOf('E'), sy - ey);
    return kind !== 'flyers' || flight >= 7;
  });
}

/** The Snake grid: cells, neighbours, flood fills and the wall builders (generated and hand-made). */
import type { Rng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { DX, DY, type Dir } from '../../kits/gesture/gesture';
import type { PackMap } from './pack';

export const COLS = 15;
export const ROWS = 17;

export const idx = (c: number, r: number) => r * COLS + c;
export const START_ROW = Math.floor(ROWS / 2);
const START = idx(3, START_ROW);
export const ALL = [...Array(COLS * ROWS).keys()];
export const DIRS: readonly Dir[] = [0, 1, 2, 3];
/** How deep a cell sits from the outer edge (0: the border). */
export const depth = (i: number) => Math.min(i % COLS, Math.floor(i / COLS), COLS - 1 - (i % COLS), ROWS - 1 - Math.floor(i / COLS));
export const manhattan = (a: number, b: number) =>
  Math.abs((a % COLS) - (b % COLS)) + Math.abs(Math.floor(a / COLS) - Math.floor(b / COLS));
export const inStartLane = (i: number) => Math.abs(Math.floor(i / COLS) - START_ROW) <= 1;
export const neighbour = (i: number, dir: Dir) => {
  const c = (i % COLS) + DX[dir];
  const r = Math.floor(i / COLS) + DY[dir];
  return c < 0 || r < 0 || c >= COLS || r >= ROWS ? -1 : idx(c, r);
};

/** Every open cell reachable from `from` (flood fill), `blocked` on top of the walls. */
export function reachable(walls: boolean[], from: number, blocked?: Set<number>): number {
  const seen = new Set([from]);
  const todo = [from];
  while (todo.length) {
    const i = todo.pop()!;
    for (const d of DIRS) {
      const j = neighbour(i, d);
      if (j < 0 || walls[j] || blocked?.has(j) || seen.has(j)) continue;
      seen.add(j);
      todo.push(j);
    }
  }
  return seen.size;
}
/** Every open cell (not a wall nor in `blocked`) is reachable from the start. */
export const connected = (walls: boolean[], blocked?: Set<number>) =>
  reachable(walls, START, blocked) === ALL.filter((i) => !walls[i] && !blocked?.has(i)).length;

/** Does blocking `cells` leave an open cell next to them with a single way out (a snake trap)? */
export function makesDeadEnd(walls: boolean[], cells: readonly number[], blocked?: Set<number>): boolean {
  const open = (j: number) => j >= 0 && !walls[j] && !blocked?.has(j);
  for (const i of cells)
    for (const d of DIRS) {
      const j = neighbour(i, d);
      if (open(j) && DIRS.filter((k) => open(neighbour(j, k))).length < 2) return true;
    }
  return false;
}

/** Random wall segments (never sealing off a pocket or making a dead end, never on the start lane), only `deep` cells in. */
export function scatterWalls(walls: boolean[], rng: Rng, count: number, deep = 2, mirror = false): number[][] {
  const placed: number[][] = [];
  for (let tries = 0, n = 0; n < count && tries < 400; tries++) {
    const vertical = rng.chance(0.5);
    const len = rng.int(3, 5);
    const c0 = rng.int(deep, COLS - 1 - deep - (vertical ? 0 : len - 1));
    const r0 = rng.int(deep, ROWS - 1 - deep - (vertical ? len - 1 : 0));
    const seg = Array.from({ length: len }, (_, k) => (vertical ? idx(c0, r0 + k) : idx(c0 + k, r0)));
    // Mirrored maps place each segment with its half-turn twin, the way the hand-made maps are drawn.
    const cells = mirror ? [...new Set([...seg, ...seg.map((i) => COLS * ROWS - 1 - i)])] : seg;
    if (cells.some((i) => inStartLane(i) || walls[i])) continue;
    for (const i of cells) walls[i] = true;
    // No sealed pockets and no dead ends: the hand-made maps taught that 1-wide cul-de-sacs only trap.
    if (!connected(walls) || makesDeadEnd(walls, cells)) {
      for (const i of cells) walls[i] = false;
      continue;
    }
    placed.push(cells);
    n += mirror ? 2 : 1;
  }
  return placed;
}

/** A symmetric maze of bars, pillars or corner hooks (mirrored left-right and top-bottom). */
export function mazeWalls(walls: boolean[], rng: Rng, d: Difficulty) {
  const quarter: [number, number][] = rng.pick([
    // Bars: a vertical and a horizontal one per quarter.
    [
      [4, 2],
      [4, 3],
      [4, 4],
      [4, 5],
      [6, 4],
      [7, 4],
    ],
    // Pillars on a grid.
    [
      [3, 3],
      [6, 3],
      [3, 6],
      [6, 6],
      [5, 2],
    ],
    // Corner hooks.
    [
      [3, 3],
      [4, 3],
      [5, 3],
      [3, 4],
      [3, 5],
      [6, 6],
    ],
  ]);
  // Harder levels add a pillar row next to the start lane, then a bar along the top.
  if (d >= 4) quarter.push([5, 5]);
  if (d >= 5) quarter.push([2, 2], [3, 2]);
  for (const [c, r] of quarter)
    for (const cc of [c, COLS - 1 - c]) for (const rr of [r, ROWS - 1 - r]) if (!inStartLane(idx(cc, rr))) walls[idx(cc, rr)] = true;
}

/** Walls from a hand-made map (its rows are the inside of the border). */
export function packWalls(map: PackMap): boolean[] {
  return ALL.map((i) => depth(i) === 0 || map.rows[Math.floor(i / COLS) - 1]?.[(i % COLS) - 1] === '#');
}

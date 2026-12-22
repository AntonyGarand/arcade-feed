import type { Dir } from '../../kits/gesture/gesture';
import { DX, DY } from '../../kits/gesture/gesture';
import { DEN, PATH, WALL } from './maze';

/** A maze's cells, all the grid helpers need. */
export interface Board {
  cols: number;
  rows: number;
  grid: Uint8Array;
}

/** The cell next to `i` in `dir` (wrapping sideways), or -1 off the top or bottom. */
export function nb(s: Board, i: number, dir: Dir): number {
  let c = (i % s.cols) + DX[dir];
  const r = Math.floor(i / s.cols) + DY[dir];
  if (r < 0 || r >= s.rows) return -1;
  if (c < 0) c = s.cols - 1;
  else if (c >= s.cols) c = 0;
  return r * s.cols + c;
}

export const heroCan = (s: Board, i: number, dir: Dir) => {
  const j = nb(s, i, dir);
  return j >= 0 && s.grid[j] === PATH;
};

export const isTunnel = (s: Board, i: number) => s.grid[i] === PATH && (i % s.cols === 0 || i % s.cols === s.cols - 1);

/** Steps from `from` to every cell, moving only where `ok(i, j)` allows (-1 = unreachable). */
export function bfs(s: Board, from: number, ok: (i: number, j: number) => boolean): Int16Array {
  const dist = new Int16Array(s.grid.length).fill(-1);
  dist[from] = 0;
  const todo = [from];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k];
    for (let d = 0; d < 4; d++) {
      const j = nb(s, i, d as Dir);
      if (j < 0 || dist[j] >= 0 || !ok(i, j)) continue;
      dist[j] = dist[i] + 1;
      todo.push(j);
    }
  }
  return dist;
}

export const owlWay = (s: Board) => (i: number, j: number) => {
  const a = s.grid[i];
  const b = s.grid[j];
  return b !== WALL && !((a === DEN && b === PATH) || (a === PATH && b === DEN));
};

import type { Dir } from '../../kits/gesture/gesture';
import { DX, DY } from '../../kits/gesture/gesture';
import { BLOCK, type PackField } from './pack';

/** The field in cells; the outer ring starts claimed. */
export const COLS = 56;
export const ROWS = 68;
export const N = COLS * ROWS;
/** Cell values. Wall: claimed from the start (frame, notches); claimed: won by the player. */
export const OPEN = 0;
export const WALL = 1;
export const CLAIMED = 2;
export const TRAIL = 3;

export const idx = (c: number, r: number) => r * COLS + c;
export const solid = (v: number) => v === WALL || v === CLAIMED;
export const START = idx(COLS >> 1, ROWS - 1);

/** The neighbour of cell `i` in direction `d`, or -1 off the field. */
export function next(i: number, d: Dir): number {
  const c = (i % COLS) + DX[d];
  const r = Math.floor(i / COLS) + DY[d];
  return c < 0 || r < 0 || c >= COLS || r >= ROWS ? -1 : idx(c, r);
}

/** A claimed cell touching (8 ways) a cell that isn't: where the marker and the crawlers can go. */
export function isEdge(s: { grid: Uint8Array }, i: number): boolean {
  if (i < 0 || !solid(s.grid[i])) return false;
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const cc = c + dc;
      const rr = r + dr;
      if ((dc || dr) && cc >= 0 && rr >= 0 && cc < COLS && rr < ROWS && !solid(s.grid[idx(cc, rr)])) return true;
    }
  return false;
}

/** The nearest cell to `from` (4-way steps through any cell) that passes `ok`. */
export function nearest(from: number, ok: (i: number) => boolean): number {
  const seen = new Uint8Array(N);
  const todo = [from];
  seen[from] = 1;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k];
    if (ok(i)) return i;
    for (let d = 0; d < 4; d++) {
      const j = next(i, d as Dir);
      if (j >= 0 && !seen[j]) {
        seen[j] = 1;
        todo.push(j);
      }
    }
  }
  return from;
}

/** What a hand-made field puts down: its claimed blocks, and where its sparks, mines, gems and eggs go. */
export function layField(f: PackField, grid: Uint8Array) {
  const out = { sparks: [] as number[], seekers: [] as number[], mines: [] as number[], gems: [] as number[], eggs: [] as number[] };
  f.rows.forEach((line, br) =>
    [...line].forEach((ch, bc) => {
      const at = idx(bc * BLOCK + (BLOCK >> 1), br * BLOCK + (BLOCK >> 1));
      if (ch === '#')
        for (let r = br * BLOCK; r < (br + 1) * BLOCK; r++) for (let c = bc * BLOCK; c < (bc + 1) * BLOCK; c++) grid[idx(c, r)] = WALL;
      else if (ch === 's') out.sparks.push(at);
      else if (ch === 'k') out.seekers.push(at);
      else if (ch === 'm') out.mines.push(at);
      else if (ch === 'g') out.gems.push(at);
      else if (ch === 'e') out.eggs.push(at);
    }),
  );
  return out;
}

/** The largest 4-connected open area, as a mask. */
export function biggestArea(s: { grid: Uint8Array }): Uint8Array {
  const label = new Int32Array(N);
  let best = 0;
  let bestSize = 0;
  let n = 0;
  for (let i = 0; i < N; i++) {
    if (s.grid[i] !== OPEN || label[i]) continue;
    n++;
    label[i] = n;
    const todo = [i];
    for (let k = 0; k < todo.length; k++)
      for (let d = 0; d < 4; d++) {
        const j = next(todo[k], d as Dir);
        if (j >= 0 && s.grid[j] === OPEN && !label[j]) {
          label[j] = n;
          todo.push(j);
        }
      }
    if (todo.length > bestSize) {
      bestSize = todo.length;
      best = n;
    }
  }
  return Uint8Array.from(label, (l) => (l === best && best ? 1 : 0));
}

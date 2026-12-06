import type { DigMap } from './pack';

/** Playfield in world units (the canvas scales it to the card). */
export const W = 300;
export const H = 400;
/** The earth is a grid of COLS × ROWS cells, CELL world units each. */
export const COLS = 60;
export const ROWS = 80;
export const CELL = 5;

/** What a cell holds. */
export const EMPTY = 0;
export const DIRT = 1;
export const ROCK = 2;
export const WATER = 3;
/** Toxic goo: water that touches it is lost. Never moves, can't be dug. */
export const SLUDGE = 4;
/** The pipe's mouth: water that enters it is delivered. */
export const DRAIN = 5;
/** The pipe's wall: solid, like rock. */
export const PIPE = 6;
/** Lava: water that touches it is lost, and cools the lava it touched into rock. Can't be dug. */
export const LAVA = 7;

export const DRAIN_W = 7;
export const DRAIN_Y = 74;
export const POCKET_W = 18;
export const POCKET_TOP = 2;

export interface Pt {
  x: number;
  y: number;
}

export interface Gem extends Pt {
  /** Where to dig (cells) so the water reaches it: a little dip below the planned tunnel. */
  dig: Pt;
  got: boolean;
  /** A mole took it. */
  stolen: boolean;
}

/** A blob of sludge or lava (cell centre and radius; oozing sludge remembers where it started). */
export interface Blob {
  x: number;
  y: number;
  r: number;
  r0?: number;
}

export const at = (x: number, y: number) => y * COLS + x;

/** A water pocket (cells). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What a hand-made map or the generator lays out before hazards are added round it. */
export interface Layout {
  cell: Uint8Array;
  route: Pt[];
  spur: Pt[];
  gems: Gem[];
  pockets: Rect[];
  /** Water cells (the pockets' cells, or a map's `~` blocks). */
  water: number[];
  pipeX: number;
  sludge: Blob[];
  lava: Blob[];
}

/** A hand-made map's blocks, its tunnel in order (block coordinates), its gems and pipe. */
export interface ParsedMap {
  at: (c: number, r: number) => string;
  path: Pt[];
  gems: Pt[];
  pipe: Pt;
}

/** Block side in cells, and the map's size in blocks. */
export const BLOCK = 5;
const BC = COLS / BLOCK;
const BR = ROWS / BLOCK;

/** Read a hand-made map: its tunnel from under the water down to the pipe (null if there's no single one). */
export function parseMap(map: DigMap): ParsedMap | null {
  const get = (c: number, r: number) => (c >= 0 && r >= 0 && c < BC && r < BR ? (map.art[r]?.[c] ?? '#') : '#');
  const all: Pt[] = [];
  for (let r = 0; r < BR; r++) for (let c = 0; c < BC; c++) all.push({ x: c, y: r });
  const tunnel = all.filter((p) => get(p.x, p.y) === '*');
  const start = tunnel.find((p) => get(p.x, p.y - 1) === '~');
  const pipe = all.find((p) => get(p.x, p.y) === 'P');
  if (!start || !pipe) return null;
  const path = [start];
  const seen = new Set([`${start.x},${start.y}`]);
  for (;;) {
    const p = path[path.length - 1];
    const next = [
      { x: p.x, y: p.y + 1 },
      { x: p.x - 1, y: p.y },
      { x: p.x + 1, y: p.y },
    ].filter((q) => get(q.x, q.y) === '*' && !seen.has(`${q.x},${q.y}`));
    if (next.length !== 1) break;
    path.push(next[0]);
    seen.add(`${next[0].x},${next[0].y}`);
  }
  const end = path[path.length - 1];
  if (path.length !== tunnel.length || end.x !== pipe.x || end.y !== pipe.y - 1) return null;
  const gems = all.filter((p) => get(p.x, p.y) === 'g');
  return { at: get, path, gems, pipe };
}

/** Lay out a hand-made map: blocks become cells, with rock corners rounded off and hazards as blobs. */
export function fromMap(map: DigMap): Layout {
  const m = parseMap(map)!;
  const cell = new Uint8Array(COLS * ROWS).fill(DIRT);
  const centre = (p: Pt): Pt => ({ x: p.x * BLOCK + 2, y: p.y * BLOCK + 2 });
  const water: number[] = [];
  const sludge: Blob[] = [];
  const lava: Blob[] = [];
  const disc = (p: Pt, r: number, k: number) => {
    const o = centre(p);
    for (let y = Math.floor(o.y - r); y <= o.y + r; y++)
      for (let x = Math.floor(o.x - r); x <= o.x + r; x++)
        if (x >= 0 && y >= 0 && x < COLS && y < ROWS && Math.hypot(x - o.x, y - o.y) <= r) cell[at(x, y)] = k;
    return { x: o.x, y: o.y, r };
  };
  const solid = (c: number, r: number) => m.at(c, r) === '#';
  let pocket: Rect = { x: COLS, y: POCKET_TOP, w: 0, h: 0 };
  for (let r = 0; r < BR; r++)
    for (let c = 0; c < BC; c++) {
      const ch = m.at(c, r);
      if (ch === '#')
        for (let y = r * BLOCK; y < (r + 1) * BLOCK; y++)
          for (let x = c * BLOCK; x < (c + 1) * BLOCK; x++) {
            // Round a corner off where both blocks beside it (and the one across) aren't rock.
            const sx = x - c * BLOCK < 1 ? -1 : x - c * BLOCK > 3 ? 1 : 0;
            const sy = y - r * BLOCK < 1 ? -1 : y - r * BLOCK > 3 ? 1 : 0;
            const cut = sx && sy && !solid(c + sx, r) && !solid(c, r + sy) && !solid(c + sx, r + sy);
            if (!cut) cell[at(x, y)] = ROCK;
          }
      else if (ch === 'S') sludge.push(disc({ x: c, y: r }, 2, SLUDGE));
      else if (ch === 'L') lava.push(disc({ x: c, y: r }, 2.2, LAVA));
      else if (ch === 'o') disc({ x: c, y: r }, 2.3, EMPTY);
      else if (ch === '~') {
        for (let y = Math.max(POCKET_TOP, r * BLOCK); y < (r + 1) * BLOCK; y++)
          for (let x = c * BLOCK; x < (c + 1) * BLOCK; x++) water.push(at(x, y));
        const x0 = Math.min(pocket.x, c * BLOCK);
        const x1 = Math.max(pocket.x + pocket.w, (c + 1) * BLOCK);
        pocket = { x: x0, y: POCKET_TOP, w: x1 - x0, h: (r + 1) * BLOCK - POCKET_TOP };
      }
    }
  // The tunnel's turning points (block centres), from the water's bottom edge to the pipe's mouth.
  const pts = m.path.map(centre);
  const route: Pt[] = [{ x: pts[0].x, y: m.path[0].y * BLOCK - 1 }];
  for (let i = 0; i < pts.length; i++) {
    const a = route[route.length - 1];
    const b = pts[i + 1];
    const p = pts[i];
    // Keep only the corners: a point in line with the ones before and after adds nothing.
    if (b && (a.x === p.x) === (p.x === b.x) && (a.y === p.y) === (p.y === b.y)) continue;
    route.push(p);
  }
  const pipeX = centre(m.pipe).x;
  route.push({ x: pipeX, y: DRAIN_Y });
  const gems = m.gems.map((p) => {
    const o = centre(p);
    return { x: o.x, y: o.y, dig: { x: o.x, y: o.y - 2 }, got: false, stolen: false };
  });
  return { cell, route, spur: [], gems, pockets: [pocket], water, pipeX, sludge, lava };
}

/** Cells next to (or on) a cell of kind `k`, as a mask. */
export function rim(cell: Uint8Array, k: number) {
  const out = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++)
      if (cell[at(x, y)] === k)
        for (const [ox, oy] of [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS) out[at(nx, ny)] = 1;
        }
  return out;
}

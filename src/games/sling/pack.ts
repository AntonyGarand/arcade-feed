/**
 * Hand-made forts, drawn as ASCII art on a grid of 8×10 cells (rows top to bottom, the last row on the
 * ground). Each run of the same character is one block, so stacked blocks of one material alternate
 * case (`W` over `w`) and every run must be a rectangle.
 *
 * - `w`/`W` wood, `s`/`S` stone, `i`/`I` ice, `t`/`T` dynamite, `#`/`=` rock (never moves)
 * - `oo` (or `ooo`) a blob resting on what is below it, centred on the run
 * - `qq` an optional blob: kept (in a seeded order) only while the level needs more blobs
 * - `aa` a blob in a helmet, `hh` a blob hovering on wings
 *
 * A fort fits the level when its blobs can match `targetsFor(d)`: the required ones, plus up to all
 * the optional ones.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Fort {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  art: string;
}

export const PACK: readonly Fort[] = [
  {
    id: 'twin-huts',
    min: 1,
    max: 2,
    name: () => L('Twin huts', 'Cabanes jumelles'),
    art: `
.oo.......qq....
WWWWWW....WWWWWW
w....w....w....w
w....w....w....w
w.oo.w....w....w`,
  },
  {
    id: 'stilts',
    min: 1,
    max: 2,
    name: () => L('Stilts', 'Échasses'),
    art: `
..........qq....
..oo......SS....
..WW......ss..oo
..ww..qq..SS..WW
..WW..ww..ss..ww`,
  },
  {
    id: 'steps',
    min: 1,
    max: 2,
    name: () => L('Steps', 'Escalier'),
    art: `
...............qq.
.............WWWWW
.........oo..wwwww
.........WW..WWWWW
.....qq..ww..wwwww
.oo..WW..WW..WWWWW`,
  },
  {
    id: 'bunk-huts',
    min: 2,
    max: 2,
    name: () => L('Bunk huts', 'Cabanes à étage'),
    art: `
...oo.....qq.......
.SSSSSS..SSSSSS..qq
.w....w..w....w..WW
.w....w..w....w..ww
.w.qq.w..w....w..WW
.WWWWWW..WWWWWW..ww
.w....w..w....w..WW
.w....w..w....w..ww
.w.oo.w..w.oo.w..WW`,
  },
  {
    id: 'ledges',
    min: 2,
    max: 2,
    name: () => L('Ledges', 'Corniches'),
    art: `
..............qq.
..........oo..WW.
.oo.......WW..ww.
.WW.......ww..WW.
.ww...oo..#######
.WW...WW..#######
.ww...ww..#######`,
  },
  {
    id: 'powder-row',
    min: 3,
    max: 3,
    name: () => L('Powder row', 'Rangée de poudre'),
    art: `
....oo.....qq......
..WWWWWW..WWWWWW...
..t....t..w....w...
..t....t..w....w.oo
..t.oo.t..w.oo.w.TT`,
  },
  {
    id: 'castle',
    min: 3,
    max: 3,
    name: () => L('Castle', 'Château'),
    art: `
.......qq.........
.....SSSSSS.......
.oo..w....w...oo..
.WW..w....w...WW..
.ww..w.oo.w...ww..
.WW.WWWWWWWW..WW..
.ww.w......w..ww..
.WW.w......w..WW..
.ww.w..oo..w..ww..`,
  },
  {
    id: 'keep',
    min: 3,
    max: 4,
    name: () => L('Keep', 'Donjon'),
    art: `
..............qq..
............SSSSSS
.oo.........s....s
.WW...oo....s....s
.ww...WW....s.oo.s
.WW...ww.oo.WWWWWW
.ww...WW.SS.w....w
.WW...ww.ss.w....w
.ww...WW.SS.w.qq.w`,
  },
  {
    id: 'ice-spire',
    min: 3,
    max: 4,
    name: () => L('Ice spire', 'Flèche de glace'),
    art: `
......qq..........
....SSSSSS........
....i....i........
....i....i........
....i.oo.i........
...IIIIIIII.......
...i......i.......
...i......i.......
...i..oo..i.......
..IIIIIIIIII......
..i........i......
..i........i......
..i.oo..oo.i..qq..`,
  },
  {
    id: 'hamlet',
    min: 3,
    max: 4,
    name: () => L('Hamlet', 'Hameau'),
    art: `
..oo.......oo.......
WWWWWW...WWWWWW..oo.
w....w...w....w..WW.
w....w...w....w..ww.
w.oo.wqqqw.qq.w..WW.`,
  },
  {
    id: 'rampart',
    min: 3,
    max: 4,
    name: () => L('Rampart', 'Rempart'),
    art: `
oo.......qq.........
SS.....WWWWWWW......
ss.....w.....w......
SS.....w.....w......
ss.....w..aa.w...oo.
SS.....WWWWWWW...WW.
ss.....w.....w...ww.
SS.....w.....w...WW.
ss.qq..w.ooo.w...ww.`,
  },
  {
    id: 'two-storeys',
    min: 4,
    max: 4,
    name: () => L('Two storeys', 'Deux étages'),
    art: `
..oo.qq.....oo....
.SSSSSSS..WWWWWWW.
.w.....w..w.....w.
.w.....w..w.....w.
.w.oo..w..w..oo.w.
.WWWWWWW..WWWWWWW.
.w.....w..w.....w.
.w.....w..w.....w.
.w.oo..w..w..qq.w.`,
  },
  {
    id: 'pillars',
    min: 4,
    max: 5,
    name: () => L('Pillars', 'Piliers'),
    art: `
...........oo......
.oo........WW......
.WW...oo...##......
.##...WW...##....qq
.##...##...##....WW
.##...##...##....##
.##qqq##ooo##ooo.##`,
  },
  {
    id: 'citadel',
    min: 4,
    max: 5,
    name: () => L('Citadel', 'Citadelle'),
    art: `
.........qq.........
......SSSSSSS.......
......w.....w.......
......w.....w.......
...oo.w..aa.w.oo..qq
..WWWWWWW.WWWWWWW.WW
..w.....w.w.....w.ww
..w.....w.w.....w.WW
..w.ooo.w.w.ooo.w.ww`,
  },
  {
    id: 'sky-fort',
    min: 4,
    max: 5,
    name: () => L('Sky fort', 'Fort céleste'),
    art: `
...hh..........hh...
........qq..........
......SSSSSSS.......
......w.....w.......
......w.....w.......
......w..oo.w.......
....WWWWWWWWWWW.....
....w....w....w..oo.
....w....w....w..WW.
....w.oo.w.qq.w..ww.`,
  },
  {
    id: 'grump-row',
    min: 5,
    max: 5,
    name: () => L('Grump row', 'Rangée de grognons'),
    art: `
.oo....oo....oo.....
WWWWW.WWWWW.WWWWW.qq
w...w.w...w.w...w.WW
w...w.w...w.w...w.ww
wooow.wooow.wooow.WW`,
  },
];

/**
 * Grid cell size (world units). Cells are taller than wide: a three-row room leaves a roof room to
 * fall before it lands on the blob inside, hard enough to squash it.
 */
export const CELL_W = 8;
export const CELL_H = 10;

/** One parsed block or blob, in grid cells (x, y from the top left; w, h in cells). */
export interface Piece {
  ch: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The art as rows of equal width. */
export const rowsOf = (f: Fort): string[] => {
  const rows = f.art.split('\n').filter((r) => r.trim());
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(w, '.'));
};

/** Every run of one character (4-neighbour connected) as its bounding box, top to bottom. */
export function pieces(f: Fort): Piece[] {
  const rows = rowsOf(f);
  const seen = rows.map((r) => [...r].map(() => false));
  const out: Piece[] = [];
  for (let y = 0; y < rows.length; y++)
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      if (ch === '.' || seen[y][x]) continue;
      let [x0, x1, y0, y1] = [x, x, y, y];
      const todo = [[x, y]];
      seen[y][x] = true;
      while (todo.length) {
        const [cx, cy] = todo.pop()!;
        [x0, x1, y0, y1] = [Math.min(x0, cx), Math.max(x1, cx), Math.min(y0, cy), Math.max(y1, cy)];
        for (const [nx, ny] of [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ])
          if (rows[ny]?.[nx] === ch && !seen[ny][nx]) {
            seen[ny][nx] = true;
            todo.push([nx, ny]);
          }
      }
      out.push({ ch, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    }
  return out;
}

const BLOBS = 'oqah';
export const isBlob = (ch: string) => BLOBS.includes(ch);

/** Blobs a fort always has, and the optional ones it can add. */
export function blobCount(f: Fort): { need: number; spare: number } {
  const ps = pieces(f).filter((p) => isBlob(p.ch));
  const spare = ps.filter((p) => p.ch === 'q').length;
  return { need: ps.length - spare, spare };
}

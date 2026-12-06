/**
 * Hand-made peg fields, dealt alongside the generator. Each is ASCII art on a 29 × 12 grid
 * (x = 10 + 10·col, y = 100 + 24·row): `o` peg, `X` orange target, `#` armoured target (from
 * Hard up), `*` bomb, `+` green peg (a ball back), `B` bumper, `.` empty. A `sym` field gives only
 * the left half (cols 0–14) and is mirrored onto the right. No two pieces may touch in a row.
 *
 * Marked targets are where the level's orange pegs go first: the dealer keeps as many as the level
 * needs (and promotes plain pegs if it needs more), so each field scales across its level range.
 * Design notes: fields are built around choke points (walls the ball must break through), staged
 * reveals (targets behind a floor) and symmetry, so a good shot on one side can be mirrored.
 */
import type { Difficulty } from '../../core/types';

export interface PackField {
  /** Stable id (telemetry, tests). */
  id: string;
  /** Lowest and highest level that deals it. */
  min: Difficulty;
  max: Difficulty;
  /** Rows of the field: 15 characters (mirrored) or 29. */
  rows: string[];
  sym?: boolean;
}

export const PACK_COLS = 29;
export const PACK_ROWS = 12;
const packX = (col: number) => 10 + col * 10;
const packY = (row: number) => 100 + row * 24;

export const PACK: readonly PackField[] = [
  {
    id: 'chevron',
    min: 1,
    max: 3,
    sym: true,
    rows: [
      'o...o...o...o..',
      '..o...o...o...o',
      'X...o...X...o..',
      '..o...o...o...+',
      'o...X...o...X..',
      '..o...o...o...o',
      '....o...X...o..',
      '......o...o...X',
      '........o...o..',
      '..........X...o',
      '............o..',
      '...............',
    ],
  },
  {
    id: 'hourglass',
    min: 1,
    max: 5,
    sym: true,
    rows: [
      'o...o...o...o..',
      '..X...o...X...o',
      '....o...o...o..',
      '......X...o...X',
      '........o...o..',
      '..........o...*',
      '..........o...+',
      '........o...o..',
      '......X...o...X',
      '....o...o...o..',
      '..X...o...X...o',
      'o...o...o...o..',
    ],
  },
  {
    id: 'towers',
    min: 2,
    max: 5,
    sym: true,
    rows: [
      '....o.....o....',
      '....o..X..o....',
      '....o.....o...o',
      '....o..#..o....',
      '....o.....o...o',
      '....o..X..o....',
      '....o.....o...*',
      '....o..#..o....',
      '....o.....o...o',
      '....*..X..o....',
      '..o.........o..',
      'o...o.....o...+',
    ],
  },
  {
    id: 'smile',
    min: 1,
    max: 2,
    sym: true,
    rows: [
      '...............',
      '....o.o.o......',
      '...o.....o.....',
      '....o.X.o......',
      '...o.....o.....',
      '....o.o.o......',
      '.............o.',
      'o.............+',
      '.o..........X..',
      '..X........o...',
      '...o.X.o.X.....',
      '.....o...o...o.',
    ],
  },
  {
    id: 'crossfire',
    min: 2,
    max: 4,
    sym: true,
    rows: [
      '..o...X...o...X',
      'X...o.......o..',
      '......o...X....',
      '..X.....o......',
      '..........o...+',
      '....X.......o..',
      '..............*',
      '....X.......o..',
      '..........o....',
      '..X.....o......',
      '......o...X...o',
      '....o.......X..',
    ],
  },
  {
    id: 'pockets',
    min: 3,
    max: 5,
    sym: true,
    rows: [
      'o...o...o...o..',
      '..o...o...o...o',
      '...............',
      'o.....o.....o..',
      'o..#..o..X..o..',
      'o.....o.....o..',
      '.o.o.o.o.o.o.o.',
      '...............',
      '..X...+...X....',
      '...............',
      '.o...o...o...o.',
      '...*.......*...',
    ],
  },
  {
    id: 'vault',
    min: 3,
    max: 5,
    sym: true,
    rows: [
      'o.....o.......o',
      '...o.....o.....',
      '..............o',
      'X...........o..',
      '..........o...#',
      '..o.....o...X..',
      '......o...#...*',
      '..o.....o...X..',
      'X.........o...#',
      '............o..',
      '...+..........o',
      'o.....o.....o..',
    ],
  },
  {
    id: 'ladder',
    min: 2,
    max: 4,
    sym: true,
    rows: [
      '...............',
      'o.o.o.o.o.o....',
      '.X.....X.......',
      '....o.o.o.o.o.o',
      '..X......X.....',
      'o.o.o.o.o.o....',
      '.....X......X..',
      '....o.o.o.o.o.o',
      '.X.......+.....',
      'o.o.o.o.o.o....',
      '....X......X...',
      '....o.*.o.o.o.o',
    ],
  },
  {
    id: 'alley',
    min: 2,
    max: 5,
    sym: true,
    rows: [
      'o...o...o...o..',
      '...............',
      '..X.......X....',
      '......B........',
      '..o.o.....o.o..',
      '..X.........X..',
      '..............B',
      '....o...o......',
      'X.....B.....X..',
      '..o.......o....',
      '....X.o.X......',
      'o.............o',
    ],
  },
  {
    id: 'chandelier',
    min: 1,
    max: 3,
    sym: true,
    rows: [
      '..............o',
      '..........o...X',
      '......o...X....',
      '..o...X.......o',
      'o...X.....o....',
      '..o.......X...+',
      '......o.......o',
      '...............',
      '....o...o...o..',
      '..X...X...X....',
      '....o...o...o..',
      '...............',
    ],
  },
  {
    id: 'checker',
    min: 1,
    max: 5,
    sym: true,
    rows: [
      'o...X...o...X..',
      '..o...o...o...o',
      'X...o...X...o..',
      '..o...o...o...o',
      'o...X...o...X..',
      '..*...o...o...o',
      'o...o...X...o..',
      '..o...o...o...+',
      'X...o...o...X..',
      '..o...o...o...o',
      'o...X...o...o..',
      '..o...o...*...o',
    ],
  },
  {
    id: 'zigzag',
    min: 4,
    max: 5,
    rows: [
      'o.o.o.o.o.o.o.o.o.o.o........',
      '......X.......X.......o.o....',
      '........o.o.o.o.o.o.o.o.o.o.o',
      '....X...........X............',
      'o.o.o.o.o.o.o.o.o.o.o........',
      '..........#...........X...*..',
      '........o.o.o.o.o.o.o.o.o.o.o',
      '..X...........#..............',
      'o.o.o.o.o.o.o.o.o.o.o........',
      '..........X...........X......',
      '........o.o.o.o.o.o.o.o.o.o.o',
      '....+...........#............',
    ],
  },
  {
    id: 'keep',
    min: 4,
    max: 5,
    sym: true,
    rows: [
      '....o.....o....',
      '..X.........X..',
      'o...o.o.o.o.o..',
      '..o............',
      '....#...X...#..',
      '..o.....*......',
      '......o.o.o....',
      '..o...o...#...+',
      '......o.o.o....',
      '..o.........X..',
      '....o.o.o.o.o.o',
      'X..............',
    ],
  },
  {
    id: 'pinwheel',
    min: 3,
    max: 5,
    rows: [
      '..............o.o.o.o.o.o....',
      '..X...........o..............',
      '..o.....X.....o.......X......',
      '..o...........o..............',
      '..o.....X.....o.....#.....+..',
      '..o...........o..............',
      'o.o.o.o.o.o.o.*.o.o.o.o.o.o.o',
      '..............o...........o..',
      '......#.......o...X.......o..',
      '..........X...o...........o..',
      '..............o.....X.....o..',
      '....o.o.o.o.o.o...........o..',
    ],
  },
];

export type Mark = 'o' | 'X' | '#' | '*' | '+' | 'B';

/** The pieces of a field, mirrored left-right when `flip`. */
export function packPieces(f: PackField, flip: boolean): { x: number; y: number; mark: Mark }[] {
  const out: { x: number; y: number; mark: Mark }[] = [];
  f.rows.forEach((line, r) => {
    const row = f.sym ? line + line.slice(0, 14).split('').reverse().join('') : line;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      out.push({ x: packX(flip ? PACK_COLS - 1 - c : c), y: packY(r), mark: ch as Mark });
    }
  });
  return out;
}

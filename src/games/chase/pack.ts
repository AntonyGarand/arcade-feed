import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';
import { DEN, DOOR, type Layout, PATH, WALL } from './maze';

/**
 * Hand-made garden mazes, dealt alongside the generated ones. Each is drawn as its left half plus the
 * middle column (the right half is its mirror):
 *
 * - `#` hedge, `.` seed, `o` berry, `_` bare path (no seed)
 * - `<` side passage on the left edge (it wraps around to the right edge)
 * - `S` the mouse's start, `N` the middle of the nest (`n` beside it), `^` the nest's door
 *
 * Design rules they share (and the generator follows): one-cell corridors with no dead ends, the nest
 * in the middle with its door on top, berries far apart and away from the start, no long corridor
 * without a turn-off, and a side passage or two to shake the owls.
 */
export interface PackMaze {
  id: string;
  name: () => string;
  /** Levels it can be dealt at. */
  min: Difficulty;
  max: Difficulty;
  half: readonly string[];
}

export const PACK: readonly PackMaze[] = [
  {
    id: 'little-garden',
    name: () => L('Little garden', 'Petit jardin'),
    min: 1,
    max: 2,
    half: [
      '######',
      '#o....',
      '#.#.##',
      '#.....',
      '#.#.#.',
      '<.....',
      '#.#.#^',
      '#.#.nN',
      '#.#.##',
      '#.....',
      '#.###.',
      '#o..#.',
      '#.#.#.',
      '#....S',
      '######',
    ],
  },
  {
    id: 'clover',
    name: () => L('Clover', 'Trèfle'),
    min: 1,
    max: 3,
    half: [
      '########',
      '#o.....#',
      '#.#.##.#',
      '#.#.....',
      '#.###.#.',
      '#.....#.',
      '###.#.#.',
      '<...#...',
      '#.#.#.#^',
      '#.#.#.nN',
      '#.#.#.##',
      '#.......',
      '#.#.###.',
      '#.#.....',
      '#.###.##',
      '#o.....S',
      '########',
    ],
  },
  {
    id: 'fishbone',
    name: () => L('Fishbone', 'Arête'),
    min: 1,
    max: 3,
    half: [
      '########',
      '#......#',
      '#.#.#..#',
      '#o#.#...',
      '#.#.#.#.',
      '#.....#.',
      '#.#.#.#.',
      '<.#.#...',
      '#.#.#.#^',
      '#...#.nN',
      '###.#.##',
      '#.......',
      '#.#.#.#.',
      '#o#.#.#.',
      '#.#.#.#.',
      '#......S',
      '########',
    ],
  },
  {
    id: 'crossroads',
    name: () => L('Crossroads', 'Carrefour'),
    min: 2,
    max: 4,
    half: [
      '########',
      '#o......',
      '#.###.##',
      '#.#.....',
      '#.#.###.',
      '#...#...',
      '###.#.##',
      '<...#...',
      '#.#.#.#^',
      '#.#.#.nN',
      '#.#.#.##',
      '#.......',
      '#.###.#.',
      '#.#.....',
      '#.#.####',
      '#...#...',
      '#.###.##',
      '#o.....S',
      '########',
    ],
  },
  {
    id: 'twin-ponds',
    name: () => L('Twin ponds', 'Étangs jumeaux'),
    min: 2,
    max: 3,
    half: [
      '########',
      '#o.....#',
      '#.###..#',
      '#.###...',
      '#.###.#.',
      '#.....#.',
      '###.#.#.',
      '<...#...',
      '#.#.#.#^',
      '#.#...nN',
      '#.#.#.##',
      '#...#...',
      '#.#.###.',
      '#.#.....',
      '#.###.#.',
      '#.###.#.',
      '#.###...',
      '#o.....S',
      '########',
    ],
  },
  {
    id: 'ladder',
    name: () => L('Ladder', 'Échelle'),
    min: 2,
    max: 4,
    half: [
      '########',
      '#o.#....',
      '#..#.#.#',
      '#....#..',
      '#..#.#.#',
      '#..#....',
      '#..####.',
      '<.......',
      '#..##.#^',
      '#..##.nN',
      '#..##.##',
      '#.......',
      '#..#.##.',
      '#..#.##.',
      '#....#..',
      '#..#.#.#',
      '#o.#...S',
      '########',
    ],
  },
  {
    id: 'pinwheel',
    name: () => L('Pinwheel', 'Moulinet'),
    min: 3,
    max: 5,
    half: [
      '########',
      '#o.....#',
      '#.###..#',
      '#.......',
      '#.###.#.',
      '#.#.....',
      '#.#.#.##',
      '<...#...',
      '###.#.#^',
      '#...#.nN',
      '#.#.#.##',
      '#.#.....',
      '#.#.###.',
      '#.#...#.',
      '#.###.#.',
      '#.....#.',
      '#.#.#.#.',
      '#o#.#...',
      '#.#.###.',
      '#......S',
      '########',
    ],
  },
  {
    id: 'long-walls',
    name: () => L('Long walls', 'Longs murs'),
    min: 3,
    max: 5,
    half: [
      '########',
      '#o......',
      '#.#.###.',
      '#.#.#...',
      '#.#.#.##',
      '#...#...',
      '###.###.',
      '<.......',
      '#.###.#^',
      '#.#...nN',
      '#.#.#.##',
      '#...#...',
      '###.#.#.',
      '#.....#.',
      '#.###.#.',
      '#.#.....',
      '#.#.#.##',
      '#o#.#...',
      '#.#.###.',
      '#......S',
      '########',
    ],
  },
  {
    id: 'beehive',
    name: () => L('Beehive', 'Ruche'),
    min: 3,
    max: 5,
    half: [
      '########',
      '#o..#...',
      '#.#.#.#.',
      '#.#...#.',
      '#.###.#.',
      '#...#...',
      '###.#.##',
      '<.......',
      '#.#.#.#^',
      '#.#.#.nN',
      '#.#.#.##',
      '#.#.....',
      '#...###.',
      '#.#.#...',
      '#.#.#.##',
      '#.#.....',
      '#.#.#.#.',
      '#o..#...',
      '#.#.#.#.',
      '#......S',
      '########',
    ],
  },
  {
    id: 'switchback',
    name: () => L('Switchback', 'Lacets'),
    min: 3,
    max: 5,
    half: [
      '########',
      '#o.....#',
      '#.####.#',
      '#......#',
      '#####.##',
      '#.......',
      '#.###.##',
      '<.#.....',
      '#.#.#.#^',
      '#...#.nN',
      '#.#.#.##',
      '#.#.....',
      '#.###.#.',
      '#.....#.',
      '###.#.#.',
      '#...#...',
      '#.#####.',
      '#o......',
      '#.#.###.',
      '#......S',
      '########',
    ],
  },
  {
    id: 'orchard',
    name: () => L('Orchard', 'Verger'),
    min: 4,
    max: 5,
    half: [
      '########',
      '#o......',
      '#.#.#.#.',
      '#.......',
      '#.#.#.#.',
      '#.......',
      '###.#.##',
      '<...#...',
      '#.#.#.#.',
      '#.#.....',
      '#.#.#.#^',
      '#...#.nN',
      '###.#.##',
      '<.......',
      '#.#.#.#.',
      '#.......',
      '#.#.#.#.',
      '#o......',
      '#.#.#.#.',
      '#......S',
      '########',
    ],
  },
  {
    id: 'keyhole',
    name: () => L('Keyhole', 'Trou de serrure'),
    min: 4,
    max: 5,
    half: [
      '########',
      '#o......',
      '#.###.##',
      '#.#.....',
      '#.#.#.#.',
      '#...#.#.',
      '###.#...',
      '<...#.##',
      '#.###...',
      '#.#.....',
      '#.#.#.#^',
      '#...#.nN',
      '#.#.#.##',
      '#.#.....',
      '#.#.###.',
      '#...#...',
      '###.#.##',
      '#o..#...',
      '#.#.#.#.',
      '#......S',
      '########',
    ],
  },
  {
    id: 'fortress',
    name: () => L('Fortress', 'Forteresse'),
    min: 4,
    max: 5,
    half: [
      '########',
      '#o......',
      '#.##.##.',
      '#.......',
      '#.#.###.',
      '#.#.#...',
      '#.....#.',
      '###.#.#.',
      '<...#...',
      '#.#.#.#^',
      '#.#.#.nN',
      '#.#.#.##',
      '#...#...',
      '###.#.#.',
      '<.....#.',
      '#.###...',
      '#.#...##',
      '#o#.#...',
      '#.#.#.#.',
      '#......S',
      '########',
    ],
  },
];

/** The garden mazes that can be dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((m) => d >= m.min && d <= m.max);

/** Turn a pack maze's half drawing into a full, mirrored layout. */
export function parseMaze(m: PackMaze): Layout {
  const rows = m.half.length;
  const w = m.half[0].length;
  const cols = 2 * w - 1;
  const grid = new Uint8Array(cols * rows);
  let den = -1;
  let start = -1;
  const berries: number[] = [];
  const bare: number[] = [];
  const tunnels: number[] = [];
  for (let r = 0; r < rows; r++) {
    const half = m.half[r];
    if (half.length !== w) throw new Error(`${m.id}: row ${r} is ${half.length} wide, not ${w}`);
    const line = half + half.slice(0, -1).split('').reverse().join('');
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const ch = line[c];
      grid[i] = ch === '#' ? WALL : ch === '^' ? DOOR : ch === 'n' || ch === 'N' ? DEN : PATH;
      if (ch === 'N') den = i;
      else if (ch === 'S') start = i;
      else if (ch === 'o') berries.push(i);
      else if (ch === '_' || ch === '<') bare.push(i);
      if (ch === '<' && c === 0) tunnels.push(r);
    }
  }
  if (den < 0 || start < 0) throw new Error(`${m.id}: no nest or start`);
  return { cols, rows, grid, den, start, exit: den - 2 * cols, berries, bare, tunnels };
}

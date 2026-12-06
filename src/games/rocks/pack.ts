/**
 * Hand-made rock fields. Each one is an 11 × 13 map of the 300 × 400 field (the ship starts in the
 * middle cell, row 6 column 5), a flow that sets how the rocks move off, and the levels it suits.
 *
 *   O big rock        o medium rock     + big rock used only when the level needs more rocks
 *   I iron big rock   C crystal big rock (splits in three)    s medium seeker rock
 *   M mother rock     * mine            @ gravity well        . empty
 *
 * Rocks keep a ring of open space around the ship, and flows never aim a lane at it: rows flows
 * leave the middle rows open, column flows the middle columns.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

/** How a field's rocks move off: circling the ship, in sliding rows or columns, sideways, or adrift. */
export type Flow = 'orbit' | 'counter' | 'rows' | 'cols' | 'side' | 'still';

export interface Layout {
  id: string;
  name: () => string;
  min: Difficulty;
  max: Difficulty;
  flow: Flow;
  map: readonly string[];
}

const COLS = 11;
const ROWS = 13;

export const PACK: readonly Layout[] = [
  {
    id: 'halo',
    name: () => L('Halo', 'Auréole'),
    min: 1,
    max: 2,
    flow: 'orbit',
    map: [
      '...........',
      '.....O.....',
      '..+.....+..',
      '...........',
      'O.........O',
      '...........',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '..+.....+..',
      '.....O.....',
      '...........',
    ],
  },
  {
    id: 'convoys',
    name: () => L('Convoys', 'Convois'),
    min: 1,
    max: 2,
    flow: 'rows',
    map: [
      '...........',
      '.O...+...O.',
      '...........',
      '...o...o...',
      '...........',
      '...........',
      '...........',
      '...........',
      '...........',
      '...o...o...',
      '...........',
      '.+...+...+.',
      '...........',
    ],
  },
  {
    id: 'moons',
    name: () => L('Twin moons', 'Lunes jumelles'),
    min: 1,
    max: 3,
    flow: 'side',
    map: [
      '...........',
      '...O...O...',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '...........',
      '...O...O...',
      '.....+.....',
    ],
  },
  {
    id: 'pinwheel',
    name: () => L('Pinwheel', 'Moulinet'),
    min: 2,
    max: 3,
    flow: 'orbit',
    map: [
      'O..........',
      '.....+.....',
      '........o..',
      '..o........',
      '..........O',
      '+..........',
      '...........',
      '..........+',
      'O..........',
      '........o..',
      '..o........',
      '.....+.....',
      '..........+',
    ],
  },
  {
    id: 'pillars',
    name: () => L('Pillars', 'Piliers'),
    min: 2,
    max: 3,
    flow: 'cols',
    map: [
      'O.........O',
      '...........',
      '.o.......o.',
      '...........',
      '+.........+',
      '...........',
      '+.........+',
      '...........',
      '+.........+',
      '...........',
      '.o.......o.',
      '...........',
      '...........',
    ],
  },
  {
    id: 'crown',
    name: () => L('Crystal crown', 'Couronne'),
    min: 2,
    max: 4,
    flow: 'side',
    map: [
      '...........',
      '.C...+...C.',
      '...........',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '...........',
      '...........',
      '..+.....+..',
      '...........',
      '.....+.....',
      '+.........+',
    ],
  },
  {
    id: 'crossfire',
    name: () => L('Crossfire', 'Feux croisés'),
    min: 3,
    max: 4,
    flow: 'side',
    map: [
      '.....*.....',
      '.O.......O.',
      '...........',
      '.....*.....',
      'O.........+',
      '...........',
      '*.........*',
      '...........',
      '+.........O',
      '.....*.....',
      '...........',
      '.O...+...O.',
      '...........',
    ],
  },
  {
    id: 'vault',
    name: () => L('Iron vault', 'Voûte de fer'),
    min: 3,
    max: 4,
    flow: 'orbit',
    map: [
      '...........',
      '..I.....I..',
      '...........',
      '...........',
      'O.........O',
      '...........',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '...........',
      '..O..+..O..',
      '...........',
    ],
  },
  {
    id: 'nest',
    name: () => L('Seeker nest', 'Nid de chasseurs'),
    min: 3,
    max: 5,
    flow: 'still',
    map: [
      's.........s',
      '...........',
      '..O.....O..',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '+.........+',
      '...........',
      '...........',
      '..O..+..O..',
      '...........',
      's....+....s',
    ],
  },
  {
    id: 'streams',
    name: () => L('Streams', 'Courants'),
    min: 3,
    max: 5,
    flow: 'rows',
    map: [
      'O...O...O..',
      '...........',
      '.o...o...o.',
      '...........',
      '...........',
      '...........',
      '...........',
      '...........',
      '...........',
      '...........',
      '.o...+...o.',
      '...........',
      'O...+...+.+',
    ],
  },
  {
    id: 'spiral',
    name: () => L('Spiral well', 'Puits spirale'),
    min: 4,
    max: 5,
    flow: 'counter',
    map: [
      '...........',
      '.O...O...O.',
      '...........',
      '...........',
      'O.........+',
      '...........',
      '...........',
      '...........',
      '+.........O',
      '...........',
      '...@.......',
      '.O...+...+.',
      '...........',
    ],
  },
  {
    id: 'mother',
    name: () => L('Mother lode', 'Filon mère'),
    min: 4,
    max: 5,
    flow: 'still',
    map: [
      '.....M.....',
      '...........',
      '...........',
      '...........',
      'O.........O',
      '...........',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '...........',
      '.O...+...O.',
      '...........',
    ],
  },
  {
    id: 'gauntlet',
    name: () => L('Gauntlet', 'Corridor'),
    min: 4,
    max: 5,
    flow: 'cols',
    map: [
      'I.........I',
      '...........',
      '.O.......O.',
      '...........',
      '*.........*',
      '...........',
      'O.........O',
      '...........',
      '*.........*',
      '...........',
      '.+.......+.',
      '...........',
      '+.........+',
    ],
  },
  {
    id: 'shards',
    name: () => L('Shard ring', 'Anneau d’éclats'),
    min: 5,
    max: 5,
    flow: 'orbit',
    map: [
      '...........',
      '..C.....C..',
      '...........',
      '...........',
      'O.........+',
      '...........',
      '...........',
      '...........',
      '+.........+',
      '...........',
      '...........',
      '..C..+..C..',
      '...........',
    ],
  },
];

/** One piece of a layout, in world units. */
export interface Cell {
  ch: string;
  x: number;
  y: number;
}

/** The pieces of a layout's map, centred in their cells of a `w` × `h` field. */
export function cells(l: Layout, w: number, h: number): Cell[] {
  const out: Cell[] = [];
  l.map.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (row[c] !== '.') out.push({ ch: row[c], x: ((c + 0.5) * w) / COLS, y: ((r + 0.5) * h) / ROWS });
  });
  return out;
}

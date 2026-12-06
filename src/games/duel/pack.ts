/**
 * Hand-made mid-fields. Each map is 10 columns (30 units each) by 7 rows covering the middle of the
 * court (row centres from y 130 to 274, 24 apart), and the levels it suits. Runs of block letters
 * merge into one block. The serve spot in the middle is always left open.
 *
 *   # block   ~ swaying block   o bumper   * bonus star   @ portal (two per map)   . empty
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Layout {
  id: string;
  name: () => string;
  min: Difficulty;
  max: Difficulty;
  map: readonly string[];
}

export const PACK_COLS = 10;
export const PACK_TOP = 130;
export const PACK_ROW = 24;

export const PACK: readonly Layout[] = [
  {
    id: 'gate',
    name: () => L('Gates', 'Portes'),
    min: 1,
    max: 2,
    map: ['..........', '.###..###.', '..........', '..........', '..........', '.###..###.', '..........'],
  },
  {
    id: 'pins',
    name: () => L('Pinball pins', 'Quilles'),
    min: 1,
    max: 3,
    map: ['..........', '..o....o..', '..........', 'o........o', '..........', '..o....o..', '..........'],
  },
  {
    id: 'stars',
    name: () => L('Star run', 'Course aux étoiles'),
    min: 1,
    max: 2,
    map: ['....*.....', '..........', '#........#', '..........', '#........#', '..........', '.....*....'],
  },
  {
    id: 'zigzag',
    name: () => L('Zigzag', 'Zigzag'),
    min: 2,
    max: 3,
    map: ['##........', '..##......', '.......##.', '..........', '##........', '.......##.', '....##....'],
  },
  {
    id: 'funnel',
    name: () => L('Funnel', 'Entonnoir'),
    min: 2,
    max: 3,
    map: ['..........', '..........', '..........', '..........', '#........#', '.##....##.', '...#..#...'],
  },
  {
    id: 'wormhole',
    name: () => L('Wormhole', 'Trou de ver'),
    min: 3,
    max: 4,
    map: ['....##....', '.@........', '..........', '..........', '..........', '........@.', '....##....'],
  },
  {
    id: 'crossfire',
    name: () => L('Crossfire', 'Feux croisés'),
    min: 3,
    max: 5,
    map: ['~~~.......', '..........', '.o......o.', '..........', '.o......o.', '..........', '.......~~~'],
  },
  {
    id: 'pillars',
    name: () => L('Pillars', 'Piliers'),
    min: 3,
    max: 5,
    map: ['..#....#..', '..........', '#........#', '..........', '#........#', '..........', '..#....#..'],
  },
  {
    id: 'shutters',
    name: () => L('Shutters', 'Volets'),
    min: 4,
    max: 5,
    map: ['...####...', '@.........', '..........', '..........', '..........', '.........@', '...####...'],
  },
  {
    id: 'halo',
    name: () => L('Bumper halo', 'Halo de bumpers'),
    min: 4,
    max: 5,
    map: ['...o..o...', '.o......o.', '..........', 'o........o', '..........', '.o......o.', '...o..o...'],
  },
  {
    id: 'sliders',
    name: () => L('Sliders', 'Glissières'),
    min: 4,
    max: 5,
    map: ['~~~~......', '..........', '..*....*..', '..........', '..........', '..........', '......~~~~'],
  },
  {
    id: 'keep',
    name: () => L('The Keep', 'Le Donjon'),
    min: 5,
    max: 5,
    map: ['..######..', '..........', '.o......o.', '..........', '.o......o.', '..........', '..######..'],
  },
];

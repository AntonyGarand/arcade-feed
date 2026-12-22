import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

/**
 * Hand-made dig boards: rubble to clear away completely, drawn from the top row down (they sit on
 * the floor). `#` rubble, `*` a bomb in the rubble, `.` empty. Every row has at least one gap, so
 * none starts out full, and every gap can be reached once the rows above it are gone.
 */
export interface Layout {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  rows: readonly string[];
}

export const PACK: readonly Layout[] = [
  {
    id: 'funnel',
    min: 1,
    max: 2,
    name: () => L('Funnel', 'Entonnoir'),
    rows: ['#........#', '##......##', '###....###', '####..####', '#####.####', '####.#####'],
  },
  {
    id: 'slope',
    min: 1,
    max: 3,
    name: () => L('Slope', 'Pente'),
    rows: ['.........#', '........##', '.......###', '......####', '.....#####', '....######', '...#######'],
  },
  {
    id: 'staircase',
    min: 1,
    max: 3,
    name: () => L('Staircase', 'Escalier'),
    rows: ['#.########', '##.#######', '###.######', '####.#####', '#####.####', '######.###'],
  },
  {
    id: 'twin-wells',
    min: 1,
    max: 3,
    name: () => L('Twin wells', 'Puits jumeaux'),
    rows: ['##.####.##', '##.####.##', '##.####.##', '##.####.##', '###.##.###', '###.##.###'],
  },
  {
    id: 'pillars',
    min: 2,
    max: 4,
    name: () => L('Pillars', 'Piliers'),
    rows: ['#...#...##', '#...#...##', '##.###.###', '##.###.###', '#####.####', '####.#####'],
  },
  {
    id: 'bomb-vault',
    min: 2,
    max: 4,
    name: () => L('Bomb vault', 'Coffre à bombes'),
    rows: ['#####.####', '###*##.###', '####.#####', '#.###*####', '######.###', '##*#.#####', '#######.##'],
  },
  {
    id: 'swiss',
    min: 2,
    max: 5,
    name: () => L('Swiss cheese', 'Gruyère'),
    rows: ['###.######', '#.########', '######.###', '########.#', '.#########', '####.#####', '##.#######', '#######.##'],
  },
  {
    id: 'zigzag',
    min: 2,
    max: 5,
    name: () => L('Zigzag', 'Zigzag'),
    rows: ['.#########', '#########.', '.#########', '#########.', '.#########', '#########.', '.#########', '#########.'],
  },
  {
    id: 'ladder',
    min: 3,
    max: 5,
    name: () => L('Ladder', 'Échelle'),
    rows: ['#.######.#', '##.####.##', '###.##.###', '####..####', '###.##.###', '##.####.##', '#.######.#'],
  },
  {
    id: 'tunnel',
    min: 3,
    max: 5,
    name: () => L('Tunnel', 'Tunnel'),
    rows: ['####.#####', '####.#####', '###.######', '###.######', '##.#######', '##.#######', '###.######', '####.#####', '#####.####'],
  },
  {
    id: 'deep-well',
    min: 3,
    max: 5,
    name: () => L('Deep well', 'Puits profond'),
    rows: [
      '#####.####',
      '#####.####',
      '##*##.####',
      '#####.####',
      '#####.####',
      '#####.##*#',
      '#####.####',
      '#####.####',
      '#####.####',
      '#####.####',
    ],
  },
  {
    id: 'overhang',
    min: 4,
    max: 5,
    name: () => L('Overhang', 'Surplomb'),
    rows: ['..########', '#.########', '#.########', '########..', '########.#', '########.#', '###..#####', '####.#####', '####.#####'],
  },
  {
    id: 'bunker',
    min: 4,
    max: 5,
    name: () => L('Bunker', 'Bunker'),
    rows: ['#.##**##.#', '#.######.#', '#.######.#', '#.######.#', '####..####', '###.######', '######.###', '#.########'],
  },
  {
    id: 'fortress',
    min: 4,
    max: 5,
    name: () => L('Fortress', 'Forteresse'),
    rows: [
      '.#########',
      '##*###.###',
      '###.######',
      '#######*.#',
      '#.########',
      '#####.####',
      '########.#',
      '##.###*###',
      '######.###',
      '.#########',
      '####*##.##',
      '###.######',
    ],
  },
];

/** The layouts that can be dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

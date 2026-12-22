import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

/** How the jar's walls run: straight, narrowing towards the floor, or pinched in the middle. */
export type Shape = 'straight' | 'funnel' | 'hourglass';

/**
 * Hand-made jars: a starting setup drawn in rows across the jar, top row first (rows sit 24 units
 * apart, the last row on the floor). `o` a fixed peg, `0`–`5` a fruit of that size, `R` a rock,
 * `.` empty. Fruit and rocks fall and settle before the level starts; pegs stay put.
 */
export interface Layout {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  /** Jar width (default: the level's). */
  width?: number;
  shape?: Shape;
  rows: readonly string[];
}

/** Columns in a layout row. */
export const PACK_COLS = 12;

export const PACK: readonly Layout[] = [
  {
    id: 'head-start',
    min: 1,
    max: 2,
    name: () => L('Head start', 'Coup de pouce'),
    rows: ['............', '............', '............', '............', '1...2..2...1'],
  },
  {
    id: 'pairs',
    min: 1,
    max: 2,
    name: () => L('Pairs', 'Paires'),
    rows: ['............', '............', '............', '............', '0..1..0..1..'],
  },
  {
    id: 'peg-row',
    min: 1,
    max: 3,
    name: () => L('Peg row', 'Rangée de clous'),
    rows: ['............', '.o...o...o..', '............', '............', '............'],
  },
  {
    id: 'shelf',
    min: 2,
    max: 4,
    name: () => L('Shelf', 'Tablette'),
    rows: ['............', '............', 'ooooo.......', '............', '............'],
  },
  {
    id: 'rubble',
    min: 2,
    max: 4,
    name: () => L('Rubble floor', 'Plancher d’éboulis'),
    rows: ['............', '............', '............', '............', 'R...R...R..R'],
  },
  {
    id: 'funnel',
    min: 2,
    max: 4,
    name: () => L('Funnel jar', 'Bocal entonnoir'),
    width: 250,
    shape: 'funnel',
    rows: ['............', '............', '.....o......', '............', '............'],
  },
  {
    id: 'clutter',
    min: 3,
    max: 5,
    name: () => L('Clutter', 'Fouillis'),
    rows: ['............', '............', '............', '1...3...2...', '0.2.1.3.0.2.'],
  },
  {
    id: 'twin-shelves',
    min: 3,
    max: 4,
    name: () => L('Twin shelves', 'Deux tablettes'),
    rows: ['............', '............', 'oooo....oooo', '............', '............'],
  },
  {
    id: 'pachinko',
    min: 3,
    max: 4,
    name: () => L('Pachinko', 'Pachinko'),
    rows: ['............', '..o.....o...', '............', '............', '.....o....o.', '............'],
  },
  {
    id: 'boulders',
    min: 3,
    max: 5,
    name: () => L('Boulders', 'Rochers'),
    rows: ['............', '............', '............', '..R.....R...', '1.R.2.R..3.R'],
  },
  {
    id: 'hourglass',
    min: 4,
    max: 5,
    name: () => L('Hourglass', 'Sablier'),
    width: 250,
    shape: 'hourglass',
    rows: ['............', '............', '............', '............', '2.0.....1.3.'],
  },
  {
    id: 'totem',
    min: 4,
    max: 5,
    name: () => L('Totem', 'Totem'),
    rows: ['............', '.....1......', '.....2......', '.....3......', '.....4......'],
  },
  {
    id: 'gauntlet',
    min: 4,
    max: 5,
    name: () => L('Gauntlet', 'Parcours'),
    rows: ['............', '.o.......o..', '............', '.....o......', '............', 'R.1.....2..R'],
  },
  {
    id: 'cellar',
    min: 3,
    max: 4,
    name: () => L('Cellar', 'Cellier'),
    rows: ['............', '............', '............', 'R..........R', '3.0.2.1.0.2.'],
  },
];

/** The layouts that can be dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

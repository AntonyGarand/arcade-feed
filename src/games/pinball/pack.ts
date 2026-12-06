import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

/**
 * Hand-made upper fields, dealt alongside the generated tables. Each layout is 9 rows of 15 cells
 * over the field between the top lanes and the slingshots (cell centre x = 34 + 12·col,
 * y = 92 + 18·row, so col 7 sits on the table's centre line). The flippers, slingshots, lanes and
 * walls stay the table's own; sizes (bumper radius, targets per bank) still follow the level.
 *
 * Cells:
 * - `O` bumper, `~` drifting bumper (double points), `G` ghost bumper (fades in and out)
 * - `o` rubber pin: a row of them is a fence the ball can't squeeze through
 * - `*` star (five or more make a star hunt), `S` kickout saucer, `V` black hole, `X` mine
 * - `=` a run marks a drop-target bank centred on it, `-` a sliding one
 * - `L` / `R` in the first / last column: a bank along that wall, starting at that row
 *
 * Design notes: most layouts are mirror-symmetric around col 7 (both flippers get the same shots);
 * fences and pins make choke points that reward aim; the nastier pieces (mines, ghosts, the black
 * hole) only show up from Hard.
 */
export interface Layout {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  blurb: () => string;
  rows: readonly string[];
}

export const PACK_COLS = 15;
export const PACK_ROWS = 9;
export const cellX = (col: number) => 34 + 12 * col;
export const cellY = (row: number) => 92 + 18 * row;

export const PACK: readonly Layout[] = [
  {
    id: 'triangle',
    min: 1,
    max: 3,
    name: () => L('Triangle', 'Triangle'),
    blurb: () => L('Three pop bumpers and a centre bank.', 'Trois champignons et une rangée au centre.'),
    rows: [
      '...............',
      '....O.....O....',
      '...............',
      '.......O.......',
      '...............',
      '..*.........*..',
      '...............',
      '.....=====.....',
      '...............',
    ],
  },
  {
    id: 'towers',
    min: 1,
    max: 3,
    name: () => L('Twin towers', 'Tours jumelles'),
    blurb: () => L('Two bumper columns guard the side banks.', 'Deux colonnes de champignons gardent les cibles.'),
    rows: [
      '...............',
      '...O.......O...',
      'L.............R',
      '...............',
      '...O.......O...',
      '.......*.......',
      '......o.o......',
      '...............',
      '...............',
    ],
  },
  {
    id: 'funnel',
    min: 1,
    max: 4,
    name: () => L('Funnel', 'Entonnoir'),
    blurb: () => L('Pins steer the ball down into the saucer.', 'Des tiges guident la bille vers la soucoupe.'),
    rows: [
      '...............',
      '.....O...O.....',
      '...............',
      '.o...........o.',
      '..o.........o..',
      '...o.......o...',
      '....o..S..o....',
      '...............',
      '......===......',
    ],
  },
  {
    id: 'starfield',
    min: 1,
    max: 4,
    name: () => L('Starfield', 'Champ d’étoiles'),
    blurb: () => L('Five stars around three bumpers.', 'Cinq étoiles autour de trois champignons.'),
    rows: [
      '...............',
      '..*....O....*..',
      '...............',
      'L..O.......O...',
      '.......*.......',
      '...............',
      '..*.........*..',
      '...............',
      '...............',
    ],
  },
  {
    id: 'carousel',
    min: 2,
    max: 5,
    name: () => L('Carousel', 'Carrousel'),
    blurb: () => L('A saucer ringed by bumpers.', 'Une soucoupe entourée de champignons.'),
    rows: [
      '.......O.......',
      '...............',
      '...............',
      '...O...S...O...',
      '...............',
      '...............',
      '.......O.......',
      '...............',
      '.*...=====...*.',
    ],
  },
  {
    id: 'pachinko',
    min: 2,
    max: 5,
    name: () => L('Pachinko', 'Pachinko'),
    blurb: () => L('A pin garden over a saucer.', 'Un jardin de tiges au-dessus d’une soucoupe.'),
    rows: [
      '...............',
      '...O.......O...',
      '...............',
      '.o..o..o..o..o.',
      '...............',
      '..o..o...o..o..',
      '.......S.......',
      '.o..o.....o..o.',
      '...............',
    ],
  },
  {
    id: 'zigzag',
    min: 2,
    max: 4,
    name: () => L('Zigzag', 'Zigzag'),
    blurb: () => L('Pin fences make a winding path.', 'Des clôtures de tiges font un sentier sinueux.'),
    rows: [
      '.........O....R',
      '..*............',
      'ooooo..........',
      '.......O....*..',
      '..........ooooo',
      '..*............',
      'ooooo..........',
      '..........O....',
      '...............',
    ],
  },
  {
    id: 'range',
    min: 2,
    max: 5,
    name: () => L('Shooting range', 'Stand de tir'),
    blurb: () => L('Side banks and a sliding bank.', 'Cibles de côté et une rangée qui glisse.'),
    rows: [
      '...............',
      '.....O...O.....',
      'L.............R',
      '...............',
      '....-------....',
      '...............',
      '.......O.......',
      '...............',
      '...............',
    ],
  },
  {
    id: 'haunted',
    min: 3,
    max: 5,
    name: () => L('Haunted', 'Hantée'),
    blurb: () => L('Five ghost bumpers fade in and out.', 'Cinq champignons fantômes vont et viennent.'),
    rows: [
      '...............',
      '....G.....G....',
      '...............',
      '.......G.......',
      '.*...........*.',
      '....G.....G....',
      '...............',
      '.......*.......',
      '.....=====.....',
    ],
  },
  {
    id: 'crossfire',
    min: 3,
    max: 5,
    name: () => L('Crossfire', 'Feux croisés'),
    blurb: () => L('Three drifting bumpers between two banks.', 'Trois champignons mobiles entre deux rangées.'),
    rows: [
      '...............',
      '.......~.......',
      'L.............R',
      '...............',
      '...~.......~...',
      '...............',
      '.......O.......',
      '...............',
      '..*....=....*..',
    ],
  },
  {
    id: 'blackgate',
    min: 3,
    max: 5,
    name: () => L('Event horizon', 'Horizon'),
    blurb: () => L('Stars ring a black hole: skim, don’t sink.', 'Des étoiles autour d’un trou noir : frôlez-le.'),
    rows: [
      '...............',
      '...O...*...O...',
      'L.............R',
      '.......*.......',
      '....o.....o....',
      '..*....V....*..',
      '....o.....o....',
      '.......*.......',
      '...............',
    ],
  },
  {
    id: 'minefield',
    min: 4,
    max: 5,
    name: () => L('Minefield', 'Champ de mines'),
    blurb: () => L('Mines between the bumpers fling the ball.', 'Des mines entre les champignons lancent la bille.'),
    rows: [
      '...............',
      '....O.....O....',
      'L.............R',
      '..X....O....X..',
      '...............',
      '.....X...X.....',
      '..O.........O..',
      '...............',
      '....=======....',
    ],
  },
  {
    id: 'crown',
    min: 4,
    max: 5,
    name: () => L('Crown', 'Couronne'),
    blurb: () => L('A saucer guarded by mines, a sliding bank.', 'Une soucoupe gardée par des mines.'),
    rows: [
      '...O.......O...',
      '.......O.......',
      '...............',
      '..O.........O..',
      '.....X...X.....',
      '.......S.......',
      '...............',
      '....-------....',
      '...............',
    ],
  },
  {
    id: 'hourglass',
    min: 4,
    max: 5,
    name: () => L('Hourglass', 'Sablier'),
    blurb: () => L('Pin walls choke the middle; a mine waits.', 'Des murs de tiges étranglent le centre.'),
    rows: [
      '...............',
      '...G.......G...',
      'L.............R',
      '.ooo.......ooo.',
      '....oo...oo....',
      '.O.....X.....O.',
      '....oo...oo....',
      '.ooo.......ooo.',
      '..*.........*..',
    ],
  },
];

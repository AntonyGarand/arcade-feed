/**
 * Hand-made landing sites, dealt alongside the generated ground. Each one is drawn on the same grid as
 * the generator (31 points, one every 10 units across the 300-wide field) and tagged with the levels
 * it suits; the physics (gravity, fuel, wind, lives) still come from the level.
 *
 * What designing them taught the generator: a site is interesting when the best pad is guarded (a
 * spire, a roof or a ring makes you earn it) while a safe, cheap pad stays in plain reach.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Layout {
  id: string;
  /** Levels it's dealt at. */
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  blurb: () => string;
  /** Start x of the ship. */
  start: number;
  /** Ground control points [point index 0–30, y], joined by straight lines. */
  ground: [number, number][];
  /** Pads [first point, width in points, multiplier, y]: the ground is flattened under them. */
  pads: [number, number, number, number][];
  /** Cave roof control points [point index, y] (a y above 30 leaves the sky open there). */
  roof?: [number, number][];
  /** Rings to fly through before the pads open [x, y]. */
  rings?: [number, number][];
  /** Drifting rocks [x, y, speed]. */
  rocks?: [number, number, number][];
  /** Mines bobbing up and down [x, y, amplitude]. */
  mines?: [number, number, number][];
  /** Tank size against the level's, for long trips (default 1). */
  fuel?: number;
}

export const PACK: readonly Layout[] = [
  {
    id: 'crater',
    min: 1,
    max: 2,
    name: () => L('Crater', 'Cratère'),
    blurb: () => L('A wide bowl with the best pad at the bottom.', 'Un grand bol, la meilleure plateforme au fond.'),
    start: 60,
    ground: [
      [0, 240],
      [4, 290],
      [9, 345],
      [15, 370],
      [21, 345],
      [26, 290],
      [30, 240],
    ],
    pads: [
      [2, 6, 1, 268],
      [13, 4, 3, 370],
      [23, 5, 2, 305],
    ],
  },
  {
    id: 'mesa',
    min: 1,
    max: 3,
    name: () => L('Mesa', 'Mesa'),
    blurb: () => L('The ×3 sits on a cliff-sided mesa.', 'Le ×3 trône sur une mesa aux flancs à pic.'),
    start: 250,
    ground: [
      [0, 360],
      [6, 366],
      [9, 335],
      [10, 250],
      [16, 250],
      [17, 335],
      [20, 372],
      [30, 350],
    ],
    pads: [
      [1, 5, 1, 362],
      [11, 4, 3, 250],
      [22, 5, 2, 366],
    ],
  },
  {
    id: 'valleys',
    min: 1,
    max: 3,
    name: () => L('Twin valleys', 'Vallées jumelles'),
    blurb: () => L('A tall ridge splits two valleys.', 'Une haute crête sépare deux vallées.'),
    start: 50,
    ground: [
      [0, 300],
      [3, 335],
      [8, 345],
      [11, 260],
      [14, 190],
      [17, 250],
      [20, 370],
      [26, 345],
      [30, 290],
    ],
    pads: [
      [3, 5, 1, 340],
      [20, 4, 3, 370],
      [25, 3, 2, 340],
    ],
  },
  {
    id: 'stairs',
    min: 2,
    max: 4,
    name: () => L('Staircase', 'Escalier'),
    blurb: () => L('Terraces step down to a narrow pad.', 'Des terrasses descendent vers une plateforme étroite.'),
    start: 40,
    ground: [
      [0, 236],
      [7, 240],
      [8, 285],
      [14, 280],
      [15, 322],
      [21, 318],
      [22, 365],
      [30, 360],
    ],
    pads: [
      [1, 5, 1, 238],
      [9, 4, 2, 282],
      [25, 3, 3, 362],
    ],
  },
  {
    id: 'needle',
    fuel: 1.1,
    min: 3,
    max: 5,
    name: () => L('The Needle', "L'Aiguille"),
    blurb: () => L('The ×3 hides at the bottom of a shaft.', 'Le ×3 se cache au fond d’un puits.'),
    start: 40,
    ground: [
      [0, 330],
      [6, 300],
      [10, 205],
      [12, 160],
      [13, 300],
      [14, 380],
      [17, 380],
      [18, 300],
      [19, 160],
      [21, 210],
      [24, 300],
      [30, 320],
    ],
    pads: [
      [14, 3, 3, 380],
      [1, 5, 1, 325],
      [25, 4, 2, 312],
    ],
  },
  {
    id: 'overhang',
    fuel: 1.1,
    min: 4,
    max: 5,
    name: () => L('Overhang', 'Surplomb'),
    blurb: () => L('Drop down the shaft, then fly under the roof.', 'Descendez le puits, puis volez sous le plafond.'),
    start: 30,
    ground: [
      [0, 340],
      [5, 322],
      [10, 350],
      [15, 300],
      [20, 360],
      [25, 345],
      [30, 330],
    ],
    roof: [
      [0, 10],
      [5, 10],
      [7, 185],
      [12, 200],
      [18, 215],
      [24, 230],
      [30, 215],
    ],
    pads: [
      [26, 3, 3, 345],
      [8, 4, 2, 345],
      [16, 3, 1, 320],
    ],
  },
  {
    id: 'peaks',
    min: 2,
    max: 4,
    name: () => L('Twin peaks', 'Pics jumeaux'),
    blurb: () => L('The best pad sits between two peaks.', 'La meilleure plateforme est entre deux pics.'),
    start: 270,
    ground: [
      [0, 350],
      [5, 340],
      [8, 200],
      [10, 320],
      [13, 370],
      [16, 320],
      [18, 180],
      [21, 330],
      [26, 360],
      [30, 340],
    ],
    pads: [
      [11, 4, 3, 370],
      [1, 4, 1, 348],
      [24, 5, 2, 358],
    ],
  },
  {
    id: 'gauntlet',
    fuel: 1.4,
    min: 3,
    max: 5,
    name: () => L('Gauntlet', 'Parcours'),
    blurb: () => L('Two rings and a rock before the pads open.', 'Deux anneaux et une roche avant les plateformes.'),
    start: 40,
    ground: [
      [0, 340],
      [6, 320],
      [10, 350],
      [16, 330],
      [20, 360],
      [26, 330],
      [30, 345],
    ],
    pads: [
      [2, 4, 1, 330],
      [13, 4, 2, 345],
      [25, 3, 3, 330],
    ],
    rings: [
      [110, 170],
      [215, 235],
    ],
    rocks: [[150, 130, 16]],
  },
  {
    id: 'ledge',
    min: 3,
    max: 5,
    name: () => L('Ledge', 'Corniche'),
    blurb: () => L('The ×3 is a notch cut in a cliff.', 'Le ×3 est une entaille dans la falaise.'),
    start: 60,
    ground: [
      [0, 370],
      [10, 376],
      [18, 372],
      [21, 355],
      [22, 250],
      [27, 250],
      [28, 175],
      [30, 150],
    ],
    pads: [
      [23, 4, 3, 250],
      [2, 6, 1, 372],
      [12, 4, 2, 374],
    ],
  },
  {
    id: 'saw',
    min: 4,
    max: 5,
    name: () => L('Saw teeth', 'Dents de scie'),
    blurb: () => L('Jagged teeth, two small pads between them.', 'Des dents acérées, deux petites plateformes.'),
    start: 40,
    ground: [
      [0, 300],
      [2, 225],
      [4, 330],
      [6, 205],
      [8, 330],
      [10, 210],
      [12, 342],
      [16, 342],
      [18, 200],
      [20, 330],
      [22, 195],
      [24, 342],
      [27, 342],
      [29, 230],
      [30, 250],
    ],
    pads: [
      [13, 3, 3, 342],
      [24, 3, 2, 342],
    ],
  },
  {
    id: 'chimney',
    fuel: 1.3,
    min: 4,
    max: 5,
    name: () => L('Chimney', 'Cheminée'),
    blurb: () => L('A low cave: the ×1 under the chimney is safe.', 'Une grotte basse : le ×1 sous la cheminée est sûr.'),
    start: 250,
    ground: [
      [0, 350],
      [8, 335],
      [14, 360],
      [20, 325],
      [26, 350],
      [30, 350],
    ],
    roof: [
      [0, 205],
      [10, 215],
      [21, 205],
      [22, 10],
      [28, 10],
      [29, 215],
      [30, 210],
    ],
    pads: [
      [2, 3, 3, 350],
      [10, 4, 2, 345],
      [23, 4, 1, 340],
    ],
  },
  {
    id: 'island',
    min: 1,
    max: 4,
    name: () => L('Island', 'Îlot'),
    blurb: () => L('The ×3 tops a pillar in a deep pit.', 'Le ×3 coiffe un pilier dans une fosse.'),
    start: 40,
    ground: [
      [0, 250],
      [5, 262],
      [7, 385],
      [12, 385],
      [13, 280],
      [17, 280],
      [18, 385],
      [23, 385],
      [25, 262],
      [30, 250],
    ],
    pads: [
      [14, 3, 3, 280],
      [1, 4, 1, 254],
      [26, 4, 2, 252],
    ],
  },
  {
    id: 'haul',
    fuel: 1.15,
    min: 3,
    max: 5,
    name: () => L('Long haul', 'Long trajet'),
    blurb: () => L('Three spires stand between you and the ×3.', 'Trois flèches vous séparent du ×3.'),
    start: 20,
    ground: [
      [0, 330],
      [5, 240],
      [7, 330],
      [11, 200],
      [13, 340],
      [18, 180],
      [20, 330],
      [22, 360],
      [26, 340],
      [30, 345],
    ],
    pads: [
      [1, 3, 1, 330],
      [14, 3, 2, 340],
      [27, 3, 3, 345],
    ],
  },
  {
    id: 'minefield',
    fuel: 1.1,
    min: 4,
    max: 5,
    name: () => L('Minefield', 'Champ de mines'),
    blurb: () => L('Bobbing mines guard every way down.', 'Des mines qui flottent gardent chaque descente.'),
    start: 30,
    ground: [
      [0, 340],
      [8, 352],
      [14, 330],
      [20, 360],
      [26, 335],
      [30, 345],
    ],
    pads: [
      [4, 4, 1, 345],
      [15, 3, 2, 335],
      [25, 3, 3, 338],
    ],
    mines: [
      [100, 230, 45],
      [200, 250, 40],
      [215, 185, 35],
    ],
  },
];

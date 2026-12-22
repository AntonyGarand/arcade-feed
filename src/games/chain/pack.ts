/**
 * Hand-made marble tracks, dealt alongside the generated spirals. Each is a path of corner points in
 * the 300 × 420 field, from the mouth to the hole (its corners get rounded), tagged with the levels it
 * suits. Every pass stays at least 40 units from the next one and from the shooter in the middle
 * (150, 222), so the marbles of two passes never touch and every pass can be shot at.
 *
 * What designing them taught the generator: a track whose dangerous end is far from the shooter plays
 * very differently from the usual inward spiral, so the generator gained the outward spiral (the
 * hole on the outside, the mouth next to the shooter).
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Layout {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  blurb: () => string;
  /** Corner points, mouth first. */
  path: [number, number][];
}

export const PACK: readonly Layout[] = [
  {
    id: 'serpent',
    min: 1,
    max: 2,
    name: () => L('Serpent', 'Serpent'),
    blurb: () => L('Long rows back and forth, top to bottom.', 'De longues rangées en zigzag, de haut en bas.'),
    path: [
      [25, 30],
      [275, 30],
      [275, 80],
      [25, 80],
      [25, 130],
      [275, 130],
      [275, 300],
      [25, 300],
      [25, 350],
      [275, 350],
    ],
  },
  {
    id: 'bowl',
    min: 1,
    max: 2,
    name: () => L('Bowl', 'Bol'),
    blurb: () => L('Down, across, up, then down again inside.', 'En bas, en travers, en haut, puis à l’intérieur.'),
    path: [
      [25, 25],
      [25, 370],
      [275, 370],
      [275, 25],
      [225, 25],
      [225, 320],
      [75, 320],
      [75, 70],
    ],
  },
  {
    id: 'hairpin',
    min: 1,
    max: 3,
    name: () => L('Hairpin', 'Épingle'),
    blurb: () => L('Around the edge, then a tight hairpin in.', 'Le tour du terrain, puis une épingle serrée.'),
    path: [
      [25, 395],
      [25, 25],
      [275, 25],
      [275, 395],
      [75, 395],
      [75, 75],
      [225, 75],
      [225, 320],
    ],
  },
  {
    id: 'zigzag',
    min: 2,
    max: 3,
    name: () => L('Zigzag', 'Zigzag'),
    blurb: () => L('Tall columns, up and down across the field.', 'De hautes colonnes, de haut en bas.'),
    path: [
      [25, 25],
      [25, 395],
      [75, 395],
      [75, 25],
      [125, 25],
      [125, 160],
      [175, 160],
      [175, 25],
      [225, 25],
      [225, 395],
      [275, 395],
      [275, 150],
    ],
  },
  {
    id: 'square',
    min: 2,
    max: 4,
    name: () => L('Square spiral', 'Spirale carrée'),
    blurb: () => L('A spiral with hard corners.', 'Une spirale aux coins carrés.'),
    path: [
      [275, 25],
      [275, 395],
      [25, 395],
      [25, 75],
      [225, 75],
      [225, 345],
      [90, 345],
    ],
  },
  {
    id: 'sfig',
    min: 2,
    max: 4,
    name: () => L('Big S', 'Grand S'),
    blurb: () => L('One big S from the top to the bottom.', 'Un grand S du haut jusqu’en bas.'),
    path: [
      [275, 30],
      [30, 30],
      [30, 120],
      [270, 120],
      [270, 320],
      [30, 320],
      [30, 395],
      [275, 395],
    ],
  },
  {
    id: 'comb',
    min: 3,
    max: 5,
    name: () => L('Comb', 'Peigne'),
    blurb: () => L('Short teeth along the top half.', 'De courtes dents dans le haut du terrain.'),
    path: [
      [25, 25],
      [25, 180],
      [70, 180],
      [70, 25],
      [115, 25],
      [115, 150],
      [185, 150],
      [185, 25],
      [230, 25],
      [230, 180],
      [275, 180],
      [275, 25],
    ],
  },
  {
    id: 'lowcomb',
    min: 3,
    max: 5,
    name: () => L('Low comb', 'Peigne bas'),
    blurb: () => L('Short teeth along the bottom: a quick track.', 'De courtes dents en bas : un trajet court.'),
    path: [
      [25, 395],
      [25, 265],
      [70, 265],
      [70, 395],
      [115, 395],
      [115, 295],
      [185, 295],
      [185, 395],
      [230, 395],
      [230, 265],
      [275, 265],
      [275, 395],
    ],
  },
  {
    id: 'insideout',
    min: 3,
    max: 5,
    name: () => L('Inside out', 'À l’envers'),
    blurb: () => L('It starts by the shooter and ends far out.', 'Ça part du tireur et finit au loin.'),
    path: [
      [190, 170],
      [190, 280],
      [70, 280],
      [70, 120],
      [230, 120],
      [230, 330],
      [30, 330],
      [30, 40],
      [270, 40],
      [270, 200],
    ],
  },
  {
    id: 'ring',
    min: 4,
    max: 5,
    name: () => L('Ring road', 'Périphérique'),
    blurb: () => L('One lap of the edge: short and fast.', 'Un tour du bord : court et rapide.'),
    path: [
      [275, 395],
      [275, 25],
      [25, 25],
      [25, 395],
      [225, 395],
      [225, 330],
    ],
  },
  {
    id: 'uturn',
    min: 4,
    max: 5,
    name: () => L('U-turns', 'Demi-tours'),
    blurb: () => L('Wide bends from the top to the bottom.', 'De larges virages du haut vers le bas.'),
    path: [
      [25, 25],
      [275, 25],
      [275, 130],
      [70, 130],
      [70, 320],
      [275, 320],
      [275, 395],
      [25, 395],
    ],
  },
  {
    id: 'hooks',
    min: 4,
    max: 5,
    name: () => L('Twin hooks', 'Doubles crochets'),
    blurb: () => L('Two hooks wrap around the shooter.', 'Deux crochets enveloppent le tireur.'),
    path: [
      [25, 25],
      [275, 25],
      [275, 95],
      [70, 95],
      [70, 160],
      [230, 160],
      [230, 290],
      [70, 290],
      [70, 395],
      [275, 395],
    ],
  },
];

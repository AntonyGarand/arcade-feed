/**
 * Hand-made ranges, dealt alongside the procedural ones. Each is a small designed course: the shooting
 * order (targets take turns in the order listed), a rhythm between near and far, high and low, and at
 * most one obstacle idea. The wind, the arrows and the face size still come from the level.
 *
 * Coordinates are world units (see `rules.ts`: the field is 300 × 400, the ground at 356, the bow at
 * 40, 292). Text is `[English, Québec French]`, passed through `L()` by the game.
 */
import type { Difficulty } from '../../core/types';

export type Text = readonly [en: string, fr: string];

interface PackTarget {
  x: number;
  y: number;
  /** Bobs up and down this far. */
  bob?: number;
  /** Slides left and right this far on a rail. */
  slide?: number;
  /** Face size against the level's (default 1). */
  size?: number;
  /** Hangs on a rope this long from above and swings (the rest position is `x`, `y`). */
  rope?: number;
}

export interface PackRange {
  id: string;
  name: Text;
  blurb: Text;
  /** A few words for the start gate when a twist is added (≤ 28 characters). */
  short: Text;
  min: Difficulty;
  max: Difficulty;
  targets: readonly PackTarget[];
  /** A palisade: its left edge and its top. */
  wall?: { x: number; top: number };
  /** An overhang: arrows can't fly above `y` between `x0` and `x1`. */
  roof?: { x0: number; x1: number; y: number };
  /** Balloons drifting up at these columns. */
  balloons?: readonly number[];
  /** The wind swells and drops. */
  gusts?: boolean;
}

export const PACK: readonly PackRange[] = [
  {
    id: 'steps',
    name: ['Three steps', 'Trois marches'],
    blurb: ['Each target a step higher and further.', 'Chaque cible une marche plus haute et plus loin.'],
    short: ['Three steps', 'Trois marches'],
    min: 1,
    max: 3,
    targets: [
      { x: 150, y: 300 },
      { x: 215, y: 240 },
      { x: 280, y: 180 },
    ],
  },
  {
    id: 'hilltop',
    name: ['Hilltop', 'Sommet'],
    blurb: ['One far target, high on the hill.', 'Une seule cible, loin et haut sur la colline.'],
    short: ['Hilltop', 'Sommet'],
    min: 1,
    max: 2,
    targets: [{ x: 272, y: 150 }],
  },
  {
    id: 'seesaw',
    name: ['Near and far', 'Proche et loin'],
    blurb: ['Swap between a near target and a far one.', 'Alternez entre une cible proche et une lointaine.'],
    short: ['Near and far', 'Proche et loin'],
    min: 1,
    max: 3,
    targets: [
      { x: 145, y: 250 },
      { x: 285, y: 290 },
    ],
  },
  {
    id: 'ladder',
    name: ['Balloon ladder', 'Échelle de ballons'],
    blurb: ['A column of balloons rises before the target.', 'Une colonne de ballons monte devant la cible.'],
    short: ['Balloon ladder', 'Échelle de ballons'],
    min: 1,
    max: 3,
    targets: [{ x: 260, y: 230 }],
    balloons: [170, 172, 174, 176],
  },
  {
    id: 'fence',
    name: ['Over the fence', 'Saut de clôture'],
    blurb: ['Lob over the fence to two targets behind it.', 'Tirez en cloche au-dessus de la clôture.'],
    short: ['Over the fence', 'Clôture à franchir'],
    min: 2,
    max: 4,
    wall: { x: 104, top: 262 },
    targets: [
      { x: 200, y: 215 },
      { x: 272, y: 170 },
    ],
  },
  {
    id: 'mirror',
    name: ['Mirror', 'Miroir'],
    blurb: ['High, low, high: a mirrored row.', 'Haut, bas, haut : une rangée en miroir.'],
    short: ['Mirrored row', 'Rangée en miroir'],
    min: 2,
    max: 4,
    targets: [
      { x: 170, y: 190 },
      { x: 225, y: 300 },
      { x: 280, y: 190 },
    ],
  },
  {
    id: 'duet',
    name: ['Bobbing duet', 'Duo dansant'],
    blurb: ['Two targets bob in turn: catch each at rest.', 'Deux cibles dansent : attrapez-les au bon moment.'],
    short: ['Bobbing duet', 'Duo dansant'],
    min: 2,
    max: 4,
    targets: [
      { x: 190, y: 230, bob: 34 },
      { x: 270, y: 210, bob: 34 },
    ],
  },
  {
    id: 'eaves',
    name: ['Under the eaves', 'Sous l’avant-toit'],
    blurb: ['A low roof hangs over the range: shoot flat.', 'Un toit bas couvre le champ : tirez à plat.'],
    short: ['Low roof', 'Toit bas'],
    min: 3,
    max: 5,
    roof: { x0: 118, x1: 300, y: 205 },
    targets: [
      { x: 175, y: 290 },
      { x: 265, y: 275 },
    ],
  },
  {
    id: 'gallery',
    name: ['Shooting gallery', 'Galerie de tir'],
    blurb: ['Three targets slide on rails at three heights.', 'Trois cibles glissent sur des rails.'],
    short: ['Rail targets', 'Cibles sur rail'],
    min: 3,
    max: 5,
    targets: [
      { x: 210, y: 300, slide: 30 },
      { x: 225, y: 230, slide: 40 },
      { x: 240, y: 160, slide: 30 },
    ],
  },
  {
    id: 'nest',
    name: ['Crow’s nest', 'Nid-de-pie'],
    blurb: ['A small target up high, a big one down low.', 'Une petite cible en haut, une grosse en bas.'],
    short: ['High and low', 'Haut et bas'],
    min: 3,
    max: 5,
    targets: [
      { x: 160, y: 300, size: 1.25 },
      { x: 280, y: 110, size: 0.85 },
    ],
  },
  {
    id: 'chimes',
    name: ['Chimes', 'Carillon'],
    blurb: ['Two targets swing from ropes like bells.', 'Deux cibles se balancent comme des cloches.'],
    short: ['Swinging bells', 'Cloches qui balancent'],
    min: 4,
    max: 5,
    targets: [
      { x: 200, y: 230, rope: 140 },
      { x: 270, y: 200, rope: 110 },
    ],
  },
  {
    id: 'storm',
    name: ['Storm front', 'Front orageux'],
    blurb: ['Gusts and three far targets: pick your moment.', 'Rafales et trois cibles lointaines.'],
    short: ['Storm front', 'Front orageux'],
    min: 4,
    max: 5,
    gusts: true,
    targets: [
      { x: 250, y: 260 },
      { x: 285, y: 180 },
      { x: 265, y: 120 },
    ],
  },
  {
    id: 'slot',
    name: ['The slot', 'La fente'],
    blurb: ['Thread between the fence and the roof.', 'Passez entre la clôture et le toit.'],
    short: ['Fence and roof', 'Clôture et toit'],
    min: 4,
    max: 5,
    wall: { x: 110, top: 262 },
    roof: { x0: 92, x1: 165, y: 175 },
    targets: [
      { x: 245, y: 255 },
      { x: 285, y: 215 },
    ],
  },
  {
    id: 'lighthouse',
    name: ['Lighthouse', 'Phare'],
    blurb: ['A tall wall, and a target sliding behind it.', 'Un haut mur, et une cible qui glisse derrière.'],
    short: ['Tall wall', 'Haut mur'],
    min: 5,
    max: 5,
    wall: { x: 125, top: 222 },
    targets: [
      { x: 240, y: 170, slide: 35 },
      { x: 270, y: 120 },
    ],
  },
];

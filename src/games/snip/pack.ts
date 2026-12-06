/**
 * Hand-made Snip puzzles, dealt alongside the generator (and mirrored half the time). Each gives the
 * ropes, the hazards and its solution; the critter, the stars and the sprinkles are placed along the
 * solution's path when the level is built, so a puzzle can never ask for an impossible line.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';
import type { KindId } from './rules';

type XY = readonly [x: number, y: number];

export interface Puzzle {
  id: string;
  name: () => string;
  /** Levels it can be dealt at. */
  min: Difficulty;
  max: Difficulty;
  kind: KindId;
  /** Where the sweet hangs (before settling). */
  at: XY;
  /** Anchors, each rope as long as its reach to `at`, plus a slack fraction (default 2%). */
  ropes: readonly (readonly [x: number, y: number, slack?: number])[];
  /** The solution: [rope (−1 pops the bubble, −2 puffs the blower), frames after the previous action]. */
  plan: readonly (readonly [rope: number, wait: number])[];
  spikes?: readonly XY[];
  /** Saw tracks: centre, half-track, period (s) and phase. */
  saws?: readonly (readonly [x: number, y: number, dx: number, dy: number, period: number, ph: number])[];
  /** Zappers (timed to be off as the solution passes): centre and period (s). */
  zaps?: readonly (readonly [x: number, y: number, period: number])[];
  bubble?: XY;
  wind?: number;
  /** The blower: height, direction it blows (+1: right) and puffs. */
  puff?: readonly [y: number, dir: 1 | -1, puffs?: number];
  /** A pacing critter: amplitude and period (s), in step with the landing. */
  pace?: readonly [amp: number, period: number];
  /** Rope `rope`'s anchor rides a rail: amplitude, period (s) and phase. */
  rail?: readonly [rope: number, amp: number, period: number, ph: number];
}

export const PACK: readonly Puzzle[] = [
  {
    id: 'first-swing',
    name: () => L('First swing', 'Premier élan'),
    min: 1,
    max: 2,
    kind: 'classic',
    at: [150, 150],
    ropes: [
      [125, 40],
      [230, 80],
    ],
    plan: [
      [1, 30],
      [0, 54],
    ],
  },
  {
    id: 'tightrope',
    name: () => L('Tightrope', 'Funambule'),
    min: 1,
    max: 3,
    kind: 'classic',
    at: [150, 140],
    ropes: [
      [40, 100],
      [125, 40],
      [260, 100],
    ],
    plan: [
      [2, 30],
      [0, 20],
      [1, 30],
    ],
  },
  {
    id: 'spike-pit',
    name: () => L('Spike pit', 'Fosse à pics'),
    min: 2,
    max: 4,
    kind: 'classic',
    at: [150, 150],
    ropes: [
      [80, 70],
      [170, 60],
    ],
    plan: [
      [0, 30],
      [1, 46],
    ],
    spikes: [[150, 265]],
  },
  {
    id: 'bubble-lift',
    name: () => L('Bubble lift', 'Ascenseur'),
    min: 2,
    max: 4,
    kind: 'bubble',
    at: [90, 130],
    ropes: [
      [40, 60],
      [150, 60],
    ],
    plan: [
      [0, 30],
      [1, 40],
      [-1, 90],
    ],
    bubble: [180, 212],
    wind: -110,
    spikes: [[150, 330]],
  },
  {
    id: 'crosswind',
    name: () => L('Crosswind', 'Vent de travers'),
    min: 2,
    max: 5,
    kind: 'breeze',
    at: [180, 140],
    ropes: [
      [120, 50],
      [215, 55],
    ],
    plan: [
      [0, 30],
      [1, 47],
    ],
    wind: -150,
  },
  {
    id: 'blower',
    name: () => L('Blower', 'Souffleuse'),
    min: 2,
    max: 4,
    kind: 'puffer',
    at: [90, 130],
    ropes: [
      [50, 50],
      [140, 50],
    ],
    plan: [
      [0, 30],
      [1, 10],
      [-2, 28],
    ],
    puff: [220, 1, 2],
    spikes: [[90, 250]],
  },
  {
    id: 'saw-run',
    name: () => L('Saw run', 'Couloir de scies'),
    min: 3,
    max: 5,
    kind: 'saws',
    at: [90, 140],
    ropes: [
      [40, 60],
      [135, 45],
    ],
    plan: [
      [0, 30],
      [1, 50],
    ],
    saws: [
      [150, 245, 0, 30, 2.4, 0],
      [168, 285, 12, 0, 2, 1],
    ],
  },
  {
    id: 'rail-ride',
    name: () => L('Rail ride', 'Sur le rail'),
    min: 3,
    max: 5,
    kind: 'rail',
    at: [150, 150],
    ropes: [
      [80, 50],
      [185, 50],
    ],
    plan: [
      [0, 30],
      [1, 88],
    ],
    rail: [1, 40, 2.2, 0],
  },
  {
    id: 'zap-gate',
    name: () => L('Zap gate', 'Porte zappée'),
    min: 4,
    max: 5,
    kind: 'blink',
    at: [150, 140],
    ropes: [
      [115, 60],
      [170, 55],
    ],
    plan: [
      [0, 30],
      [1, 45],
    ],
    zaps: [
      [176, 146, 1.6],
      [198, 205, 1.3],
      [207, 270, 1.1],
    ],
  },
  {
    id: 'funnel',
    name: () => L('Funnel', 'Entonnoir'),
    min: 3,
    max: 5,
    kind: 'classic',
    at: [150, 130],
    ropes: [
      [110, 50],
      [150, 40],
      [230, 90],
    ],
    plan: [
      [1, 30],
      [2, 20],
      [0, 85],
    ],
    spikes: [
      [62, 215],
      [140, 200],
      [150, 265],
      [70, 290],
    ],
  },
  {
    id: 'pace-pit',
    name: () => L('Pacing pit', 'Fosse agitée'),
    min: 3,
    max: 4,
    kind: 'pacer',
    at: [120, 140],
    ropes: [
      [95, 55],
      [190, 70],
    ],
    plan: [
      [1, 30],
      [0, 25],
    ],
    pace: [40, 3.2],
    spikes: [
      [30, 262],
      [122, 270],
      [118, 205],
    ],
  },
  {
    id: 'four-corners',
    name: () => L('Four corners', 'Quatre coins'),
    min: 4,
    max: 5,
    kind: 'classic',
    at: [150, 150],
    ropes: [
      [40, 60],
      [110, 40],
      [190, 40],
      [260, 60],
    ],
    plan: [
      [3, 30],
      [0, 25],
      [2, 35],
      [1, 85],
    ],
    spikes: [
      [120, 230],
      [40, 290],
      [125, 330],
    ],
  },
  {
    id: 'gale',
    name: () => L('Gale', 'Bourrasque'),
    min: 4,
    max: 5,
    kind: 'breeze',
    at: [100, 130],
    ropes: [
      [60, 50],
      [130, 40],
      [170, 80],
    ],
    plan: [
      [2, 30],
      [1, 30],
      [0, 45],
    ],
    wind: 240,
    spikes: [
      [70, 250],
      [165, 250],
      [105, 320],
    ],
  },
  {
    id: 'last-puff',
    name: () => L('Last puff', 'Dernier souffle'),
    min: 4,
    max: 5,
    kind: 'puffer',
    at: [180, 130],
    ropes: [
      [140, 50],
      [240, 60],
      [200, 40],
    ],
    plan: [
      [1, 30],
      [2, 30],
      [-2, 20],
      [0, 45],
    ],
    puff: [180, -1, 1],
    spikes: [
      [110, 240],
      [20, 200],
    ],
  },
];

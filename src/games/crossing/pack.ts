/**
 * Hand-made crossings, dealt alongside the generated lanes. Each lists rows 1 to 11 (the goal bank and
 * the start bank are fixed) in a short notation, with speeds at Easy's pace: the level scales them.
 *
 *   '-'                          grass
 *   'river <speed> /<loop> …'    L<len>@<x> log, T turtles, D diving turtles, C crocodile,
 *                                P@<col> lily pad that sinks now and then (on a still lane, speed 0)
 *   'road <speed> /<loop> …'     c<len>@<x> car or truck
 *   'rail <speed> /<loop> …'     t<len>@<x> train
 *   'snake <speed> /<loop> …'    S<len>@<x> snake on a grass strip
 *
 * What designing them taught the generator: a rest strip is a promise, so a snake on it (the snakes
 * kind, the snake twist) changes the whole rhythm; and still lily pads that sink on a beat make a
 * timing puzzle the drifting lanes can't.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';
import type { ItemType } from './rules';

interface LaneSpec {
  type: 'grass' | 'river' | 'road' | 'rail' | 'snake';
  speed: number;
  period: number;
  /** [type, length, start x, dives?] */
  items: [ItemType, number, number, boolean][];
}

export interface Layout {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  blurb: () => string;
  /** Rows 1 to 11. */
  lanes: LaneSpec[];
}

const ITEMS: Record<string, [ItemType, boolean]> = {
  L: ['log', false],
  T: ['turtle', false],
  D: ['turtle', true],
  C: ['croc', false],
  P: ['lily', true],
  c: ['car', false],
  t: ['train', false],
  S: ['snake', false],
};

/** Read one lane of the notation. */
function lane(spec: string): LaneSpec {
  if (spec === '-') return { type: 'grass', speed: 0, period: 1, items: [] };
  const [type, speed, loop, ...items] = spec.split(' ');
  return {
    type: type as LaneSpec['type'],
    speed: Number(speed),
    period: Number(loop.slice(1)),
    items: items.map((it) => {
      const [kind, dives] = ITEMS[it[0]];
      const [len, x] = it.slice(1).split('@');
      // Lily pads sit on whole columns of a still lane (4 is the hidden margin left of the field).
      return kind === 'lily' ? [kind, 1, Number(x) + 4, dives] : [kind, Number(len), Number(x), dives];
    }),
  };
}

const layout = (id: string, min: Difficulty, max: Difficulty, name: () => string, blurb: () => string, rows: string[]): Layout => ({
  id,
  min,
  max,
  name,
  blurb,
  lanes: rows.map(lane),
});

export const PACK: readonly Layout[] = [
  layout(
    'meadow',
    1,
    2,
    () => L('Meadow', 'Prairie'),
    () => L('Grass between every lane: rest as you go.', 'Du gazon entre chaque voie : reposez-vous en route.'),
    [
      'river 0.8 /18 L4@0 L4@6 L4@12',
      '-',
      'river -0.7 /18 L4.5@0 L4@7 L3.5@13',
      '-',
      'river 0.9 /19 L4@0 L3.5@6 L4@12',
      '-',
      'road -1.0 /19 c1@0 c2@6 c1@13',
      '-',
      'road 1.2 /18 c1@0 c1@6 c1@12',
      '-',
      'road -0.9 /20 c2@0 c1@7 c1@14',
    ],
  ),
  layout(
    'sprint',
    1,
    3,
    () => L('Sprint', 'Sprint'),
    () => L('Two big lanes of each: cross them in one go.', 'Deux grosses voies de chaque : d’une traite.'),
    [
      '-',
      'river 1.0 /18 L4@0 L4@6 L3.5@12',
      'river -1.1 /19 L4@0 L3.5@7 L4@13',
      '-',
      '-',
      '-',
      '-',
      'road 1.3 /18 c1@0 c1@6 c2@11',
      'road -1.5 /19 c2@0 c1@7 c1@13',
      '-',
      '-',
    ],
  ),
  layout(
    'convoy',
    1,
    3,
    () => L('Convoy', 'Convoi'),
    () => L('Long trucks in convoys, with wide gaps.', 'De longs camions en convoi, avec de grands trous.'),
    [
      'river -0.8 /19 L4@0 L4@7 L3.5@13',
      'river 0.7 /18 L4.5@0 L4@7 L3@13',
      '-',
      'river -0.9 /19 L4@0 L3.5@7 L4@13',
      '-',
      '-',
      'road 1.0 /22 c3@0 c3@11',
      'road -0.9 /25 c3@0 c3@4 c3@15',
      '-',
      'road 1.1 /24 c3@0 c3@4 c2@14',
      'road -0.8 /22 c3@0 c3@11',
    ],
  ),
  layout(
    'raft',
    2,
    3,
    () => L('Turtle raft', 'Radeau de tortues'),
    () => L('Turtles on every other lane, some diving.', 'Des tortues une voie sur deux, certaines plongent.'),
    [
      'river 0.9 /18 T3@0 D3@5 T2@10 D3@14',
      'river -0.8 /19 L3.5@0 L3@6 L3.5@12',
      'river 1.0 /18 D3@0 T3@5 D2@10 T3@14',
      'river -0.7 /19 L4@0 L3@7 L3@13',
      'river 0.8 /18 T2@0 T3@4 D3@9 T2@14',
      '-',
      'road 1.1 /19 c1@0 c2@6 c1@13',
      'road -1.3 /18 c1@0 c1@6 c1@12',
      '-',
      'road 1.0 /20 c2@0 c2@8 c1@15',
      'road -1.4 /19 c1@0 c1@7 c1@13',
    ],
  ),
  layout(
    'railyard',
    2,
    4,
    () => L('Rail yard', 'Gare de triage'),
    () => L('Three tracks of trains between the cars.', 'Trois voies ferrées entre les autos.'),
    [
      'river -0.9 /19 L3.5@0 L3.5@7 L3@13',
      '-',
      'river 0.8 /18 L4@0 L3@7 L3@12',
      'river -1.0 /19 L3@0 L3.5@6 L3@13',
      '-',
      '-',
      'rail 6 /50 t7@0',
      'road -1.2 /18 c1@0 c1@6 c2@12',
      'rail -6.5 /56 t6@0',
      'road 1.0 /19 c2@0 c1@8 c1@14',
      'rail 5.8 /48 t8@0',
    ],
  ),
  layout(
    'lily',
    2,
    4,
    () => L('Lily steps', 'Nénuphars'),
    () => L('Still lily pads that sink on a beat.', 'Des nénuphars immobiles qui coulent en cadence.'),
    [
      'river 1.0 /18 L3.5@0 L3.5@6 L3@12',
      'river 0 /17 P@0 P@1 P@3 P@4 P@6 P@7 P@8',
      'river -0.9 /19 L3.5@0 L3@7 L3.5@13',
      'river 0 /17 P@0 P@2 P@3 P@5 P@6 P@8',
      'river 0.8 /18 L4@0 L3@6 L3.5@12',
      '-',
      'road -1.2 /18 c1@0 c2@6 c1@12',
      '-',
      'road 1.4 /19 c1@0 c1@6 c1@13',
      'road -1.1 /18 c2@0 c1@7 c1@12',
      '-',
    ],
  ),
  layout(
    'gridlock',
    3,
    5,
    () => L('Gridlock', 'Bouchon'),
    () => L('Five packed road lanes, fast and slow.', 'Cinq voies bondées, rapides et lentes.'),
    [
      'river 0.9 /18 L3@0 L3@6 L3@12',
      'river -1.0 /19 L3@0 L2.5@7 L3@13',
      '-',
      'river 1.1 /18 L3@0 L3@6 L2.5@12',
      'river -0.8 /19 L3.5@0 L3@7 L3@13',
      '-',
      'road 1.6 /18 c1@0 c1@4.5 c1@9 c1@13.5',
      'road -1.0 /18 c2@0 c2@6 c2@12',
      'road 1.9 /19 c1@0 c1@5 c1@10 c1@15',
      'road -1.3 /18 c1@0 c2@4 c1@10 c1@14',
      'road 0.9 /18 c3@0 c3@9',
    ],
  ),
  layout(
    'croc',
    3,
    5,
    () => L('Croc creek', 'Ruisseau aux crocos'),
    () => L('Crocodiles everywhere: stay off the jaws.', 'Des crocodiles partout : évitez les mâchoires.'),
    [
      'river 0.9 /19 C3.2@0 L3@6 C3.4@12',
      'river -1.0 /18 L3@0 C3.2@6 L2.5@12',
      'river 1.1 /19 C3.4@0 L3@7 L3@13',
      'river -0.8 /18 L3@0 L3@6 C3.2@12',
      'river 0.9 /19 L3@0 C3.2@6 L3@13',
      '-',
      'road -1.2 /18 c1@0 c2@6 c1@12',
      'road 1.4 /19 c1@0 c1@6 c1@13',
      '-',
      'road -1.1 /18 c2@0 c1@7 c1@12',
      'road 1.5 /18 c1@0 c1@6 c1@12',
    ],
  ),
  layout(
    'twin',
    3,
    5,
    () => L('Water and asphalt', 'Eau et asphalte'),
    () => L('River and road lanes take turns.', 'Rivière et route en alternance.'),
    [
      'river 1.0 /18 L3@0 L3@6 L3@12',
      'road -1.4 /18 c1@0 c1@6 c2@12',
      'river 0.9 /19 L3@0 L3.5@7 L3@13',
      'road 1.6 /18 c1@0 c2@6 c1@12',
      'river -1.1 /18 L3@0 L3@6 L2.5@12',
      '-',
      'river 0.8 /19 L3.5@0 L3@7 L3@13',
      'road -1.2 /18 c2@0 c1@7 c1@13',
      'river 1.0 /18 L3@0 L3@6 L3@12',
      'road 1.5 /19 c1@0 c1@6 c1@13',
      'river -0.9 /19 L3.5@0 L3@7 L3@13',
    ],
  ),
  layout(
    'snakepit',
    3,
    5,
    () => L('Snake pit', 'Fosse aux serpents'),
    () => L('Snakes slither on every grass strip.', 'Des serpents rampent sur chaque bande de gazon.'),
    [
      'river 0.9 /18 L3.5@0 L3@6 L3@12',
      'river -1.0 /19 L3@0 L3.5@7 L3@13',
      'snake 1.1 /20 S1.6@0',
      'river 0.8 /18 L3.5@0 L3@6 L3@12',
      'river -0.9 /19 L3@0 L3@7 L3.5@13',
      'snake -1.3 /20 S1.6@0 S1.6@10',
      'road 1.3 /18 c1@0 c2@6 c1@12',
      'road -1.1 /19 c1@0 c1@7 c2@13',
      'snake 1.0 /20 S1.6@0',
      'road 1.5 /18 c1@0 c1@6 c1@12',
      'road -1.2 /18 c2@0 c1@6 c1@12',
    ],
  ),
  layout(
    'slalom',
    3,
    5,
    () => L('Slalom', 'Slalom'),
    () => L('The river speeds up near the far bank.', 'La rivière accélère près de l’autre rive.'),
    [
      'river 1.5 /19 L2.5@0 L2.5@6 L2.5@12',
      'river -1.3 /18 L2.5@0 L3@6 L2.5@12',
      'river 1.1 /18 L3@0 L3@6 L3@12',
      'river -0.9 /19 L3.5@0 L3@7 L3@13',
      'river 0.7 /18 L4@0 L3.5@6 L4@12',
      '-',
      'road -0.9 /18 c1@0 c2@6 c1@12',
      'road 1.2 /18 c1@0 c1@6 c1@12',
      'road -1.5 /19 c1@0 c1@6 c2@13',
      'road 1.8 /19 c1@0 c1@6 c1@13',
      '-',
    ],
  ),
  layout(
    'express',
    4,
    5,
    () => L('Express', 'Express'),
    () => L('Sparse traffic, but it flies by.', 'Peu de circulation, mais elle file.'),
    [
      'river 1.4 /20 L3.5@0 L3@7 L3.5@14',
      'river -1.6 /20 L3@0 L3.5@7 L3@14',
      '-',
      'river 1.5 /20 L3@0 L3.5@7 L3@14',
      'river -1.3 /19 L3.5@0 L3@7 L3@13',
      '-',
      'road 3.0 /24 c1@0 c2@12',
      'road -2.6 /22 c1@0 c1@11',
      'road 3.4 /25 c2@0 c1@13',
      'road -2.8 /23 c1@0 c2@11',
      'road 2.5 /22 c1@0 c1@11',
    ],
  ),
  layout(
    'haul',
    4,
    5,
    () => L('Long haul', 'Grand parcours'),
    () => L('A train, crocs, divers and a snake at once.', 'Un train, des crocos, des plongeuses et un serpent.'),
    [
      'river 1.0 /19 L3@0 C3.2@6 L3@13',
      'river -0.9 /18 D3@0 T3@5 D3@10 T2@14',
      'river 1.1 /19 L3@0 L3@7 C3.2@13',
      'river 0 /17 P@0 P@1 P@3 P@4 P@5 P@7 P@8',
      'river -1.0 /18 L3@0 L3@6 L3@12',
      'snake 1.2 /20 S1.6@0',
      'road -1.5 /18 c1@0 c1@6 c2@12',
      'rail 6.2 /52 t7@0',
      'road 1.3 /18 c2@0 c1@7 c1@12',
      'road -1.7 /19 c1@0 c1@6 c1@13',
      'road 1.1 /18 c3@0 c3@9',
    ],
  ),
];

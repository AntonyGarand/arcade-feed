import type { Difficulty } from '../../core/types';

/**
 * Hand-made Bastion maps, 9 columns × 12 rows of ASCII art:
 *
 * - `S` an entrance (creeps walk in here), `E` the keep they march on,
 * - `=` the road, `a` / `b` gated road (shifting maps: one gate is shut each wave, the other the next),
 * - `o` a build spot, `.` grass, `^` rocks, `~` water, `*` trees (scenery only).
 *
 * Roads never touch each other side by side (so the shortest walk is the drawn one). Maps with two
 * entrances deal "twin" levels, maps with gates deal "shifting" levels, the rest deal any other kind.
 * `min` / `max` is the range of levels a map shows up at.
 */
export interface MapDef {
  id: string;
  min: Difficulty;
  max: Difficulty;
  rows: readonly string[];
}

export const PACK: readonly MapDef[] = [
  {
    id: 'zigzag',
    min: 1,
    max: 3,
    rows: [
      '.S.....*.', //
      '.=.o.o...',
      '.=======.',
      '.o.o.o.=.',
      '*......=.',
      '.o.o.o.=.',
      '.=======.',
      '.=.o.o.o.',
      '.=======.',
      '^..o.o.=.',
      '.......=*',
      '.......E.',
    ],
  },
  {
    id: 'hook',
    min: 1,
    max: 3,
    rows: [
      'S===..*..', //
      '...=.o.o.',
      '.o.=.....',
      '...=====.',
      '.o.o.o.=.',
      '~......=.',
      '.=======.',
      '.=.o.o.o.',
      '.=......^',
      '.=====.o.',
      '.o.o.=...',
      '*....E...',
    ],
  },
  {
    id: 'meander',
    min: 1,
    max: 2,
    rows: [
      '....S....', //
      '..o.=.o..',
      '.====....',
      '.=..o.o..',
      '.=.o.....',
      '.======..',
      '..o.o.=..',
      '~~....=o.',
      '~..o===..',
      '...o=..*.',
      '..o.=.o..',
      '....E....',
    ],
  },
  {
    id: 'spiral',
    min: 2,
    max: 5,
    rows: [
      'S=======.', //
      '.o.o.o.=.',
      '.......=o',
      '.=====.=.',
      '.=.o.=.=.',
      '.=.Eo=.=o',
      '.=.=.=.=.',
      '.=.=.=.=.',
      '.=.===.=.',
      '.=.o...=.',
      '.=======.',
      '.o.o.o.o.',
    ],
  },
  {
    id: 'switchback',
    min: 2,
    max: 5,
    rows: [
      '.......S.', //
      '.o.o.o.=.',
      '.=======.',
      '.=.o.o...',
      '.=====.o.',
      '.o.o.=...',
      '^....===.',
      '..o.o..=.',
      '.=======.',
      '.=.o.o...',
      '.=.....*.',
      '.E.......',
    ],
  },
  {
    id: 'canyon',
    min: 3,
    max: 5,
    rows: [
      '^^^^S^^^^', //
      '^.o.=.o.^',
      '^...=...^',
      '^.===.o.^',
      '^.=.o...^',
      '^.=====.^',
      '^.o.o.=.^',
      '^.....=.^',
      '^.=====.^',
      '^.=.o.o.^',
      '^.===...^',
      '^^^^E^^^^',
    ],
  },
  {
    id: 'lakeshore',
    min: 3,
    max: 5,
    rows: [
      'S====....', //
      '....=.o..',
      '.o..=....',
      '~~..===o.',
      '~~~.o.=..',
      '~~~~..=.o',
      '~~~.o.=..',
      '~~..===..',
      '.o..=.o..',
      '.====....',
      '.=.o.o.o.',
      '.=====E..',
    ],
  },
  {
    id: 'forks',
    min: 1,
    max: 3,
    rows: [
      'S.......S', //
      '=.o...o.=',
      '=...o...=',
      '=.o...o.=',
      '=.......=',
      '=========',
      '.o..=..o.',
      '..===....',
      '..=.o.o..',
      '..=====..',
      '.o....=o.',
      '......E..',
    ],
  },
  {
    id: 'pincer',
    min: 2,
    max: 3,
    rows: [
      'S......S.', //
      '=.o.o..=.',
      '=......=o',
      '===.o..=.',
      '.o=...==.',
      '..=.o.=o.',
      '.o=...=..',
      '..=.o.=o.',
      '.o=...=..',
      '..=====..',
      '.o..=.o..',
      '....E....',
    ],
  },
  {
    id: 'crossroads',
    min: 3,
    max: 3,
    rows: [
      '.S.....S.', //
      '.=.o.o.=.',
      '.=.....=.',
      '.===.===.',
      '.o.=.=.o.',
      '...=.=...',
      '.o.===.o.',
      '....=....',
      '.o..=..o.',
      '.====.o..',
      '.=..o....',
      '.E.......',
    ],
  },
  {
    id: 'antlers',
    min: 3,
    max: 5,
    rows: [
      '.S.....S.', //
      '.=.o.o.=.',
      '.=.....=.',
      '.===.===.',
      'o..=.=..o',
      '.o.=o=.o.',
      '.===.===.',
      '.=.o.o.=.',
      '.=.....=.',
      '.=======.',
      '.o..=..o.',
      '....E....',
    ],
  },
  {
    id: 'gatehouse',
    min: 3,
    max: 5,
    rows: [
      '....S....', //
      '..o.=.o..',
      '.aaa=bbb.',
      '.a.o.o.b.',
      'oa.....bo',
      '.a.o.o.b.',
      '.aaa=bbb.',
      '..o.=.o..',
      '.====.o..',
      '.=..o....',
      '.=====.o.',
      '.....E...',
    ],
  },
  {
    id: 'sluice',
    min: 3,
    max: 4,
    rows: [
      'S======..', //
      '.o.o..=.o',
      '..aaaa=..',
      '..a..ob..',
      'o.a.o.b..',
      '..a...b.o',
      '..a...b..',
      '.oaaaa=.o',
      '......=..',
      '.o.o.o=..',
      '..=====..',
      '..E......',
    ],
  },
  {
    id: 'twinbridge',
    min: 4,
    max: 5,
    rows: [
      'S.......S', //
      '=.o.o.o.=',
      '=========',
      '.o..=..o.',
      '.aaa=bbb.',
      '.a.o.o.b.',
      'oa.....bo',
      '.aaa=bbb.',
      '..o.=.o..',
      '.====....',
      '.=.o.o.o.',
      '.=======E',
    ],
  },
  {
    id: 'ridge',
    min: 4,
    max: 5,
    rows: [
      '*.....S.*', //
      '..o.o.=..',
      '.======.o',
      '.=.o.o...',
      '.======o.',
      '..o.o.=..',
      '^.....=.^',
      '.o.====.o',
      '...=.o.o.',
      '.o.====..',
      '..o.o.=..',
      '^.....E.^',
    ],
  },
];

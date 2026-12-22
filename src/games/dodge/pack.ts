/**
 * Hand-made maze waves: a formation of walls that falls as one block, drawn as ASCII art. Each row is
 * ten lanes of 30 world units (`#` wall, `.` open), listed top to bottom as they look on screen, so the
 * last row comes in first. Design rules (checked by the solver in the tests): an open lane is never
 * narrower than one lane, and a sideways move always gets at least two open rows to happen in.
 */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';

export const LANES = 10;
/** Height of a row of a wave, world units. */
export const ROW = 24;

export interface Wave {
  id: string;
  /** Levels that can deal it. */
  min: Difficulty;
  max: Difficulty;
  rows: readonly string[];
}

export const PACK: readonly Wave[] = [
  {
    id: 'funnel',
    min: 1,
    max: 3,
    rows: ['##......##', '###....###', '####..####', '####..####', '###....###', '##......##', '..........', '#........#', '##......##'],
  },
  {
    id: 'zigzag',
    min: 1,
    max: 5,
    rows: [
      '.....#####',
      '.....#####',
      '..........',
      '..........',
      '#####.....',
      '#####.....',
      '..........',
      '..........',
      '.....#####',
      '.....#####',
    ],
  },
  {
    id: 'pillars',
    min: 1,
    max: 4,
    rows: [
      '..#....#..',
      '..#....#..',
      '..........',
      '.....#....',
      '.....#....',
      '.#......#.',
      '.#......#.',
      '..........',
      '...#..#...',
      '...#..#...',
    ],
  },
  {
    id: 'fork',
    min: 1,
    max: 3,
    rows: ['####..####', '####..####', '..........', '..........', '..##..##..', '..##..##..', '..........', '..........', '##..##..##'],
  },
  {
    id: 'comb',
    min: 2,
    max: 5,
    rows: [
      '#.#.#.#.#.',
      '..........',
      '..........',
      '.#.#.#.#.#',
      '..........',
      '..........',
      '#.#.#.#.#.',
      '..........',
      '..........',
      '.#.#.#.#.#',
    ],
  },
  {
    id: 'slalom',
    min: 2,
    max: 5,
    rows: [
      '#######...',
      '#######...',
      '..........',
      '..........',
      '...#######',
      '...#######',
      '..........',
      '..........',
      '#######...',
      '#######...',
      '..........',
      '..........',
      '...#######',
      '...#######',
    ],
  },
  {
    id: 'stairs',
    min: 2,
    max: 5,
    rows: ['.#########', '..########', '...#######', '....######', '.....#####', '......####', '.......###', '........##', '.........#'],
  },
  {
    id: 'gates',
    min: 1,
    max: 5,
    rows: [
      '........##',
      '........##',
      '..........',
      '....##....',
      '....##....',
      '..........',
      '##........',
      '##........',
      '..........',
      '....##....',
    ],
  },
  {
    id: 'checker',
    min: 3,
    max: 5,
    rows: [
      '##..##..##',
      '##..##..##',
      '..........',
      '..........',
      '..##..##..',
      '..##..##..',
      '..........',
      '..........',
      '##..##..##',
      '##..##..##',
    ],
  },
  {
    id: 'hourglass',
    min: 3,
    max: 5,
    rows: ['#........#', '###....###', '####..####', '####..####', '###....###', '#........#', '..........', '#####..###', '#####..###'],
  },
  {
    id: 'keyhole',
    min: 3,
    max: 5,
    rows: [
      '####.#####',
      '####.#####',
      '###...####',
      '###...####',
      '#####.####',
      '#####.####',
      '..........',
      '..........',
      '.####.####',
      '.####.####',
    ],
  },
  {
    id: 'serpent',
    min: 4,
    max: 5,
    rows: [
      '#.########',
      '#.########',
      '#......###',
      '#......###',
      '######.###',
      '######.###',
      '##.....###',
      '##.....###',
      '##.#######',
      '##.#######',
      '##......##',
      '##......##',
      '#######.##',
      '#######.##',
    ],
  },
  {
    id: 'teeth',
    min: 4,
    max: 5,
    rows: [
      '.#.#.#.#.#',
      '.#.#.#.#.#',
      '..........',
      '..........',
      '#.#.#.#.#.',
      '#.#.#.#.#.',
      '..........',
      '..........',
      '.#.#.#.#.#',
      '.#.#.#.#.#',
    ],
  },
  {
    id: 'piano',
    min: 4,
    max: 5,
    rows: ['#.#.#.#.#.', '#.#.#.#.#.', '#...#...#.', '#...#...#.', '#.#.#.#.#.', '#.#.#.#.#.', '..#...#...', '..#...#...', '#.#.#.#.#.'],
  },
  {
    id: 'trap',
    min: 4,
    max: 5,
    rows: ['##.#######', '##.#######', '##..##...#', '##..##...#', '###.##.#.#', '###.##.#.#', '..........', '..........', '######.###'],
  },
];

/** Waves of the pack that level `d` can deal. */
export const packAt = (d: Difficulty) => PACK.filter((w) => d >= w.min && d <= w.max);

/** A wave read right to left (the pack's layouts work both ways). */
export const mirror = (rows: readonly string[]) => rows.map((r) => [...r].reverse().join(''));

/**
 * A procedural maze wave, built the way the pack is: bands of two rows, each open over a span of
 * lanes that overlaps the next band's span (so there's always a way through), with decoy holes that
 * may lead into dead ends. Narrower spans and more decoys at higher levels.
 */
export function carveWave(rng: Rng, d: Difficulty): string[] {
  const bands = rng.int(4, byLevel(d, [5, 6, 6, 7, 8]));
  const width = byLevel(d, [4, 3, 3, 2, 1]);
  const shift = byLevel(d, [2, 3, 3, 4, 4]);
  const decoys = byLevel(d, [0.1, 0.15, 0.2, 0.25, 0.3]);
  const out: string[] = [];
  let at = rng.int(0, LANES - width);
  for (let b = 0; b < bands; b++) {
    const row: string[] = Array.from({ length: LANES }, (_, i) => (i >= at && i < at + width ? '.' : rng.chance(decoys) ? '.' : '#'));
    const line = row.join('');
    out.push(line, line);
    // A free band to change lanes in, then the next span shifted but still overlapping.
    out.push('..........', '..........');
    at = Math.max(0, Math.min(LANES - width, at + rng.int(-shift, shift)));
  }
  out.pop();
  out.pop();
  return out;
}

import type { Difficulty } from '../../core/types';

/**
 * Hand-made grid shapes for the odd-grid kind, dealt alongside the generated ones. `#` is a tile,
 * `.` a hole. Each shape is square and tagged with the levels it suits: it must keep enough tiles
 * for that level's biggest round (see `fits` in rules.ts, checked by the tests).
 */
export interface Shape {
  id: string;
  min: Difficulty;
  max: Difficulty;
  art: readonly string[];
}

export const SHAPES: readonly Shape[] = [
  { id: 'heart', min: 1, max: 2, art: ['##.##', '#####', '#####', '.###.', '..#..'] },
  { id: 'ring', min: 1, max: 2, art: ['.###.', '#####', '##.##', '#####', '.###.'] },
  { id: 'arrow', min: 1, max: 2, art: ['..#..', '.###.', '#####', '#####', '.###.'] },
  { id: 'house', min: 1, max: 2, art: ['..#..', '.###.', '#####', '##.##', '##.##'] },
  { id: 'donut', min: 2, max: 4, art: ['.####.', '######', '##..##', '##..##', '######', '.####.'] },
  { id: 'hourglass', min: 2, max: 4, art: ['######', '.####.', '..##..', '..##..', '.####.', '######'] },
  { id: 'stairs', min: 2, max: 3, art: ['###...', '####..', '.####.', '..####', '...###', '....##'] },
  { id: 'windows', min: 3, max: 5, art: ['######', '#.##.#', '######', '######', '#.##.#', '######'] },
  { id: 'flower', min: 3, max: 4, art: ['.#..#.', '######', '.####.', '.####.', '######', '.#..#.'] },
  { id: 'checker', min: 3, max: 4, art: ['#.#.#.#', '.#.#.#.', '#.#.#.#', '.#.#.#.', '#.#.#.#', '.#.#.#.', '#.#.#.#'] },
  { id: 'spiral', min: 4, max: 5, art: ['#######', '#......', '#.####.', '#.#..#.', '#.#.##.', '#.#....', '#.#####'] },
  { id: 'castle', min: 4, max: 5, art: ['#.#.#.#', '#######', '#######', '##...##', '##...##', '#######', '#######'] },
  { id: 'bowtie', min: 4, max: 5, art: ['#.....#', '##...##', '###.###', '#######', '###.###', '##...##', '#.....#'] },
  { id: 'face', min: 4, max: 5, art: ['.#####.', '#######', '##.#.##', '#######', '#.###.#', '##...##', '.#####.'] },
  { id: 'comb', min: 4, max: 5, art: ['#######', '#.#.#.#', '#.#.#.#', '#######', '#.#.#.#', '#.#.#.#', '#######'] },
];

/** A shape's holes, row by row (tile `i` is at column `i % side`). */
export const holesOf = (shape: Shape): boolean[] => shape.art.flatMap((row) => [...row].map((ch) => ch !== '#'));

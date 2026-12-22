import type { Difficulty } from '../../core/types';

/**
 * Hand-made boards, dealt alongside the generated ones. Each line is a row of the 7 × 8 board:
 *
 *   `.` empty   `#` blocked   `^ > v <` the source, flowing that way
 *   `D` the drain (its opening is `drain`)   `*` a checkpoint the flow must pass
 *   fixed pieces: `-` `|` straights, `+` a cross, `L` up-right, `r` right-down, `7` down-left, `J` left-up
 *
 * The tests check each board is cleared by a steady player at every level it is tagged with.
 */
export interface Board {
  id: string;
  min: Difficulty;
  max: Difficulty;
  /** Side the drain opens on (0 up, 1 right, 2 down, 3 left), if the board has one. */
  drain?: 0 | 1 | 2 | 3;
  art: readonly string[];
}

export const BOARDS: readonly Board[] = [
  { id: 'porch', min: 1, max: 2, art: ['.......', '.......', '..#....', '..>....', '.......', '....#..', '.......', '.......'] },
  { id: 'pillars', min: 1, max: 3, art: ['.......', '.#...#.', '.......', '...v...', '.......', '.#...#.', '.......', '.......'] },
  { id: 'elbow', min: 1, max: 3, art: ['.......', '.......', '.>..7..', '.......', '..#.#..', '.......', '...L...', '.......'] },
  {
    id: 'cloverleaf',
    min: 2,
    max: 4,
    drain: 2,
    art: ['.......', '...^...', '.......', '.#.+.#.', '.......', '..#.#..', '...D...', '.......'],
  },
  {
    id: 'corridor',
    min: 2,
    max: 4,
    drain: 3,
    art: ['.......', '.#####.', '.>.....', '.#####.', '.......', '.#.#.#.', '...D...', '.......'],
  },
  { id: 'twin crosses', min: 2, max: 5, art: ['.......', '..+....', '.......', '...<...', '.......', '....+..', '.......', '.......'] },
  { id: 'checkpoint run', min: 3, max: 5, art: ['.......', '.......', '..*....', '.#.^.#.', '.......', '....*..', '.#...#.', '.......'] },
  { id: 'spiral', min: 3, max: 5, drain: 2, art: ['.......', '.#####.', '.#...#.', '.#.D.#.', '.#...#.', '.##.##.', '.......', '...>...'] },
  { id: 'gatehouse', min: 3, max: 5, art: ['.......', '.-...-.', '.#...#.', '.#.>.#.', '.#...#.', '.|...|.', '.......', '.......'] },
  {
    id: 'switchyard',
    min: 4,
    max: 5,
    drain: 1,
    art: ['.......', '.r...7.', '.......', '...^.#.', '.#.....', '.L...J.', '...*.D.', '.......'],
  },
  { id: 'labyrinth', min: 4, max: 5, art: ['.......', '.##.##.', '.......', '##.>.##', '.......', '.##.##.', '.......', '...#...'] },
  {
    id: 'toll roads',
    min: 4,
    max: 5,
    drain: 2,
    art: ['.......', '.*.#.*.', '.......', '.#.v.#.', '.......', '.#...#.', '...D...', '.......'],
  },
  { id: 'hourglass', min: 4, max: 5, art: ['.......', '.#...#.', '..#.#..', '...^...', '..#+#..', '.#...#.', '.......', '.......'] },
];

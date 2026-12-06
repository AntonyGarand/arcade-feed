/**
 * Hand-made walls, dealt alongside the generated ones. Each row is 7 cells wide (the wall's columns),
 * read top to bottom:
 *
 * - `.` empty, `#` plain brick, `T` tough brick (two hits), `S` steel (never breaks),
 * - `B` bomb (blows up its neighbours), `G` gift (drops a power-up), `U` turret (shoots at the paddle).
 *
 * Each layout is tagged with the levels it can be dealt at. The ideas they test (symmetry, steel
 * choke points the ball must thread, tough cores hidden behind soft shells) also feed the generator.
 */
import type { Difficulty } from '../../core/types';

export interface Layout {
  id: string;
  min: Difficulty;
  max: Difficulty;
  rows: readonly string[];
}

export const PACK: readonly Layout[] = [
  {
    id: 'arch',
    min: 1,
    max: 2,
    rows: ['.#####.', '##...##', '##.G.##', '##...##', '##...##', '#B...B#'],
  },
  {
    id: 'smile',
    min: 1,
    max: 2,
    rows: ['.##.##.', '.##.##.', '.......', '#.....#', '##...##', '.#####.', '.G###G.'],
  },
  {
    id: 'crown',
    min: 1,
    max: 3,
    rows: ['#.#.#.#', '#######', '#G###G#', '#######'],
  },
  {
    id: 'waves',
    min: 1,
    max: 3,
    rows: ['##...##', '.##.##.', '..###..', '.......', '##...##', '.##.##.', '..#G#..'],
  },
  {
    id: 'checker',
    min: 2,
    max: 3,
    rows: ['#.#.#.#', '.#.#.#.', '#.#.#.#', '.#.#.#.', '#.#B#.#', '.#.#.#.', '#.#G#.#', '.#.#.#.'],
  },
  {
    id: 'rocket',
    min: 2,
    max: 4,
    rows: ['...#...', '..###..', '..#G#..', '..###..', '.##B##.', '.#####.', '##.#.##', '#..#..#'],
  },
  {
    id: 'hourglass',
    min: 2,
    max: 4,
    rows: ['#######', '.#####.', '..###..', '...S...', '..#B#..', '.#####.', '#######'],
  },
  {
    id: 'ladder',
    min: 3,
    max: 4,
    rows: ['#.....#', '##TTT##', '#.###.#', '#..G..#', '##.#.##', '#..B..#', '#.###.#', '##TTT##'],
  },
  {
    id: 'bombyard',
    min: 3,
    max: 5,
    rows: ['#B#.#B#', '###.###', '.#B#B#.', '###.###', '#B#.#B#', '#######', 'TT###TT'],
  },
  {
    id: 'towers',
    min: 3,
    max: 5,
    rows: ['##...##', '##.S.##', 'TT.S.TT', '##.S.##', '##BSB##', 'TT.S.TT', '##.S.##', '##.G.##', '###.###'],
  },
  {
    id: 'bunker',
    min: 3,
    max: 5,
    rows: ['TTT.TTT', '#######', '#B###B#', '#######', '#.#G#.#', 'SS.S.SS', '.......', '#.#.#.#'],
  },
  {
    id: 'shelves',
    min: 4,
    max: 5,
    rows: ['#######', 'SSS.###', '###G###', '###.SSS', '#######', 'SSS.###', '#######', 'TTTBTTT'],
  },
  {
    id: 'vault',
    min: 4,
    max: 5,
    rows: ['S#####S', 'S#TGT#S', 'S#####S', 'S#TBT#S', 'S#####S', '.#####.', '..#.#..'],
  },
  {
    id: 'keyhole',
    min: 4,
    max: 5,
    rows: ['TTTTTTT', 'T#####T', 'T##B##T', 'T#####T', 'SSS.SSS', 'T##.##T', 'TTT.TTT'],
  },
  {
    id: 'sentry',
    min: 4,
    max: 5,
    rows: ['U.###.U', '#######', '##TGT##', '#######', '.##B##.', '#######', 'SS.#.SS'],
  },
];

/** Layouts that can be dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

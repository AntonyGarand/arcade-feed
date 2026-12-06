import type { Difficulty } from '../../core/types';

/**
 * Hand-made tunes, dealt alongside the random sequences. Each digit is a ring slot (0 at the top,
 * clockwise), so a tune keeps its shape on the ring: a walk around it, a star, two triangles, a
 * call and its answer. A tune is written for one ring size, tagged with the levels it suits, and is
 * turned or mirrored at random when dealt. It must be at least as long as the level's last round
 * and never repeat a pad three times in a row (the tests check both).
 */
export interface Tune {
  id: string;
  pads: number;
  min: Difficulty;
  max: Difficulty;
  steps: string;
}

export const TUNES: readonly Tune[] = [
  { id: 'walk', pads: 4, min: 1, max: 1, steps: '01230123' },
  { id: 'bounce', pads: 4, min: 1, max: 1, steps: '01232103' },
  { id: 'cross', pads: 4, min: 1, max: 1, steps: '02130213' },
  { id: 'star', pads: 5, min: 2, max: 2, steps: '0241302413' },
  { id: 'answer', pads: 5, min: 2, max: 2, steps: '0120123401' },
  { id: 'zigzag', pads: 6, min: 3, max: 3, steps: '051423324150' },
  { id: 'triangles', pads: 6, min: 3, max: 3, steps: '024024135135' },
  { id: 'call', pads: 6, min: 1, max: 1, steps: '012012345345' },
  { id: 'skip', pads: 7, min: 2, max: 2, steps: '0246135024' },
  { id: 'compass', pads: 8, min: 3, max: 5, steps: '0426153704261' },
  { id: 'octave', pads: 8, min: 3, max: 5, steps: '0123456776543' },
  { id: 'squares', pads: 8, min: 3, max: 5, steps: '0246024613571' },
  { id: 'waltz', pads: 8, min: 3, max: 5, steps: '0010220330440' },
  { id: 'leap', pads: 8, min: 3, max: 5, steps: '0361472503614' },
];

/** A tune's pads, one per step. */
export const stepsOf = (tune: Tune): number[] => [...tune.steps].map(Number);

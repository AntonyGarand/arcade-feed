import type { Difficulty } from '../../core/types';

/**
 * Hand-made gate sequences, spliced into the generated course. Each gate is one token: a height move,
 * then its extras.
 *
 * Height (relative to the gate before, as a share of the fairest climb or drop at the level's speed):
 * `U` full climb, `u` half climb, `-` level (or no height mark), `d` half drop, `D` full drop.
 *
 * Extras: `*` a star in this gate, `s` it slides, `p` it breathes (opens and closes), `f` it forks in
 * two openings, `!` a narrower gap; and in the span just before it: `b` a bird, `^` an updraft, `v` a
 * downdraft, `r` a rush of tailwind.
 *
 * Design rules they share (and the generator follows): a big move is followed by a breather, drafts
 * push the way the course goes, a star sits off the safe line so it costs a risk, and the hardest gate
 * of a sequence comes last, not first.
 */
export interface Chunk {
  id: string;
  min: Difficulty;
  max: Difficulty;
  gates: string;
}

export const CHUNKS: readonly Chunk[] = [
  { id: 'easy-breeze', min: 1, max: 2, gates: '- ^u* - d' },
  { id: 'staircase', min: 1, max: 3, gates: 'u u u* - d' },
  { id: 'zigzag', min: 1, max: 3, gates: 'U D U* D' },
  { id: 'valley', min: 1, max: 3, gates: 'd d* - u u' },
  { id: 'updraft-ladder', min: 2, max: 4, gates: '^U ^u* - d' },
  { id: 'downpour', min: 2, max: 4, gates: 'vD vd* - u' },
  { id: 'fork-road', min: 2, max: 4, gates: '- f* d fu -' },
  { id: 'bird-alley', min: 3, max: 5, gates: 'b- bu* - bd' },
  { id: 'breathing', min: 3, max: 5, gates: 'p- pu p* pd' },
  { id: 'rush-hour', min: 3, max: 5, gates: 'r- ru* - rd' },
  { id: 'sliding-stair', min: 3, max: 5, gates: 'su su* - sd sD' },
  { id: 'needle', min: 4, max: 5, gates: '!- !u - !d*' },
  { id: 'seesaw', min: 4, max: 5, gates: 'sU sD* - sU sD' },
  { id: 'gauntlet', min: 4, max: 5, gates: 'pU - bfd* sU rD' },
];

/** One gate of a chunk, read from its token. */
export interface ChunkGate {
  /** Height move: -1 full climb … 1 full drop. */
  move: number;
  star: boolean;
  slide: boolean;
  pulse: boolean;
  fork: boolean;
  narrow: boolean;
  bird: boolean;
  /** Draft in the span before: -1 updraft, 1 downdraft, 0 none. */
  draft: number;
  rush: boolean;
}

const MOVES: Record<string, number> = { U: -1, u: -0.5, '-': 0, d: 0.5, D: 1 };

/** Read a chunk's gates. */
export function parseChunk(c: Chunk): ChunkGate[] {
  return c.gates.split(' ').map((t) => {
    const h = [...t].find((ch) => ch in MOVES) ?? '-';
    return {
      move: MOVES[h],
      star: t.includes('*'),
      slide: t.includes('s'),
      pulse: t.includes('p'),
      fork: t.includes('f'),
      narrow: t.includes('!'),
      bird: t.includes('b'),
      draft: t.includes('^') ? -1 : t.includes('v') ? 1 : 0,
      rush: t.includes('r'),
    };
  });
}

/** The chunks that can be spliced in at level `d`. */
export const chunksAt = (d: Difficulty) => CHUNKS.filter((c) => d >= c.min && d <= c.max);

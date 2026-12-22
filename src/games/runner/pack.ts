import type { Difficulty } from '../../core/types';

/**
 * Hand-made track sections, spliced into the generated run. A section is a row of pieces with a
 * spacing mark between each two:
 *
 * - `c` a low crate, `C` a tall crate, `p` a narrow pit, `P` the widest fair pit, `=` a hanging bar,
 *   `T` a tunnel, `S` a spring and its chasm, `v` a low bird, `^` a high bird, `d` a diving bird,
 *   `o` a barrel rolling at you, `R` a rooftop to run along
 * - `.` tight (just room to land and react), `,` the level's usual room, `+` right against it (a pit
 *   off the end of a roof, a roof right past a pit)
 *
 * Every piece keeps the generator's fairness checks (widths a jump clears at that speed, a duck that
 * lasts under a bar). Design rules they share (and the generator follows): a tight run of jumps mixes
 * in one duck to break the rhythm, the hardest piece comes last, and a section never opens with
 * something you can't see coming (a diver or a barrel needs a calm piece before it).
 */
export interface Section {
  id: string;
  min: Difficulty;
  max: Difficulty;
  pieces: string;
}

export const SECTIONS: readonly Section[] = [
  { id: 'easy-start', min: 1, max: 2, pieces: 'c,p,c' },
  { id: 'triple-crates', min: 1, max: 3, pieces: 'c.c.C' },
  { id: 'hop-scotch', min: 1, max: 3, pieces: 'p.c.p' },
  { id: 'low-bridge', min: 2, max: 4, pieces: 'c.=.c' },
  { id: 'rooftop-run', min: 2, max: 5, pieces: 'R+p+R+p+R' },
  { id: 'barrel-roll', min: 2, max: 4, pieces: 'c,o.o' },
  { id: 'spring-chain', min: 2, max: 4, pieces: 'S,S' },
  { id: 'duck-and-cover', min: 3, max: 5, pieces: '=.^.=' },
  { id: 'bird-mix', min: 3, max: 5, pieces: 'v.^.v' },
  { id: 'canyon', min: 3, max: 5, pieces: 'p.P.P' },
  { id: 'tunnel-exit', min: 3, max: 5, pieces: 'T.p.C' },
  { id: 'diver-ambush', min: 4, max: 5, pieces: 'c,d.o.d' },
  { id: 'high-low', min: 4, max: 5, pieces: '^.v.^.v' },
  { id: 'gauntlet', min: 4, max: 5, pieces: 'C.=.P.^.o' },
];

/** One piece of a section and the spacing before the next. */
export interface SectionPiece {
  piece: string;
  /** Room after it: 'tight', 'normal' or 'none' (the next one starts right at its end). */
  after: 'tight' | 'normal' | 'none';
}

const SPACING = { '.': 'tight', ',': 'normal', '+': 'none' } as const;

/** Read a section's pieces. */
export function parseSection(s: Section): SectionPiece[] {
  const out: SectionPiece[] = [];
  for (const ch of s.pieces) {
    if (ch in SPACING) out[out.length - 1].after = SPACING[ch as keyof typeof SPACING];
    else out.push({ piece: ch, after: 'normal' });
  }
  return out;
}

/** The sections that can be spliced in at level `d`. */
export const sectionsAt = (d: Difficulty) => SECTIONS.filter((s) => d >= s.min && d <= s.max);

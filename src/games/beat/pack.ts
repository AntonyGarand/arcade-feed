import type { Difficulty } from '../../core/types';

/**
 * Hand-written one-bar phrases that songs are stitched from. A phrase is a row of steps (8 eighth
 * notes or 16 sixteenth notes), space-separated:
 *
 * - `.` a rest;
 * - digits: a note in that relative lane (`0` the leftmost the phrase uses), several digits a chord;
 * - `_n` after a note: a hold lasting `n` steps.
 *
 * The generator slides or mirrors a phrase onto the level's lanes, so `0 1 2` can land on any three
 * neighbouring lanes (or be spread out on five).
 */
export interface Phrase {
  id: string;
  min: Difficulty;
  max: Difficulty;
  steps: string;
}

export const PHRASES: readonly Phrase[] = [
  { id: 'walk', min: 1, max: 3, steps: '0 . 1 . 2 . 1 .' },
  { id: 'knock', min: 1, max: 3, steps: '0 . 0 . 2 . . .' },
  { id: 'climb', min: 1, max: 4, steps: '0 1 2 . 2 1 0 .' },
  { id: 'call', min: 1, max: 4, steps: '1 . . 0 . . 2 .' },
  { id: 'breath', min: 1, max: 5, steps: '1 . . . 0 . 2 .' },
  { id: 'lean', min: 1, max: 4, steps: '0_4 . . . 2 . 1 .' },
  { id: 'sway', min: 2, max: 5, steps: '1_2 . 0_2 . 2_3 . . .' },
  { id: 'stairs', min: 2, max: 5, steps: '0 1 2 1 0 1 2 .' },
  { id: 'stomp', min: 2, max: 5, steps: '02 . 1 . 02 . 1 .' },
  { id: 'clap', min: 2, max: 5, steps: '. 1 . 1 02 . . .' },
  { id: 'pedal', min: 3, max: 5, steps: '0_6 . . . . . 1 2' },
  { id: 'roll', min: 3, max: 5, steps: '0 1 2 1 0 . . . 2 1 0 1 2 . . .' },
  { id: 'gallop', min: 3, max: 5, steps: '0 . 0 1 . . 2 . 2 1 . . 0 . 1 .' },
  { id: 'zig', min: 4, max: 5, steps: '0 2 1 3 0 2 1 3 . 3 . 2 . 1 . 0' },
  { id: 'triad', min: 4, max: 5, steps: '012 . . . 1 . 0 2' },
  { id: 'sweep', min: 5, max: 5, steps: '0 1 2 3 4 3 2 1 0 . 4 . 0 . 4 .' },
];

/** One note of a phrase: its step, relative lane, and hold length in steps (0: a tap). */
export interface PhraseNote {
  step: number;
  lane: number;
  hold: number;
}

/** A phrase's notes, its step count (8 or 16) and how many lanes it spans. */
export function parsePhrase(p: Phrase): { grid: number; width: number; notes: PhraseNote[] } {
  const tokens = p.steps.split(' ');
  const notes: PhraseNote[] = [];
  tokens.forEach((tok, step) => {
    if (tok === '.') return;
    const [lanes, hold] = tok.split('_');
    for (const ch of lanes) notes.push({ step, lane: Number(ch), hold: Number(hold ?? 0) });
  });
  return { grid: tokens.length, width: Math.max(...notes.map((n) => n.lane)) + 1, notes };
}

/** Whether a phrase holds a note, or plays a chord. */
export const hasHold = (p: Phrase) => p.steps.includes('_');
export const hasChord = (p: Phrase) => p.steps.split(' ').some((t) => /^\d{2,}/.test(t));

import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

/**
 * Hand-made obstacle courses: one spec per floor, bottom first, repeated up to the flag. In a spec,
 * `L3` puts a girder 3 steps (of GIRDER_STEP units) out from the left edge of the floor below, so
 * the sliding block bounces off it there; `R3` the same on the right; `g`, `i`, `h` make the block
 * golden, icy or steel; `.` a plain floor. Girders are measured from the tower, so a course stays fair
 * however the tower has narrowed or drifted.
 */
export interface Layout {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  floors: readonly string[];
}

/** World units per girder step. */
export const GIRDER_STEP = 8;

export const PACK: readonly Layout[] = [
  { id: 'lanes', min: 1, max: 2, name: () => L('Lanes', 'Couloirs'), floors: ['.', 'L6 R6'] },
  { id: 'zigzag', min: 1, max: 3, name: () => L('Zigzag', 'Zigzag'), floors: ['L3', 'R3'] },
  { id: 'gold-rush', min: 1, max: 3, name: () => L('Gold rush', 'Ruée vers l’or'), floors: ['.', 'g', '.', 'g', 'g'] },
  { id: 'corridor', min: 2, max: 4, name: () => L('Corridor', 'Corridor'), floors: ['L4 R4'] },
  { id: 'funnel', min: 2, max: 4, name: () => L('Funnel', 'Entonnoir'), floors: ['L8 R8', 'L6 R6', 'L4 R4', 'L3 R3', '.'] },
  { id: 'gilded-hall', min: 2, max: 4, name: () => L('Gilded hall', 'Salle dorée'), floors: ['L5 R5 g', 'L5 R5'] },
  { id: 'ice-stairs', min: 3, max: 5, name: () => L('Ice stairs', 'Escalier glacé'), floors: ['i', 'L4 i', 'i', 'R4 i'] },
  { id: 'steelworks', min: 3, max: 5, name: () => L('Steelworks', 'Aciérie'), floors: ['h', '.', 'h', 'L5 h'] },
  { id: 'squeeze', min: 3, max: 5, name: () => L('Squeeze', 'Étau'), floors: ['L2 R6', 'L6 R2'] },
  { id: 'ladder', min: 3, max: 5, name: () => L('Ladder', 'Échelle'), floors: ['L2', 'L3', 'L4', 'R2', 'R3', 'R4'] },
  { id: 'pinch', min: 4, max: 5, name: () => L('Pinch', 'Pincée'), floors: ['L2 R2', '.', '.'] },
  { id: 'mixed-bag', min: 4, max: 5, name: () => L('Mixed bag', 'Pot-pourri'), floors: ['g', 'i', 'h', 'L3 R3', '.'] },
  { id: 'storm', min: 4, max: 5, name: () => L('Storm', 'Tempête'), floors: ['L3 i', 'R3 h', 'L3 R3 g', '.'] },
];

/** The layouts that can be dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

/** A floor spec read out: girder steps on each side (0: none) and the block's trait. */
export function parseFloor(spec: string): { left: number; right: number; trait: 'plain' | 'gold' | 'ice' | 'heavy' } {
  let left = 0;
  let right = 0;
  let trait: 'plain' | 'gold' | 'ice' | 'heavy' = 'plain';
  for (const tok of spec.split(' ')) {
    if (tok[0] === 'L') left = Number(tok.slice(1));
    else if (tok[0] === 'R') right = Number(tok.slice(1));
    else if (tok === 'g') trait = 'gold';
    else if (tok === 'i') trait = 'ice';
    else if (tok === 'h') trait = 'heavy';
  }
  return { left, right, trait };
}

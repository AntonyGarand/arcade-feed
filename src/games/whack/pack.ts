/**
 * Hand-made hole fields. Each one is drawn on a grid of at most 5 columns by 4 rows:
 * `o` is a hole, `*` a busy hole (critters pick it twice as often), `.` bare ground.
 * Fields are dealt alongside the generated grids, each within its own range of levels.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Field {
  id: string;
  name: () => string;
  min: Difficulty;
  max: Difficulty;
  rows: readonly string[];
}

export const PACK: readonly Field[] = [
  { id: 'cross', name: () => L('Crossroads', 'Carrefour'), min: 1, max: 2, rows: ['.o.', 'o*o', '.o.'] },
  { id: 'corners', name: () => L('Four corners', 'Quatre coins'), min: 1, max: 3, rows: ['o.o', '.*.', 'o.o'] },
  { id: 'rows', name: () => L('Two rows', 'Deux rangées'), min: 1, max: 3, rows: ['ooo', '...', 'ooo'] },
  { id: 'nook', name: () => L('Nook', 'Recoin'), min: 1, max: 2, rows: ['o..', 'o*.', 'ooo'] },
  { id: 'arrow', name: () => L('Arrowhead', 'Pointe de flèche'), min: 2, max: 4, rows: ['..o..', '.o*o.', 'o.o.o', '..o..'] },
  { id: 'ring', name: () => L('Ring', 'Anneau'), min: 2, max: 4, rows: ['oooo', 'o..o', 'o..o', 'oooo'] },
  { id: 'gem', name: () => L('Gem', 'Joyau'), min: 2, max: 4, rows: ['.o.o.', 'o.*.o', 'o.*.o', '.o.o.'] },
  { id: 'stairs', name: () => L('Stairs', 'Escalier'), min: 3, max: 5, rows: ['oo...', '.oo..', '..oo.', '...oo'] },
  { id: 'checker', name: () => L('Checkers', 'Damier'), min: 3, max: 5, rows: ['o.o.o', '.o.o.', 'o.o.o', '.o.o.'] },
  { id: 'ladder', name: () => L('Ladder', 'Échelle'), min: 3, max: 5, rows: ['o..o', 'oooo', 'oooo', 'o..o'] },
  { id: 'banner', name: () => L('Long field', 'Grand champ'), min: 4, max: 5, rows: ['ooooo', 'o*o*o', 'ooooo'] },
  { id: 'fort', name: () => L('Fort', 'Fortin'), min: 4, max: 5, rows: ['ooooo', 'o.*.o', 'o.*.o', 'ooooo'] },
  { id: 'scatter', name: () => L('Scattered', 'Éparpillé'), min: 4, max: 5, rows: ['o..o.', '..o.o', 'o.o..', '.o..o'] },
  { id: 'meadow', name: () => L('Big meadow', 'Grand pré'), min: 5, max: 5, rows: ['ooooo', 'oo*oo', 'oo*oo', 'ooooo'] },
];

/** A field's size and per-cell weights (0: no hole, 1: a hole, 2: a busy hole). */
export function parseField(rows: readonly string[]): { cols: number; rows: number; weight: number[] } {
  const cols = Math.max(...rows.map((r) => r.length));
  const weight: number[] = [];
  for (const r of rows) for (let c = 0; c < cols; c++) weight.push(r[c] === '*' ? 2 : r[c] === 'o' ? 1 : 0);
  return { cols, rows: rows.length, weight };
}

/**
 * Hand-made toss patterns. Each line is a wave: a style mark, a space, then 10 columns (30 units each)
 * saying what flies from (or to) where. The pattern repeats until the level's fruit are all dealt.
 *
 * Styles:  | tossed straight up   x tossed across to the mirror column   : a salvo, one after the other
 *          v falling from the top   > in from the left, landing at the column   < in from the right
 * Pieces:  f fruit   t tough fruit   b bomb (dropped below Normal)   g gold   i frost   . empty
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Pattern {
  id: string;
  name: () => string;
  min: Difficulty;
  max: Difficulty;
  waves: readonly string[];
}

export const PACK: readonly Pattern[] = [
  {
    id: 'fountain',
    name: () => L('Fountain', 'Fontaine'),
    min: 1,
    max: 3,
    waves: ['| ....f.....', '| ...f..f...', '| ..f....f..', '| ...f..f...'],
  },
  {
    id: 'crossing',
    name: () => L('Crossing', 'Croisement'),
    min: 1,
    max: 3,
    waves: ['x f........f', 'x .f......f.', 'x ..f....f..', '| ....f.....'],
  },
  {
    id: 'drizzle',
    name: () => L('Drizzle', 'Bruine'),
    min: 1,
    max: 2,
    waves: ['v ..f....f..', 'v ....f.....', 'v .f.....f..', 'v ...f.f....'],
  },
  {
    id: 'cascade',
    name: () => L('Cascade', 'Cascade'),
    min: 1,
    max: 2,
    waves: [': f.f.f.....', ': .....f.f.f', '| ....f.....'],
  },
  {
    id: 'zigzag',
    name: () => L('Zigzag', 'Zigzag'),
    min: 2,
    max: 4,
    waves: [': f.f.f.....', ': .....f.f.f', ': f.t.f..b..', ': ..b..f.t.f'],
  },
  {
    id: 'pincer',
    name: () => L('Pincer', 'Pince'),
    min: 2,
    max: 4,
    waves: ['> ......f.f.', '< .f.f......', '> ....b.f..f', '< f..f.b....'],
  },
  {
    id: 'goldrush',
    name: () => L('Gold rush', 'Ruée vers l’or'),
    min: 2,
    max: 4,
    waves: ['| ..f.g.f...', 'x .f......f.', '| ...t..i...', 'x f..b....f.'],
  },
  {
    id: 'minefield',
    name: () => L('Minefield', 'Champ de mines'),
    min: 3,
    max: 5,
    waves: ['| f..b...f..', 'x .f..b..f..', '| t...b...t.', 'x ..f.b.f...'],
  },
  {
    id: 'spiral',
    name: () => L('Spiral', 'Spirale'),
    min: 3,
    max: 5,
    waves: [': f.f.f.f.f.', ': .b.......f', ': f.......b.', ': .t.f.f.t..'],
  },
  {
    id: 'medley',
    name: () => L('Medley', 'Pot-pourri'),
    min: 3,
    max: 5,
    waves: ['x f..t..f...', 'v ...f..b.f.', '| .i..f...g.', '< f.f..b....'],
  },
  {
    id: 'storm',
    name: () => L('Hailstorm', 'Grêle'),
    min: 4,
    max: 5,
    waves: ['v f..b..f..f', 'v .f..f.b..f', 'v f.t...f.b.', 'v ..f.t..f..'],
  },
  {
    id: 'barrage',
    name: () => L('Barrage', 'Barrage'),
    min: 4,
    max: 5,
    waves: ['| f.f.f.f.f.', 'x .b......b.', '| .t.f.f.t..', 'x f..b.b..f.'],
  },
  {
    id: 'crossfire',
    name: () => L('Crossfire', 'Tirs croisés'),
    min: 4,
    max: 5,
    waves: ['> f.f.f.....', '< .....f.f.f', '> ..b..t....', '< ....t..b..'],
  },
];

/**
 * Hand-made boards, dealt alongside the generated ones. Each row is ASCII: even rows hold 10 cells,
 * odd rows 9 (shifted half a bubble right).
 *
 * - `a`…`f`: a colour (the level maps letters to shuffled colours); `A`…`F`: the same, frozen in ice
 * - `?`: any colour of the level; `%`: a chameleon bubble (it changes colour after every shot)
 * - `#`: a stone, `*`: a bomb, `$`: a caged star (a board with stars is won by freeing them all)
 * - `.`: empty
 *
 * The board may be dealt mirrored. Design notes: every cell hangs from the top row through its
 * neighbours; the top row is plain bubbles, so something always pops; narrow stems (choke points)
 * pay off for players who look for them.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Layout {
  id: string;
  /** Lowest and highest level that can deal it. */
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  rows: readonly string[];
}

export const PACK: readonly Layout[] = [
  {
    id: 'arch',
    min: 1,
    max: 2,
    name: () => L('Arch', 'Arche'),
    rows: [
      'aabbccaabb', //
      'abbccaabb',
      'cc......aa',
      'c.......a',
      'bb......cc',
      'b.......c',
    ],
  },
  {
    id: 'comb',
    min: 1,
    max: 3,
    name: () => L('Comb', 'Peigne'),
    rows: [
      'aaabbbccca', //
      'aa.bb.cc.',
      '.cc.aa.bb.',
      '.c..a..b.',
      '.bb.cc.aa.',
      '.b..c..a.',
    ],
  },
  {
    id: 'pendulum',
    min: 1,
    max: 2,
    name: () => L('Pendulum', 'Pendule'),
    rows: [
      '....aa....', //
      '....b....',
      '...bbcc...',
      '..aabcc..',
      '..aabbcc..',
      '..ccaabb.',
      '...cc.aa..',
    ],
  },
  {
    id: 'stripes',
    min: 2,
    max: 3,
    name: () => L('Stripes', 'Rayures'),
    rows: [
      'aabbccddaa', //
      'abbccdda.',
      'aabbccddaa',
      'ab#ccd#a.',
      'aabbccddaa',
      'dccbbaadd',
      'ddcc..aadd',
    ],
  },
  {
    id: 'icebox',
    min: 2,
    max: 4,
    name: () => L('Icebox', 'Glacière'),
    rows: [
      'aabbccddaa', //
      'abbCCDdaa',
      'ccAABBddcc',
      'cDDAABBdc',
      'bbCCddAAbb',
      'b.ccddaa.',
      '..bbccdd..',
    ],
  },
  {
    id: 'twin-towers',
    min: 2,
    max: 4,
    name: () => L('Twin Towers', 'Tours jumelles'),
    rows: [
      'aabb..ccdd', //
      'abb...cdd',
      'aacc..bbdd',
      'acc...bbd',
      'ddaa..ccbb',
      'daa...cbb',
      'bbdd..aacc',
      'bd.....ac',
    ],
  },
  {
    id: 'vault',
    min: 2,
    max: 4,
    name: () => L('Vault', 'Coffre-fort'),
    rows: [
      'aabbccddaa', //
      'abbccdda.',
      'cc#*aa*#bb',
      'cc#bb#dd.',
      '.dd#$$#a..',
      '..ccbbdd.',
      '...aabb...',
    ],
  },
  {
    id: 'bunker',
    min: 3,
    max: 5,
    name: () => L('Bunker', 'Bunker'),
    rows: [
      'aabbccddee', //
      'a#bb*cc#e',
      'aa#dd#ee#a',
      'bb#cc#dd#',
      'cc*aa*bb*d',
      'dd#ee#aa#',
      'ee.bb.cc.d',
      'e..d..b..',
    ],
  },
  {
    id: 'hourglass',
    min: 3,
    max: 5,
    name: () => L('Hourglass', 'Sablier'),
    rows: [
      'aabbccddee', //
      'abbccddee',
      '.aabbccdd.',
      '..eeaabb.',
      '...cc%d...',
      '...eeab..',
      '..ccddeea.',
      '.bbaaccdd',
      'ddeeaabbcc',
    ],
  },
  {
    id: 'lantern',
    min: 3,
    max: 5,
    name: () => L('Lanterns', 'Lanternes'),
    rows: [
      '.aa....bb.', //
      '.c.....d.',
      '.cc....dd.',
      'eBe...aCa',
      'eB$e.aC$a.',
      '.ee...aa.',
      '..bb..cc..',
    ],
  },
  {
    id: 'mosaic',
    min: 4,
    max: 5,
    name: () => L('Mosaic', 'Mosaïque'),
    rows: [
      'abcdeabcde', //
      'cdeabcdea',
      'bcdEAbcdea',
      'deaBCdeab',
      'cde%%cdeab',
      'eabcdeabc',
      'deabCDeabc',
      'abcdeabcd',
    ],
  },
  {
    id: 'minefield-x',
    min: 4,
    max: 5,
    name: () => L('Crossfire', 'Feux croisés'),
    rows: [
      'aabbccddee', //
      '*abcc#dee',
      'bb*ddee#aa',
      'cc#ee*aab',
      'dd#aab*bcc',
      'ee*bbc#cd',
      'aab#c*ddee',
      'bb#cd*ea.',
      'ccddeeaabb',
    ],
  },
  {
    id: 'cage',
    min: 4,
    max: 5,
    name: () => L('Cages', 'Cages'),
    rows: [
      'aabbccddee', //
      'ab#cd#ea.',
      'b#$#d#$#e.',
      'ab##ce##a',
      'ccddeeaabb',
      'cddeeaab.',
      '..eeaabb..',
      '...cdde..',
    ],
  },
  {
    id: 'cascade',
    min: 5,
    max: 5,
    name: () => L('Cascade', 'Cascade'),
    rows: [
      'aabbccddef', //
      'abbccddef',
      'ffaabbccdd',
      'efAAbbccd',
      'eeffaa%bcc',
      'deeffaabb',
      'ddeeffaabb',
      'cdd#eff#a',
      'ccddeeffaa',
      '.c.d.e.f.',
    ],
  },
];

/** The layouts a level can deal. */
export const packAt = (d: Difficulty) => PACK.filter((l) => d >= l.min && d <= l.max);

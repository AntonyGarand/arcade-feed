import type { Difficulty } from '../../core/types';

/**
 * Hand-made start boards for a six-column well, drawn bottom-aligned, top row first. Letters are
 * colours (dealt to shuffled palette colours, so `a` isn't always orange), upper case is a locked gem
 * (two clears), `*` a wild gem, `.` empty. Boards for Easy and Medium use `a`–`d` (four colours), the
 * rest up to `e`. No board has a line ready-made or a floating gem (the tests check).
 */
export interface PackBoard {
  id: string;
  /** Levels that can deal it. */
  min: Difficulty;
  max: Difficulty;
  rows: readonly string[];
}

export const BOARDS: readonly PackBoard[] = [
  {
    id: 'steps',
    min: 1,
    max: 2,
    rows: [
      'a.....', //
      'cb....',
      'dac...',
      'abdb..',
    ],
  },
  {
    id: 'valley',
    min: 1,
    max: 2,
    rows: [
      'b....c', //
      'ac..da',
      'dbacbd',
    ],
  },
  {
    id: 'towers',
    min: 1,
    max: 3,
    rows: [
      '.a..b.', //
      '.c..d.',
      '.b..a.',
      'cdabcd',
    ],
  },
  {
    id: 'checker',
    min: 1,
    max: 3,
    rows: [
      'abcdab', //
      'cdabcd',
    ],
  },
  {
    id: 'wildseed',
    min: 1,
    max: 4,
    rows: [
      '..*...', //
      'abcdab',
      'cdabcd',
    ],
  },
  {
    id: 'pyramid',
    min: 2,
    max: 4,
    rows: [
      '..ab..', //
      '.cdca.',
      'dabdbc',
      'bcadca',
    ],
  },
  {
    id: 'zigzag',
    min: 2,
    max: 4,
    rows: [
      'a...c.', //
      'cb.adb',
      'dacbca',
      'bdadbc',
    ],
  },
  {
    id: 'vault',
    min: 3,
    max: 5,
    rows: [
      'e....d', //
      'ab..ec',
      'cDAEba',
      'baceAd',
      'dcbdce',
    ],
  },
  {
    id: 'crown',
    min: 3,
    max: 5,
    rows: [
      'c.e.a.', //
      'adbcbe',
      'ecaead',
      'bdcbdc',
      'aebaeb',
    ],
  },
  {
    id: 'pillars',
    min: 3,
    max: 5,
    rows: [
      'a....e', //
      'd.bc.b',
      'e.ad.a',
      'beceda',
      'cadbce',
    ],
  },
  {
    id: 'comb',
    min: 4,
    max: 5,
    rows: [
      'a.b.c.', //
      'd.e.a.',
      'bacedb',
      'cdbacd',
      'aebdea',
      'ecaebc',
    ],
  },
  {
    id: 'canyon',
    min: 4,
    max: 5,
    rows: [
      'ad..cb', //
      'eb..ea',
      'ca..dc',
      'bdc.ae',
      'aebdcb',
      'dcaebd',
    ],
  },
  {
    id: 'fortress',
    min: 5,
    max: 5,
    rows: [
      'b.d..c', //
      'eCAbDa',
      'aBdEcb',
      'cebaed',
      'bdcdba',
      'eabcae',
    ],
  },
  {
    id: 'cliff',
    min: 4,
    max: 5,
    rows: [
      'bc....', //
      'ead...',
      'dbec..',
      'cdabe.',
      'aecdab',
      'bacbed',
    ],
  },
];

/** The boards a level can deal. */
export const boardsFor = (d: Difficulty) => BOARDS.filter((b) => d >= b.min && d <= b.max);

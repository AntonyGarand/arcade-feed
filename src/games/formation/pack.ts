/**
 * Hand-made formations. Each is a map of up to 8 columns (a cell is 30 units: a wider formation would
 * step down every other tick), the top row first, and the levels it suits. Points are spread over its
 * critters by row so a pack formation is worth exactly as much as the level's procedural one.
 *
 *   x plain   A armoured (two hits)   v diver   s splitter (bursts into two minis)
 *   S shield bearer (its shield flickers)   r sniper (aims its shots)   . empty
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Layout {
  id: string;
  name: () => string;
  min: Difficulty;
  max: Difficulty;
  map: readonly string[];
}

export const PACK: readonly Layout[] = [
  {
    id: 'arch',
    name: () => L('Arch', 'Arche'),
    min: 1,
    max: 1,
    map: ['.xxxxxx.', 'xxxxxxxx', 'xx....xx'],
  },
  {
    id: 'checker',
    name: () => L('Checkerboard', 'Damier'),
    min: 1,
    max: 2,
    map: ['x.x.x.x.', '.x.x.x.x', 'x.x.x.x.', '.x.x.x.x', 'x.x.x.x.'],
  },
  {
    id: 'ring',
    name: () => L('Ring', 'Anneau'),
    min: 1,
    max: 1,
    map: ['..xxxx..', '.x....x.', 'x..vv..x', '.x....x.', '..xxxx..'],
  },
  {
    id: 'diamond',
    name: () => L('Diamond', 'Losange'),
    min: 2,
    max: 3,
    map: ['...xx...', '..xxxx..', '.xxxxxx.', 'AAxxxxAA', '.xxxxxx.', '..xxxx..', '...xx...'],
  },
  {
    id: 'hourglass',
    name: () => L('Hourglass', 'Sablier'),
    min: 2,
    max: 3,
    map: ['xxxxxxxx', '.xxxxxx.', '..xxxx..', '...vv...', '..xxxx..', '.xxxxxx.'],
  },
  {
    id: 'zigzag',
    name: () => L('Zigzag', 'Zigzag'),
    min: 2,
    max: 3,
    map: ['xxxxxxxx', '.......x', 'xxAAAAxx', 'x.......', 'xxxxxxxx', '.......v'],
  },
  {
    id: 'fortress',
    name: () => L('Fortress', 'Forteresse'),
    min: 3,
    max: 4,
    map: ['AAAAAAAA', 'x.xxxx.x', 'xxrxxrxx', 'x.xxxx.x', 'AxxxxxxA'],
  },
  {
    id: 'towers',
    name: () => L('Twin towers', 'Tours jumelles'),
    min: 3,
    max: 4,
    map: ['xxx..xxx', 'xAx..xAx', 'xxx..xxx', 'xvx..xvx', 'xxx..xxx', 'SSS..SSS'],
  },
  {
    id: 'crown',
    name: () => L('Crown', 'Couronne'),
    min: 3,
    max: 4,
    map: ['x..xx..x', 'xx.xx.xx', 'xxrxxrxx', 'AAAAAAAA', 'xxxxxxxx'],
  },
  {
    id: 'brood',
    name: () => L('Brood', 'Couvée'),
    min: 4,
    max: 5,
    map: ['s.s.s.s.', '.x.x.x.x', 's.s.s.s.', 'xxxxxxxx', 'vxxvvxxv'],
  },
  {
    id: 'pincer',
    name: () => L('Pincer', 'Pince'),
    min: 4,
    max: 5,
    map: ['xxxxxxxx', 'xxxxxxxx', 'xxx..xxx', 'xx....xx', 'xv....vx', 'AA....AA', 'A......A'],
  },
  {
    id: 'spearhead',
    name: () => L('Spearhead', 'Fer de lance'),
    min: 5,
    max: 5,
    map: ['...AA...', '..xAAx..', '.xxAAxx.', 'xxvAAvxx', 'xxxAAxxx', 'xrxxxxrx', 'SSSSSSSS'],
  },
  {
    id: 'bulwark',
    name: () => L('Bulwark', 'Rempart'),
    min: 5,
    max: 5,
    map: ['xrxxxxrx', 'xAxAxAxA', 'xxxxxxxx', 'vxxvvxxv', 'SSSSSSSS', 'SSSSSSSS'],
  },
];

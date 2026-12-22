import { describe, expect, it } from 'vitest';
import { LeftRight } from '../src/kits/gesture/gesture';

const down = (key: string) => ({ type: 'keydown', key });
const up = (key: string) => ({ type: 'keyup', key });

describe('LeftRight', () => {
  it('goes back to the key still held when the newer one is released', () => {
    const lr = new LeftRight();
    lr.key(down('ArrowLeft'));
    expect(lr.dir).toBe(-1);
    lr.key(down('ArrowRight'));
    expect(lr.dir).toBe(1);
    lr.key(up('ArrowRight'));
    expect(lr.dir).toBe(-1);
    lr.key(up('ArrowLeft'));
    expect(lr.dir).toBe(0);
  });

  it('keeps the newer direction when the older key is released first', () => {
    const lr = new LeftRight();
    lr.key(down('ArrowLeft'));
    lr.key(down('ArrowRight'));
    lr.key(up('ArrowLeft'));
    expect(lr.dir).toBe(1);
  });

  it('ignores auto-repeat of an older key, and mixes arrows with A / D', () => {
    const lr = new LeftRight();
    lr.key(down('a'));
    lr.key(down('ArrowRight'));
    lr.key(down('a'));
    expect(lr.dir).toBe(1);
    lr.key(up('ArrowRight'));
    lr.key(down('ArrowLeft'));
    lr.key(up('A')); // Shift went down meanwhile
    expect(lr.dir).toBe(-1);
    lr.clear();
    expect(lr.dir).toBe(0);
  });

  it('only claims left and right keys', () => {
    const lr = new LeftRight();
    expect(['ArrowUp', 's', ' ', 'x'].map((k) => lr.key(down(k)))).toEqual([false, false, false, false]);
    expect(lr.key(up('d'))).toBe(true);
    expect(lr.dir).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { clamp, packAt, twistsFor } from '../src/kits/level/level';

const PACK = [
  { id: 'a', min: 1, max: 2 },
  { id: 'b', min: 2, max: 4 },
  { id: 'c', min: 3, max: 4 },
] as const;

describe('level kit', () => {
  it('clamps', () => {
    expect([clamp(-1, 0, 5), clamp(3, 0, 5), clamp(9, 0, 5)]).toEqual([0, 3, 5]);
  });

  it('leaves out the twists that clash with the kind', () => {
    const twists = ['fast', 'windy', 'dark'] as const;
    const clash = { storm: ['windy'] } as const;
    expect(twistsFor<'storm' | 'plain', (typeof twists)[number]>(twists, clash, 'storm')).toEqual(['fast', 'dark']);
    expect(twistsFor<'storm' | 'plain', (typeof twists)[number]>(twists, clash, 'plain')).toEqual([...twists]);
  });

  it('picks a hand-made level allowed at the difficulty, the same one for the same seed', () => {
    for (let seed = 0; seed < 40; seed++) {
      const p = packAt(new Rng(seed), 3, PACK);
      expect(p.min <= 3 && p.max >= 3).toBe(true);
      expect(packAt(new Rng(seed), 3, PACK)).toBe(p);
    }
    expect(PACK).toContain(packAt(new Rng(1), 5, PACK)); // none allowed: any
  });

  it('takes a named level without touching the rng', () => {
    const rng = new Rng(7);
    expect(packAt(rng, 5, PACK, 'a').id).toBe('a');
    expect(rng.next()).toBe(new Rng(7).next());
  });
});

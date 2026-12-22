import { describe, expect, it } from 'vitest';
import { challengePath, genVersion, parseChallenge, resolveChallenge, type Challenge } from '../src/core/challenge';
import { GAMES } from '../src/games';

const code = (c: Challenge) => challengePath(c).slice('/c/'.length);

describe('challenge links', () => {
  it('round-trips every game, including ids with dashes', () => {
    for (const g of GAMES) {
      const c: Challenge = { id: g.id, level: 3, seed: 0xffffffff, score: 598, version: genVersion(g) };
      expect(parseChallenge(code(c)), g.id).toEqual(c);
      expect(resolveChallenge(code(c), GAMES), g.id).toEqual({ def: g, challenge: c });
    }
    expect(parseChallenge(code({ id: 'bricks', level: 1, seed: 0, score: 0, version: 12 }))).toMatchObject({
      seed: 0,
      score: 0,
      version: 12,
    });
  });

  it('only writes scores a link accepts', () => {
    for (const score of [-5, 1e12, 12.6])
      expect(parseChallenge(code({ id: 'bricks', level: 1, seed: 1, score, version: 1 }))).not.toBeNull();
  });

  it.each([
    '',
    'bricks',
    'bricks-3-abc',
    'bricks-3-abc-598', // no version
    'bricks-0-abc-598-1',
    'bricks-6-abc-598-1',
    'bricks-3-zzzzzzz-598-1', // over 32 bits
    'bricks-3-abc--598-1',
    'bricks-3-abc-0598-1',
    'bricks-3-abc-99999999-1',
    'bricks-3-abc-5e3-1',
    'bricks-3-abc-598-0',
    'bricks-3-abc-598-1-x',
    'BRICKS-3-abc-598-1',
    '<b>-3-abc-598-1',
    'bricks-3-abc-598-1\n',
  ])('refuses %j', (bad) => {
    expect(parseChallenge(bad)).toBeNull();
    expect(resolveChallenge(bad, GAMES)).toHaveProperty('error');
  });

  it('explains a game that is gone and a level that changed', () => {
    expect(resolveChallenge('no-such-game-1-abc-10-1', GAMES)).toEqual({ error: expect.stringContaining('isn’t in this version') });
    const def = { id: 'bricks', name: 'Bricks', genVersion: 2 };
    expect(resolveChallenge('bricks-1-abc-10-1', [def])).toEqual({ def, error: expect.stringContaining('Bricks has changed') });
    expect(resolveChallenge('bricks-1-abc-10-2', [def])).toHaveProperty('challenge');
  });
});

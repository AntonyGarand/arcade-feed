import { afterEach, describe, expect, it } from 'vitest';
import { CATEGORIES } from '../src/core/categories';
import { _setLocaleForTests } from '../src/core/i18n';
import { GAMES } from '../src/games';
import { ALIASES } from '../src/pages/aliases';
import { matches, renderGames } from '../src/pages/games';

afterEach(() => _setLocaleForTests('en'));

const found = (q: string) => GAMES.filter((d) => matches(d, q)).map((d) => d.id);

describe('Games tab search', () => {
  it('has other names for every game, and only for games that exist', () => {
    expect(Object.keys(ALIASES).sort()).toEqual(GAMES.map((g) => g.id).sort());
  });

  it.each([
    ['tower defense', 'bastion'],
    ['minesweeper', 'mines'],
    ['MOLE', 'whack'],
    ['tetromino', 'falling-blocks'],
    ['casse-briques', 'bricks'],
    ['démineur', 'mines'],
    ['serpent', 'snake'],
  ])('finds %s', (q, id) => {
    expect(found(q)).toContain(id);
  });

  it('filters the tiles in place, across categories, and never shows the other names', () => {
    const el = document.createElement('div');
    renderGames(el, GAMES);
    const shown = () => [...el.querySelectorAll<HTMLElement>('.lab-tile:not([hidden])')].map((t) => t.dataset['puzzle']);
    const input = el.querySelector<HTMLInputElement>('input[type=search]')!;
    const type = (v: string) => {
      input.value = v;
      input.dispatchEvent(new Event('input'));
    };
    el.querySelector<HTMLElement>('[data-cat=stack]')!.click();
    expect(shown()).toEqual(GAMES.filter((g) => g.category === 'stack').map((g) => g.id));
    type('minesweeper');
    expect(shown()).toEqual(['mines']);
    expect(el.innerHTML).not.toContain('minesweeper');
    type('zzz');
    expect(shown()).toEqual([]);
    expect(el.querySelector('.no-match')?.textContent).toContain('zzz');
    type('');
    expect(shown().length).toBeGreaterThan(1);
  });

  it('starts with a category that has several games', () => {
    expect(GAMES.filter((g) => g.category === CATEGORIES[0].id).length).toBeGreaterThan(1);
  });
});

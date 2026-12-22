import { helpButton } from '../ui/help';
import { L, P } from '../core/i18n';
import { CATEGORIES, type CategoryId } from '../core/categories';
import { prefs, setWeight, stats } from '../core/store';
import { pickLevel, trackHelp } from '../app/choices';
import { ALIASES } from './aliases';
import { LEVELS, LEVEL_NAMES, type GameDef } from '../core/types';
import { cogIcon, h, s, segmented } from '../ui/dom';
import { openSheet } from '../ui/sheet';
import { starRow } from '../ui/result';
import { weightChoices } from '../app/card/settings-sheet';
import { categoryIcon, gameArt } from '../app/art';

let filter: CategoryId | 'all' = 'all';
let query = '';

/** Lowercase, without accents, for the search. */
const fold = (str: string) => str.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether every word of the search starts a word of the game's name, rules, category or other names. */
export function matches(d: GameDef, search: string): boolean {
  const cat = CATEGORIES.find((c) => c.id === d.category)?.name ?? '';
  const words = fold(`${d.name} ${d.id} ${d.rules} ${cat} ${ALIASES[d.id] ?? ''}`).split(/[^a-z0-9]+/);
  return fold(search)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .every((q) => words.some((w) => w.startsWith(q)));
}

const playIcon = () =>
  s('svg', { viewBox: '0 0 24 24', class: 'play-icon', 'aria-hidden': 'true' }, s('path', { d: 'M8 5.5v13l10.5-6.5z' }));

/**
 * Games tab: every game grouped by category. Each tile plays a level of that game; its cog holds the
 * game's level and how often it shows up in the feed.
 */
export function renderGames(el: HTMLElement, defs: GameDef[]) {
  const rerender = () => renderGames(el, defs);

  /** Level and feed frequency, behind the tile's cog. */
  const openTileSettings = (d: GameDef) => {
    const levelBox = h('div', { class: 'level-box' });
    const drawLevel = () => {
      const p = prefs(d.id);
      levelBox.replaceChildren(
        segmented<(typeof LEVELS)[number] | 0>(
          [{ label: 'Auto', value: 0 }, ...LEVELS.map((l) => ({ label: LEVEL_NAMES[l], value: l }))],
          p.manual ? p.level : 0,
          (v) => {
            pickLevel(d.id, v === 0 ? 'auto' : v, 'games');
            drawLevel();
          },
          { class: 'seg wrap', 'aria-label': L('Difficulty', 'Difficulté') },
        ),
      );
    };
    drawLevel();
    openSheet({
      title: d.name,
      puzzle: d.id,
      className: 'game-settings',
      body: [
        h('p', { class: 'sheet-lede' }, d.rules),
        h(
          'section',
          { class: 'field' },
          h('h3', null, L('Difficulty', 'Difficulté')),
          levelBox,
          h(
            'p',
            { class: 'muted small' },
            L(
              'Auto raises the level after clears with two or three stars, and eases off after losses.',
              'Auto monte le niveau après des réussites à deux ou trois étoiles, et le baisse après des échecs.',
            ),
          ),
        ),
        h(
          'section',
          { class: 'field' },
          h('h3', null, L('In the feed', 'Dans le fil')),
          segmented(weightChoices(), prefs(d.id).weight, (v) => setWeight(d.id, v), { 'aria-label': L('In the feed', 'Dans le fil') }),
        ),
      ],
      onClose: () => {
        if (/^\/games\/?$/.test(location.pathname)) rerender();
      },
    });
  };

  /**
   * One tile per game: art on top (level badge, "?" and cog over it), then name, rules, stars and best.
   * The name's link is stretched over the whole tile; the buttons sit above it.
   */
  const tile = (d: GameDef) => {
    const st = stats(d.id);
    const pr = prefs(d.id);
    const best = st.best[pr.level];
    const off = pr.weight === 0;
    return h(
      'article',
      { class: `lab-tile ${off ? 'off' : ''}`.trim(), 'data-puzzle': d.id },
      h(
        'div',
        { class: 'tile-art' },
        gameArt(d),
        h('span', { class: 'tile-level' }, LEVEL_NAMES[pr.level], pr.manual ? null : h('small', null, 'auto')),
        h(
          'span',
          { class: 'tile-tools' },
          helpButton(d, { quiet: true, onOpen: () => trackHelp(d.id, 'games') }),
          h(
            'button',
            {
              type: 'button',
              class: 'icon-btn cog-btn',
              title: L('Options', 'Options'),
              'aria-label': `${d.name} — ${L('options', 'options')}`,
              onclick: () => openTileSettings(d),
            },
            cogIcon(),
          ),
        ),
        h('span', { class: 'tile-go', 'aria-hidden': 'true' }, playIcon()),
      ),
      h(
        'div',
        { class: 'tile-main' },
        h('h2', null, h('a', { class: 'tile-link', href: `/game/${d.id}`, 'aria-label': `${L('Play', 'Jouer')} ${d.name}` }, d.name)),
        h('p', { class: 'rules' }, d.rules),
        h(
          'div',
          { class: 'lab-meta' },
          starRow(st.stars[pr.level] ?? 0, 'lvl-stars'),
          best != null ? h('span', { class: 'tile-best' }, h('small', null, L('best', 'record')), String(best)) : null,
          off ? h('span', { class: 'tile-off' }, L('Not in feed', 'Hors du fil')) : null,
        ),
      ),
    );
  };

  const cats = CATEGORIES.map((c) => ({ ...c, games: defs.filter((d) => d.category === c.id) })).filter((c) => c.games.length);
  const chip = (id: CategoryId | 'all', label: string, n: number) =>
    h(
      'button',
      {
        type: 'button',
        class: 'chip-filter',
        'data-cat': id,
        onclick: () => {
          filter = id;
          query = search.value = '';
          show();
        },
      },
      categoryIcon(id),
      label,
      h('span', { class: 'chip-n' }, n),
    );
  // The chips and the search hide tiles in place, so typing never rebuilds the page or loses focus. A
  // search looks through every category.
  const tiles = new Map(defs.map((d) => [d, tile(d)]));
  const search = h('input', {
    class: 'input search',
    type: 'search',
    value: query,
    placeholder: L('Search games', 'Chercher un jeu'),
    autocomplete: 'off',
    spellcheck: 'false',
    enterkeyhint: 'search',
    'aria-label': L('Search games', 'Chercher un jeu'),
    oninput: () => {
      query = search.value;
      show();
    },
  });
  const noMatch = h('p', { class: 'muted no-match', role: 'status' });
  const show = () => {
    const q = query.trim();
    const cat = q ? 'all' : filter;
    let n = 0;
    for (const [d, t] of tiles) {
      t.hidden = !(q ? matches(d, q) : cat === 'all' || d.category === cat);
      if (!t.hidden) n++;
    }
    for (const sec of el.querySelectorAll<HTMLElement>('section.cat')) sec.hidden = !sec.querySelector('.lab-tile:not([hidden])');
    for (const b of el.querySelectorAll<HTMLElement>('.chip-filter')) {
      b.classList.toggle('on', b.dataset['cat'] === cat);
      b.setAttribute('aria-pressed', String(b.dataset['cat'] === cat));
    }
    noMatch.textContent = n ? '' : L(`No game matches “${q}”.`, `Aucun jeu ne correspond à « ${q} ».`);
  };
  const starsWon = defs.reduce((n, d) => n + (stats(d.id).stars[prefs(d.id).level] ?? 0), 0);

  el.replaceChildren(
    h(
      'div',
      { class: 'page wide games' },
      h(
        'div',
        { class: 'page-head' },
        h('h1', null, L('Games', 'Jeux')),
        h(
          'p',
          { class: 'head-stat', title: L('Stars at the current level of each game', 'Étoiles au niveau actuel de chaque jeu') },
          h('span', { class: 'head-star', 'aria-hidden': 'true' }, '★'),
          h('strong', null, starsWon),
          h('span', { class: 'muted' }, ` / ${defs.length * 3}`),
        ),
      ),
      h(
        'p',
        { class: 'muted lede' },
        L(
          `${P(defs.length, ['game', 'games'], ['jeu', 'jeux'])}. Tap one to play a level. The cog sets its level and how often it shows up in the Feed tab.`,
          `${P(defs.length, ['game', 'games'], ['jeu', 'jeux'])}. Touchez un jeu pour jouer un niveau. La roue dentée règle son niveau et sa fréquence dans l’onglet Fil.`,
        ),
      ),
      h(
        'div',
        { class: 'games-bar' },
        search,
        h(
          'div',
          { class: 'filters', role: 'toolbar', 'aria-label': L('Categories', 'Catégories') },
          chip('all', L('All', 'Tous'), defs.length),
          ...cats.map((c) => chip(c.id, c.name, c.games.length)),
        ),
      ),
      noMatch,
      ...cats.map((c) =>
        h(
          'section',
          { class: 'cat', id: `cat-${c.id}` },
          h('h3', null, categoryIcon(c.id), c.name, h('span', { class: 'cat-blurb' }, c.blurb)),
          h('div', { class: 'lab-grid' }, ...c.games.map((d) => tiles.get(d)!)),
        ),
      ),
    ),
  );
  show();
}

import { sheetOpen } from '../ui/sheet';
import { L } from '../core/i18n';
import { Card, type CardOptions } from '../app/card/card';
import { navigate } from '../app/nav';
import { telemetry } from '../core/analytics';
import type { Challenge } from '../core/challenge';
import { dailyStats, dayTotals, getDaily, isDone, isPlayed } from '../core/daily';
import { prefs, recordDaily } from '../core/store';
import type { GameDef } from '../core/types';
import { h } from '../ui/dom';

/** One card on its own page, outside the feed: a game (`/game/<id>`), a daily run (`/daily/<n>`) or a challenge (`/c/<code>`). */
export class PlayView {
  readonly el = h('div', { class: 'lab' });
  private card: Card | null = null;
  private shown = false;

  constructor() {
    const onKey = (e: KeyboardEvent) => {
      if (!this.shown || !this.card || sheetOpen()) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.card.onKey(e)) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', () => this.card?.setActive(this.shown && !document.hidden));
  }

  /** Play `def` at its current level. "New level" deals another one at the level of the card. */
  open(def: GameDef) {
    const start = (level: CardOptions['level']) => this.show(def, { level }, gameBar(def), (c) => start(c.level));
    start(prefs(def.id).level);
  }

  /** The run in `slot` (0-based) of the day `date`. Every try counts, and the best one stays. */
  openDaily(date: string, slot: number, defs: GameDef[]): boolean {
    // Read anew each time: another tab may have saved the profile since.
    const runs = () => getDaily(date, defs);
    const run = runs()[slot];
    const def = defs.find((d) => d.id === run?.id);
    if (!run || !def) return false;
    /** The next run not played yet, or -1. */
    const next = () => [1, 2].map((i) => (slot + i) % runs().length).find((i) => !isPlayed(runs()[i])) ?? -1;
    const tag = `${L('Daily', 'Partie du jour')} · ${slot + 1}/${runs().length}`;
    this.show(
      def,
      {
        level: run.d,
        seed: run.seed,
        fixed: {
          kind: 'daily',
          tag,
          onResult: ({ score, stars }) => {
            const before = isDone(runs());
            recordDaily(date, slot, score, stars);
            if (!before && isDone(runs()))
              telemetry.track('daily.complete', {
                'daily.stars': dayTotals(runs()).stars,
                'daily.score': dayTotals(runs()).score,
                'daily.streak': dailyStats().now,
              });
          },
          next: {
            label: () => (next() < 0 ? L('Results', 'Résultats') : L('Next run', 'Partie suivante')),
            go: () => navigate(next() < 0 ? '/daily' : `/daily/${next() + 1}`),
          },
        },
      },
      [h('a', { class: 'btn ghost', href: '/daily' }, L('← Daily', '← Parties du jour')), h('span', { class: 'lab-bar-title' }, tag)],
    );
    return true;
  }

  /** The exact level of a challenge link, with the score to beat. */
  openChallenge(def: GameDef, c: Challenge) {
    telemetry.track('challenge.open', { 'game.id': def.id, 'game.difficulty': c.level, 'game.score': c.score });
    this.show(
      def,
      {
        level: c.level,
        seed: c.seed,
        fixed: {
          kind: 'challenge',
          tag: L('Challenge', 'Défi'),
          target: c.score,
          onResult: ({ score }) => telemetry.track('challenge.result', { 'game.id': def.id, 'challenge.margin': score - c.score }),
          next: { label: () => L('More levels', 'Autres niveaux'), go: () => navigate(`/game/${def.id}`) },
        },
      },
      gameBar(def),
    );
  }

  private show(def: GameDef, opts: CardOptions, bar: HTMLElement[], onNext: (c: Card) => void = () => {}) {
    this.close();
    const card = new Card(def, onNext, { ...opts, lab: true });
    this.card = card;
    this.el.replaceChildren(h('div', { class: 'lab-bar' }, ...bar), card.el);
    card.mount();
    card.setActive(this.shown && !document.hidden);
  }

  setShown(shown: boolean) {
    this.shown = shown;
    this.card?.setActive(shown && !document.hidden);
  }

  close() {
    this.card?.setActive(false);
    this.card?.destroy();
    this.card = null;
  }
}

const gameBar = (def: GameDef) => [
  h('a', { class: 'btn ghost', href: '/games' }, L('← Games', '← Jeux')),
  h('a', { class: 'btn ghost', href: `/play/${def.id}` }, L('Feed of this game', 'Fil de ce jeu')),
];

/** A link that can't be played: why, and where to go instead. */
export function renderProblem(el: HTMLElement, message: string, def?: GameDef) {
  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      h('h1', null, L('Challenge', 'Défi')),
      h(
        'section',
        { class: 'panel card-problem' },
        h('p', null, message),
        def
          ? h('a', { class: 'btn primary', href: `/game/${def.id}` }, `${L('Play', 'Jouer à')} ${def.name}`)
          : h('a', { class: 'btn primary', href: '/' }, L('Go to the feed', 'Aller au fil')),
      ),
    ),
  );
}

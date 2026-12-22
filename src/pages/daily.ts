import { gameArt } from '../app/art';
import { telemetry } from '../core/analytics';
import { dailyShareText, dailyStats, dayTotals, getDaily, isDone, isPlayed } from '../core/daily';
import { L, localeTag, P } from '../core/i18n';
import { dayKey, getProfile, type DailyEntry } from '../core/store';
import { shiftDate } from '../core/streak';
import { LEVEL_NAMES, type GameDef } from '../core/types';
import { h } from '../ui/dom';
import { levelTag, starRow } from '../ui/result';
import { shareText } from '../ui/share';

const WEEKS = 4;
/** The day whose opening was reported, so moving between the runs and the list counts once. */
let opened = '';

/** A YYYY-MM-DD date in the current locale. */
const fmtDate = (date: string, opts: Intl.DateTimeFormatOptions) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(localeTag(), opts);
};

/** Daily tab: the day's three runs, the player's scores on them, the streak and the last four weeks. */
export function renderDaily(el: HTMLElement, defs: GameDef[]) {
  const date = dayKey();
  const runs = getDaily(date, defs);
  const st = dailyStats(date);
  const totals = dayTotals(runs);
  const done = isDone(runs);
  const started = runs.some(isPlayed);
  const number = (n: number) => n.toLocaleString(localeTag());
  if (opened !== date) {
    opened = date;
    telemetry.track('daily.open', { 'daily.played': runs.filter(isPlayed).length, 'daily.streak': st.now });
  }

  const row = (e: DailyEntry, i: number) => {
    const def = defs.find((d) => d.id === e.id);
    const inner = [
      h('span', { class: 'row-art' }, def ? gameArt(def) : null),
      h(
        'span',
        { class: 'row-main' },
        h('strong', { class: 'row-name' }, def?.name ?? L('Unknown game', 'Jeu inconnu')),
        h('span', { class: 'row-level' }, levelTag(e.d), isPlayed(e) ? starRow(e.stars ?? 0, 'lvl-stars') : null),
      ),
      h(
        'span',
        { class: 'row-side' },
        isPlayed(e) ? h('small', null, L('best', 'record')) : h('span', { class: 'btn primary' }, L('Play', 'Jouer')),
        isPlayed(e) ? h('strong', null, number(e.score ?? 0)) : null,
      ),
    ];
    return h(
      'li',
      null,
      def
        ? h('a', { class: 'game-row', href: `/daily/${i + 1}`, 'data-puzzle': def.id }, ...inner)
        : h('div', { class: 'game-row unplayed', title: L('Not in this version', 'Absent de cette version') }, ...inner),
    );
  };

  const note = h('span', { class: 'muted small', role: 'status' });
  const share = h(
    'button',
    {
      type: 'button',
      class: `btn ${done ? 'primary' : ''}`,
      onclick: () => {
        const title = `Arcade Feed · ${fmtDate(date, { month: 'short', day: 'numeric' })}`;
        void shareText(dailyShareText(runs, { title, origin: location.origin, number }), title).then((r) => {
          telemetry.track('daily.share', { 'share.result': r, 'daily.stars': totals.stars });
          if (r === 'copied') note.textContent = L('Copied. Paste it anywhere.', 'Copié. Collez-le où vous voulez.');
          else if (r === 'failed') note.textContent = L('Couldn’t copy the results.', 'Impossible de copier les résultats.');
        });
      },
    },
    L('Share results', 'Partager les résultats'),
  );

  const tile = (label: string, value: string | number, k = '') =>
    h('div', { class: 'stat', 'data-stat': k }, h('div', { class: 'stat-v' }, value), h('div', { class: 'stat-l' }, label));

  const daily = getProfile().daily ?? {};
  const squares = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const d = shiftDate(date, i + 1 - WEEKS * 7);
    const day = daily[d];
    const n = day?.filter(isPlayed).length ?? 0;
    const detail = n ? L(`${dayTotals(day).stars} of 9 stars`, `${dayTotals(day).stars} étoiles sur 9`) : L('not played', 'pas jouée');
    return h('span', {
      class: ['day', isDone(day) ? 'on' : '', d === date ? 'today' : ''].filter(Boolean).join(' '),
      style: `--v:${n ? (0.2 + 0.8 * (dayTotals(day).stars / 9)).toFixed(2) : 0}`,
      title: `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${detail}`,
    });
  });
  const days = P(st.days, ['full day', 'full days'], ['journée complète', 'journées complètes']);

  el.replaceChildren(
    h(
      'div',
      { class: 'page daily' },
      h('h1', null, L('Daily', 'Parties du jour')),
      h(
        'p',
        { class: 'muted lede' },
        h('strong', null, fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })),
        '. ',
        L(
          'Three runs, the same for everyone. Retry as often as you like: your best score counts. New ones at 4 am.',
          'Trois parties, les mêmes pour tout le monde. Réessayez autant que vous voulez : votre meilleur pointage compte. Nouvelles parties à 4 h.',
        ),
      ),
      h('ol', { class: 'game-rows daily-runs' }, ...runs.map(row)),
      h(
        'div',
        { class: 'daily-total' },
        h(
          'p',
          { class: done ? 'good' : '' },
          h('strong', null, `★ ${totals.stars}/${runs.length * 3}`),
          started ? ` · ${number(totals.score)} ${L('points', 'points')}` : '',
          done && totals.stars < runs.length * 3 ? h('span', { class: 'muted' }, L(' · all played!', ' · tout est joué!')) : null,
        ),
        started ? share : null,
        note,
      ),
      h(
        'div',
        { class: 'stats three' },
        tile(L('day streak', st.now > 1 ? 'jours de suite' : 'jour de suite'), st.now, 'streak'),
        tile(L('best streak', 'meilleure série'), st.best),
        tile(days.replace(/^\d+ /, ''), st.days),
      ),
      h(
        'section',
        { class: 'panel activity' },
        h('div', { class: 'panel-head' }, h('h3', null, L('Last four weeks', 'Quatre dernières semaines'))),
        h('div', { class: 'days', role: 'img', 'aria-label': `${L('Last four weeks', 'Quatre dernières semaines')}: ${days}` }, ...squares),
        h(
          'p',
          { class: 'muted small' },
          L(
            `A day counts for your streak once you’ve played all three runs, won or lost. One missed day a week is forgiven${st.forgiven ? ': you’ve just used it' : ''}.`,
            `Une journée compte dans votre série quand vous avez joué les trois parties, gagnées ou perdues. Une journée manquée par semaine est pardonnée${st.forgiven ? ' : vous venez d’en profiter' : ''}.`,
          ),
        ),
      ),
      h(
        'p',
        { class: 'muted small' },
        L(
          `The runs are always ${LEVEL_NAMES[1]}, ${LEVEL_NAMES[2]} and ${LEVEL_NAMES[3]}, so scores compare. They never change your levels in the feed.`,
          `Les parties sont toujours aux niveaux ${LEVEL_NAMES[1]}, ${LEVEL_NAMES[2]} et ${LEVEL_NAMES[3]}, pour que les pointages se comparent. Elles ne changent jamais vos niveaux dans le fil.`,
        ),
      ),
    ),
  );
}

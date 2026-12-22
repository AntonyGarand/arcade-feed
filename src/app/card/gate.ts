import { L } from '../../core/i18n';
import { LEVEL_NAMES, type Difficulty, type GameDef, type Variant } from '../../core/types';
import { h, s } from '../../ui/dom';
import { gameArt } from '../art';
import type { FixedRun } from './run-extras';

/** A typical run length, rounded: "45 s", "2 min". */
const fmtPar = (sec: number) => (sec < 90 ? `${Math.round(sec / 5) * 5 || sec} s` : `${Math.round(sec / 60)} min`);

/** Small stroked icon for buttons (24×24 paths, currentColor). */
export const glyph = (...paths: string[]) =>
  s('svg', { viewBox: '0 0 24 24', class: 'btn-icon', 'aria-hidden': 'true' }, ...paths.map((d) => s('path', { d })));
const playGlyph = () =>
  s('svg', { viewBox: '0 0 24 24', class: 'btn-icon fill', 'aria-hidden': 'true' }, s('path', { d: 'M8 5.5v13l10.5-6.5z' }));

/** Before the run: the rules, the kind of level, the scores to reach and Play. */
export function readyGate(o: {
  def: GameDef;
  level: Difficulty;
  /** The kind of level the game dealt, if it named one. */
  variant: Variant | null;
  best: number | undefined;
  fixed: FixedRun | undefined;
}) {
  const { def, level, variant, fixed } = o;
  const [two, three] = def.stars(level);
  const par = fmtPar(def.par(level));
  const goal = (label: string, value: number, cls: string) =>
    h('span', { class: `gate-goal ${cls}` }, h('small', null, label), h('strong', null, value));
  return h(
    'div',
    { class: 'gate-card ready' },
    fixed ? h('p', { class: 'gate-tag' }, fixed.tag) : null,
    h('div', { class: 'gate-art' }, gameArt(def)),
    h('p', { class: 'gate-name' }, def.name),
    h('p', { class: 'gate-rules' }, def.rules),
    variant
      ? h('p', { class: 'gate-variant' }, h('strong', null, variant.name), variant.blurb ? h('span', null, variant.blurb) : null)
      : null,
    h(
      'p',
      { class: 'gate-goals' },
      fixed?.target == null ? null : goal(L('To beat', 'À battre'), fixed.target, 'target'),
      goal('★★', two, 'stars'),
      goal('★★★', three, 'stars'),
      o.best != null && fixed?.target == null ? goal(L('Best', 'Record'), o.best, 'best') : null,
    ),
    h('p', { class: 'gate-meta' }, LEVEL_NAMES[level], ' · ', L(`about ${par}`, `environ ${par}`)),
    h('button', { type: 'button', class: 'btn primary gate-go' }, playGlyph(), L('Play', 'Jouer')),
    h('p', { class: 'gate-hint' }, L('or press Space', 'ou appuyez sur Espace')),
  );
}

/** Over a paused run. */
export const pauseGate = (score: number) =>
  h(
    'div',
    { class: 'gate-card paused' },
    h('div', { class: 'gate-pause', 'aria-hidden': 'true' }, h('i'), h('i')),
    h('p', { class: 'gate-title' }, L('Paused', 'Pause')),
    h('p', { class: 'gate-meta' }, `${L('Score', 'Score')} ${score}`),
    h('button', { type: 'button', class: 'btn primary gate-go' }, playGlyph(), L('Resume', 'Reprendre')),
    h('p', { class: 'gate-hint' }, L('Space or Enter to resume', 'Espace ou Entrée pour reprendre')),
  );

import { goalStates, type GoalState } from '../core/goals';
import { L, localeTag } from '../core/i18n';
import type { GameDef } from '../core/types';
import { h } from '../ui/dom';

function goalItem(s: GoalState): HTMLElement {
  const date = s.at ? new Date(s.at).toLocaleDateString(localeTag(), { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  return h(
    'li',
    { class: `goal ${s.done ? 'done' : ''}`.trim(), 'data-goal': s.goal.id },
    h(
      'div',
      { class: 'goal-head' },
      h('strong', null, s.goal.name()),
      h('span', null, s.done ? `✓ ${date}`.trim() : `${s.have.toLocaleString(localeTag())} / ${s.need.toLocaleString(localeTag())}`),
    ),
    h('p', { class: 'goal-desc' }, s.goal.desc()),
    s.done ? null : h('div', { class: 'goal-bar', 'aria-hidden': 'true' }, h('i', { style: `--v:${s.have / s.need}` })),
  );
}

/** Goals panel of the Profile tab: the next one of each series, then the earned ones folded away. */
export function goalsPanel(defs: GameDef[]): HTMLElement {
  const all = goalStates(defs);
  const earned = all.filter((s) => s.done).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const series = new Set<string>();
  const next = all.filter((s) => !s.done && !series.has(s.goal.series) && series.add(s.goal.series));
  return h(
    'section',
    { class: 'panel goals-panel' },
    h(
      'div',
      { class: 'panel-head' },
      h('h3', null, L('Goals', 'Objectifs')),
      h('span', { class: 'muted small' }, L(`${earned.length} of ${all.length}`, `${earned.length} sur ${all.length}`)),
    ),
    next.length ? h('ul', { class: 'goals' }, ...next.map(goalItem)) : null,
    earned.length
      ? h(
          'details',
          { class: 'goals-done' },
          h('summary', null, L(`Reached (${earned.length})`, `Atteints (${earned.length})`)),
          h('ul', { class: 'goals' }, ...earned.map(goalItem)),
        )
      : null,
  );
}

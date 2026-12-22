import { L } from '../core/i18n';
import { btn, h, s } from '../ui/dom';

/**
 * A phone held sideways: a short, wide touch screen, where the field has no room left between the header
 * and the pad. The primary pointer decides, so laptops with a touch screen don't match; the minimum width
 * leaves out a portrait phone squeezed by its on-screen keyboard. Same query in styles/arcade.css.
 */
export const sideways = matchMedia('(orientation: landscape) and (max-height: 480px) and (min-width: 480px) and (pointer: coarse)');

/**
 * "Turn your phone upright" over the games while the phone is sideways (the card pauses its run by
 * itself). It can be dismissed for the visit: a phone on a stand with a gamepad, a rotation lock.
 */
export function setupRotate() {
  const el = h(
    'div',
    { class: 'rotate', role: 'dialog', 'aria-labelledby': 'rotate-title' },
    h(
      'div',
      { class: 'gate-card' },
      s(
        'svg',
        { viewBox: '0 0 48 48', class: 'rotate-icon', 'aria-hidden': 'true' },
        s('rect', { x: '15', y: '6', width: '18', height: '36', rx: '3.5' }),
        s('path', { d: 'M22 37h4' }),
      ),
      h('p', { class: 'gate-title', id: 'rotate-title' }, L('Turn your phone upright', 'Tournez votre téléphone')),
      h('p', { class: 'gate-rules' }, L('The games need the height.', 'Les jeux ont besoin de hauteur.')),
      btn(L('Play sideways anyway', 'Jouer quand même'), () => el.remove(), 'ghost'),
    ),
  );
  document.body.append(el);
}

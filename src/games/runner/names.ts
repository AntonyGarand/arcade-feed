import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { Power, State } from './rules';
import type { KindId, TwistId } from './track';

/** What each kind of run is called on the start gate: name, blurb, and a short tag used with a twist. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string, tag: string]> = {
  city: () => [
    L('City run', 'Course en ville'),
    L('Crates, holes and hanging bars.', 'Des caisses, des trous et des barres suspendues.'),
    L('City run', 'Course en ville'),
  ],
  woods: () => [
    L('Bird woods', 'Bois aux oiseaux'),
    L('Birds fly along: jump the low, duck the high.', 'Des oiseaux volent : sautez les bas, esquivez les hauts.'),
    L('Bird woods', 'Bois aux oiseaux'),
  ],
  springs: () => [
    L('Spring park', 'Parc à ressorts'),
    L('Run onto springs to fly over wide chasms.', 'Courez sur les ressorts pour franchir les gouffres.'),
    L('Springs', 'Ressorts'),
  ],
  sprint: () => [
    L('Sprint', 'Sprint'),
    L('Faster and longer: crates and holes only.', 'Plus vite, plus loin : que des caisses et des trous.'),
    L('Sprint', 'Sprint'),
  ],
  rolling: () => [
    L('Barrel roll', 'Barils'),
    L('Barrels roll at you: jump them in time.', 'Des barils roulent vers vous : sautez à temps.'),
    L('Rolling barrels', 'Barils roulants'),
  ],
  underpass: () => [
    L('Underpass', 'Passage bas'),
    L('Long low tunnels: duck and stay down.', 'De longs tunnels bas : penchez-vous et restez-y.'),
    L('Low tunnels', 'Tunnels bas'),
  ],
  rooftops: () => [
    L('Rooftops', 'Toits'),
    L('Leap from roof to roof over the gaps.', 'Sautez de toit en toit par-dessus les vides.'),
    L('Rooftops', 'Toits'),
  ],
  divers: () => [
    L('Divers', 'Plongeurs'),
    L('High birds dive low as they close in.', 'Des oiseaux hauts plongent en approchant.'),
    L('Diving birds', 'Oiseaux plongeurs'),
  ],
};

/** The twist stacked on top at Expert and Master, as a short line for the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  birds: () => L('birds', 'oiseaux'),
  barrels: () => L('barrels', 'barils'),
  bars: () => L('more bars', 'plus de barres'),
  springs: () => L('springs', 'ressorts'),
  dense: () => L('packed track', 'piste chargée'),
  fast: () => L('faster', 'plus vite'),
};

/** The start gate's name and blurb for a dealt run: its kind, plus its twist. */
export function variantOf(s: State): Variant {
  const [name, blurb, tag] = KIND_NAMES[s.kind]();
  if (!s.twist) return { id: s.kind, name, blurb };
  return { id: `${s.kind}+${s.twist}`, name, blurb: `${tag} + ${TWIST_NAMES[s.twist]()}` };
}

export const POWER_NAMES: Record<Power, () => string> = {
  magnet: () => L('Coin magnet!', 'Aimant à pièces!'),
  shield: () => L('Shield!', 'Bouclier!'),
  dash: () => L('Unstoppable dash!', 'Course inarrêtable!'),
  dashShield: () => L('Dash + shield!', 'Course + bouclier!'),
  all: () => L('Dash, shield and magnet!', 'Course, bouclier et aimant!'),
};

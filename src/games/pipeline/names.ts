import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, Power, TwistId } from './rules';

/** What each kind of level is called on the start gate (short blurbs: a twist may be added). */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [L('Classic', 'Classique'), L('Lay a long pipe before it flows.', 'Posez un long tuyau avant le flot.')],
  blueprint: () => [L('Blueprint', 'Plan d’ingénieur'), L('A hand-made board.', 'Une grille faite à la main.')],
  reservoir: () => [L('Reservoirs', 'Réservoirs'), L('Fixed tanks: slow, count as two.', 'Réservoirs lents qui comptent double.')],
  maze: () => [L('Maze', 'Labyrinthe'), L('Walls cut the board; a bit more time.', 'Des murs, et un peu plus de temps.')],
  flood: () => [L('Flash flood', 'Crue subite'), L('A long countdown, then a fast flow.', 'Un long décompte, puis un flot rapide.')],
  relics: () => [L('Old pipes', 'Vieux tuyaux'), L('Fixed pipes to build around or use.', 'Tuyaux fixes à contourner ou utiliser.')],
  crossroads: () => [L('Crossroads', 'Carrefours'), L('Fixed crosses: loop through them twice.', 'Croix fixes : passez-y deux fois.')],
  oneway: () => [L('One-way', 'Sens unique'), L('Fixed arrow pipes: one way only.', 'Tuyaux fixes fléchés : sens unique.')],
  checkpoints: () => [L('Checkpoints', 'Points de passage'), L('The flow must pass every flag.', 'Le flot doit passer par chaque fanion.')],
};

/** The second modifier stacked on the kind at the top levels, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  fast: () => L('faster flow', 'flot plus rapide'),
  early: () => L('shorter countdown', 'décompte écourté'),
  walls: () => L('more walls', 'plus de murs'),
  checkpoint: () => L('a flag to pass', 'un fanion à passer'),
};

/** The start gate's name for a level: its kind, plus its twist at the top levels. */
export function variantOf(kind: KindId, twist: TwistId | null): Variant {
  const [name, blurb] = KIND_NAMES[kind]();
  return twist ? { id: `${kind}+${twist}`, name, blurb: `${blurb} + ${TWIST_NAMES[twist]()}` } : { id: kind, name, blurb };
}

/** What each chain-combo milestone unlocks, shown under its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  freeze: () => L('Flow frozen!', 'Flot gelé!'),
  perfect: () => L('Perfect piece!', 'Pièce parfaite!'),
  double: () => L('Flow points ×2!', 'Points du flot ×2!'),
};

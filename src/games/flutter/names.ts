import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, TwistId } from './course';
import type { Power, State } from './rules';

/** What each kind of flight is called on the start gate: name, blurb, and a short tag used with a twist. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string, tag: string]> = {
  meadow: () => [
    L('Open sky', 'Ciel dégagé'),
    L('Classic columns with bonus stars.', 'Des colonnes classiques et des étoiles bonus.'),
    L('Open sky', 'Ciel dégagé'),
  ],
  trails: () => [
    L('Coin trails', 'Pistes de pièces'),
    L('Coins curve between the gates: grab whole trails.', 'Des pièces serpentent entre les portes : prenez-les toutes.'),
    L('Coin trails', 'Pistes de pièces'),
  ],
  cave: () => [
    L('Cave', 'Caverne'),
    L('Rock walls between the gates, and the tunnel narrows.', 'Des parois de roc entre les portes; le tunnel rétrécit.'),
    L('Narrowing cave', 'Caverne étroite'),
  ],
  sliding: () => [
    L('Sliding gates', 'Portes mobiles'),
    L('The gaps glide up and down: time your pass.', 'Les ouvertures montent et descendent : visez juste.'),
    L('Sliding gates', 'Portes mobiles'),
  ],
  windy: () => [
    L('Gusty', 'Bourrasques'),
    L('Updrafts lift you, downdrafts push you down.', 'Les courants d’air vous soulèvent ou vous rabattent.'),
    L('Gusts', 'Bourrasques'),
  ],
  forks: () => [
    L('Forks', 'Embranchements'),
    L('Some gates split in two: pick your opening.', 'Certaines portes ont deux ouvertures : choisissez.'),
    L('Forked gates', 'Portes doubles'),
  ],
  flock: () => [
    L('Bird flock', 'Volée d’oiseaux'),
    L('Birds bob between the columns: fly around them.', 'Des oiseaux flottent entre les colonnes : contournez-les.'),
    L('Birds', 'Oiseaux'),
  ],
  pulse: () => [
    L('Breathing gates', 'Portes vivantes'),
    L('Gaps open and close: slip through when wide.', 'Les ouvertures s’ouvrent et se ferment : passez au large.'),
    L('Breathing gates', 'Portes vivantes'),
  ],
  rush: () => [
    L('Tailwind', 'Vent arrière'),
    L('Rushes of wind speed you up between gates.', 'Des coups de vent vous accélèrent entre les portes.'),
    L('Tailwind rushes', 'Vent arrière'),
  ],
};

/** The twist stacked on top at Expert and Master, as a short line for the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  gusts: () => L('gusts', 'bourrasques'),
  birds: () => L('birds', 'oiseaux'),
  slide: () => L('sliding gates', 'portes mobiles'),
  pulse: () => L('breathing gates', 'portes vivantes'),
  rush: () => L('tailwind rushes', 'vent arrière'),
  forks: () => L('forked gates', 'portes doubles'),
  narrow: () => L('narrower gaps', 'ouvertures étroites'),
};

/** The start gate's name and blurb for a dealt level: its kind, plus its twist. */
export function variantOf(s: State): Variant {
  const [name, blurb, tag] = KIND_NAMES[s.kind]();
  if (!s.twist) return { id: s.kind, name, blurb };
  return { id: `${s.kind}+${s.twist}`, name, blurb: `${tag} + ${TWIST_NAMES[s.twist]()}` };
}

export const POWER_NAMES: Record<Power, () => string> = {
  shield: () => L('Shield!', 'Bouclier!'),
  magnet: () => L('Star magnet!', 'Aimant à étoiles!'),
  slow: () => L('Slow motion!', 'Ralenti!'),
  super: () => L('Shield, magnet, slow-mo!', 'Bouclier, aimant, ralenti!'),
};

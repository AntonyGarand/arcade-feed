import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, Power, TwistId } from './rules';

/** What each kind of level is called on the start gate (short blurbs: a twist may be added). */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [L('Classic', 'Classique'), L('Watch the pads, then repeat them.', 'Regardez, puis répétez la suite.')],
  rush: () => [L('Rush', 'Accéléré'), L('Each playback is quicker.', 'Chaque lecture va plus vite.')],
  wide: () => [L('Big ring', 'Grand anneau'), L('Two more pads on the ring.', 'Deux pastilles de plus.')],
  reverse: () => [L('Backwards', 'À rebours'), L('Tap the sequence last to first.', 'Touchez la suite à rebours.')],
  swap: () => [L('Shuffle', 'Brassage'), L('Pads trade places each round.', 'Les pastilles changent de place.')],
  tricks: () => [L('Tricksters', 'Leurres'), L('Grey decoy flashes sneak in.', 'Des leurres gris se glissent.')],
  fresh: () => [L('New tune', 'Nouvel air'), L('A brand-new sequence each round.', 'Une toute nouvelle suite par ronde.')],
  blind: () => [L('Last note', 'Dernière note'), L('Only the new step plays back.', 'Seule la nouvelle étape joue.')],
  opposite: () => [L('Opposite', 'À l’opposé'), L('Tap the pad across the ring.', 'Touchez la pastille d’en face.')],
};

/** The second modifier stacked on the kind at the top levels, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  rush: () => L('faster each round', 'de plus en plus vite'),
  tricks: () => L('grey decoys', 'leurres gris'),
  swap: () => L('pads trade places', 'pastilles brassées'),
  reverse: () => L('answer backwards', 'réponse à rebours'),
};

/** The start gate's name for a level: its kind, plus its twist at the top levels. */
export function variantOf(kind: KindId, twist: TwistId | null): Variant {
  const [name, blurb] = KIND_NAMES[kind]();
  return twist ? { id: `${kind}+${twist}`, name, blurb: `${blurb} + ${TWIST_NAMES[twist]()}` } : { id: kind, name, blurb };
}

/** What each combo milestone unlocks, shown under its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  shield: () => L('Shield: one slip forgiven', 'Bouclier : une erreur pardonnée'),
  bonus: () => L('Bonus points!', 'Points en prime!'),
  hint: () => L('Hints on!', 'Indices activés!'),
  slow: () => L('Slow replay!', 'Lecture lente!'),
  heart: () => L('Bonus heart!', 'Cœur en prime!'),
};

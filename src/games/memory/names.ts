import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, Power, TwistId } from './rules';

/** What each kind of level is called on the start gate (short blurbs: a twist may be added). */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [L('Classic', 'Classique'), L('A square grid with golden tiles.', 'Une grille carrée, cases dorées.')],
  shapes: () => [L('Odd grid', 'Grille bizarre'), L('A grid with an odd shape.', 'Une grille à la forme bizarre.')],
  shift: () => [L('Sliding grid', 'Grille glissante'), L('The board slides one step.', 'La grille glisse d’un cran.')],
  decoys: () => [L('Decoys', 'Leurres'), L('Don’t tap the red crossed tiles.', 'Évitez les cases rouges barrées.')],
  flicker: () => [L('Flicker', 'Scintillement'), L('The tiles light one at a time.', 'Les cases s’allument une à une.')],
  quick: () => [L('Quick look', 'Coup d’œil'), L('A shorter look at the tiles.', 'Un coup d’œil plus court.')],
  mirror: () => [L('Mirror', 'Miroir'), L('The board flips over like a mirror.', 'La grille se retourne en miroir.')],
  trail: () => [L('Trail', 'Sentier'), L('Tap the trail back in order.', 'Retouchez le sentier dans l’ordre.')],
  spin: () => [L('Spinning grid', 'Grille tournante'), L('The board turns a quarter.', 'La grille tourne d’un quart.')],
};

/** The second modifier stacked on the kind at the top levels, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  quick: () => L('quick look', 'coup d’œil rapide'),
  decoys: () => L('red decoys', 'leurres rouges'),
  slide: () => L('then it slides', 'puis elle glisse'),
  flip: () => L('then it flips', 'puis elle se retourne'),
};

/** The start gate's name for a level: its kind, plus its twist at the top levels. */
export function variantOf(kind: KindId, twist: TwistId | null): Variant {
  const [name, blurb] = KIND_NAMES[kind]();
  return twist ? { id: `${kind}+${twist}`, name, blurb: `${blurb} + ${TWIST_NAMES[twist]()}` } : { id: kind, name, blurb };
}

/** What each streak milestone unlocks, shown under its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  time: () => L('Extra time!', 'Temps en prime!'),
  look: () => L('Longer look next round!', 'Plus long coup d’œil!'),
  heart: () => L('Heart back!', 'Un cœur de retour!'),
  double: () => L('Double points!', 'Points doublés!'),
};

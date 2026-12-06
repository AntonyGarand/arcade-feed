import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, Power, TwistId } from './rules';

/** What each kind of level is called on the start gate (short blurbs: a twist may be added). */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [L('Classic', 'Classique'), L('Dig the water down to the pipe.', 'Creusez jusqu’au tuyau pour l’eau.')],
  quarry: () => [L('Quarry', 'Carrière'), L('A hand-made map of rock and traps.', 'Une carte faite main, pièges inclus.')],
  zigzag: () => [L('Switchbacks', 'Lacets'), L('A longer way down, one more turn.', 'Plus long, avec un virage de plus.')],
  caverns: () => [L('Caverns', 'Cavernes'), L('Big air pockets swallow stray water.', 'De grandes cavernes avalent l’eau.')],
  volcano: () => [L('Volcano', 'Volcan'), L('Lava pools: water hardens them.', 'Des mares de lave que l’eau durcit.')],
  moles: () => [L('Mole run', 'Taupes'), L('Moles go for the gems: dig at them.', 'Des taupes visent les gemmes.')],
  twin: () => [L('Twin pockets', 'Deux poches'), L('Two pockets of water to lead down.', 'Deux poches d’eau à mener en bas.')],
  flood: () => [L('Flash flood', 'Crue subite'), L('The dam bursts soon: dig fast!', 'Le barrage cède bientôt : vite!')],
  bedrock: () => [L('Bedrock', 'Socle rocheux'), L('Thick rock layers, narrow gaps.', 'Épaisses couches de roche.')],
  ooze: () => [L('Ooze', 'Boue rampante'), L('The sludge spreads as time goes.', 'La boue toxique s’étend peu à peu.')],
};

/** The second hazard stacked on the kind at the top levels, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  flood: () => L('early dam burst', 'barrage fragile'),
  ooze: () => L('spreading sludge', 'boue qui s’étend'),
  moles: () => L('moles', 'taupes'),
  lava: () => L('lava pools', 'mares de lave'),
};

/** The start gate's name for a level: its kind, plus its twist at the top levels. */
export function variantOf(kind: KindId, twist: TwistId | null): Variant {
  const [name, blurb] = KIND_NAMES[kind]();
  return twist ? { id: `${kind}+${twist}`, name, blurb: `${blurb} + ${TWIST_NAMES[twist]()}` } : { id: kind, name, blurb };
}

/** What each flow-combo milestone unlocks, shown under its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  purify: () => L('Purified: hazards harmless!', 'Purifié : dangers inoffensifs!'),
  double: () => L('Water points ×2!', 'Points d’eau ×2!'),
  magnet: () => L('Gem magnet!', 'Aimant à gemmes!'),
};

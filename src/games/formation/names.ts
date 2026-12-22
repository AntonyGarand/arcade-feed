/** What the start gate calls a dealt formation: its kind or hand-made shape, and the twist at the top levels. */
import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, State, TwistId } from './level';

/** What each kind of formation is called on the start gate: name, blurb, and a short blurb to pair with a twist. */
const KIND_NAMES: Record<Exclude<KindId, 'pack'>, () => [name: string, blurb: string, short: string]> = {
  block: () => [
    L('Classic block', 'Bloc classique'),
    L('Rows and rows of critters, marching in step.', 'Des rangées de bestioles qui marchent au pas.'),
    L('Rows marching in step', 'Des rangées au pas'),
  ],
  wedge: () => [
    L('Wedge', 'Pointe de flèche'),
    L('An arrowhead: its point lands first.', 'Une pointe de flèche : sa pointe atterrit en premier.'),
    L('Its point lands first', 'La pointe atterrit en premier'),
  ],
  armour: () => [
    L('Armoured front', 'Front blindé'),
    L('Helmeted critters take two hits.', 'Les bestioles casquées encaissent deux coups.'),
    L('Helmets take two hits', 'Casques à deux coups'),
  ],
  swoop: () => [
    L('Divers', 'Plongeurs'),
    L('Winged critters swoop down at your cannon.', 'Des bestioles ailées plongent sur votre canon.'),
    L('Winged critters swoop', 'Des bestioles plongent'),
  ],
  mothership: () => [
    L('Mothership', 'Vaisseau mère'),
    L('A mothership guards the formation: shoot it down.', 'Un vaisseau mère garde la formation : abattez-le.'),
    L('A mothership on guard', 'Un vaisseau mère en garde'),
  ],
  splitter: () => [
    L('Splitters', 'Scindeurs'),
    L('Split critters burst into two diving minis.', 'Les bestioles fendues éclatent en deux petites plongeuses.'),
    L('Splitters burst in two', 'Les scindeurs éclatent en deux'),
  ],
  shielded: () => [
    L('Shield wall', 'Mur de boucliers'),
    L('The front rows carry shields: fire when they flicker off.', 'Boucliers au premier rang : tirez quand ils tombent.'),
    L('Flickering front shields', 'Boucliers clignotants'),
  ],
  snipers: () => [
    L('Snipers', 'Tireurs d’élite'),
    L('Red-eyed critters aim their shots at your cannon.', 'Des bestioles aux yeux rouges visent votre canon.'),
    L('Snipers aim at you', 'Des tireurs vous visent'),
  ],
  reserves: () => [
    L('Reserves', 'Renforts'),
    L('A row in reserve flies in to fill the holes you make.', 'Une rangée en renfort vient boucher vos trous.'),
    L('Reserves fill the holes', 'Des renforts bouchent les trous'),
  ],
};

/** The second modifier at Expert and Master, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  fast: () => L('quicker march', 'marche plus vive'),
  barrage: () => L('heavier fire', 'tirs plus nourris'),
  bare: () => L('no bunkers', 'aucun abri'),
  divers: () => L('three more divers', 'trois plongeurs de plus'),
  armour: () => L('four more helmets', 'quatre casques de plus'),
  low: () => L('starts a row lower', 'part un rang plus bas'),
};

/** The start gate's name and blurb for a dealt formation. */
export function variantOf(s: Pick<State, 'kind' | 'layout' | 'twist'>): Variant {
  const [name, blurb, short] = s.layout
    ? [
        s.layout.name(),
        L('A hand-made formation: learn its shape.', 'Une formation dessinée : apprenez sa forme.'),
        L('A hand-made formation', 'Une formation dessinée'),
      ]
    : KIND_NAMES[s.kind === 'pack' ? 'block' : s.kind]();
  const id = s.layout ? `pack:${s.layout.id}` : s.kind;
  if (!s.twist) return { id, name, blurb };
  return { id: `${id}+${s.twist}`, name, blurb: `${short} + ${TWIST_NAMES[s.twist]()}` };
}

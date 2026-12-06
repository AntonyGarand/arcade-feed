import { L } from '../../core/i18n';
import { BOUNTY_GOLD, type KindId, type Perk, type TowerType } from './rules';

/** What each kind of level is called on the start gate: name and blurb. */
export const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  road: () => [L('Old road', 'Vieux chemin'), L('One winding road to hold.', 'Un seul chemin sinueux à défendre.')],
  flyers: () => [
    L('Sky raid', 'Raid aérien'),
    L('Flyers cut straight across, out of the mortars’ reach.', 'Les volants filent tout droit, hors de portée des mortiers.'),
  ],
  twin: () => [L('Two gates', 'Deux portes'), L('Creeps pour in from two entrances.', 'Les envahisseurs arrivent par deux entrées.')],
  swarm: () => [L('Swarm', 'Essaim'), L('Fast little critters in big packs.', 'De petites bêtes rapides, en grosses bandes.')],
  armour: () => [
    L('Iron march', 'Marche de fer'),
    L('Armoured brutes shrug off small hits; a boss closes.', 'Des brutes blindées encaissent; un chef ferme la marche.'),
  ],
  shift: () => [
    L('Shifting road', 'Chemin mouvant'),
    L('Gates swing each wave: the road changes.', 'Les barrières pivotent à chaque vague : le chemin change.'),
  ],
};

export const TOWER_NAMES: Record<TowerType, () => string> = {
  bolt: () => L('Bolt', 'Éclair'),
  frost: () => L('Frost', 'Givre'),
  splash: () => L('Mortar', 'Mortier'),
};

/** What each streak milestone unlocked, under its banner. */
export const PERK_NAMES: Record<Perk, () => string> = {
  bounty: () => L(`Bounty: +${BOUNTY_GOLD} gold!`, `Prime : +${BOUNTY_GOLD} pièces!`),
  overcharge: () => L('Overcharge: towers fire twice as fast!', 'Surcharge : les tours tirent deux fois plus vite!'),
  freeze: () => L('Deep freeze!', 'Gel total!'),
  meteor: () => L('Meteor strike!', 'Pluie de météores!'),
};

import { L } from '../../core/i18n';
import type { KindId, Perk } from './rules';

/** What each kind of arena is called on the start gate: name and blurb. */
export const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  open: () => [L('Open grid', 'Grille ouverte'), L('A wide arena with a few posts.', 'Une grande arène avec quelques poteaux.')],
  blocks: () => [L('Block maze', 'Blocs'), L('Walls everywhere: corridors to claim.', 'Des murs partout : des couloirs à prendre.')],
  wrap: () => [
    L('Wrap-around', 'Sans bords'),
    L('No walls: ride off one edge, come back on the other.', 'Aucun mur : sortez d’un côté, revenez de l’autre.'),
  ],
  boost: () => [L('Boost pads', 'Turbos'), L('Ride over a pad for a burst of speed.', 'Passez sur un turbo pour un élan de vitesse.')],
  shrink: () => [L('Closing ring', 'Arène qui rétrécit'), L('The arena walls creep inwards.', 'Les murs de l’arène se resserrent.')],
  teams: () => [L('Tag team', 'En équipe'), L('You and a green ally against two rivals.', 'Vous et un allié vert contre deux rivaux.')],
};

/** What each near-miss milestone unlocked, under its banner. */
export const PERK_NAMES: Record<Perk, () => string> = {
  shield: () => L('Shield: ride through one trail!', 'Bouclier : traversez une trace!'),
  jam: () => L('Jam: rivals slow down!', 'Brouillage : les rivaux ralentissent!'),
  erase: () => L('Erase: nearby trails vanish!', 'Effacement : les traces proches disparaissent!'),
  surge: () => L('Surge: shield and jam!', 'Décharge : bouclier et brouillage!'),
};

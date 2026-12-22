import { L } from '../../core/i18n';
import type { KindId, Power, TwistId } from './rules';

/** What each kind of jar is called on the start gate. */
export const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [
    L('Classic jar', 'Bocal classique'),
    L('Just fruit, and a rare rainbow wildcard.', 'Que des fruits, et un rare joker arc-en-ciel.'),
  ],
  narrow: () => [L('Narrow jar', 'Bocal étroit'), L('A slim jar: stack with care.', 'Un bocal mince : empilez avec soin.')],
  rocks: () => [
    L('Rockfall', 'Éboulis'),
    L('Rocks never merge: merge next to them to crumble them.', 'Les roches restent : fusionnez à côté pour les casser.'),
  ],
  bombs: () => [
    L('Bombs away', 'Bombardement'),
    L('Bombs clear the small fruit and rocks where they land.', 'Les bombes effacent les petits fruits et roches proches.'),
  ],
  rising: () => [
    L('Rising floor', 'Plancher montant'),
    L('The floor creeps up; big merges push it down.', 'Le plancher monte; les grosses fusions le font redescendre.'),
  ],
  rainbow: () => [
    L('Rainbow', 'Arc-en-ciel'),
    L('Lots of wildcards that merge with any fruit.', 'Plein de jokers qui fusionnent avec n’importe quel fruit.'),
  ],
  pack: () => [L('Set jar', 'Bocal préparé'), L('A hand-made jar with a starting setup.', 'Un bocal fait à la main, déjà garni.')],
  funnel: () => [L('Funnel jar', 'Bocal entonnoir'), L('Wide at the top, tight at the floor.', 'Large en haut, serré au fond.')],
  pegs: () => [L('Peg jar', 'Bocal à clous'), L('Fixed pegs knock falling fruit aside.', 'Des clous fixes font dévier les fruits.')],
  windy: () => [
    L('Windy', 'Venteux'),
    L('Wind pushes falling fruit, and turns every 5 s.', 'Le vent pousse les fruits et tourne aux 5 s.'),
  ],
  rush: () => [L('Rush', 'Course'), L('Make the goal before the clock runs out.', 'Atteignez l’objectif avant la fin du temps.')],
  hourglass: () => [L('Hourglass', 'Sablier'), L('The jar pinches in the middle.', 'Le bocal se resserre au milieu.')],
};

/** The twist stacked on the kind at Expert and Master, as the gate's blurb. */
export const TWIST_BLURBS: Record<TwistId, () => string> = {
  windy: () => L('Twist: wind pushes falling fruit.', 'En plus : le vent pousse les fruits.'),
  rush: () => L('Twist: beat the clock.', 'En plus : battez la montre.'),
  blind: () => L('Twist: the next piece is hidden.', 'En plus : la pièce suivante est cachée.'),
  lowLid: () => L('Twist: the overflow line sits lower.', 'En plus : la ligne de débordement est plus basse.'),
  rocks: () => L('Twist: rocks in the jar and in hand.', 'En plus : des roches au fond et en main.'),
};

/** What each chain milestone unlocks, shown under its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  wild: () => L('Wildcard next!', 'Joker au prochain!'),
  tidy: () => L('Tidy up: small fruit pop!', 'Ménage : les petits éclatent!'),
  grow: () => L('Small fruit grow!', 'Les petits grossissent!'),
};

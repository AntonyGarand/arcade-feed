import { L } from '../../core/i18n';
import type { KindId, Power, TwistId } from './rules';

/** What each kind of level is called on the start gate. */
export const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [L('Classic', 'Classique'), L('Steady slides, a few golden blocks.', 'Des glissades régulières, quelques blocs dorés.')],
  windy: () => [
    L('Windy', 'Venteux'),
    L('Gusts speed the block up one way, slow it the other.', 'Les rafales accélèrent ou freinent le bloc.'),
  ],
  crane: () => [
    L('Crane', 'Grue'),
    L('The block swings on a cable: fastest in the middle.', 'Le bloc se balance au câble : plus vite au milieu.'),
  ],
  shrink: () => [
    L('Melting blocks', 'Blocs fondants'),
    L('Each block shrinks while it slides: drop it fast.', 'Chaque bloc rapetisse en glissant : lâchez-le vite.'),
  ],
  ice: () => [
    L('Ice blocks', 'Blocs de glace'),
    L('Icy blocks skid on a little: drop them early.', 'Les blocs glacés dérapent un peu : lâchez-les plus tôt.'),
  ],
  heavy: () => [
    L('Heavy load', 'Charge lourde'),
    L('Dark steel blocks slide faster but count double.', 'Les blocs d’acier glissent plus vite mais comptent double.'),
  ],
  pack: () => [L('Course', 'Parcours'), L('A hand-made course of girders and blocks.', 'Un parcours fait à la main, poutres et blocs.')],
  cart: () => [
    L('Rolling base', 'Base roulante'),
    L('The tower rides a cart that rolls to and fro.', 'La tour roule sur un chariot qui va et vient.'),
  ],
  girders: () => [
    L('Girders', 'Poutres'),
    L('Girders cut the slide short: the block bounces back.', 'Des poutres écourtent la glissade : le bloc rebondit.'),
  ],
  ghost: () => [
    L('Ghost blocks', 'Blocs fantômes'),
    L('Blocks vanish over the tower: time it blind.', 'Les blocs disparaissent au-dessus de la tour.'),
  ],
};

/** The twist stacked on the kind at Expert and Master, as the gate's blurb. */
export const TWIST_BLURBS: Record<TwistId, () => string> = {
  ghost: () => L('Twist: blocks vanish over the tower.', 'En plus : les blocs disparaissent sur la tour.'),
  cart: () => L('Twist: the tower rolls on a cart.', 'En plus : la tour roule sur un chariot.'),
  fast: () => L('Twist: every block slides faster.', 'En plus : chaque bloc glisse plus vite.'),
  windy: () => L('Twist: gusts push the block around.', 'En plus : des rafales poussent le bloc.'),
  ice: () => L('Twist: icy blocks skid on.', 'En plus : des blocs glacés dérapent.'),
};

/** What each streak milestone unlocks, shown under its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  wide: () => L('Block rebuilt wider!', 'Bloc rélargi!'),
  slow: () => L('Slow crane!', 'Grue au ralenti!'),
  magnet: () => L('Magnet: easy perfects!', 'Aimant : parfaits faciles!'),
};

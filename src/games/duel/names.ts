/** What the start gate calls a dealt match: its kind or hand-made mid-field, and the twist at the top levels. */
import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, State, TwistId } from './rules';

/** Name, blurb, and a short blurb to pair with a twist. */
const KIND_NAMES: Record<Exclude<KindId, 'pack'>, () => [name: string, blurb: string, short: string]> = {
  classic: () => [
    L('Classic duel', 'Duel classique'),
    L('A straight match: first to the target wins.', 'Un match simple : le premier au but gagne.'),
    L('A straight match', 'Un match simple'),
  ],
  wall: () => [
    L('The Wall', 'Le Mur'),
    L('A wide, slow rival: angle it past the edges.', 'Un adversaire large mais lent : visez les côtés.'),
    L('A wide, slow rival', 'Un adversaire large et lent'),
  ],
  smasher: () => [
    L('Smasher', 'Cogneur'),
    L('Its returns fly faster, but it misreads more.', 'Ses retours filent plus vite, mais il se trompe plus.'),
    L('Its returns fly faster', 'Ses retours filent vite'),
  ],
  bumpers: () => [
    L('Bumpers', 'Bumpers'),
    L('Round bumpers in mid-field kick the ball off.', 'Des bumpers au milieu font dévier la balle.'),
    L('Bumpers in mid-field', 'Des bumpers au milieu'),
  ],
  shrink: () => [
    L('Shrinking', 'Rétrécissement'),
    L('Paddles shrink with every hit of a rally.', 'Les raquettes rapetissent à chaque coup d’un échange.'),
    L('Paddles shrink each hit', 'Les raquettes rapetissent'),
  ],
  bullseye: () => [
    L('Bullseye', 'Dans le mille'),
    L('Send the ball through stars for bonus points.', 'Envoyez la balle dans les étoiles pour des points.'),
    L('Stars for bonus points', 'Des étoiles bonus'),
  ],
  wind: () => [
    L('Crosswind', 'Vent de travers'),
    L('A gusting wind bends the ball left and right.', 'Un vent en rafales fait dévier la balle.'),
    L('A crosswind bends the ball', 'Le vent fait dévier la balle'),
  ],
  portals: () => [
    L('Portals', 'Portails'),
    L('A ball into one portal flies out of the other.', 'La balle entre dans un portail et sort de l’autre.'),
    L('Two linked portals', 'Deux portails reliés'),
  ],
  twins: () => [
    L('Twin rivals', 'Rivaux jumeaux'),
    L('Two small paddles each guard a half: aim between.', 'Deux petites raquettes gardent chacune une moitié.'),
    L('Two paddles guard the end', 'Deux raquettes en garde'),
  ],
  champion: () => [
    L('Champion', 'Champion'),
    L('A sharp rival that smashes every third return.', 'Un as qui smashe un retour sur trois.'),
    L('A champion that smashes', 'Un champion qui smashe'),
  ],
};

/** The second modifier at Expert and Master, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  fast: () => L('a faster ball', 'balle plus rapide'),
  narrow: () => L('a narrower paddle', 'raquette plus étroite'),
  ghost: () => L('the ball fades mid-court', 'la balle s’efface au centre'),
  blocks: () => L('blocks in mid-field', 'des blocs au milieu'),
  sharp: () => L('a sharper rival', 'adversaire plus vif'),
  long: () => L('one more point to win', 'un point de plus à gagner'),
};

/** The start gate's name and blurb for a dealt match. */
export function variantOf(s: Pick<State, 'kind' | 'layout' | 'twist'>): Variant {
  const [name, blurb, short] = s.layout
    ? [
        s.layout.name(),
        L('A hand-made mid-field: learn its angles.', 'Un terrain dessiné : apprenez ses angles.'),
        L('A hand-made mid-field', 'Un terrain dessiné'),
      ]
    : KIND_NAMES[s.kind === 'pack' ? 'classic' : s.kind]();
  const id = s.layout ? `pack:${s.layout.id}` : s.kind;
  if (!s.twist) return { id, name, blurb };
  return { id: `${id}+${s.twist}`, name, blurb: `${short} + ${TWIST_NAMES[s.twist]()}` };
}

import { L } from '../../core/i18n';
import { byLevel, type Difficulty } from '../../core/types';
import { BALL_BONUS, fuseFor, goalFor, type KindId, SPEED_PTS, type State, type TwistId } from './table';

/** What each kind of table is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [
    L('Classic table', 'Table classique'),
    L('Bumpers, drop targets and top lanes.', 'Champignons, cibles et couloirs du haut.'),
  ],
  storm: () => [
    L('Bumper storm', 'Tempête'),
    L('Extra bumpers; the drifting ones score double.', 'Plus de champignons; ceux qui bougent valent double.'),
  ],
  gallery: () => [
    L('Target gallery', 'Galerie de cibles'),
    L('Three target banks: stack the multiplier.', 'Trois rangées de cibles : montez le multiplicateur.'),
  ],
  stars: () => [
    L('Star hunt', 'Chasse aux étoiles'),
    L('Roll over all five stars for a big bonus.', 'Passez sur les cinq étoiles pour un gros boni.'),
  ],
  saucer: () => [
    L('Kickout saucer', 'Soucoupe'),
    L('Sink the saucer again and again: it pays more.', 'Visez la soucoupe encore et encore : elle paie plus.'),
  ],
  vortex: () => [
    L('Black hole', 'Trou noir'),
    L('It pulls the ball in and eats your multiplier.', 'Il attire la bille et mange votre multiplicateur.'),
  ],
  pins: () => [
    L('Pin garden', 'Jardin de tiges'),
    L('Rows of rubber pins: every bounce feeds the combo.', 'Des rangées de tiges : chaque rebond nourrit le combo.'),
  ],
  shooter: () => [
    L('Shooting gallery', 'Galerie de tir'),
    L('The centre bank slides: time your shots.', 'La rangée du centre glisse : visez au bon moment.'),
  ],
  ghost: () => [
    L('Ghost bumpers', 'Fantômes'),
    L('Bumpers fade in and out; solid ones pay double.', 'Les champignons vont et viennent; ils valent double.'),
  ],
  mines: () => [
    L('Minefield', 'Champ de mines'),
    L('Mines fling the ball away and end your combo.', 'Les mines lancent la bille et brisent votre combo.'),
  ],
  // A hand-made table names itself (see `pack.ts`).
  pack: () => [L('Designed table', 'Table dessinée'), L('A hand-made table.', 'Une table faite à la main.')],
};

/** The twist stacked on top at Expert and Master, as the start gate's blurb. */
const TWIST_BLURBS: Record<TwistId, (s: State) => string> = {
  wind: () => L('Crosswind: gusts push the ball side to side.', 'Vent : des rafales poussent la bille de côté.'),
  tilt: (s) =>
    s.tilt < 0
      ? L('Tilted: the table leans to the left.', 'Penchée : la table penche vers la gauche.')
      : L('Tilted: the table leans to the right.', 'Penchée : la table penche vers la droite.'),
  fuse: (s) => L(`Fuse: reach the goal within ${fuseFor(s.d)} s.`, `Mèche : atteignez l’objectif en ${fuseFor(s.d)} s.`),
  heavy: () => L('Heavy ball: it falls faster.', 'Bille lourde : elle tombe plus vite.'),
  stubby: () => L('Stubby flippers: shorter bats.', 'Petits batteurs : ils sont plus courts.'),
  nosave: () => L('No ball save, not even from combos.', 'Aucune bille protégée, même en combo.'),
};

/** What the start gate says about a dealt table: its kind or layout, and the twist if any. */
export function describeTable(s: State): { id: string; name: string; blurb: string } {
  const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
  const id = (s.layout ? `pack-${s.layout.id}` : s.kind) + (s.twist ? `+${s.twist}` : '');
  const name = s.layout ? s.layout.name() : kindName;
  const blurb = s.twist ? TWIST_BLURBS[s.twist](s) : s.layout ? s.layout.blurb() : kindBlurb;
  return { id, name, blurb };
}

/**
 * ★★: the goal with a ball to spare (or a fast clear); ★★★: the goal on the first ball with
 * `STAR_SPEED` seconds' worth of speed bonus on top.
 */
const STAR_SPEED = [45, 45, 50, 55, 60] as const;
export const starsFor = (d: Difficulty): [number, number] => [
  goalFor(d) + BALL_BONUS,
  goalFor(d) + 2 * BALL_BONUS + byLevel(d, STAR_SPEED) * SPEED_PTS,
];

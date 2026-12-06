import { L } from '../../core/i18n';
import { HURRY_S, type KindId, type TwistId } from './rules';

/** What each kind of field is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  scatter: () => [L('Peg field', 'Champ de chevilles'), L('A classic field of pegs.', 'Un champ de chevilles classique.')],
  rings: () => [L('Rings', 'Anneaux'), L('Rings of pegs around bouncy bumpers.', 'Des anneaux de chevilles autour de pare-chocs.')],
  wheels: () => [
    L('Wheels', 'Roues'),
    L('Two wheels of pegs spin: time your shot.', 'Deux roues de chevilles tournent : choisissez le moment.'),
  ],
  mines: () => [
    L('Minefield', 'Champ de mines'),
    L('Bomb pegs everywhere: set off chain blasts.', 'Des bombes partout : déclenchez des explosions en chaîne.'),
  ],
  fortress: () => [
    L('Fortress', 'Forteresse'),
    L('Armoured orange pegs hide down low.', 'Des chevilles orange blindées se cachent en bas.'),
  ],
  drift: () => [L('Drift', 'Dérive'), L('Rows of pegs slide side to side.', 'Les rangées de chevilles glissent de côté.')],
  portals: () => [
    L('Portals', 'Portails'),
    L('A portal by the drain warps the ball up high.', 'Un portail près du fond renvoie la balle en haut.'),
  ],
  restless: () => [
    L('Restless', 'Agitées'),
    L('Orange pegs hop to new spots after each shot.', 'Les chevilles orange changent de place à chaque tir.'),
  ],
  blink: () => [
    L('Blink', 'Clignotantes'),
    L('Pegs fade in and out: shoot when they’re solid.', 'Les chevilles s’effacent : tirez quand elles sont là.'),
  ],
  pack: () => [L('Peg field', 'Champ de chevilles'), ''],
};

/** The hand-made fields (kind `pack`): name and a hint. */
const FIELD_NAMES: Record<string, () => [name: string, blurb: string]> = {
  chevron: () => [L('Chevron', 'Chevron'), L('A V of pegs points down the middle.', 'Un V de chevilles pointe vers le centre.')],
  hourglass: () => [L('Hourglass', 'Sablier'), L('Everything funnels through a narrow neck.', 'Tout passe par un goulot étroit.')],
  towers: () => [
    L('Twin towers', 'Tours jumelles'),
    L('Orange pegs stacked inside four tall walls.', 'Des chevilles orange entre quatre hauts murs.'),
  ],
  smile: () => [L('Smiley', 'Bonhomme sourire'), L('Knock the grin off its face.', 'Effacez-lui son sourire.')],
  crossfire: () => [
    L('Crossfire', 'Tirs croisés'),
    L('Two crossed lines split the field in four.', 'Deux lignes croisées coupent le champ en quatre.'),
  ],
  pockets: () => [
    L('Pockets', 'Pochettes'),
    L('Targets sit in cups and under a floor.', 'Des cibles dans des coupes et sous un plancher.'),
  ],
  vault: () => [L('Vault', 'Coffre-fort'), L('Crack the diamond to reach the armour.', 'Percez le diamant pour atteindre le blindage.')],
  ladder: () => [L('Ladder', 'Échelle'), L('Break the rungs one floor at a time.', 'Brisez les barreaux un étage à la fois.')],
  alley: () => [
    L('Bumper alley', 'Allée à ressorts'),
    L('Bumpers fling the ball across the field.', 'Des pare-chocs relancent la balle partout.'),
  ],
  chandelier: () => [L('Chandelier', 'Lustre'), L('Arcs of pegs hang over a low row.', 'Des arcs de chevilles au-dessus d’une rangée.')],
  checker: () => [L('Checkerboard', 'Damier'), L('A tidy grid with orange squares.', 'Une grille bien rangée de cases orange.')],
  zigzag: () => [L('Zigzag', 'Zigzag'), L('Walls with one gap each: thread the ball.', 'Des murs à une seule brèche : faufilez la balle.')],
  keep: () => [
    L('Castle keep', 'Donjon'),
    L('Breach the wall, then the two inner keeps.', 'Percez le mur, puis les deux donjons intérieurs.'),
  ],
  pinwheel: () => [
    L('Pinwheel', 'Moulinet'),
    L('Four arms split the field: pick a quarter.', 'Quatre bras divisent le champ : choisissez un quart.'),
  ],
};

/** The twist stacked on the kind at Expert and Master, as the gate's blurb. */
function twistBlurb(t: TwistId, wind: number): string {
  switch (t) {
    case 'wind':
      return wind > 0
        ? L('Plus wind: the ball drifts right.', 'Et du vent : la balle dérive vers la droite.')
        : L('Plus wind: the ball drifts left.', 'Et du vent : la balle dérive vers la gauche.');
    case 'heavy':
      return L('Plus heavy balls: they drop faster.', 'Et des balles lourdes : elles tombent plus vite.');
    case 'tight':
      return L('Plus a small, quick bucket.', 'Et un panier petit et rapide.');
    case 'armour':
      return L('Plus extra armour on orange pegs.', 'Et plus de blindage sur les chevilles orange.');
    case 'hurry':
      return L(`Plus a ${HURRY_S} s aim clock: then it fires.`, `Et ${HURRY_S} s pour viser : puis le tir part.`);
  }
}

/** The gate's name and blurb for a dealt level: its kind or field, and the twist if any. */
export function variantOf(s: { kind: KindId; field: string; twist: TwistId | null; wind: number }) {
  const [name, blurb] = s.field ? FIELD_NAMES[s.field]() : KIND_NAMES[s.kind]();
  const id = (s.field ? `pack-${s.field}` : s.kind) + (s.twist ? `+${s.twist}` : '');
  return { id, name, blurb: s.twist ? twistBlurb(s.twist, s.wind) : blurb };
}

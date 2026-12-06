import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, TwistId } from './rules';

/** What each kind of wall is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  wall: () => [L('Classic wall', 'Mur classique'), L('Rows of bricks, top to bottom.', 'Des rangées de briques, de haut en bas.')],
  pyramid: () => [
    L('Pyramid', 'Pyramide'),
    L('A brick pyramid: chip away at its sides.', 'Une pyramide de briques : grugez-en les côtés.'),
  ],
  diamond: () => [
    L('Diamond', 'Diamant'),
    L('Get above the diamond and let it rattle.', 'Passez au-dessus du diamant et laissez rebondir.'),
  ],
  pillars: () => [L('Pillars', 'Piliers'), L('Tall columns with shafts between them.', 'De hautes colonnes séparées par des puits.')],
  slide: () => [L('Sliding rows', 'Rangées mobiles'), L('The rows glide from side to side.', 'Les rangées glissent d’un côté à l’autre.')],
  fortress: () => [
    L('Fortress', 'Forteresse'),
    L('Steel guards the wall: find the gaps.', 'De l’acier protège le mur : trouvez les brèches.'),
  ],
  minefield: () => [
    L('Minefield', 'Champ de mines'),
    L('Bombs everywhere: set off chain blasts.', 'Des bombes partout : déclenchez des réactions en chaîne.'),
  ],
  phantom: () => [
    L('Phantom wall', 'Mur fantôme'),
    L('Half the bricks fade out in turns: the ball passes.', 'La moitié des briques s’effacent à tour de rôle.'),
  ],
  regrow: () => [
    L('Regrowth', 'Repousse'),
    L('Broken bricks grow back next to standing ones.', 'Les briques repoussent à côté de celles qui restent.'),
  ],
  creep: () => [
    L('Creeping wall', 'Mur rampant'),
    L('The wall inches down: don’t let it reach the line.', 'Le mur descend : ne le laissez pas toucher la ligne.'),
  ],
  turrets: () => [
    L('Turrets', 'Tourelles'),
    L('Turrets shoot bolts that freeze your paddle.', 'Des tourelles tirent des éclairs qui gèlent la raquette.'),
  ],
  pack: () => [L('Classic wall', 'Mur classique'), ''],
};

/** The hand-made walls (kind `pack`): name and a hint. */
const LAYOUT_NAMES: Record<string, () => [name: string, blurb: string]> = {
  arch: () => [L('Arch', 'Arche'), L('Slip under the arch and work from inside.', 'Glissez sous l’arche et travaillez de l’intérieur.')],
  smile: () => [L('Smile', 'Sourire'), L('A grinning wall with gifts in its cheeks.', 'Un mur souriant, des cadeaux dans les joues.')],
  crown: () => [L('Crown', 'Couronne'), L('Knock the points off the crown.', 'Faites tomber les pointes de la couronne.')],
  waves: () => [L('Waves', 'Vagues'), L('Two waves with a floor beneath them.', 'Deux vagues au-dessus d’un plancher.')],
  checker: () => [
    L('Checkerboard', 'Damier'),
    L('Gaps everywhere: the ball rattles through.', 'Des trous partout : la balle s’y faufile.'),
  ],
  rocket: () => [L('Rocket', 'Fusée'), L('Hit the bomb in its belly for liftoff.', 'Touchez la bombe dans son ventre pour décoller.')],
  hourglass: () => [L('Hourglass', 'Sablier'), L('Everything pinches around a steel neck.', 'Tout se resserre autour d’un col d’acier.')],
  ladder: () => [
    L('Ladder', 'Échelle'),
    L('Climb the rungs, tough ones top and bottom.', 'Grimpez les barreaux, les durs en haut et en bas.'),
  ],
  bombyard: () => [
    L('Bomb yard', 'Cour à bombes'),
    L('Rows of bombs waiting for a spark.', 'Des rangées de bombes qui attendent l’étincelle.'),
  ],
  towers: () => [
    L('Twin towers', 'Tours jumelles'),
    L('A steel spine splits the wall in two.', 'Une colonne d’acier coupe le mur en deux.'),
  ],
  bunker: () => [L('Bunker', 'Bunker'), L('Thread the steel slits to reach the bunker.', 'Passez par les fentes d’acier jusqu’au bunker.')],
  shelves: () => [L('Shelves', 'Étagères'), L('Steel shelves: one gap per floor.', 'Des étagères d’acier : un trou par étage.')],
  vault: () => [L('Vault', 'Chambre forte'), L('Steel walls, two holes in the floor.', 'Des murs d’acier, deux trous dans le plancher.')],
  keyhole: () => [L('Keyhole', 'Serrure'), L('One way in: straight up the keyhole.', 'Une seule entrée : droit dans la serrure.')],
  sentry: () => [L('Sentry', 'Sentinelles'), L('Two turrets guard the top corners.', 'Deux tourelles gardent les coins du haut.')],
};

/** The twist stacked on the kind at Expert and Master. */
const TWIST_BLURBS: Record<TwistId, () => string> = {
  fast: () => L('Twist: a faster ball.', 'Variante : une balle plus rapide.'),
  short: () => L('Twist: a shorter paddle.', 'Variante : une raquette plus courte.'),
  armoured: () => L('Twist: every brick takes two hits.', 'Variante : chaque brique prend deux coups.'),
  bare: () => L('Twist: no gifts and no bombs to help.', 'Variante : ni cadeaux ni bombes pour aider.'),
  rush: () => L('Twist: quick launches, short streaks.', 'Variante : départs rapides, séries courtes.'),
};

/** The start gate's name and blurb for a dealt wall. */
export function variantFor(kind: KindId, layout: string | null, twist: TwistId | null): Variant {
  const [name, blurb] = layout ? LAYOUT_NAMES[layout]() : KIND_NAMES[kind]();
  return { id: layout ? `pack-${layout}` : kind, name, blurb: twist ? TWIST_BLURBS[twist]() : blurb };
}

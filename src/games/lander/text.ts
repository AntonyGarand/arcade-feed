/** The lander's words: the kinds, twists and sites on the start gate, the combo rewards and the help. */
import { L } from '../../core/i18n';
import type { Help, Variant } from '../../core/types';
import type { KindId, Reward, State, TwistId } from './rules';

/** What each kind of level is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [L('Classic', 'Classique'), L('Rough ground, flat pads: pick one.', 'Sol accidenté, plateformes plates : choisissez.')],
  canyon: () => [L('Canyon', 'Canyon'), L('Each pad sits deep between rock spires.', 'Chaque plateforme est au creux de pics rocheux.')],
  moving: () => [
    L('Moving pad', 'Plateforme mobile'),
    L('The best pad slides along its rail.', 'La meilleure plateforme glisse sur son rail.'),
  ],
  moon: () => [L('Moon', 'Lune'), L('Low gravity, a small tank, no wind.', 'Faible gravité, petit réservoir, pas de vent.')],
  storm: () => [L('Storm', 'Tempête'), L('Strong wind that swings side to side.', 'Un vent fort qui change de bord.')],
  asteroids: () => [
    L('Asteroids', 'Astéroïdes'),
    L('Dodge the rocks drifting across the sky.', 'Évitez les roches qui dérivent dans le ciel.'),
  ],
  rings: () => [
    L('Rings', 'Anneaux'),
    L('Fly through every ring before the pads open.', 'Passez chaque anneau avant que les plateformes ouvrent.'),
  ],
  cave: () => [L('Cave', 'Grotte'), L('Drop down the shaft, then fly under the roof.', 'Descendez le puits, puis volez sous la voûte.')],
  crumble: () => [
    L('Crumbling', 'Effritement'),
    L('Pads crumble with time, the best one first.', 'Les plateformes s’effritent, la meilleure en premier.'),
  ],
  mines: () => [L('Mines', 'Mines'), L('Mines bob up and down across the sky.', 'Des mines montent et descendent dans le ciel.')],
  pack: () => [L('Landing site', 'Site'), ''],
};

/** Short tags for the kinds, and the twist stacked on top at Expert and Master (kept short to share a blurb). */
const KIND_TAGS: Record<KindId, () => string> = {
  classic: () => L('Rough ground', 'Sol accidenté'),
  canyon: () => L('Deep valleys', 'Vallées profondes'),
  moving: () => L('Sliding pad', 'Plateforme mobile'),
  moon: () => L('Low gravity, small tank', 'Faible gravité'),
  storm: () => L('Swinging wind', 'Vent changeant'),
  asteroids: () => L('Drifting rocks', 'Roches dérivantes'),
  rings: () => L('Rings first', 'Anneaux d’abord'),
  cave: () => L('Low roof', 'Voûte basse'),
  crumble: () => L('Pads crumble', 'Plateformes fragiles'),
  mines: () => L('Bobbing mines', 'Mines flottantes'),
  pack: () => '',
};
const TWIST_TAGS: Record<TwistId, () => string> = {
  gusty: () => L('strong gusts', 'fortes rafales'),
  heavy: () => L('heavy gravity', 'gravité lourde'),
  thirsty: () => L('leaky tank', 'réservoir qui fuit'),
  fast: () => L('fast entry', 'entrée rapide'),
  tiny: () => L('narrow pads', 'plateformes étroites'),
  rocky: () => L('stray rocks', 'roches perdues'),
};

/** What the start gate shows: the kind (or hand-made site) and, at the top levels, its twist. */
export function variantOf(s: State): Variant {
  const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
  const id = s.layout ? `pack-${s.layout.id}` : s.kind;
  const name = s.layout ? s.layout.name() : kindName;
  if (!s.twist) return { id, name, blurb: s.layout ? s.layout.blurb() : kindBlurb };
  const tag = s.layout ? L('Hand-made site', 'Site fait main') : KIND_TAGS[s.kind]();
  return { id, name, blurb: `${tag} + ${TWIST_TAGS[s.twist]()}` };
}

export const REWARD_NAMES: Record<Reward, () => string> = {
  refill: () => L('Tank refilled!', 'Le plein!'),
  shield: () => L('Shield!', 'Bouclier!'),
  slow: () => L('Slow motion!', 'Ralenti!'),
};

export const help = (): Help => ({
  goal: L(
    'Land on a pad: slowly, upright, both feet on it. Smaller pads pay more.',
    'Posez-vous sur une plateforme : lentement, bien droit, les deux pieds dessus. Les plus petites rapportent plus.',
  ),
  steps: [
    L(
      'Gravity pulls the ship down; the engine pushes it the way its nose points, and burns fuel.',
      'La gravité tire le vaisseau vers le bas; le moteur le pousse là où pointe son nez et brûle du carburant.',
    ),
    L(
      'Touch down slowly (the speed gauge turns green) and nearly upright. Anything else is a crash.',
      'Touchez le sol lentement (la jauge de vitesse devient verte) et presque droit. Sinon, c’est l’écrasement.',
    ),
    L(
      'Hold the middle of the field to fire the engine, and drag sideways while holding to tilt. Hold the left or right third to tilt without the engine. Let go and the ship straightens up.',
      'Maintenez le doigt au milieu du terrain pour allumer le moteur, et glissez de côté en le tenant pour pencher. Maintenez le tiers gauche ou droit pour pencher sans moteur. Relâchez et le vaisseau se redresse.',
    ),
    L(
      'A crash costs an attempt; the next one starts over with a full tank.',
      'Un écrasement coûte un essai; le suivant repart du début avec le plein.',
    ),
    L(
      'Fly through crystals for points and fuel cans for a quarter tank. Each level has a twist: canyon, moving pad, Moon, storm, rocks, rings, cave, crumbling pads, mines or a hand-made site. Expert and Master stack a second one.',
      'Traversez les cristaux pour des points et les bidons pour un quart de réservoir. Chaque niveau a sa variante : canyon, plateforme mobile, Lune, tempête, roches, anneaux, grotte, plateformes fragiles, mines ou site fait main. Expert et Maître en ajoutent une deuxième.',
    ),
    L(
      'Keyboard: ↑, W or Space for the engine, ← → or A D to tilt, P to pause.',
      'Clavier : ↑, W ou Espace pour le moteur, ← → ou A D pour pencher, P pour la pause.',
    ),
  ],
  tips: [
    L(
      'Short bursts save fuel. Kill your sideways speed high up, then sink straight down.',
      'Des petits coups économisent le carburant. Arrêtez de glisser de côté en hauteur, puis descendez tout droit.',
    ),
    L(
      'Score: (100 + up to 150 for fuel left + up to 50 for softness) × the pad’s multiplier.',
      'Pointage : (100 + jusqu’à 150 pour le carburant restant + jusqu’à 50 pour la douceur) × le multiplicateur.',
    ),
    L(
      'Grab pickups in a quick chain: 3 refills the tank, 5 gives a shield against one hit, 7 slows time down.',
      'Ramassez les bonus en chaîne rapide : 3 font le plein, 5 donnent un bouclier contre un coup, 7 ralentissent le temps.',
    ),
  ],
});

/** Crossing's words: the kinds, twists and layouts on the start gate, the combo rewards and the help. */
import { L } from '../../core/i18n';
import type { Help, Variant } from '../../core/types';
import {
  HOME_POINTS,
  LIFE_BONUS,
  ROW_POINTS,
  STREAK_TIERS,
  TIME_POINTS,
  type KindId,
  type Reward,
  type State,
  type TwistId,
} from './rules';

/** What each kind of level is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [
    L('Classic', 'Classique'),
    L('Cars on the road, logs on the river.', 'Des autos sur la route, des billots sur la rivière.'),
  ],
  rush: () => [L('Rush hour', 'Heure de pointe'), L('Five lanes of packed, faster traffic.', 'Cinq voies de circulation dense et rapide.')],
  railway: () => [
    L('Railway', 'Chemin de fer'),
    L('Trains thunder by: watch the red signals.', 'Des trains passent en trombe : surveillez les feux.'),
  ],
  turtles: () => [
    L('Turtle bay', 'Baie des tortues'),
    L('Ride turtles, but some of them dive.', 'Montez sur les tortues, mais certaines plongent.'),
  ],
  flood: () => [L('Flood', 'Inondation'), L('The river has swallowed half the road.', 'La rivière a englouti la moitié de la route.')],
  night: () => [L('Night', 'Nuit'), L('Dark out: you only see what is near.', 'Il fait noir : vous ne voyez que de près.')],
  lilies: () => [L('Lily pads', 'Nénuphars'), L('Still lily pads that sink on a beat.', 'Des nénuphars immobiles qui coulent en cadence.')],
  snakes: () => [L('Snakes', 'Serpents'), L('A snake patrols the median: no safe rest.', 'Un serpent garde le terre-plein : aucun répit.')],
  surge: () => [
    L('Surge', 'Vagues'),
    L('Traffic and river speed up, then slow down.', 'Circulation et rivière accélèrent, puis ralentissent.'),
  ],
  gators: () => [L('Gators', 'Alligators'), L('Gators lurk in the home slots now and then.', 'Des alligators guettent dans les abris.')],
  pack: () => [L('Crossing', 'Traversée'), ''],
};

/** Short tags for the kinds, and the twist stacked on top at Expert and Master (kept short to share a blurb). */
const KIND_TAGS: Record<KindId, () => string> = {
  classic: () => L('Cars and logs', 'Autos et billots'),
  rush: () => L('Packed roads', 'Routes bondées'),
  railway: () => L('Trains', 'Trains'),
  turtles: () => L('Diving turtles', 'Tortues plongeuses'),
  flood: () => L('Flooded road', 'Route inondée'),
  night: () => L('In the dark', 'Dans le noir'),
  lilies: () => L('Lily pads', 'Nénuphars'),
  snakes: () => L('Median snake', 'Serpent'),
  surge: () => L('Surging lanes', 'Voies en vagues'),
  gators: () => L('Gators in slots', 'Alligators'),
  pack: () => L('Hand-made', 'Fait main'),
};
const TWIST_TAGS: Record<TwistId, () => string> = {
  swift: () => L('everything faster', 'tout plus vite'),
  shortLogs: () => L('short logs', 'billots courts'),
  crowded: () => L('crowded roads', 'routes chargées'),
  hurry: () => L('less time', 'moins de temps'),
  crocs: () => L('more crocodiles', 'plus de crocodiles'),
  snake: () => L('a median snake', 'un serpent'),
};

/** What the start gate shows: the kind (or hand-made layout) and, at the top levels, its twist. */
export function variantOf(s: State): Variant {
  const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
  const id = s.layout ? `pack-${s.layout.id}` : s.kind;
  const name = s.layout ? s.layout.name() : kindName;
  if (!s.twist) return { id, name, blurb: s.layout ? s.layout.blurb() : kindBlurb };
  return { id, name, blurb: `${KIND_TAGS[s.kind]()} + ${TWIST_TAGS[s.twist]()}` };
}

export const REWARD_NAMES: Record<Reward, () => string> = {
  freeze: () => L('Traffic frozen!', 'Circulation gelée!'),
  shield: () => L('Shield!', 'Bouclier!'),
  bigFreeze: () => L('Big freeze!', 'Grand gel!'),
};

export const help = (): Help => ({
  goal: L(
    'Hop your critter into the home slots across the far bank before the time runs out.',
    'Menez votre bestiole jusqu’aux abris de l’autre rive avant la fin du temps.',
  ),
  steps: [
    L(
      'Cross the road between the cars: getting hit costs a heart.',
      'Traversez la route entre les voitures : vous faire frapper coûte un cœur.',
    ),
    L(
      'On the river, ride the logs: they carry you along. The water, or drifting off the edge, costs a heart.',
      'Sur la rivière, montez sur les billots : ils vous emportent. L’eau, ou sortir par le bord, coûte un cœur.',
    ),
    L(
      'Each home slot takes one critter; the hedge between them blocks the way.',
      'Chaque abri accueille une bestiole; la haie entre les abris bloque le passage.',
    ),
    L(
      'Levels vary: trains (a red signal blinks first), diving turtles, sinking lily pads, crocodile jaws, snakes, surges, gators in the slots, floods, night. Expert and Master stack a second twist.',
      'Les niveaux varient : trains (un feu rouge clignote avant), tortues qui plongent, nénuphars qui coulent, crocodiles, serpents, vagues, alligators dans les abris, inondations, nuit. Expert et Maître en ajoutent un deuxième.',
    ),
    L(
      'Swipe to hop one square. Tap above your critter to hop forward, beside it to hop sideways.',
      'Balayez pour sauter d’une case. Touchez au-dessus de la bestiole pour avancer, à côté pour aller de côté.',
    ),
    L(
      'Keyboard: arrows or WASD to hop, Space to hop forward, P to pause.',
      'Clavier : flèches ou WASD pour sauter, Espace pour avancer, P pour la pause.',
    ),
  ],
  tips: [
    L(
      `New rows are worth ${ROW_POINTS}, a home ${HOME_POINTS}; each second left adds ${TIME_POINTS} and each heart ${LIFE_BONUS}.`,
      `Chaque nouvelle rangée vaut ${ROW_POINTS}, un abri ${HOME_POINTS}; chaque seconde restante ajoute ${TIME_POINTS} et chaque cœur ${LIFE_BONUS}.`,
    ),
    L(
      'Grass strips are safe: wait there for a gap or the right log.',
      'Les bandes de gazon sont sûres : attendez-y une ouverture ou le bon billot.',
    ),
    L(
      `Hop forward quickly without stopping: ${STREAK_TIERS[0]} in a row freezes traffic, ${STREAK_TIERS[1]} gives a shield against one hit, ${STREAK_TIERS[2]} a longer freeze.`,
      `Avancez vite sans vous arrêter : ${STREAK_TIERS[0]} sauts de suite gèlent la circulation, ${STREAK_TIERS[1]} donnent un bouclier contre un coup, ${STREAK_TIERS[2]} un gel plus long.`,
    ),
  ],
});

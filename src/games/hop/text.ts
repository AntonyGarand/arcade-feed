/** Hop's words: the kinds, twists and towers on the start gate, the combo rewards and the help. */
import { L } from '../../core/i18n';
import type { Help, Variant } from '../../core/types';
import {
  CHAIN_TIERS,
  COIN_POINTS,
  GEM_POINTS,
  HEIGHT_UNIT,
  LIFE_BONUS,
  STOMP_POINTS,
  TIME_POINTS,
  type KindId,
  type Reward,
  type State,
  type TwistId,
} from './rules';

/** What each kind of climb is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [L('Classic', 'Classique'), L('A steady climb up to the flag.', 'Une montée régulière jusqu’au drapeau.')],
  springs: () => [L('Spring park', 'Parc à ressorts'), L('Springs everywhere: fly high!', 'Des ressorts partout : envolez-vous!')],
  crumbly: () => [L('Crumbling', 'Effritement'), L('Many ledges break after one bounce.', 'Bien des corniches cèdent après un rebond.')],
  clouds: () => [
    L('Cloud hop', 'Saut de nuages'),
    L('Clouds come and go: time your bounce.', 'Les nuages vont et viennent : visez le bon moment.'),
  ],
  windy: () => [L('Windy', 'Venteux'), L('A gusty wind pushes you sideways.', 'Des rafales vous poussent de côté.')],
  swarm: () => [L('Swarm', 'Essaim'), L('More critters, and bats flying across.', 'Plus de bestioles, et des chauves-souris.')],
  conveyor: () => [
    L('Conveyors', 'Convoyeurs'),
    L('Belts shove you sideways as you bounce.', 'Des tapis vous poussent de côté au rebond.'),
  ],
  rising: () => [
    L('Rising lava', 'Lave montante'),
    L('The lava climbs too: keep ahead of it.', 'La lave monte aussi : gardez de l’avance.'),
  ],
  meteors: () => [L('Meteors', 'Météores'), L('Meteors rain down: watch the top.', 'Des météores tombent : surveillez le haut.')],
  pack: () => [L('Tower', 'Tour'), ''],
};

/** Short tags for the kinds, and the twist stacked on top at Expert and Master (kept short to share a blurb). */
const KIND_TAGS: Record<KindId, () => string> = {
  classic: () => L('Steady climb', 'Montée régulière'),
  springs: () => L('Springs', 'Ressorts'),
  crumbly: () => L('Cracked ledges', 'Corniches fissurées'),
  clouds: () => L('Clouds', 'Nuages'),
  windy: () => L('Wind', 'Vent'),
  swarm: () => L('Bats', 'Chauves-souris'),
  conveyor: () => L('Conveyors', 'Convoyeurs'),
  rising: () => L('Rising lava', 'Lave montante'),
  meteors: () => L('Meteors', 'Météores'),
  pack: () => L('Hand-made tower', 'Tour faite main'),
};
const TWIST_TAGS: Record<TwistId, () => string> = {
  narrow: () => L('narrow ledges', 'corniches étroites'),
  gusty: () => L('gusts', 'rafales'),
  brittle: () => L('more cracks', 'plus de fissures'),
  sluggish: () => L('sluggish steering', 'direction molle'),
  bats: () => L('bats', 'chauves-souris'),
  lava: () => L('slow lava', 'lave lente'),
};

/** What the start gate shows: the kind (or hand-made tower) and, at the top levels, its twist. */
export function variantOf(s: State): Variant {
  const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
  const id = s.layout ? `pack-${s.layout.id}` : s.kind;
  const name = s.layout ? s.layout.name() : kindName;
  if (!s.twist) return { id, name, blurb: s.layout ? s.layout.blurb() : kindBlurb };
  return { id, name, blurb: `${KIND_TAGS[s.kind]()} + ${TWIST_TAGS[s.twist]()}` };
}

export const REWARD_NAMES: Record<Reward, () => string> = {
  super: () => L('Super jumps!', 'Super sauts!'),
  shield: () => L('Shield!', 'Bouclier!'),
  rocket: () => L('Rocket!', 'Fusée!'),
};

export const help = (): Help => ({
  goal: L(
    'Climb to the finish flag at the top before you run out of hearts.',
    'Grimpez jusqu’au drapeau d’arrivée, tout en haut, avant de manquer de cœurs.',
  ),
  steps: [
    L(
      'Your hopper bounces by itself each time it lands on a platform. Steer it left and right to land on the next one up.',
      'Votre sauteur rebondit tout seul chaque fois qu’il touche une plateforme. Dirigez-le à gauche et à droite pour atteindre la suivante.',
    ),
    L(
      'The field wraps: leave by one side to come back by the other. Falling off the bottom costs a heart.',
      'Le terrain fait le tour : sortez d’un côté pour revenir de l’autre. Tomber par le bas coûte un cœur.',
    ),
    L(
      'Some platforms slide, cracked ones break after one bounce, and springs send you very high.',
      'Certaines plateformes glissent, les fissurées cèdent après un rebond et les ressorts vous propulsent très haut.',
    ),
    L(
      'Spiky critters, bats and meteors cost a heart if they hit you; stomp critters and bats from above. Clouds come and go, cracked ledges grow back, belts shove you sideways, and rising lava chases you up. Expert and Master stack a second twist.',
      'Les bestioles à piquants, les chauves-souris et les météores coûtent un cœur s’ils vous touchent; écrasez bestioles et chauves-souris par le dessus. Les nuages vont et viennent, les corniches fissurées repoussent, les tapis vous poussent de côté et la lave monte derrière vous. Expert et Maître ajoutent une deuxième variante.',
    ),
    L(
      `Climb to a higher platform (or stomp) on every bounce to build a chain: ${CHAIN_TIERS[0]} gives super jumps, ${CHAIN_TIERS[1]} a shield, ${CHAIN_TIERS[2]} a rocket.`,
      `Montez d’une plateforme (ou écrasez une bestiole) à chaque rebond pour enchaîner : ${CHAIN_TIERS[0]} donnent des super sauts, ${CHAIN_TIERS[1]} un bouclier, ${CHAIN_TIERS[2]} une fusée.`,
    ),
    L(
      'Hold the left or right half of the field to steer. Keyboard: ← → or A D, P to pause.',
      'Maintenez la moitié gauche ou droite du terrain pour vous diriger. Clavier : ← → ou A D, P pour la pause.',
    ),
  ],
  tips: [
    L(
      'Steer as soon as you take off: you have the whole bounce to line up with the next platform.',
      'Dirigez-vous dès le décollage : vous avez tout le rebond pour vous aligner sur la plateforme suivante.',
    ),
    L(
      `A point per ${HEIGHT_UNIT} of height, ${COIN_POINTS} per coin, ${GEM_POINTS} per gem, ${STOMP_POINTS} per stomp; at the flag, ${LIFE_BONUS} per heart and ${TIME_POINTS} per second saved.`,
      `Un point par ${HEIGHT_UNIT} de hauteur, ${COIN_POINTS} par pièce, ${GEM_POINTS} par gemme, ${STOMP_POINTS} par bestiole écrasée; au drapeau, ${LIFE_BONUS} par cœur et ${TIME_POINTS} par seconde gagnée.`,
    ),
  ],
});

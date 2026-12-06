import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import { GIANT_HP, type KindId, type Power, type State, type TwistId } from './rules';

/** What each kind of level is called on the start gate: name, blurb, and a short blurb to pair with a twist. */
const KIND_NAMES: Record<Exclude<KindId, 'pack'>, () => [name: string, blurb: string, short: string]> = {
  toss: () => [
    L('Classic toss', 'Lancer classique'),
    L('Fruit tossed up from below.', 'Des fruits lancés d’en bas.'),
    L('Fruit tossed from below', 'Des fruits lancés d’en bas'),
  ],
  rain: () => [
    L('Fruit rain', 'Pluie de fruits'),
    L('Fruit falls from the sky: slice it on the way down.', 'Les fruits tombent du ciel : tranchez-les au vol.'),
    L('Fruit falls from the sky', 'Les fruits tombent du ciel'),
  ],
  festival: () => [
    L('Festival', 'Festival'),
    L('Extra gold and frost fruit, fewer bombs.', 'Plus de fruits dorés et givrés, moins de bombes.'),
    L('Extra gold and frost', 'Plus d’or et de givre'),
  ],
  volley: () => [
    L('Volleys', 'Salves'),
    L('Big bunches thrown at once: one stroke, many fruit.', 'De grosses grappes d’un coup : un trait, plusieurs fruits.'),
    L('Big bunches at once', 'De grosses grappes'),
  ],
  bombs: () => [
    L('Bomb squad', 'Escouade de bombes'),
    L('Bombs in nearly every wave: watch your blade.', 'Des bombes à presque chaque vague : attention à la lame.'),
    L('Bombs in every wave', 'Des bombes à chaque vague'),
  ],
  sides: () => [
    L('Crossfire', 'Tirs croisés'),
    L('Fruit flies in from the sides of the field.', 'Les fruits arrivent par les côtés du terrain.'),
    L('Fruit from the sides', 'Des fruits par les côtés'),
  ],
  splitter: () => [
    L('Splitters', 'Fruits à pépins'),
    L('Seamed fruit burst into two seeds: slice those too.', 'Les fruits rayés lâchent deux pépins : tranchez-les aussi.'),
    L('Fruit burst into seeds', 'Des fruits à pépins'),
  ],
  windy: () => [
    L('Windy orchard', 'Verger venteux'),
    L('A gusting wind blows the fruit sideways.', 'Un vent en rafales pousse les fruits de côté.'),
    L('Gusts push the fruit', 'Le vent pousse les fruits'),
  ],
  giant: () => [
    L('Giant melons', 'Melons géants'),
    L(`Huge melons take ${GIANT_HP} cuts each: keep slashing.`, `Des melons géants à ${GIANT_HP} coupes : tranchez sans arrêt.`),
    L('Melons take many cuts', 'Melons à plusieurs coupes'),
  ],
  poison: () => [
    L('Poison fruit', 'Fruits empoisonnés'),
    L('Some fruit are spotted with poison: never cut those.', 'Certains fruits tachetés sont empoisonnés : évitez-les.'),
    L('Spotted fruit are poison', 'Fruits tachetés interdits'),
  ],
};

/** The second modifier at Expert and Master, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  fast: () => L('faster arcs', 'arcs plus rapides'),
  small: () => L('smaller fruit', 'fruits plus petits'),
  blink: () => L('fruit flickers', 'les fruits clignotent'),
  bombs: () => L('more bombs', 'plus de bombes'),
  rind: () => L('three-cut rinds', 'écorces à trois coupes'),
  quick: () => L('quicker waves', 'vagues plus serrées'),
};

/** The start gate's name and blurb for a dealt run. */
export function variantOf(s: Pick<State, 'kind' | 'pattern' | 'twist'>): Variant {
  const [name, blurb, short] = s.pattern
    ? [
        s.pattern.name(),
        L('A hand-made toss pattern: learn its rhythm.', 'Une série de lancers dessinée : apprenez son rythme.'),
        L('A hand-made pattern', 'Une série dessinée'),
      ]
    : KIND_NAMES[s.kind === 'pack' ? 'toss' : s.kind]();
  const id = s.pattern ? `pack:${s.pattern.id}` : s.kind;
  if (!s.twist) return { id, name, blurb };
  return { id: `${id}+${s.twist}`, name, blurb: `${short} + ${TWIST_NAMES[s.twist]()}` };
}

/** What each streak milestone unlocks, shown under its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  slow: () => L('Slow motion!', 'Ralenti!'),
  frenzy: () => L('Fruit frenzy!', 'Frénésie de fruits!'),
  shield: () => L('Bomb shield!', 'Bouclier anti-bombe!'),
  double: () => L('Points ×2!', 'Points ×2!'),
};

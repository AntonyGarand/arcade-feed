/**
 * Start-gate names for the kinds of range and the twists, as `[English, Québec French]` pairs (the game
 * passes them through `L()`). Kept as pairs so the tests can check both languages fit.
 */
import type { Text } from './pack';
import { layoutOf, type KindId, type State, type TwistId } from './rules';

/** Name (≤ 18), blurb (≤ 60), and a few words (≤ 28) to pair with a twist. */
const KIND_TEXT: Record<Exclude<KindId, 'pack'>, { name: Text; blurb: Text; short: Text }> = {
  range: {
    name: ['Classic range', 'Champ de tir'],
    blurb: ['Targets in turn, a new wind every arrow.', 'Des cibles à tour de rôle, un vent neuf à chaque flèche.'],
    short: ['Classic range', 'Champ classique'],
  },
  balloons: {
    name: ['Balloon fair', 'Fête des ballons'],
    blurb: ['Pop the rising balloons on the way for bonus points.', 'Crevez les ballons au passage pour des points en prime.'],
    short: ['Balloons to pop', 'Ballons à crever'],
  },
  wall: {
    name: ['Palisade', 'Palissade'],
    blurb: ['A wooden wall stands in the way: lob over it.', 'Un mur de bois bloque le tir : passez par-dessus.'],
    short: ['Lob the palisade', 'Palissade à franchir'],
  },
  gusty: {
    name: ['Gusty day', 'Jour de rafales'],
    blurb: ['The wind swells and drops: time your shot.', 'Le vent forcit et faiblit : choisissez votre moment.'],
    short: ['Gusty day', 'Jour de rafales'],
  },
  carnival: {
    name: ['Carnival', 'Carnaval'],
    blurb: ['Every target bobs up and down.', 'Toutes les cibles montent et descendent.'],
    short: ['Carnival targets', 'Cibles de carnaval'],
  },
  sliding: {
    name: ['Rail targets', 'Cibles sur rail'],
    blurb: ['Targets slide left and right: lead them.', 'Les cibles glissent de côté : visez devant elles.'],
    short: ['Sliding targets', 'Cibles qui glissent'],
  },
  canopy: {
    name: ['Low canopy', 'Feuillage bas'],
    blurb: ['Branches hang over the range: shoot flat under them.', 'Des branches couvrent le champ : tirez à plat dessous.'],
    short: ['Low canopy', 'Feuillage bas'],
  },
  quickdraw: {
    name: ['Quick draw', 'Tir rapide'],
    blurb: ['A few seconds per arrow: shoot before time runs out.', 'Quelques secondes par flèche : tirez avant la fin.'],
    short: ['Quick draw', 'Tir rapide'],
  },
  pendulum: {
    name: ['Pendulums', 'Pendules'],
    blurb: ['Targets swing on ropes: catch them mid-swing.', 'Les cibles se balancent au bout d’une corde.'],
    short: ['Swinging targets', 'Cibles qui balancent'],
  },
};

/** Twist name (≤ 18) and a few words (≤ 28) for the blurb. */
const TWIST_TEXT: Record<TwistId, { name: Text; short: Text }> = {
  gusts: { name: ['Gusts', 'Rafales'], short: ['gusting wind', 'vent en rafales'] },
  clock: { name: ['Shot clock', 'Chrono'], short: ['a shot clock', 'tir chronométré'] },
  small: { name: ['Small faces', 'Petites cibles'], short: ['smaller faces', 'cibles plus petites'] },
  bobbing: { name: ['Bobbing', 'Cibles mobiles'], short: ['bobbing targets', 'cibles qui bougent'] },
  heavy: { name: ['Heavy arrows', 'Flèches lourdes'], short: ['heavy arrows', 'flèches lourdes'] },
};

/** The variant shown on the start gate: the kind's (or hand-made range's) name, and with a twist, both. */
export function variantText(s: State): { name: Text; blurb: Text } {
  const k = layoutOf(s) ?? KIND_TEXT[s.kind as Exclude<KindId, 'pack'>];
  if (!s.twist) return { name: k.name, blurb: k.blurb };
  const t = TWIST_TEXT[s.twist].short;
  return { name: k.name, blurb: [`${k.short[0]} + ${t[0]}`, `${k.short[1]} + ${t[1]}`] };
}

/** Stable variant id for telemetry: the kind (or `pack:<range>`), plus `+<twist>`. */
export const variantId = (s: State) => (s.layout ? `pack:${s.layout}` : s.kind) + (s.twist ? `+${s.twist}` : '');

/** The twist's name, for the in-game tag. */
export const twistName = (t: TwistId): Text => TWIST_TEXT[t].name;

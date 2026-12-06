import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import { PACK } from './pack';
import type { KindId, Power, State, TwistId } from './rules';

/** What each kind of field is called on the start gate: name, blurb, and a short tag used with a twist. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string, tag: string]> = {
  open: () => [
    L('Open field', 'Champ libre'),
    L('A wide field and its usual hunters.', 'Un grand terrain et ses chasseurs habituels.'),
    L('Open field', 'Champ libre'),
  ],
  handmade: () => [
    L('Hand-made field', 'Terrain fait main'),
    L('A hand-made field with its own hunters.', 'Un terrain fait main, avec ses propres chasseurs.'),
    L('Hand-made field', 'Terrain fait main'),
  ],
  rocks: () => [
    L('Rocky field', 'Champ rocheux'),
    L('Rocks in the field: close your lines on them.', 'Des rochers dans le terrain : fermez vos lignes dessus.'),
    L('Rocky field', 'Champ rocheux'),
  ],
  swarm: () => [
    L('Swarm', 'Essaim'),
    L('Lots of slow sparks: trap them in pockets.', 'Plein d’étincelles lentes : enfermez-les en poches.'),
    L('Swarm', 'Essaim'),
  ],
  minefield: () => [
    L('Minefield', 'Champ de mines'),
    L('Mines in the open: draw around them.', 'Des mines dans le terrain : tracez autour.'),
    L('Minefield', 'Champ de mines'),
  ],
  hunt: () => [
    L('The hunt', 'La traque'),
    L('A seeker spark chases your line.', 'Une étincelle chercheuse traque votre ligne.'),
    L('Seeker spark', 'Chercheuse'),
  ],
  fuse: () => [
    L('Short fuse', 'Mèche courte'),
    L('A fuse burns along open lines: close them fast.', 'Une mèche brûle vos lignes ouvertes : fermez vite.'),
    L('Burning fuse', 'Mèche'),
  ],
  blitz: () => [
    L('Blitz', 'Éclair'),
    L('Reach the goal before the clock runs out.', 'Atteignez l’objectif avant la fin du chrono.'),
    L('Against the clock', 'Contre la montre'),
  ],
  comet: () => [
    L('Comets', 'Comètes'),
    L('Fewer sparks, but very fast ones.', 'Moins d’étincelles, mais très rapides.'),
    L('Comets', 'Comètes'),
  ],
  nest: () => [
    L('Nest', 'Nid'),
    L('Eggs hatch new sparks: fence them in first.', 'Des œufs font éclore des étincelles : enfermez-les vite.'),
    L('Spark eggs', 'Œufs'),
  ],
};

/** The twist stacked on top at Expert and Master, as a short line for the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  fuse: () => L('a burning fuse', 'une mèche qui brûle'),
  blitz: () => L('a clock', 'un chrono'),
  mines: () => L('more mines', 'plus de mines'),
  seeker: () => L('a seeker spark', 'une chercheuse'),
  egg: () => L('a spark egg', 'un œuf d’étincelles'),
  crawler: () => L('one more crawler', 'un rôdeur de plus'),
};

/** The start gate's name and blurb for a dealt field: the kind (or the hand-made field's name), plus its twist. */
export function variantOf(s: State): Variant {
  const [name, blurb, tag] = KIND_NAMES[s.kind]();
  const hand = PACK.find((f) => f.id === s.field);
  const id = s.field ? `${s.kind}:${s.field}` : s.kind;
  const title = hand ? hand.name() : name;
  if (!s.twist) return { id, name: title, blurb };
  return { id: `${id}+${s.twist}`, name: title, blurb: `${tag} + ${TWIST_NAMES[s.twist]()}` };
}

export const POWER_NAMES: Record<Power, () => string> = {
  freeze: () => L('Sparks frozen!', 'Étincelles gelées!'),
  shield: () => L('Shield!', 'Bouclier!'),
  double: () => L('Points ×2!', 'Points ×2!'),
  storm: () => L('Freeze + shield!', 'Gel + bouclier!'),
};

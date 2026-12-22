import { L } from '../../core/i18n';
import type { Variant } from '../../core/types';
import type { KindId, TwistId } from './maze';
import { PACK } from './pack';
import type { Power, State } from './rules';

/** What each kind of maze is called on the start gate: name, blurb, and a short tag used with a twist. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string, tag: string]> = {
  classic: () => [
    L('Hedge maze', 'Labyrinthe'),
    L('The classic maze, with one side passage.', 'Le labyrinthe classique, avec un passage sur le côté.'),
    L('Classic maze', 'Labyrinthe classique'),
  ],
  garden: () => [
    L('Garden maze', 'Jardin'),
    L('A hand-made garden maze.', 'Un labyrinthe de jardin fait à la main.'),
    L('Hand-made garden', 'Jardin fait main'),
  ],
  meadow: () => [
    L('Open meadow', 'Pré ouvert'),
    L('Loops everywhere: room to run, and to be cornered.', 'Des boucles partout : de quoi fuir, et être cerné.'),
    L('Open meadow', 'Pré ouvert'),
  ],
  tunnels: () => [
    L('Tunnels', 'Tunnels'),
    L('Three side passages wrap around the maze.', 'Trois passages sur les côtés font le tour.'),
    L('Three side passages', 'Trois passages'),
  ],
  night: () => [
    L('Night maze', 'Labyrinthe de nuit'),
    L('You only see near the mouse; berries light it up.', 'Vous ne voyez qu’autour de la souris; les baies éclairent.'),
    L('Dark maze', 'Labyrinthe sombre'),
  ],
  hawks: () => [
    L('Hawk hunt', 'Chasse aux faucons'),
    L('Hawks swoop fast down a straight corridor.', 'Les faucons foncent dans les couloirs droits.'),
    L('Swooping hawks', 'Faucons plongeurs'),
  ],
  gates: () => [
    L('Swinging gates', 'Barrières'),
    L('Hedge gates swing shut and open every few seconds.', 'Des barrières se ferment et s’ouvrent aux quelques secondes.'),
    L('Swinging gates', 'Barrières mobiles'),
  ],
  hungry: () => [
    L('Hungry owls', 'Hiboux affamés'),
    L('The fewer seeds left, the faster the owls fly.', 'Moins il reste de graines, plus les hiboux volent vite.'),
    L('Hungry owls', 'Hiboux affamés'),
  ],
  ghosts: () => [
    L('Ghost owls', 'Hiboux fantômes'),
    L('A slow ghost owl drifts right through the hedges.', 'Un hibou fantôme lent traverse les haies.'),
    L('Ghost owl', 'Hibou fantôme'),
  ],
  pincer: () => [
    L('Pincer', 'Tenaille'),
    L('Cutter owls circle round to block your way out.', 'Des hiboux coupeurs vous bloquent la sortie.'),
    L('Cutter owls', 'Hiboux coupeurs'),
  ],
  bog: () => [
    L('Bog', 'Marécage'),
    L('Muddy puddles slow you down; owls fly over them.', 'La boue vous ralentit; les hiboux volent par-dessus.'),
    L('Muddy bog', 'Marécage'),
  ],
};

/** The twist stacked on top at Expert and Master, as a short line for the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  night: () => L('in the dark', 'dans le noir'),
  hungry: () => L('owls speed up late', 'hiboux de plus en plus rapides'),
  pincer: () => L('a cutter owl', 'un hibou coupeur'),
  lean: () => L('only two berries', 'deux baies seulement'),
  bog: () => L('muddy puddles', 'flaques de boue'),
  rush: () => L('owls rush out', 'hiboux pressés'),
};

/** The start gate's name and blurb for a dealt maze: the kind (or the garden's own name), plus its twist. */
export function variantOf(s: State): Variant {
  const [name, blurb, tag] = KIND_NAMES[s.kind]();
  const garden = PACK.find((m) => m.id === s.maze);
  const title = garden ? garden.name() : name;
  const id = s.maze ? `${s.kind}:${s.maze}` : s.kind;
  if (!s.twist) return { id, name: title, blurb };
  return { id: `${id}+${s.twist}`, name: title, blurb: `${tag} + ${TWIST_NAMES[s.twist]()}` };
}

/** What each streak milestone unlocked, for its banner. */
export const POWER_NAMES: Record<Power, () => string> = {
  dash: () => L('Dash!', 'Sprint!'),
  magnet: () => L('Seed magnet!', 'Aimant à graines!'),
  scare: () => L('Owls scared!', 'Hiboux effrayés!'),
  frenzy: () => L('Dash, magnet and scare!', 'Sprint, aimant et frousse!'),
};

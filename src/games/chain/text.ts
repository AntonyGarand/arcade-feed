/** Marble Chain's words: the kinds, twists and tracks on the start gate, the streak rewards and the help. */
import { L } from '../../core/i18n';
import type { Help, Variant } from '../../core/types';
import { POP_POINTS, SAFE_BONUS, STREAK_TIERS, type KindId, type Power, type State, type TwistId } from './rules';

/** What each kind of level is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [
    L('Classic chain', 'Chaîne classique'),
    L('One long chain on its way to the hole.', 'Une longue chaîne en route vers le trou.'),
  ],
  powder: () => [
    L('Powder keg', 'Baril de poudre'),
    L('Bombs in the chain blow up their neighbours.', 'Des bombes dans la chaîne font sauter leurs voisines.'),
  ],
  gold: () => [
    L('Gold rush', 'Ruée vers l’or'),
    L('Shoot through gold coins to slow the chain.', 'Tirez à travers les pièces d’or pour ralentir la chaîne.'),
  ],
  stones: () => [
    L('Stones', 'Pierres'),
    L('Stones never match: pop a run next to them.', 'Les pierres ne s’agencent pas : éclatez une série à côté.'),
  ],
  surge: () => [L('Surge', 'Déferlante'), L('The chain rushes in waves, then eases off.', 'La chaîne fonce par vagues, puis ralentit.')],
  tunnel: () => [
    L('Tunnels', 'Tunnels'),
    L('Tunnels hide the chain: shots fly over them.', 'Des tunnels cachent la chaîne : les tirs passent par-dessus.'),
  ],
  frozen: () => [
    L('Frozen', 'Gel'),
    L('Frozen marbles: crack the ice before they match.', 'Billes gelées : brisez la glace pour les agencer.'),
  ],
  outward: () => [
    L('Outward', 'Vers l’extérieur'),
    L('It starts by the shooter and spirals out.', 'Ça part du tireur et s’enroule vers le bord.'),
  ],
  chameleon: () => [
    L('Chameleons', 'Caméléons'),
    L('Some marbles change colour every few seconds.', 'Certaines billes changent de couleur sans arrêt.'),
  ],
  pack: () => [L('Track', 'Parcours'), ''],
};

/** Short tags for the kinds, and the twist stacked on top at Expert and Master (kept short to share a blurb). */
const KIND_TAGS: Record<KindId, () => string> = {
  classic: () => L('Long chain', 'Longue chaîne'),
  powder: () => L('Bombs', 'Bombes'),
  gold: () => L('Gold coins', 'Pièces d’or'),
  stones: () => L('Stones', 'Pierres'),
  surge: () => L('Surging chain', 'Chaîne en vagues'),
  tunnel: () => L('Tunnels', 'Tunnels'),
  frozen: () => L('Frozen marbles', 'Billes gelées'),
  outward: () => L('Outward spiral', 'Spirale inversée'),
  chameleon: () => L('Chameleons', 'Caméléons'),
  pack: () => L('Hand-made track', 'Parcours fait main'),
};
const TWIST_TAGS: Record<TwistId, () => string> = {
  quick: () => L('a quicker push', 'poussée plus vive'),
  long: () => L('a longer chain', 'chaîne plus longue'),
  stony: () => L('stones', 'pierres'),
  tunnel: () => L('a tunnel', 'un tunnel'),
  surging: () => L('surges', 'vagues'),
  icy: () => L('frozen marbles', 'billes gelées'),
};

/** What the start gate shows: the kind (or hand-made track) and, at the top levels, its twist. */
export function variantOf(s: State): Variant {
  const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
  const id = s.layout ? `pack-${s.layout.id}` : s.kind;
  const name = s.layout ? s.layout.name() : kindName;
  if (!s.twist) return { id, name, blurb: s.layout ? s.layout.blurb() : kindBlurb };
  return { id, name, blurb: `${KIND_TAGS[s.kind]()} + ${TWIST_TAGS[s.twist]()}` };
}

export const POWER_NAMES: Record<Power, () => string> = {
  slow: () => L('Slow-mo!', 'Ralenti!'),
  bomb: () => L('Bomb marble!', 'Bille bombe!'),
  back: () => L('Push back!', 'Recul!'),
  wild: () => L('Wild marble!', 'Bille joker!'),
};

export const help = (): Help => ({
  goal: L(
    'Pop every marble of the chain before its head rolls into the hole.',
    'Éclatez toutes les billes de la chaîne avant que la première tombe dans le trou.',
  ),
  steps: [
    L(
      'A chain of marbles rolls along the spiral towards the hole in the middle.',
      'Une chaîne de billes roule le long de la spirale vers le trou au centre.',
    ),
    L(
      'Your marble joins the chain where it hits. Three or more touching of the same colour and shape pop.',
      'Votre bille s’insère dans la chaîne là où elle frappe. Trois billes voisines ou plus de même couleur et de même forme éclatent.',
    ),
    L(
      'The front part slides back to close the gap; if the ends match, they pop too, for a combo.',
      'La partie avant recule pour refermer le trou; si les bouts sont pareils, ils éclatent aussi, en combo.',
    ),
    L(
      'Bombs blow up their neighbours when they pop. Grey stones never match: pop a run next to one to crumble it. Frozen marbles match once a shot or a pop beside them cracks the ice. Tunnels hide the chain, chameleons change colour. Shoot through gold coins to slow the chain. Expert and Master stack a second twist.',
      'Les bombes font sauter leurs voisines en éclatant. Les pierres grises ne s’agencent jamais : éclatez une série à côté pour les briser. Les billes gelées s’agencent une fois la glace brisée par un tir ou un éclatement voisin. Les tunnels cachent la chaîne, les caméléons changent de couleur. Tirez à travers les pièces d’or pour ralentir la chaîne. Expert et Maître ajoutent une deuxième variante.',
    ),
    L(
      'Point to aim, tap or release to shoot. Tap the shooter to swap with the next marble.',
      'Pointez pour viser, touchez ou relâchez pour tirer. Touchez le canon pour prendre la bille suivante.',
    ),
    L(
      'Keyboard: ← → or A D to aim, Space to shoot, X to swap, P to pause.',
      'Clavier : ← → ou A D pour viser, Espace pour tirer, X pour échanger, P pour la pause.',
    ),
  ],
  tips: [
    L(
      `Each marble is worth ${POP_POINTS}, times the combo: set up gaps whose ends match.`,
      `Chaque bille vaut ${POP_POINTS}, multiplié par le combo : préparez des trous aux bouts pareils.`,
    ),
    L(
      `Pop with shot after shot for a streak: at ${STREAK_TIERS.slice(0, 4).join(', ')} pops you earn slow-mo, a bomb marble, a push-back, then a wild marble.`,
      `Éclatez coup sur coup pour une série : à ${STREAK_TIERS.slice(0, 4).join(', ')} éclatements, vous gagnez un ralenti, une bille bombe, un recul, puis une bille joker.`,
    ),
    L(
      `Pop near the head first: it pulls the whole front back. Staying far from the hole earns up to ${SAFE_BONUS}.`,
      `Éclatez d’abord près de la tête : tout l’avant recule. Rester loin du trou rapporte jusqu’à ${SAFE_BONUS}.`,
    ),
  ],
});

/** The level kinds' names, streak rewards' names, and drawing for the special pieces. */
import { L } from '../../core/i18n';
import type { Arena } from '../../kits/arena/arena';
import { BOMB, STAR, STONE, type KindId, type Reward, type TwistId } from './rules';

/** Palette slot per bubble colour (most distinct first: orange, blue, green, yellow, purple). */
export const TONE = [0, 1, 2, 3, 4, 5];

/** What each kind of board is called on the start gate. */
export const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [
    L('Classic', 'Classique'),
    L('Rows of bubbles, a few bombs tucked in.', 'Des rangées de bulles, quelques bombes cachées.'),
  ],
  chandelier: () => [
    L('Chandelier', 'Lustre'),
    L('It hangs by three stems: cut one to drop a side.', 'Il pend par trois tiges : coupez-en une pour l’alléger.'),
  ],
  quarry: () => [
    L('Quarry', 'Carrière'),
    L('Stones never pop: blast them or cut them loose.', 'Les roches n’éclatent pas : faites-les sauter ou tomber.'),
  ],
  glacier: () => [
    L('Glacier', 'Glacier'),
    L('Frozen bubbles thaw when a bubble lands nearby.', 'Les bulles gelées dégèlent quand une bulle se pose à côté.'),
  ],
  minefield: () => [
    L('Minefield', 'Champ de mines'),
    L('Bombs everywhere: pop next to one to set it off.', 'Des bombes partout : éclatez à côté pour les faire sauter.'),
  ],
  pack: () => [
    L('Hand-made', 'Fait main'),
    L('A hand-made board: find its weak spots.', 'Un tableau fait main : trouvez ses points faibles.'),
  ],
  rescue: () => [
    L('Rescue', 'Sauvetage'),
    L('Free every caged star: drop it or blast it.', 'Libérez chaque étoile : faites-la tomber ou sauter.'),
  ],
  chameleon: () => [
    L('Chameleon', 'Caméléon'),
    L('Ringed bubbles change colour after every shot.', 'Les bulles cerclées changent de couleur à chaque tir.'),
  ],
  reinforce: () => [
    L('Reinforcements', 'Renforts'),
    L('New rows push in from the top: clear it fast!', 'De nouvelles rangées arrivent d’en haut : faites vite!'),
  ],
};

/** The variant line for a twist stacked on the kind (Expert and Master). */
export const TWIST_NAMES: Record<TwistId, () => string> = {
  hurry: () => L('Rush: dawdle and the launcher fires by itself.', 'Pressé : si vous tardez, le canon tire tout seul.'),
  nobounce: () => L('No bounce: a shot that touches a wall is lost.', 'Sans rebond : un tir qui touche un mur est perdu.'),
  heavy: () => L('Heavy: the ceiling drops one shot sooner.', 'Lourd : le plafond descend un tir plus tôt.'),
  blind: () => L('Fog: the aim guide stops short.', 'Brouillard : le guide de visée s’arrête court.'),
};

/** What a streak milestone unlocked, for its banner. */
export const REWARD_NAMES: Record<Reward, () => string> = {
  bomb: () => L('Bomb shot loaded!', 'Tir bombe chargé!'),
  lift: () => L('Ceiling lifted!', 'Le plafond remonte!'),
  rainbow: () => L('Rainbow shot loaded!', 'Tir arc-en-ciel chargé!'),
};

/** The main colour of a piece (bubble, stone or bomb), for its particles. */
export const pieceFill = (arena: Arena, k: number) => {
  const c = arena.colors;
  return k === STONE ? c.muted : k === BOMB ? c.coal : k === STAR ? c.accent : (c.p[TONE[k]] ?? c.accent);
};

/** A stone: grey, with a couple of cracks. */
export function drawStone(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const c = arena.colors;
  arena.ball(g, x, y, r, c.muted);
  g.strokeStyle = arena.tone(c.muted).edge;
  g.lineWidth = arena.lw * 0.7;
  g.beginPath();
  g.moveTo(x - r * 0.5, y - r * 0.3);
  g.lineTo(x - r * 0.1, y);
  g.lineTo(x - r * 0.3, y + r * 0.45);
  g.moveTo(x + r * 0.15, y - r * 0.55);
  g.lineTo(x + r * 0.4, y - r * 0.1);
  g.stroke();
}

/** A bomb: a dark ball with a red core and a sparking fuse. */
export function drawBomb(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const c = arena.colors;
  arena.ball(g, x, y, r, c.coal);
  g.fillStyle = c.bad;
  g.beginPath();
  g.arc(x, y + r * 0.1, r * 0.38, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = c.accent;
  g.lineWidth = arena.lw * 0.7;
  g.beginPath();
  g.moveTo(x + r * 0.35, y - r * 0.6);
  g.quadraticCurveTo(x + r * 0.7, y - r * 1.05, x + r * 0.95, y - r * 0.8);
  g.stroke();
  if (Math.sin(arena.time * 14 + x) > 0) {
    g.fillStyle = c.accent;
    g.fillRect(x + r * 0.85, y - r * 0.95, 3, 3);
  }
}

/** A rainbow shot: a ball split into every colour of the level. */
export function drawRainbow(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number, n: number) {
  const c = arena.colors;
  arena.ball(g, x, y, r, c.paper);
  const spin = arena.time * 2;
  for (let i = 0; i < n; i++) {
    g.fillStyle = c.p[TONE[i]];
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r * 0.8, spin + (i / n) * Math.PI * 2, spin + ((i + 1) / n) * Math.PI * 2);
    g.closePath();
    g.fill();
  }
  g.fillStyle = c.paper;
  g.beginPath();
  g.arc(x, y, r * 0.28, 0, Math.PI * 2);
  g.fill();
}

/** Ice over a frozen bubble: a pale glaze, a hard rim and a glint. */
export function drawIce(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const c = arena.colors;
  g.fillStyle = c.paper;
  g.globalAlpha = 0.45;
  g.beginPath();
  g.arc(x, y, r + 1, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = c.p[1];
  g.lineWidth = arena.lw;
  g.stroke();
  g.strokeStyle = c.paper;
  g.lineWidth = arena.lw * 0.8;
  g.beginPath();
  g.moveTo(x - r * 0.55, y - r * 0.15);
  g.lineTo(x - r * 0.15, y - r * 0.55);
  g.stroke();
}

/** A caged star: a gold star behind bars, freed when it falls or is blasted. */
export function drawStar(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const c = arena.colors;
  arena.ball(g, x, y, r, c.paper);
  g.fillStyle = c.accent;
  g.strokeStyle = arena.tone(c.accent).edge;
  g.lineWidth = arena.lw * 0.6;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.32 : r * 0.72;
    if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.stroke();
  // Cage bars.
  g.strokeStyle = c.ink;
  g.lineWidth = arena.lw * 0.7;
  g.globalAlpha = 0.55;
  g.beginPath();
  for (const dx of [-0.5, 0, 0.5]) {
    const h = Math.sqrt(1 - dx * dx) * r * 0.92;
    g.moveTo(x + dx * r, y - h);
    g.lineTo(x + dx * r, y + h);
  }
  g.stroke();
  g.globalAlpha = 1;
}

/** A chameleon bubble's ring: dashes in the colour it turns into next, slowly turning. */
export function drawShift(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number, next: number) {
  const c = arena.colors;
  g.strokeStyle = c.p[TONE[next]] ?? c.fg;
  g.lineWidth = arena.lw * 1.4;
  g.setLineDash([4, 3]);
  g.lineDashOffset = -arena.time * 12;
  g.beginPath();
  g.arc(x, y, r + 1.5, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.lineDashOffset = 0;
}

/** Drawing the critters: plain, golden, spiky decoys, hard hats, hoppers, thieves, turncoats, count-offs. */
import type { Arena } from '../../kits/arena/arena';
import { alpha, mix } from '../../kits/arena/color';
import { outBack } from '../../kits/arena/ease';
import { glyphPath } from '../../kits/glyph/glyph';
import { isSpiky, type Pop, type State, waitingFor } from './rules';

/** Seconds a critter takes to spring out of its hole (and to sink back). */
const RISE_S = 0.14;
/** Seconds a whacked critter stays squashed on screen. */
export const BONK_S = 0.3;
/** Glyphs: a four-point spike for decoys, a star above golden critters. */
const SPIKE = 7;
const STAR = 4;

/** The spiky dark ball with angry red eyes (decoys, and turncoats once they've turned). */
function drawSpiky(arena: Arena, g: CanvasRenderingContext2D, s: State, p: Pop, r: number) {
  const c = arena.colors;
  const body = arena.dark ? mix(c.coal, c.muted, 0.3) : c.coal;
  g.rotate(Math.sin(s.time * 18 + p.hole) * 0.08);
  g.fillStyle = body;
  g.strokeStyle = arena.dark ? c.ink : arena.tone(body).edge;
  g.lineWidth = arena.lw * 0.8;
  glyphPath(g, SPIKE, 0, 0, r * 1.3);
  g.fill();
  g.stroke();
  arena.ball(g, 0, 0, r * 0.66, body, false);
  for (const k of [-1, 1]) {
    g.fillStyle = c.bad;
    g.beginPath();
    g.arc(k * r * 0.24, 0, r * 0.1, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = c.bad;
    g.lineWidth = arena.lw * 1.1;
    g.beginPath();
    g.moveTo(k * r * 0.48, -r * 0.3);
    g.lineTo(k * r * 0.1, -r * 0.14);
    g.stroke();
  }
}

/** The garden the holes are dug in: mown stripes of lawn, tufts of grass and a few flowers. */
export function drawGarden(arena: Arena, g: CanvasRenderingContext2D, w: number, h: number) {
  const c = arena.colors;
  const lawn = arena.dark ? mix(mix(c.cell, c.p[2], 0.3), c.coal, 0.12) : mix(c.p[2], c.paper, 0.5);
  g.fillStyle = lawn;
  g.fillRect(0, 0, w, h);
  g.fillStyle = arena.dark ? alpha(c.p[2], 0.07) : alpha(c.paper, 0.22);
  const stripe = w / 8;
  for (let x = 0; x < w; x += stripe * 2) g.fillRect(x, 0, stripe, h);
  const blade = arena.dark ? alpha(c.p[2], 0.5) : mix(c.p[2], c.coal, 0.18);
  for (let i = 0; i < 46; i++) {
    // Steady scatter from a simple hash: the garden stays put from frame to frame.
    const x = (i * 83.7 + 11) % w;
    const y = (i * 47.3 + (i % 5) * 31 + 7) % h;
    if (i % 6 === 0) {
      const petal = [c.paper, c.p[3], c.p[6]][(i / 6) % 3];
      g.fillStyle = arena.dark ? mix(petal, lawn, 0.3) : petal;
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5;
        g.beginPath();
        g.arc(x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4, 1.7, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = c.p[0];
      g.beginPath();
      g.arc(x, y, 1.5, 0, Math.PI * 2);
      g.fill();
    } else {
      g.strokeStyle = blade;
      g.lineWidth = 1.2;
      g.beginPath();
      for (const k of [-1, 0, 1]) {
        g.moveTo(x, y);
        g.lineTo(x + k * 2.6, y - 5 + Math.abs(k) * 1.4);
      }
      g.stroke();
    }
  }
}

/** Dug earth, for the mounds around the holes. */
export const earthOf = (arena: Arena) => mix(arena.colors.p[0], arena.colors.coal, arena.dark ? 0.52 : 0.4);

function drawEars(arena: Arena, g: CanvasRenderingContext2D, s: State, p: Pop, r: number, body: string) {
  const c = arena.colors;
  if (p.kind !== 'hopper') {
    for (const k of [-1, 1]) arena.ball(g, k * r * 0.64, -r * 0.76, r * 0.3, body, false);
    return;
  }
  // Long springy ears that bob, and speed lines: it won't stay put.
  const bob = Math.sin(s.time * 16 + p.hole) * r * 0.08;
  for (const k of [-1, 1]) {
    g.save();
    g.translate(k * r * 0.42, -r * 0.9 + bob);
    g.rotate(k * 0.28);
    arena.ball(g, 0, 0, r * 0.2, body, false);
    g.fillStyle = body;
    g.strokeStyle = c.ink;
    g.lineWidth = arena.lw * 0.7;
    g.beginPath();
    g.ellipse(0, -r * 0.2, r * 0.18, r * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
  }
  g.strokeStyle = c.p[4];
  g.lineWidth = arena.lw * 0.9;
  for (const k of [-1, 1])
    for (const dy of [-0.2, 0.15]) {
      g.beginPath();
      g.moveTo(k * r * 1.15, r * dy);
      g.lineTo(k * r * 1.45, r * (dy + 0.05));
      g.stroke();
    }
}

function drawHat(arena: Arena, g: CanvasRenderingContext2D, r: number) {
  // A grey hard hat with a brim and a rivet: the first hit knocks it off.
  const c = arena.colors;
  const hat = c.muted;
  g.fillStyle = hat;
  g.strokeStyle = c.ink;
  g.lineWidth = arena.lw * 0.8;
  g.beginPath();
  g.arc(0, -r * 0.3, r * 0.98, Math.PI, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  g.roundRect(-r * 1.15, -r * 0.38, r * 2.3, r * 0.2, r * 0.1);
  g.fill();
  g.stroke();
  g.fillStyle = arena.tone(hat).hi;
  g.beginPath();
  g.ellipse(-r * 0.35, -r * 0.85, r * 0.22, r * 0.1, -0.5, 0, Math.PI * 2);
  g.fill();
  arena.disc(g, 0, -r * 0.62, r * 0.09, arena.tone(hat).edge);
}

/** Draw `p` coming out of the hole whose mouth is at (`x`, `my`), in a cell `cell` wide. */
export function drawCritter(arena: Arena, g: CanvasRenderingContext2D, s: State, p: Pop, x: number, my: number, cell: number) {
  const c = arena.colors;
  const r = cell * 0.3;
  // How far out of the hole: springing up, up, sinking; squashed for a moment once hit.
  const since = s.time - p.t;
  const left = p.t + p.dur - s.time;
  const bonk = p.hit >= 0 ? Math.min(1, (s.time - p.hit) / BONK_S) : 0;
  const out = p.hit >= 0 ? 1 - bonk * bonk : Math.min(outBack(Math.min(1, since / RISE_S), 2.2), left / RISE_S);
  if (out <= 0) return;
  const y = my - out * r * 1.25;
  const squash = p.hit >= 0 ? 1 - Math.min(1, bonk * 3) * 0.45 : 1;
  g.save();
  g.beginPath();
  g.rect(x - cell / 2, my - cell * 1.2, cell, cell * 1.2);
  g.clip();
  g.translate(x, y + r * (1 - squash));
  g.scale(1 + (1 - squash) * 0.7, squash);
  if (isSpiky(p, p.hit >= 0 ? p.hit : s.time)) {
    drawSpiky(arena, g, s, p, r);
    g.restore();
    return;
  }
  // Gold critters (and every critter under the golden mallet) in yellow, hoppers in purple, thieves
  // in their own colour, twins in another; a turncoat darkens and grows spikes before it turns.
  let body =
    p.kind === 'gold' || s.golden > 0
      ? c.p[3]
      : p.kind === 'hopper'
        ? c.p[4]
        : p.kind === 'thief'
          ? c.p[2]
          : p.group >= 0 && p.num === 0
            ? c.p[5]
            : c.accent;
  if (p.turn >= 0) {
    const warn = Math.max(0, Math.min(1, since / p.turn));
    body = mix(body, c.coal, warn * 0.55);
    if (warn > 0.4) {
      g.save();
      g.rotate(Math.sin(s.time * 30) * 0.05 * warn);
      g.fillStyle = c.coal;
      glyphPath(g, SPIKE, 0, 0, r * (0.9 + 0.4 * warn));
      g.fill();
      g.restore();
    }
  }
  drawEars(arena, g, s, p, r, body);
  arena.ball(g, 0, 0, r, body);
  // Muzzle, eyes (squeezed shut once hit) and nose.
  g.fillStyle = arena.tone(body).hi;
  g.beginPath();
  g.ellipse(0, r * 0.32, r * 0.42, r * 0.28, 0, 0, Math.PI * 2);
  g.fill();
  if (p.kind === 'thief') {
    // A robber's mask across the eyes.
    g.fillStyle = c.coal;
    g.beginPath();
    g.roundRect(-r * 0.78, -r * 0.32, r * 1.56, r * 0.36, r * 0.16);
    g.fill();
  }
  for (const k of [-1, 1]) {
    if (p.hit >= 0) {
      g.strokeStyle = c.coal;
      g.lineWidth = arena.lw * 0.8;
      g.beginPath();
      g.moveTo(k * r * 0.5, -r * 0.26);
      g.lineTo(k * r * 0.26, -r * 0.13);
      g.lineTo(k * r * 0.5, 0);
      g.stroke();
    } else {
      arena.disc(g, k * r * 0.36, -r * 0.14, r * 0.2, c.paper);
      g.fillStyle = c.coal;
      g.beginPath();
      g.arc(k * r * 0.36, -r * 0.1, r * 0.1, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = c.coal;
  g.beginPath();
  g.ellipse(0, r * 0.2, r * 0.12, r * 0.08, 0, 0, Math.PI * 2);
  g.fill();
  if (p.armor > 0) drawHat(arena, g, r);
  if (p.kind === 'gold') {
    g.fillStyle = c.p[3];
    g.strokeStyle = c.ink;
    g.lineWidth = arena.lw * 0.7;
    glyphPath(g, STAR, 0, -r * 1.42, r * 0.42 * (1 + 0.12 * Math.sin(s.time * 12)));
    g.fill();
    g.stroke();
  }
  if (p.num > 0) {
    // The count-off number on a badge, ringed when it's this one's turn.
    const due = p.hit < 0 && !waitingFor(s, p).length;
    arena.disc(g, 0, -r * 1.3, r * 0.45, due ? c.paper : c.cellAlt);
    g.strokeStyle = due ? c.good : c.ink;
    g.lineWidth = arena.lw * (due ? 1.4 : 0.7);
    g.beginPath();
    g.arc(0, -r * 1.3, r * 0.45, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = c.ink;
    g.font = `800 ${Math.round(r * 0.66)}px ${arena.family}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(p.num), 0, -r * 1.27);
  }
  g.restore();
}

import type { Arena } from '../../kits/arena/arena';
import { glyphPath } from '../../kits/glyph/glyph';
import { BOMB, WILD } from './rules';

/** Palette slot (and glyph) per gem colour, most distinct first: orange, blue, green, yellow, purple, pink, cyan. */
const TONE = [0, 1, 2, 3, 4, 6, 5];

/** The fill of gem `v` (wild gems are paper white, bombs coal). */
export function gemColour(a: Arena, v: number): string {
  const c = a.colors;
  return v === WILD ? c.paper : v === BOMB ? c.coal : c.p[TONE[v]];
}

/** A round bomb with a lit fuse, centred on (x, y). */
function drawBomb(a: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const c = a.colors;
  a.ball(g, x, y + r * 0.12, r * 0.82, c.coal);
  g.strokeStyle = c.accent;
  g.lineWidth = Math.max(1, r * 0.18);
  g.beginPath();
  g.moveTo(x + r * 0.3, y - r * 0.55);
  g.quadraticCurveTo(x + r * 0.55, y - r * 1.02, x + r * 0.85, y - r * 0.8);
  g.stroke();
  if (Math.sin(a.time * 16 + x) > 0) a.disc(g, x + r * 0.85, y - r * 0.8, r * 0.22, c.bad);
}

/**
 * Gem `v` centred on (x, y): a faceted shape in its colour with the matching glyph (a second cue
 * besides colour). Wild gems are a white four-point star ringed with every colour; bombs have a fuse.
 * A locked gem sits in an ink cage.
 */
export function drawGem(a: Arena, g: CanvasRenderingContext2D, v: number, x: number, y: number, r: number, locked = false, scale = 1) {
  if (scale <= 0.02) return;
  const c = a.colors;
  if (v === BOMB) {
    drawBomb(a, g, x, y, r * scale);
    return;
  }
  if (v === WILD) {
    const spin = a.time * 1.6;
    for (let k = 0; k < 6; k++) {
      const ang = spin + (k * Math.PI) / 3;
      a.disc(g, x + Math.cos(ang) * r * 0.78 * scale, y + Math.sin(ang) * r * 0.78 * scale, r * 0.2 * scale, c.p[TONE[k]]);
    }
    a.gem(g, x, y, r * 0.78, c.paper, (h, rr) => glyphPath(h, 7, 0, 0, rr), false, scale, Math.sin(a.time * 2) * 0.2);
    return;
  }
  const fill = gemColour(a, v);
  a.gem(g, x, y, r, fill, (h, rr) => glyphPath(h, TONE[v], 0, 0, rr), true, scale);
  if (locked) {
    // An ink cage over the gem: four bars and a frame.
    const s = r * 1.02 * scale;
    g.strokeStyle = c.ink;
    g.lineWidth = a.lw * 0.9;
    g.beginPath();
    g.roundRect(x - s, y - s, s * 2, s * 2, a.r(3));
    for (const f of [-0.35, 0.35]) {
      g.moveTo(x + s * f, y - s);
      g.lineTo(x + s * f, y + s);
      g.moveTo(x - s, y + s * f);
      g.lineTo(x + s, y + s * f);
    }
    g.stroke();
  }
}

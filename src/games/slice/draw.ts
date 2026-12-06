/** Drawing for Slice's level pieces: a splitter's seam, a giant's cuts left, poison spots, the wind. */
import type { Arena } from '../../kits/arena/arena';
import { GIANT_HP, type Piece, type State, W, windAt } from './rules';

/** Extras over a piece: a splitter's seam, a giant's cuts left, poison spots. */
export function marks(g: CanvasRenderingContext2D, arena: Arena, p: Piece) {
  const c = arena.colors;
  if (p.kind === 'splitter') {
    g.strokeStyle = c.paper;
    g.lineWidth = arena.lw;
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(p.x + Math.cos(p.rot) * p.r, p.y + Math.sin(p.rot) * p.r);
    g.lineTo(p.x - Math.cos(p.rot) * p.r, p.y - Math.sin(p.rot) * p.r);
    g.stroke();
    g.setLineDash([]);
  } else if (p.kind === 'giant') {
    for (let i = 0; i < GIANT_HP; i++) arena.disc(g, p.x + (i - (GIANT_HP - 1) / 2) * 9, p.y - p.r - 8, 3, i < p.hp ? c.accent : c.muted);
  } else if (p.kind === 'poison') {
    // Dark bruises and a red cross: not food.
    for (let i = 0; i < 4; i++) {
      const a = p.rot + i * 1.6;
      arena.disc(g, p.x + Math.cos(a) * p.r * 0.55, p.y + Math.sin(a) * p.r * 0.55, p.r * 0.17, c.coal);
    }
    g.strokeStyle = c.bad;
    g.lineWidth = arena.lw * 1.6;
    g.beginPath();
    g.moveTo(p.x - p.r * 0.3, p.y - p.r * 0.3);
    g.lineTo(p.x + p.r * 0.3, p.y + p.r * 0.3);
    g.moveTo(p.x + p.r * 0.3, p.y - p.r * 0.3);
    g.lineTo(p.x - p.r * 0.3, p.y + p.r * 0.3);
    g.stroke();
  }
}

/** Wind: drifting streaks across the field, pointing and sized with the gust. */
export function drawWind(g: CanvasRenderingContext2D, arena: Arena, s: State) {
  if (!s.wind) return;
  const w = windAt(s) / s.wind.amp;
  g.strokeStyle = arena.colors.muted;
  g.lineWidth = arena.lw * 0.8;
  g.globalAlpha = 0.2 + 0.4 * Math.abs(w);
  for (let i = 0; i < 6; i++) {
    const y = 60 + i * 55;
    const x = (((i * 83 + arena.time * 120 * w) % W) + W) % W;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 24 * w, y);
    g.stroke();
  }
  g.globalAlpha = 1;
}

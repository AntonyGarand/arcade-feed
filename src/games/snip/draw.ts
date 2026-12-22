/** Snip's pieces: ropes, the sweet, the bubble, the critter, the blower and the wind. */
import type { Arena, Trace } from '../../kits/arena/arena';
import { glyphPath } from '../../kits/glyph/glyph';
import { BUBBLE_R, catchR, CRIT_Y, LINKS, puffX, type Rope, type State, SWEET_R, W } from './rules';

/** The sweet is drawn a little larger than its hit radius, to read on a phone. */
const SWEET_DRAW = 1.25;
export const star: Trace = (g, r) => glyphPath(g, 4, 0, 0, r);
export const spiky: Trace = (g, r) => {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const rr = i % 2 ? r * 0.58 : r;
    if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.moveTo(rr, 0);
  }
  g.closePath();
};
export const saw: Trace = (g, r) => {
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    const rr = i % 2 ? r * 0.78 : r;
    if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.moveTo(rr, 0);
  }
  g.closePath();
};
const blob: Trace = (g, r) => {
  g.beginPath();
  g.ellipse(0, 0, r * 1.12, r * 0.95, 0, 0, Math.PI * 2);
};

function chain(g: CanvasRenderingContext2D, r: Rope, from: number, to: number) {
  if (to <= from) return;
  g.beginPath();
  g.moveTo(r.nx[from], r.ny[from]);
  for (let i = from + 1; i < to; i++) g.quadraticCurveTo(r.nx[i], r.ny[i], (r.nx[i] + r.nx[i + 1]) / 2, (r.ny[i] + r.ny[i + 1]) / 2);
  g.lineTo(r.nx[to], r.ny[to]);
}

export function drawRopes(g: CanvasRenderingContext2D, arena: Arena, s: State) {
  const c = arena.colors;
  const twist = arena.tone(c.p[0]);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const r of s.ropes) {
    const parts: [number, number][] = r.cut
      ? [
          [0, r.seg],
          [r.seg + 1, LINKS],
        ]
      : [[0, LINKS]];
    for (const [a, b] of parts) {
      chain(g, r, a, b);
      g.strokeStyle = c.ink;
      g.lineWidth = 4.6;
      g.stroke();
      g.strokeStyle = twist.hi;
      g.lineWidth = 2.4;
      g.setLineDash([3.5, 3]);
      g.stroke();
      g.setLineDash([]);
    }
  }
  g.lineCap = 'butt';
}

export function drawSweet(g: CanvasRenderingContext2D, arena: Arena, s: State, x: number, y: number, spin: number) {
  const c = arena.colors;
  const col = s.power >= 2 ? c.p[3] : c.accent;
  const t = arena.tone(col);
  g.save();
  g.translate(x, y);
  g.rotate(spin);
  g.scale(SWEET_DRAW, SWEET_DRAW);
  // Wrapper twists on both sides.
  g.fillStyle = t.hi;
  g.strokeStyle = t.edge;
  g.lineWidth = arena.lw * 0.6;
  for (const k of [-1, 1]) {
    g.beginPath();
    g.moveTo(k * (SWEET_R - 2), 0);
    g.lineTo(k * (SWEET_R + 7), -6);
    g.lineTo(k * (SWEET_R + 5), 0);
    g.lineTo(k * (SWEET_R + 7), 6);
    g.closePath();
    g.fill();
    g.stroke();
  }
  arena.ball(g, 0, 0, SWEET_R, col);
  g.strokeStyle = t.hi;
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(1, 1, SWEET_R * 0.5, 0.4, Math.PI * 1.5);
  g.stroke();
  g.restore();
}

export function drawBubble(g: CanvasRenderingContext2D, arena: Arena, x: number, y: number) {
  const c = arena.colors;
  const t = arena.tone(c.p[5]);
  g.fillStyle = t.glow;
  g.strokeStyle = t.base;
  g.lineWidth = arena.lw * 0.7;
  g.beginPath();
  g.arc(x, y, BUBBLE_R, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = c.paper;
  g.globalAlpha = 0.75;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, BUBBLE_R * 0.7, Math.PI * 1.1, Math.PI * 1.45);
  g.stroke();
  g.globalAlpha = 1;
}

export function drawCritter(g: CanvasRenderingContext2D, arena: Arena, s: State, chomp: number) {
  const c = arena.colors;
  const m = s.critter;
  if (!m) return;
  const near = s.phase === 'play' ? Math.hypot(s.x - m.x, s.y - m.y) : 999;
  const open = s.ropes.every((r) => r.cut) ? Math.max(0, Math.min(1, 1 - (near - 40) / 140)) : 0;
  const bob = Math.sin(arena.time * 3) * 1.2 - chomp * 4;
  const cx = m.x;
  const cy = CRIT_Y + 20 + bob;
  if (s.pace) {
    // The pacing critter's beat: a dashed track along the floor.
    g.strokeStyle = c.muted;
    g.lineWidth = 2;
    g.setLineDash([4, 5]);
    g.beginPath();
    g.moveTo(s.pace.cx - s.pace.amp - 32, CRIT_Y + 45);
    g.lineTo(s.pace.cx + s.pace.amp + 32, CRIT_Y + 45);
    g.stroke();
    g.setLineDash([]);
  }
  arena.box(g, cx - 32, CRIT_Y + 40, 64, 10, c.cellAlt, 3);
  if (s.power >= 3 && s.phase === 'play') {
    // Feast: the catch zone glows around the mouth.
    g.strokeStyle = arena.tone(c.p[3]).glow;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, CRIT_Y, catchR(s), 0, Math.PI * 2);
    g.stroke();
  }
  // Antennae, then the body.
  g.strokeStyle = c.ink;
  g.lineWidth = 2;
  for (const k of [-1, 1]) {
    const tx = cx + k * 14 + Math.sin(arena.time * 4 + k) * 1.5;
    g.beginPath();
    g.moveTo(cx + k * 6, cy - 18);
    g.quadraticCurveTo(cx + k * 8, cy - 30, tx, cy - 32);
    g.stroke();
    arena.disc(g, tx, cy - 32, 3, c.p[2]);
  }
  const big = (s.power >= 3 ? 1.15 : 1) * (s.mouth < 1 ? 0.82 : 1);
  arena.gem(g, cx, cy, 24, c.p[2], blob, true, big + chomp * 0.08);
  // Eyes that follow the sweet.
  const dx = s.x - cx;
  const dy = s.y - (cy - 8);
  const dl = Math.hypot(dx, dy) || 1;
  for (const k of [-1, 1]) {
    const ex = cx + k * 9;
    const ey = cy - 9;
    arena.disc(g, ex, ey, 5.5, c.paper);
    if (s.phase === 'lost') {
      g.strokeStyle = c.coal;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(ex - 3, ey - 2 + k);
      g.lineTo(ex + 3, ey - 2 - k);
      g.stroke();
    }
    g.fillStyle = c.coal;
    g.beginPath();
    g.arc(ex + (dx / dl) * 2, ey + (dy / dl) * 2, 2.4, 0, Math.PI * 2);
    g.fill();
  }
  // Mouth: opens as the sweet comes, chews after a catch, frowns after a loss.
  g.fillStyle = c.coal;
  g.strokeStyle = c.coal;
  g.lineWidth = 2;
  g.beginPath();
  if (s.phase === 'lost') {
    g.arc(cx, cy + 9, 6, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
  } else if (s.phase === 'won') {
    g.arc(cx, cy + 2, 7, 0.2, Math.PI - 0.2);
    g.stroke();
  } else {
    g.ellipse(cx, cy + 4, (6 + open * 6) * big, (2 + open * 8) * big, 0, 0, Math.PI * 2);
    g.fill();
  }
}

export function drawBlower(g: CanvasRenderingContext2D, arena: Arena, s: State) {
  const p = s.puff;
  if (!p) return;
  const c = arena.colors;
  const x = puffX(p);
  const k = p.dir;
  const col = s.puffs ? c.p[4] : c.cellAlt;
  g.save();
  g.translate(x, p.y);
  g.scale(k, 1);
  arena.box(g, -4, -16, 18, 32, col, 5);
  g.fillStyle = arena.tone(col).edge;
  g.beginPath();
  g.moveTo(14, -9);
  g.lineTo(26, -13);
  g.lineTo(26, 13);
  g.lineTo(14, 9);
  g.closePath();
  g.fill();
  g.restore();
  for (let i = 0; i < s.puffs; i++) arena.disc(g, x + k * 7, p.y - 9 + i * 9, 2.5, c.paper);
}

/** Wind streaks drifting across the field. */
export function drawWind(g: CanvasRenderingContext2D, arena: Arena, s: State) {
  const c = arena.colors;
  const dir = Math.sign(s.wind);
  g.strokeStyle = c.muted;
  g.lineCap = 'round';
  g.lineWidth = 1.5;
  g.globalAlpha = 0.5;
  for (let i = 0; i < 9; i++) {
    const y = 40 + i * 37 + Math.sin(i * 2.3) * 12;
    const len = 18 + (i % 3) * 8;
    const x = ((((i * 71 + arena.time * Math.abs(s.wind) * 0.5) % (W + 60)) + W + 60) % (W + 60)) - 30;
    const px = dir > 0 ? x : W - x;
    g.beginPath();
    g.moveTo(px, y);
    g.quadraticCurveTo(px - dir * len * 0.5, y - 3, px - dir * len, y);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.lineCap = 'butt';
}

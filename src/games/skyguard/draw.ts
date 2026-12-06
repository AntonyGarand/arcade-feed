import type { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { CRATE_R, type Missile, W, weave } from './rules';

/** A weaving missile's trail: its wavy path from where it came in. */
export function traceWeave(g: CanvasRenderingContext2D, m: Missile) {
  const n = 14;
  for (let i = 1; i < n; i++) {
    const py = m.y0 + (m.py - m.y0) * (i / n);
    g.lineTo(m.x0 + (m.px - m.x0) * (i / n) + weave(m, (m.age * i) / n, py), py);
  }
}

/** A bomber: a dark plane heading across, its payload left as dots under the wings. */
export function drawBomber(arena: Arena, g: CanvasRenderingContext2D, m: Missile) {
  const c = arena.colors;
  const dir = m.vx >= 0 ? 1 : -1;
  g.save();
  g.translate(m.x, m.y);
  g.scale(dir, 1);
  g.globalAlpha = m.kids.length ? 1 : 0.45;
  g.fillStyle = c.coal;
  g.strokeStyle = c.ink;
  g.lineWidth = arena.lw * 0.7;
  // Wings, then the fuselage over them, and a tail fin.
  g.beginPath();
  g.moveTo(3, 0);
  g.lineTo(-5, -9);
  g.lineTo(-9, -9);
  g.lineTo(-5, 0);
  g.lineTo(-9, 9);
  g.lineTo(-5, 9);
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  g.ellipse(0, 0, 13, 3.6, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-10, -1);
  g.lineTo(-14, -7);
  g.lineTo(-12, -1);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = c.bad;
  for (let k = 0; k < m.kids.length; k++) g.fillRect(-6 + k * 4, 5, 2.5, 3);
  g.restore();
}

/** The fog twist: a cloud deck over the high sky, gently rolling. */
export function drawFog(arena: Arena, g: CanvasRenderingContext2D, y: number) {
  const c = arena.colors;
  const fade = g.createLinearGradient(0, y - 30, 0, y + 6);
  fade.addColorStop(0, alpha(c.muted, arena.dark ? 0.85 : 0.75));
  fade.addColorStop(1, alpha(c.muted, 0));
  g.fillStyle = alpha(c.muted, arena.dark ? 0.85 : 0.75);
  g.fillRect(0, 0, W, y - 30);
  g.fillStyle = fade;
  g.fillRect(0, y - 30, W, 36);
  g.fillStyle = alpha(c.paper, 0.18);
  for (let i = 0; i < 6; i++) {
    const x = ((i * 67 + arena.time * 6) % (W + 80)) - 40;
    g.beginPath();
    g.ellipse(x, y - 24 + (i % 3) * 6, 34, 9, 0, 0, Math.PI * 2);
    g.fill();
  }
}

/** The wind twist: a few streaks drifting the wind's way, and an arrow in the corner. */
export function drawWind(arena: Arena, g: CanvasRenderingContext2D, wind: number) {
  const c = arena.colors;
  const dir = Math.sign(wind);
  g.strokeStyle = alpha(c.fg, 0.18);
  g.lineWidth = 1.2;
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const x = ((((i * 53 + arena.time * wind * 4) % (W + 40)) + W + 40) % (W + 40)) - 20;
    const y = 40 + ((i * 97) % 280);
    g.moveTo(x, y);
    g.lineTo(x - dir * 16, y);
  }
  g.stroke();
  g.fillStyle = c.fg;
  g.font = `800 11px ${arena.family}`;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.fillText(dir > 0 ? '→ →' : '← ←', 6, 18);
  g.textBaseline = 'alphabetic';
}

/** A supply crate under its parachute, swinging a little. */
export function drawCrate(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number) {
  const c = arena.colors;
  g.save();
  g.translate(x, y);
  g.rotate(Math.sin(arena.time * 2.2 + x) * 0.15);
  g.strokeStyle = c.fg;
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(-CRATE_R + 1, -2);
  g.lineTo(-13, -16);
  g.moveTo(CRATE_R - 1, -2);
  g.lineTo(13, -16);
  g.stroke();
  g.fillStyle = c.paper;
  g.strokeStyle = c.ink;
  g.lineWidth = arena.lw * 0.7;
  g.beginPath();
  g.arc(0, -16, 14, Math.PI, 0);
  g.closePath();
  g.fill();
  g.stroke();
  arena.box(g, -CRATE_R + 2, -CRATE_R / 2 - 1, (CRATE_R - 2) * 2, CRATE_R + 1, c.good, 2);
  g.fillStyle = arena.tone(c.good).edge;
  g.font = `900 9px ${arena.family}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('+', 0, 0.5);
  g.textBaseline = 'alphabetic';
  g.restore();
}

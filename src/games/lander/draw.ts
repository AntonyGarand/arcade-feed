/** Lander's backdrop and the things in the air, drawn on the arena's canvas. */
import type { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { H, HUD, RING_R, type State, W } from './rules';

/** The sky, with far ridges fading into it (`scenery` shapes them). */
export function drawSky(g: CanvasRenderingContext2D, arena: Arena, scenery: number) {
  const c = arena.colors;
  // Deep blue overhead, warm at the horizon, with far ridges fading into it.
  const sky = g.createLinearGradient(0, HUD, 0, H);
  sky.addColorStop(0, alpha(c.p[1], arena.dark ? 0.32 : 0.3));
  sky.addColorStop(0.55, alpha(c.p[4], arena.dark ? 0.16 : 0.2));
  sky.addColorStop(1, alpha(c.p[0], arena.dark ? 0.2 : 0.28));
  g.fillStyle = sky;
  g.fillRect(0, HUD, W, H - HUD);
  for (const [k, base, amp] of [
    [0, 232, 26],
    [1, 276, 20],
  ] as const) {
    g.fillStyle = alpha(c.p[4], arena.dark ? 0.13 : 0.16);
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 10)
      g.lineTo(x, base + amp * (Math.sin(x * 0.021 + scenery + k * 2) + 0.45 * Math.sin(x * 0.067 + scenery * 3 + k)));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  }
}

/** Crystals, fuel cans and drifting rocks. */
export function drawAir(g: CanvasRenderingContext2D, arena: Arena, s: State) {
  const c = arena.colors;
  for (const p of s.pickups) {
    if (p.taken) continue;
    const y = p.y + Math.sin(arena.time * 3 + p.x) * 2;
    if (p.type === 'gem') {
      g.fillStyle = c.p[4];
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.7;
      g.beginPath();
      g.moveTo(p.x, y - 7);
      g.lineTo(p.x + 5, y);
      g.lineTo(p.x, y + 7);
      g.lineTo(p.x - 5, y);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = arena.tone(c.p[4]).hi;
      g.fillRect(p.x - 1.5, y - 3, 2, 3);
    } else {
      arena.block(g, p.x - 5, y - 7, 10, 14, c.good, 2);
      g.fillStyle = c.coal;
      g.font = `700 8px ${arena.family}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('F', p.x, y + 1);
      g.textBaseline = 'alphabetic';
    }
  }
  for (const r of s.rings) {
    // A hoop seen edge-on: dashed once passed.
    g.strokeStyle = r.passed ? c.muted : c.p[2];
    g.lineWidth = arena.lw * (r.passed ? 0.8 : 1.8);
    if (r.passed) g.setLineDash([3, 4]);
    g.beginPath();
    g.ellipse(r.x, r.y, RING_R * 0.45, RING_R, 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
  for (const r of s.rocks) {
    if (r.bob) {
      // A mine: a ball with spikes, on a faint track showing how far it bobs.
      g.strokeStyle = c.muted;
      g.lineWidth = 1;
      g.globalAlpha = 0.35;
      g.setLineDash([2, 4]);
      g.beginPath();
      g.moveTo(r.x, r.bob.y0 - r.bob.amp);
      g.lineTo(r.x, r.bob.y0 + r.bob.amp);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw;
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + arena.time;
        g.moveTo(r.x + Math.cos(a) * r.r * 0.8, r.y + Math.sin(a) * r.r * 0.8);
        g.lineTo(r.x + Math.cos(a) * (r.r + 4), r.y + Math.sin(a) * (r.r + 4));
      }
      g.stroke();
      arena.ball(g, r.x, r.y, r.r, c.bad);
      continue;
    }
    arena.ball(g, r.x, r.y, r.r, c.muted);
    g.fillStyle = arena.tone(c.muted).lo;
    g.beginPath();
    g.arc(r.x - r.r * 0.3, r.y - r.r * 0.2, r.r * 0.28, 0, Math.PI * 2);
    g.arc(r.x + r.r * 0.35, r.y + r.r * 0.3, r.r * 0.2, 0, Math.PI * 2);
    g.fill();
  }
}

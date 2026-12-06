import type { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { BALL_R, gateRect, spinnerSeg, type State, W, WALL } from './rules';

/** Boost pads, on the grass under everything else. */
export function drawPads(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = arena.colors;
  // Boost pads: a plate with chevrons running along the arrow.
  for (const p of s.pads) {
    const col = c.p[4];
    arena.box(g, p.x, p.y, p.w, p.h, col, 6, false);
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    g.save();
    g.translate(cx, cy);
    g.rotate(p.dir);
    g.strokeStyle = c.paper;
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const x = -5 + i * 8 + ((arena.time * 14) % 8) - 4;
      g.globalAlpha = 0.95 - i * 0.25;
      g.beginPath();
      g.moveTo(x - 4, -6);
      g.lineTo(x + 2, 0);
      g.lineTo(x - 4, 6);
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;
    g.lineCap = 'butt';
  }
}

/** Sliding gates, coins and the magnet cup's pull, over the walls. */
export function drawExtras(arena: Arena, g: CanvasRenderingContext2D, s: State, magnet: boolean) {
  const c = arena.colors;
  // Sliding gates: striped barriers in their track.
  for (const gate of s.gates) {
    g.fillStyle = alpha(c.coal, 0.18);
    g.fillRect(gate.lo, gate.y - 1.5, gate.hi - gate.lo, 3);
    const r = gateRect(gate, s.t);
    arena.block(g, r.x, r.y, r.w, r.h, c.p[0], 3);
    g.save();
    g.beginPath();
    g.rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    g.clip();
    g.fillStyle = c.paper;
    g.globalAlpha = 0.75;
    for (let x = r.x - r.h; x < r.x + r.w; x += 10) {
      g.beginPath();
      g.moveTo(x, r.y + r.h);
      g.lineTo(x + 4, r.y + r.h);
      g.lineTo(x + 4 + r.h, r.y);
      g.lineTo(x + r.h, r.y);
      g.fill();
    }
    g.restore();
    g.globalAlpha = 1;
  }
  // Coins: spinning gold discs.
  for (const coin of s.coins) {
    if (coin.taken) continue;
    const spin = Math.abs(Math.cos(arena.time * 3 + coin.x * 0.1));
    const t = arena.tone(c.p[3]);
    g.fillStyle = t.edge;
    g.beginPath();
    g.ellipse(coin.x, coin.y, 6 * Math.max(0.25, spin) + 0.8, 6.8, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = c.p[3];
    g.beginPath();
    g.ellipse(coin.x, coin.y, 6 * Math.max(0.2, spin), 6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = t.hi;
    g.fillRect(coin.x - 0.8 * spin, coin.y - 3, 1.6 * spin, 6);
  }
  // Magnet cup: rings drawn in towards the hole.
  if (s.magnet && magnet) {
    g.strokeStyle = c.p[4];
    g.lineWidth = 1.5;
    for (let i = 0; i < 2; i++) {
      const f = (arena.time * 0.8 + i / 2) % 1;
      g.globalAlpha = 0.7 * f;
      g.beginPath();
      g.arc(s.cup.x, s.cup.y, s.cupR + (1 - f) * (s.cupR + BALL_R) * 1.4, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}

/** Slopes: shaded patches with drifting chevrons pointing downhill, under everything else. */
export function drawSlopes(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = arena.colors;
  for (const z of s.slopes) {
    g.fillStyle = alpha(c.coal, arena.dark ? 0.16 : 0.08);
    g.fillRect(z.x, z.y, z.w, z.h);
    const a = Math.atan2(z.ay, z.ax);
    const run = (arena.time * 10) % 20;
    g.save();
    g.beginPath();
    g.rect(z.x, z.y, z.w, z.h);
    g.clip();
    g.strokeStyle = alpha(c.paper, 0.45);
    g.lineWidth = 1.4;
    g.lineCap = 'round';
    for (let y = z.y + 10; y < z.y + z.h; y += 20)
      for (let x = z.x + 10; x < z.x + z.w; x += 20) {
        g.save();
        g.translate(x + Math.cos(a) * (run - 10) * 0.4, y + Math.sin(a) * (run - 10) * 0.4);
        g.rotate(a);
        g.beginPath();
        g.moveTo(-3, -4);
        g.lineTo(2, 0);
        g.lineTo(-3, 4);
        g.stroke();
        g.restore();
      }
    g.restore();
  }
}

/** Portals: swirling rings, each pair in its own colour. */
export function drawPortals(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = arena.colors;
  for (const [i, p] of s.portals.entries()) {
    const col = c.p[i % 2 ? 7 : 5];
    for (const q of [p.a, p.b]) {
      arena.disc(g, q.x, q.y, 10, alpha(c.coal, 0.55));
      g.strokeStyle = col;
      g.lineWidth = 2.2;
      for (let k = 0; k < 2; k++) {
        const a0 = arena.time * 3 + k * Math.PI;
        g.beginPath();
        g.arc(q.x, q.y, 7.5 - k * 2.5, a0, a0 + Math.PI * 1.2);
        g.stroke();
      }
    }
  }
}

/** Windmills: a hub with a turning bar. */
export function drawSpinners(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = arena.colors;
  for (const p of s.spinners) {
    const w = spinnerSeg(p, s.t);
    g.strokeStyle = alpha(c.coal, 0.12);
    g.lineWidth = 1;
    g.beginPath();
    g.arc(p.x, p.y, p.arm + w.r, 0, Math.PI * 2);
    g.stroke();
    const t = arena.tone(c.p[5]);
    g.lineCap = 'round';
    g.strokeStyle = t.edge;
    g.lineWidth = w.r * 2 + 1;
    g.beginPath();
    g.moveTo(w.x1, w.y1);
    g.lineTo(w.x2, w.y2);
    g.stroke();
    g.strokeStyle = c.p[5];
    g.lineWidth = w.r * 2 - 1;
    g.stroke();
    g.lineCap = 'butt';
    arena.disc(g, p.x, p.y, 5, t.edge);
  }
}

/** Wind: a sock on the top rail, pointing and fluttering the way it blows. */
export function drawWind(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  if (!s.wind.x && !s.wind.y) return;
  const c = arena.colors;
  const a = Math.atan2(s.wind.y, s.wind.x);
  const x = s.wind.x > 0 ? WALL + 22 : W - WALL - 22;
  const y = WALL + 22;
  arena.disc(g, x, y, 13, alpha(c.coal, 0.25));
  g.save();
  g.translate(x, y);
  g.rotate(a + Math.sin(arena.time * 6) * 0.08);
  g.fillStyle = c.bad;
  g.strokeStyle = c.coal;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-9, -4);
  g.lineTo(9, -2);
  g.lineTo(9, 2);
  g.lineTo(-9, 4);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = c.paper;
  g.fillRect(-3, -3.4, 4, 6.8);
  g.restore();
}

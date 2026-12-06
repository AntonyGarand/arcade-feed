import type { Arena } from '../../kits/arena/arena';
import { mix } from '../../kits/arena/color';
import { glyphPath } from '../../kits/glyph/glyph';
import { HATCH_S, type State } from './rules';

type At = (i: number) => number;

/** Gems, mines and eggs in the open field. */
export function drawItems(arena: Arena, g: CanvasRenderingContext2D, s: State, cx: At, cy: At) {
  const c = arena.colors;
  const now = arena.time;
  // Gems: bobbing hexagons waiting to be fenced in.
  s.gems.forEach((i, n) => {
    const bob = Math.sin(now * 3 + n * 1.7) * 1.2;
    g.fillStyle = arena.tone(c.good).glow;
    g.beginPath();
    g.arc(cx(i), cy(i) + bob, 9 + Math.sin(now * 5 + n) * 1.2, 0, Math.PI * 2);
    g.fill();
    arena.gem(g, cx(i), cy(i) + bob, 6.5, c.good, (gg, r) => glyphPath(gg, 5, 0, 0, r));
  });
  // Mines: dark spiked balls with a blinking light.
  for (const i of s.mines) {
    const x = cx(i);
    const y = cy(i);
    g.strokeStyle = c.coal;
    g.lineWidth = 1.6;
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3);
      g.lineTo(x + Math.cos(a) * 7.5, y + Math.sin(a) * 7.5);
    }
    g.stroke();
    arena.ball(g, x, y, 5, c.coal);
    if (Math.sin(now * 6 + i) > 0) {
      g.fillStyle = c.bad;
      g.beginPath();
      g.arc(x, y, 1.8, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Eggs: speckled ovals that wobble harder as they're about to hatch.
  s.eggs.forEach((e, n) => {
    const x = cx(e.at);
    const y = cy(e.at);
    const soon = e.t < 2.5;
    const wob = (soon ? 0.35 : 0.08) * Math.sin(now * (soon ? 22 : 4) + n);
    g.save();
    g.translate(x, y);
    g.rotate(wob);
    g.fillStyle = arena.tone(c.bad).glow;
    g.beginPath();
    g.arc(0, 0, 10 + (soon ? Math.sin(now * 12) * 1.5 : 0), 0, Math.PI * 2);
    g.fill();
    const shell = mix(c.paper, c.bad, Math.max(0, 1 - e.t / HATCH_S) * 0.6);
    g.fillStyle = shell;
    g.strokeStyle = arena.tone(shell).edge;
    g.lineWidth = arena.lw * 0.6;
    g.beginPath();
    g.ellipse(0, 0, 5, 6.5, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = c.bad;
    for (const [sx, sy] of [
      [-1.6, -2],
      [1.8, 0.5],
      [-0.6, 2.6],
    ])
      g.fillRect(sx - 0.7, sy - 0.7, 1.4, 1.4);
    g.restore();
  });
}

/** The fuse: the burnt part of the line being drawn, with a flickering flame at its tip. */
export function drawFuse(arena: Arena, g: CanvasRenderingContext2D, s: State, cx: At, cy: At) {
  const c = arena.colors;
  const now = arena.time;
  // The fuse: the burnt part of the line in red, with a flickering flame at its tip.
  const burnt = Math.min(s.trail.length, Math.floor(s.burn));
  if (s.fuse && burnt > 0) {
    g.beginPath();
    g.moveTo(cx(s.start), cy(s.start));
    for (const i of s.trail.slice(0, burnt)) g.lineTo(cx(i), cy(i));
    g.strokeStyle = c.bad;
    g.lineWidth = 3;
    g.stroke();
    const tip = s.trail[burnt - 1];
    g.fillStyle = arena.tone(c.p[0]).glow;
    g.beginPath();
    g.arc(cx(tip), cy(tip), 6 + Math.sin(now * 30) * 1.5, 0, Math.PI * 2);
    g.fill();
    arena.ball(g, cx(tip), cy(tip), 2.6, c.p[0]);
  }
}

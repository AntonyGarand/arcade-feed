/** Hazard art for Dodge, drawn on the arena's canvas. */
import type { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { H, LASER_FIRE_S, W } from './rules';

/** The factory floor: plate height, half the belt's width, the tape's width. */
const PLATE = 50;
const BELT = 48;
const TAPE = 6;

/**
 * The setting: a factory floor of riveted plates with a belt running down the middle (its chevrons drift
 * the way things fall) and warning tape along both walls. All faint: the hazards must pop.
 */
export function factory(arena: Arena, g: CanvasRenderingContext2D) {
  const c = arena.colors;
  const line = alpha(c.fg, arena.dark ? 0.09 : 0.075);
  g.fillStyle = alpha(c.p[1], arena.dark ? 0.12 : 0.1);
  g.fillRect(0, 0, W, H);
  // The belt, a shade darker, with chevrons.
  g.fillStyle = alpha(c.fg, arena.dark ? 0.05 : 0.045);
  g.fillRect(W / 2 - BELT, 0, BELT * 2, H);
  g.strokeStyle = line;
  g.lineWidth = 7;
  g.lineJoin = 'miter';
  const drift = (arena.time * 14) % PLATE;
  g.beginPath();
  for (let y = drift - PLATE; y < H + 20; y += PLATE) {
    g.moveTo(W / 2 - BELT + 14, y);
    g.lineTo(W / 2, y + 16);
    g.lineTo(W / 2 + BELT - 14, y);
  }
  g.stroke();
  // Plates: seams, and a rivet in each corner.
  g.lineWidth = 1.2;
  g.beginPath();
  for (const x of [W / 2 - BELT, W / 2 + BELT]) {
    g.moveTo(x, 0);
    g.lineTo(x, H);
  }
  for (let y = PLATE; y < H; y += PLATE) {
    g.moveTo(0, y);
    g.lineTo(W / 2 - BELT, y);
    g.moveTo(W / 2 + BELT, y);
    g.lineTo(W, y);
  }
  g.stroke();
  g.fillStyle = alpha(c.fg, arena.dark ? 0.2 : 0.16);
  for (let y = 0; y < H; y += PLATE)
    for (const x of [TAPE + 7, W / 2 - BELT - 7, W / 2 + BELT + 7, W - TAPE - 7])
      for (const dy of [8, PLATE - 8]) {
        g.beginPath();
        g.arc(x, y + dy, 1.7, 0, Math.PI * 2);
        g.fill();
      }
  // Warning tape down both sides.
  for (const x of [0, W - TAPE]) {
    g.save();
    g.beginPath();
    g.rect(x, 0, TAPE, H);
    g.clip();
    g.fillStyle = alpha(c.p[3], arena.dark ? 0.4 : 0.55);
    g.fillRect(x, 0, TAPE, H);
    g.strokeStyle = alpha(c.coal, arena.dark ? 0.75 : 0.5);
    g.lineWidth = 5;
    g.beginPath();
    for (let y = -10; y < H + 10; y += 14) {
      g.moveTo(x - 4, y + 10);
      g.lineTo(x + TAPE + 4, y - 2);
    }
    g.stroke();
    g.restore();
  }
}

/** Hazard stripes across a box, in the shaded tone of the hazard. */
export function stripes(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.save();
  g.beginPath();
  g.roundRect(x + 1, y + 1, w - 2, h - 2, arena.r(2));
  g.clip();
  g.strokeStyle = arena.tone(arena.colors.bad).lo;
  g.lineWidth = 3;
  g.beginPath();
  for (let d = -h; d < w; d += 9) {
    g.moveTo(x + d, y + h);
    g.lineTo(x + d + h, y);
  }
  g.stroke();
  g.restore();
}

/** A spinning saw blade of radius r. */
export function saw(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number) {
  const c = arena.colors;
  const t = arena.tone(c.bad);
  g.save();
  g.translate(x, y);
  g.rotate(spin);
  g.beginPath();
  const teeth = 10;
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i * Math.PI) / teeth;
    const rr = i % 2 ? r * 0.74 : r;
    if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.moveTo(rr, 0);
  }
  g.closePath();
  g.fillStyle = c.bad;
  g.fill();
  g.strokeStyle = t.edge;
  g.lineWidth = arena.lw * 0.7;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = t.lo;
  g.beginPath();
  g.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = t.hi;
  g.beginPath();
  g.arc(0, 0, r * 0.16, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** A homing dart pointing where it flies, its eye lit while it still steers. */
export function dart(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, homing: boolean) {
  const c = arena.colors;
  const t = arena.tone(c.bad);
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(r * 1.35, 0);
  g.lineTo(-r * 0.9, r * 0.95);
  g.lineTo(-r * 0.45, 0);
  g.lineTo(-r * 0.9, -r * 0.95);
  g.closePath();
  g.fillStyle = c.bad;
  g.fill();
  g.strokeStyle = t.edge;
  g.lineWidth = arena.lw * 0.7;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = homing ? c.paper : t.lo;
  g.beginPath();
  g.arc(r * 0.25, 0, r * 0.28, 0, Math.PI * 2);
  g.fill();
  if (homing) {
    g.fillStyle = c.coal;
    g.beginPath();
    g.arc(r * 0.32, 0, r * 0.13, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** A bomb with a sparking fuse, blinking faster as it nears the height it bursts at. */
export function bomb(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number, toGo: number) {
  const c = arena.colors;
  const hot = toGo < 60 && Math.floor(arena.time * (toGo < 25 ? 16 : 8)) % 2 === 0;
  arena.ball(g, x, y, r, hot ? c.bad : c.coal);
  g.strokeStyle = c.accent;
  g.lineWidth = arena.lw * 0.6;
  g.beginPath();
  g.moveTo(x + r * 0.4, y - r * 0.8);
  g.quadraticCurveTo(x + r * 0.9, y - r * 1.5, x + r * 1.2, y - r * 1.2);
  g.stroke();
  if (Math.sin(arena.time * 20 + x) > 0) {
    g.fillStyle = c.accent;
    g.fillRect(x + r * 1.1, y - r * 1.4, 3, 3);
  }
  // Where it bursts: a faint ring of the blast it's about to throw.
  if (toGo < 80) {
    g.strokeStyle = c.bad;
    g.lineWidth = arena.lw * 0.6;
    g.globalAlpha = 0.35 * (1 - Math.max(0, toGo) / 80);
    g.setLineDash([3, 4]);
    g.beginPath();
    g.arc(x, y + Math.max(0, toGo), 34, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
  }
}

/**
 * A laser: a dashed, blinking guide while it warms up (blinking faster near the end), then a solid
 * beam that fades out. `k` is seconds since it fired (negative while warning).
 */
export function laser(arena: Arena, g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, on: boolean, k: number) {
  const c = arena.colors;
  const across = w > h;
  if (!on) {
    if (Math.floor(arena.time * (k > -0.35 ? 18 : 8)) % 2) return;
    g.strokeStyle = c.bad;
    g.lineWidth = arena.lw * 0.8;
    g.globalAlpha = 0.75;
    g.setLineDash([6, 5]);
    g.beginPath();
    if (across) {
      g.moveTo(0, y + h / 2);
      g.lineTo(W, y + h / 2);
    } else {
      g.moveTo(x + w / 2, 0);
      g.lineTo(x + w / 2, H);
    }
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 0.12;
    g.fillStyle = c.bad;
    g.fillRect(x, y, w, h);
    g.globalAlpha = 1;
    return;
  }
  const fade = 1 - Math.max(0, k / LASER_FIRE_S - 0.6) * 2;
  g.globalAlpha = 0.35 * fade;
  g.fillStyle = arena.tone(c.bad).glow;
  if (across) g.fillRect(x, y - 5, w, h + 10);
  else g.fillRect(x - 5, y, w + 10, h);
  g.globalAlpha = fade;
  g.fillStyle = c.bad;
  g.fillRect(x, y, w, h);
  g.fillStyle = arena.tone(c.bad).hi;
  if (across) g.fillRect(x, y + h * 0.35, w, h * 0.3);
  else g.fillRect(x + w * 0.35, y, w * 0.3, h);
  g.globalAlpha = 1;
}

import type { Arena, Trace } from '../../kits/arena/arena';
import { alpha, mix } from '../../kits/arena/color';
import { glyphPath } from '../../kits/glyph/glyph';
import { DOOR, GATE_D, GATE_DIRS, GATE_R, ICE, MUD, PIT, WALL } from './maps';
import { BALL_R, BUMPER_R, FALL_S, GOAL_R, H, type State, W } from './rules';

/** Where the board sits on the field: cell size and top-left corner, in world units. */
export interface View {
  c: number;
  ox: number;
  oy: number;
}

export const viewOf = (s: State): View => {
  const c = Math.min(W / s.cols, (H - 8) / s.rows);
  return { c, ox: (W - s.cols * c) / 2, oy: 8 + (H - 8 - s.rows * c) / 2 };
};

const gemTrace: Trace = (g, r) => glyphPath(g, 3, 0, 0, r);

/** The board's floor: pale wood, light enough in dark mode too that pits read as holes. */
const floorOf = (arena: Arena) => {
  const c = arena.colors;
  return arena.dark ? mix(mix(c.cell, c.paper, 0.24), c.p[0], 0.16) : mix(c.paper, c.p[3], 0.2);
};

/** Walls by kind: hedges in the mazes, frosty blocks round the rink, wooden rails elsewhere. */
function wallOf(arena: Arena, s: State): string {
  const c = arena.colors;
  if (s.kind === 'maze' || s.kind === 'dark') return mix(c.p[2], c.coal, arena.dark ? 0.32 : 0.22);
  if (s.kind === 'ice') return mix(c.p[1], c.paper, arena.dark ? 0.25 : 0.4);
  return mix(c.p[0], c.coal, 0.42);
}

/** The board: planks from edge to edge, under everything. */
export function drawFloor(arena: Arena, g: CanvasRenderingContext2D, s: State, v: View) {
  const w = s.cols * v.c;
  const h = s.rows * v.c;
  g.fillStyle = floorOf(arena);
  g.fillRect(v.ox, v.oy, w, h);
  g.strokeStyle = alpha(arena.colors.ink, arena.dark ? 0.07 : 0.06);
  g.lineWidth = 1;
  g.beginPath();
  for (let y = 1; y < s.rows; y++) {
    g.moveTo(v.ox, v.oy + y * v.c);
    g.lineTo(v.ox + w, v.oy + y * v.c);
  }
  g.stroke();
}

/** A pit: a dark hole with a raised rim along every side that isn't more pit (so pits side by side make one hole). */
function drawPit(arena: Arena, g: CanvasRenderingContext2D, s: State, x: number, y: number, px: number, py: number, k: number) {
  const c = arena.colors;
  const pit = (dx: number, dy: number) => {
    const nx = x + dx;
    const ny = y + dy;
    return nx >= 0 && ny >= 0 && nx < s.cols && ny < s.rows && s.tiles[ny * s.cols + nx] === PIT;
  };
  const [up, right, down, left] = [pit(0, -1), pit(1, 0), pit(0, 1), pit(-1, 0)];
  const rad = (a: boolean, b: boolean, r: number) => (a || b ? 0 : r);
  const corners = (r: number) => [rad(up, left, r), rad(up, right, r), rad(down, right, r), rad(down, left, r)];
  const rim = k * 0.12;
  const shape = (e: number, r: number) => {
    const l = left ? 0 : e;
    const t = up ? 0 : e;
    g.beginPath();
    g.roundRect(px + l, py + t, k - l - (right ? -0.3 : e), k - t - (down ? -0.3 : e), corners(r));
  };
  g.fillStyle = mix(c.p[0], c.coal, arena.dark ? 0.1 : 0.35);
  shape(0.5, k * 0.38);
  g.fill();
  g.fillStyle = mix(c.coal, '#000000', 0.45);
  shape(rim, k * 0.3);
  g.fill();
  // The far wall catches a little light, so it looks deep.
  if (up) return;
  g.fillStyle = alpha(c.p[0], 0.28);
  g.beginPath();
  g.roundRect(px + (left ? 0 : rim), py + rim, k - (left ? 0 : rim) - (right ? 0 : rim), k * 0.16, [...corners(k * 0.3).slice(0, 2), 0, 0]);
  g.fill();
}

/** Floors (ice, mud), pits, walls, doors and gates. */
export function drawTiles(arena: Arena, g: CanvasRenderingContext2D, s: State, v: View) {
  const c = arena.colors;
  const { c: k, ox, oy } = v;
  const ice = mix(floorOf(arena), arena.dark ? c.p[1] : c.p[5], arena.dark ? 0.42 : 0.45);
  const mud = mix(c.p[0], c.coal, 0.5);
  for (let y = 0; y < s.rows; y++)
    for (let x = 0; x < s.cols; x++) {
      const t = s.tiles[y * s.cols + x];
      const px = ox + x * k;
      const py = oy + y * k;
      if (t === ICE) {
        g.fillStyle = ice;
        g.fillRect(px, py, k + 0.3, k + 0.3);
        g.strokeStyle = alpha(c.paper, 0.45);
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(px + k * 0.2, py + k * 0.6);
        g.lineTo(px + k * 0.5, py + k * 0.3);
        g.stroke();
      } else if (t === MUD) {
        g.fillStyle = alpha(mud, 0.75);
        g.fillRect(px, py, k + 0.3, k + 0.3);
        g.fillStyle = alpha(c.coal, 0.35);
        for (const [a, b] of [
          [0.3, 0.3],
          [0.7, 0.5],
          [0.4, 0.75],
        ]) {
          g.beginPath();
          g.arc(px + a * k, py + b * k, k * 0.08, 0, Math.PI * 2);
          g.fill();
        }
      } else if (t === PIT) {
        if (s.kind === 'ice') {
          g.fillStyle = ice;
          g.fillRect(px, py, k + 0.3, k + 0.3);
        }
        drawPit(arena, g, s, x, y, px, py, k);
      } else if (t >= GATE_R && t <= GATE_D) {
        const [dx, dy] = GATE_DIRS[t - GATE_R];
        g.save();
        g.translate(px + k / 2, py + k / 2);
        g.rotate(Math.atan2(dy, dx));
        g.strokeStyle = c.good;
        g.lineWidth = Math.max(1.5, k * 0.1);
        g.lineCap = 'round';
        for (let i = 0; i < 2; i++) {
          const ax = -k * 0.2 + i * k * 0.25 + ((arena.time * k * 0.5) % (k * 0.25));
          g.globalAlpha = 0.9 - i * 0.3;
          g.beginPath();
          g.moveTo(ax - k * 0.12, -k * 0.22);
          g.lineTo(ax + k * 0.08, 0);
          g.lineTo(ax - k * 0.12, k * 0.22);
          g.stroke();
        }
        g.restore();
        g.globalAlpha = 1;
        g.lineCap = 'butt';
      }
    }
  // Walls: one bevelled block per horizontal run.
  const wall = wallOf(arena, s);
  for (let y = 0; y < s.rows; y++)
    for (let x = 0; x < s.cols;) {
      if (s.tiles[y * s.cols + x] !== WALL) {
        x++;
        continue;
      }
      let e = x;
      while (e < s.cols && s.tiles[y * s.cols + e] === WALL) e++;
      arena.block(g, ox + x * k, oy + y * k, (e - x) * k, k, wall, 2, false, 0.6);
      x = e;
    }
  for (let y = 0; y < s.rows; y++)
    for (let x = 0; x < s.cols; x++)
      if (s.tiles[y * s.cols + x] === DOOR) {
        const px = ox + x * k;
        const py = oy + y * k;
        arena.block(g, px + 1, py + 1, k - 2, k - 2, c.p[3], 3);
        g.fillStyle = arena.tone(c.p[3]).edge;
        g.beginPath();
        g.arc(px + k / 2, py + k * 0.42, k * 0.12, 0, Math.PI * 2);
        g.fill();
        g.fillRect(px + k * 0.45, py + k * 0.45, k * 0.1, k * 0.25);
      }
}

/** Sliding walls, bumpers, checkpoints, the goal, keys and gems. */
export function drawPieces(arena: Arena, g: CanvasRenderingContext2D, s: State, v: View) {
  const c = arena.colors;
  const { c: k, ox, oy } = v;
  for (const sl of s.slides) {
    const y = oy + sl.y * k;
    g.strokeStyle = alpha(c.ink, 0.25);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(ox + sl.x0 * k, y + k / 2);
    g.lineTo(ox + sl.x1 * k, y + k / 2);
    g.stroke();
    if (sl.at > sl.x0) arena.block(g, ox + sl.x0 * k, y + 1, (sl.at - sl.x0) * k, k - 2, c.p[4], 3);
    if (sl.at + sl.gap < sl.x1) arena.block(g, ox + (sl.at + sl.gap) * k, y + 1, (sl.x1 - sl.at - sl.gap) * k, k - 2, c.p[4], 3);
  }
  for (const b of s.bumpers) {
    const x = ox + (b.x + 0.5) * k;
    const y = oy + (b.y + 0.5) * k;
    const r = BUMPER_R * k * (1 + b.flash * 0.25);
    if (b.flash > 0) {
      g.fillStyle = alpha(c.p[1], 0.35 * b.flash);
      g.beginPath();
      g.arc(x, y, r * 1.8, 0, Math.PI * 2);
      g.fill();
    }
    arena.ball(g, x, y, r, b.flash > 0.3 ? c.accent : c.p[1]);
    g.fillStyle = c.paper;
    g.beginPath();
    g.arc(x, y, r * 0.3, 0, Math.PI * 2);
    g.fill();
  }
  for (const ch of s.checks) {
    const x = ox + ch.x * k;
    const y = oy + ch.y * k;
    g.fillStyle = alpha(ch.on ? c.good : c.muted, 0.22);
    g.fillRect(x + 1, y + 1, k - 2, k - 2);
    g.strokeStyle = c.ink;
    g.lineWidth = arena.lw * 0.6;
    g.beginPath();
    g.moveTo(x + k * 0.35, y + k * 0.85);
    g.lineTo(x + k * 0.35, y + k * 0.15);
    g.stroke();
    const wave = Math.sin(arena.time * 6) * k * 0.04;
    arena.box(g, x + k * 0.35, y + k * 0.15 + wave, k * 0.4, k * 0.28, ch.on ? c.good : c.muted, 1, false);
  }
  // The goal: a hole in a green collar (pits have none), with a pulsing ring.
  const gx = ox + (s.goal.x + 0.5) * k;
  const gy = oy + (s.goal.y + 0.5) * k;
  const pulse = 0.5 + 0.5 * Math.sin(arena.time * 4);
  g.strokeStyle = c.good;
  g.globalAlpha = 0.4 + 0.5 * pulse;
  g.lineWidth = arena.lw;
  g.beginPath();
  g.arc(gx, gy, GOAL_R * k * (1.1 + 0.25 * pulse), 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
  arena.disc(g, gx, gy, GOAL_R * k * 1.12, c.good);
  arena.disc(g, gx, gy, GOAL_R * k * 0.78, c.coal);
  for (const q of s.keys) {
    if (q.got) continue;
    const x = ox + q.x * k;
    const y = oy + q.y * k + Math.sin(arena.time * 3 + q.x) * k * 0.05;
    const t = arena.tone(c.p[3]);
    g.strokeStyle = t.edge;
    g.lineWidth = arena.lw * 0.6;
    g.fillStyle = t.base;
    g.beginPath();
    g.arc(x - k * 0.12, y, k * 0.16, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillRect(x, y - k * 0.04, k * 0.3, k * 0.09);
    g.fillRect(x + k * 0.18, y, k * 0.06, k * 0.14);
  }
  for (const q of s.gems) {
    if (q.got) continue;
    const bob = Math.sin(arena.time * 3 + q.x * 2 + q.y) * k * 0.05;
    arena.gem(g, ox + q.x * k, oy + q.y * k + bob, k * 0.3, c.p[4], gemTrace, true, 1, Math.sin(arena.time * 2 + q.y) * 0.2);
  }
}

/** The marble (sinking into a pit while it falls; see-through while it floats as a ghost). */
export function drawBall(arena: Arena, g: CanvasRenderingContext2D, s: State, v: View) {
  const c = arena.colors;
  const { c: k, ox, oy } = v;
  if (s.falling > 0) {
    const f = s.falling / FALL_S;
    arena.ball(g, ox + s.fallAt.x * k, oy + s.fallAt.y * k, BALL_R * k * f, c.accent, false);
    return;
  }
  const x = ox + s.x * k;
  const y = oy + s.y * k;
  if (s.magnet > 0) {
    g.strokeStyle = alpha(c.p[4], 0.5);
    g.lineWidth = 1;
    g.setLineDash([3, 4]);
    g.beginPath();
    g.arc(x, y, k * (1.2 + 0.3 * Math.sin(arena.time * 8)), 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
  if (s.ghost > 0) {
    g.fillStyle = alpha(c.paper, 0.35);
    g.beginPath();
    g.arc(x, y, BALL_R * k * 1.7, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = s.ghost < 1.2 && Math.floor(s.ghost * 8) % 2 ? 0.9 : 0.6;
  }
  arena.ball(g, x, y, BALL_R * k, c.accent);
  g.globalAlpha = 1;
}

/** The dark: everything beyond the light around the ball fades out; the goal still glows. */
export function drawDark(arena: Arena, g: CanvasRenderingContext2D, s: State, v: View) {
  if (!s.light) return;
  const c = arena.colors;
  const { c: k, ox, oy } = v;
  const bx = ox + (s.falling > 0 ? s.fallAt.x : s.x) * k;
  const by = oy + (s.falling > 0 ? s.fallAt.y : s.y) * k;
  const r = s.light * k;
  const grad = g.createRadialGradient(bx, by, r * 0.45, bx, by, r);
  const shade = arena.dark ? c.bg : c.coal;
  grad.addColorStop(0, alpha(shade, 0));
  grad.addColorStop(1, alpha(shade, 0.95));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  const gx = ox + (s.goal.x + 0.5) * k;
  const gy = oy + (s.goal.y + 0.5) * k;
  g.globalAlpha = 0.35 + 0.3 * Math.sin(arena.time * 3);
  g.strokeStyle = c.good;
  g.lineWidth = arena.lw;
  g.beginPath();
  g.arc(gx, gy, GOAL_R * k * 1.3, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
}

/** The clock along the top, and the stick under the finger while tilting by touch. */
export function drawHud(
  arena: Arena,
  g: CanvasRenderingContext2D,
  s: State,
  stick: { x: number; y: number; px: number; py: number } | null,
) {
  const c = arena.colors;
  const f = Math.max(0, s.left / s.limit);
  g.fillStyle = alpha(c.ink, 0.12);
  g.fillRect(0, 0, W, 5);
  g.fillStyle = f < 0.2 ? c.bad : c.accent;
  g.fillRect(0, 0, W * f, 5);
  if (s.combo.count > 1) {
    g.fillStyle = c.p[4];
    g.fillRect(0, 5, W * s.combo.heat, 2);
  }
  if (stick) {
    g.strokeStyle = alpha(c.ink, 0.35);
    g.lineWidth = arena.lw * 0.7;
    g.beginPath();
    g.arc(stick.x, stick.y, 30, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = alpha(c.accent, 0.6);
    g.beginPath();
    g.arc(stick.px, stick.py, 9, 0, Math.PI * 2);
    g.fill();
  }
}

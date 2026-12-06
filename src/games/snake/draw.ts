/** Snake field pieces drawn on the arena: portals, gates, mushrooms, the rival snake and beetles. */
import type { Arena } from '../../kits/arena/arena';
import { DX, DY } from '../../kits/gesture/gesture';
import { COLS } from './grid';
import { GATE_WARN, type State } from './rules';

export const CELL = 20;
export const cx = (i: number) => (i % COLS) * CELL + CELL / 2;
export const cy = (i: number) => Math.floor(i / COLS) * CELL + CELL / 2;

/** A portal: a swirl of rings in its pair's colour. */
export function drawPortal(arena: Arena, g: CanvasRenderingContext2D, i: number, col: string) {
  const x = cx(i);
  const y = cy(i);
  const tone = arena.tone(col);
  g.fillStyle = tone.glow;
  g.beginPath();
  g.arc(x, y, CELL * (0.58 + 0.05 * Math.sin(arena.time * 4)), 0, Math.PI * 2);
  g.fill();
  arena.ball(g, x, y, CELL * 0.42, col, false);
  g.strokeStyle = tone.edge;
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    const a = arena.time * (2.4 + k * 0.6) + (k * Math.PI * 2) / 3;
    g.beginPath();
    g.arc(x, y, CELL * (0.1 + k * 0.1), a, a + Math.PI * 1.1);
    g.stroke();
  }
  g.lineCap = 'butt';
}

/** A gate: a dashed frame while open (blinking before it shuts), a solid barred block when shut. */
export function drawGate(arena: Arena, s: State, g: CanvasRenderingContext2D, i: number) {
  const c = arena.colors;
  const x = (i % COLS) * CELL;
  const y = Math.floor(i / COLS) * CELL;
  if (s.shut[i]) {
    arena.block(g, x + 1, y + 1, CELL - 2, CELL - 2, c.p[4], 3);
    g.strokeStyle = arena.tone(c.p[4]).edge;
    g.lineWidth = 1.2;
    g.beginPath();
    for (const k of [0.33, 0.66]) {
      g.moveTo(x + CELL * k, y + 3);
      g.lineTo(x + CELL * k, y + CELL - 3);
    }
    g.stroke();
    return;
  }
  const warn = s.gateIn <= GATE_WARN && Math.sin(arena.time * 22) > 0;
  g.strokeStyle = warn ? c.bad : c.p[4];
  g.globalAlpha = warn ? 0.9 : 0.45;
  g.lineWidth = 1.5;
  g.setLineDash([3, 3]);
  g.strokeRect(x + 2.5, y + 2.5, CELL - 5, CELL - 5);
  g.setLineDash([]);
  g.globalAlpha = 1;
}

/** A mushroom: a spotted cap on a pale stem. Deadly. */
export function drawSpore(arena: Arena, g: CanvasRenderingContext2D, i: number) {
  const c = arena.colors;
  const x = cx(i);
  const y = cy(i);
  const tone = arena.tone(c.bad);
  g.fillStyle = c.paper;
  g.strokeStyle = tone.edge;
  g.lineWidth = 1;
  g.beginPath();
  g.rect(x - 2.5, y - 1, 5, CELL * 0.38);
  g.fill();
  g.stroke();
  g.fillStyle = tone.base;
  g.beginPath();
  g.arc(x, y, CELL * 0.42, Math.PI, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = c.paper;
  for (const [dx, dy] of [
    [-0.2, -0.15],
    [0.15, -0.25],
    [0.25, -0.08],
  ]) {
    g.beginPath();
    g.arc(x + dx * CELL, y + dy * CELL, 1.6, 0, Math.PI * 2);
    g.fill();
  }
}

/** The rival snake: a tube in its own colour with a head and beady eyes, heading for your pellet. */
export function drawRival(arena: Arena, s: State, g: CanvasRenderingContext2D) {
  const c = arena.colors;
  const col = c.p[1];
  const tone = arena.tone(col);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  s.rival.forEach((i, k) => (k ? g.lineTo(cx(i), cy(i)) : g.moveTo(cx(i), cy(i))));
  g.strokeStyle = tone.edge;
  g.lineWidth = CELL * 0.66;
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = CELL * 0.66 - arena.lw * 1.5;
  g.stroke();
  g.lineCap = 'butt';
  const h = s.rival[0];
  arena.ball(g, cx(h), cy(h), CELL * 0.46, col);
  const n = s.rival[1] ?? h;
  const dx = Math.sign(cx(h) - cx(n));
  const dy = Math.sign(cy(h) - cy(n));
  for (const side of [-1, 1]) {
    const ex = cx(h) + dx * 2.5 + dy * side * 3.5;
    const ey = cy(h) + dy * 2.5 + dx * side * 3.5;
    g.fillStyle = c.paper;
    g.beginPath();
    g.arc(ex, ey, 2.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = c.coal;
    g.beginPath();
    g.arc(ex + dx, ey + dy, 1.2, 0, Math.PI * 2);
    g.fill();
  }
}

/** A beetle: a shiny shell split down the back, spots and scuttling legs, facing where it crawls. */
export function drawBeetle(arena: Arena, g: CanvasRenderingContext2D, at: number, dir: number) {
  const c = arena.colors;
  const x = cx(at);
  const y = cy(at);
  const dx = DX[dir];
  const dy = DY[dir];
  const tone = arena.tone(c.bad);
  const wig = Math.sin(arena.time * 18) * 1.5;
  g.strokeStyle = tone.edge;
  g.lineWidth = 1.2;
  g.lineCap = 'round';
  g.beginPath();
  for (const k of [-0.3, 0, 0.3])
    for (const side of [-1, 1]) {
      const bx = x + dx * k * CELL;
      const by = y + dy * k * CELL;
      g.moveTo(bx, by);
      g.lineTo(bx - dy * side * CELL * 0.46 + dx * wig * side, by + dx * side * CELL * 0.46 + dy * wig * side);
    }
  g.stroke();
  g.fillStyle = c.coal;
  g.beginPath();
  g.arc(x + dx * CELL * 0.32, y + dy * CELL * 0.32, CELL * 0.17, 0, Math.PI * 2);
  g.fill();
  arena.ball(g, x - dx * 1.5, y - dy * 1.5, CELL * 0.36, c.bad);
  g.beginPath();
  g.moveTo(x + dx * CELL * 0.16, y + dy * CELL * 0.16);
  g.lineTo(x - dx * CELL * 0.46, y - dy * CELL * 0.46);
  g.stroke();
  g.lineCap = 'butt';
  g.fillStyle = c.coal;
  for (const [k, side] of [
    [-0.05, 1],
    [-0.05, -1],
    [-0.3, 1],
    [-0.3, -1],
  ]) {
    g.beginPath();
    g.arc(x + dx * k * CELL - dy * side * 3, y + dy * k * CELL + dx * side * 3, 1.4, 0, Math.PI * 2);
    g.fill();
  }
}

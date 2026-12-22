import type { Arena } from '../../kits/arena/arena';
import { alpha, mix } from '../../kits/arena/color';
import { colOf, COLS, rowOf, ROWS } from './map';
import { CREEPS, TOWERS, type Creep, type State, type Tower, type TowerType } from './rules';

/** World units per cell, and the HUD strip above the field. */
export const CELL = 36;
export const TOP = 30;
export const W = COLS * CELL;
export const H = TOP + ROWS * CELL;

/** World position of a point in cell units. */
export const wx = (x: number) => x * CELL;
export const wy = (y: number) => TOP + y * CELL;
/** Centre of a cell, in world units. */
export const cellX = (i: number) => (colOf(i) + 0.5) * CELL;
export const cellY = (i: number) => TOP + (rowOf(i) + 0.5) * CELL;

/** Each tower's colour: bolt blue, frost cyan, mortar orange. */
export const towerColor = (a: Arena, t: TowerType) => ({ bolt: a.colors.p[1], frost: a.colors.p[5], splash: a.colors.p[0] })[t];

/** Each creep's colour. */
export function creepColor(a: Arena, c: Creep['type']) {
  const p = a.colors.p;
  return { runner: p[2], swift: p[6], brute: mix(a.colors.muted, p[4], 0.45), flyer: p[3], boss: a.colors.bad }[c];
}

/** The road's sand tone, a little darker in dark themes. */
const sand = (a: Arena) => mix(a.colors.p[3], a.colors.cellAlt, a.dark ? 0.72 : 0.55);

/** Is the map cell at (c, r) part of the road (any gate state)? */
const isRoad = (s: State, c: number, r: number) => c >= 0 && r >= 0 && c < COLS && r < ROWS && 'SE=ab'.includes(s.level.rows[r][c]);

/** The field: grass, scenery, the road (gates open or shut), flight lines, entrances and the keep. */
export function drawMap(a: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = a.colors;
  a.field(g, 0, TOP, W, ROWS * CELL, CELL / 2, 0, false);
  const road = sand(a);
  const tone = a.tone(road);
  // Road: a rounded band joining every road cell to its road neighbours.
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? road : tone.edge;
    g.lineWidth = pass ? CELL * 0.62 : CELL * 0.62 + a.lw * 1.6;
    g.lineCap = 'round';
    g.beginPath();
    for (let r = 0; r < ROWS; r++)
      for (let k = 0; k < COLS; k++) {
        if (!isRoad(s, k, r)) continue;
        const x = (k + 0.5) * CELL;
        const y = TOP + (r + 0.5) * CELL;
        g.moveTo(x, y);
        g.lineTo(x + 0.01, y);
        if (isRoad(s, k + 1, r)) {
          g.moveTo(x, y);
          g.lineTo(x + CELL, y);
        }
        if (isRoad(s, k, r + 1)) {
          g.moveTo(x, y);
          g.lineTo(x, y + CELL);
        }
      }
    g.stroke();
  }
  g.lineCap = 'butt';
  // Cobbles along the road.
  g.fillStyle = tone.lo;
  for (let r = 0; r < ROWS; r++)
    for (let k = 0; k < COLS; k++) {
      if (!isRoad(s, k, r)) continue;
      const x = (k + 0.5) * CELL;
      const y = TOP + (r + 0.5) * CELL;
      g.globalAlpha = 0.35;
      g.beginPath();
      g.arc(x - 6, y - 4, 1.6, 0, Math.PI * 2);
      g.arc(x + 5, y + 5, 1.3, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
  // Shut gates: a barrier across the road.
  for (let r = 0; r < ROWS; r++)
    for (let k = 0; k < COLS; k++) {
      const ch = s.level.rows[r][k];
      if (ch !== 'a' && ch !== 'b') continue;
      const shut = (ch === 'a' ? 0 : 1) !== s.gate;
      const x = (k + 0.5) * CELL;
      const y = TOP + (r + 0.5) * CELL;
      if (!shut) {
        g.strokeStyle = alpha(c.p[0], 0.55);
        g.lineWidth = 1.2;
        g.setLineDash([3, 3]);
        g.strokeRect(x - CELL * 0.31, y - CELL * 0.31, CELL * 0.62, CELL * 0.62);
        g.setLineDash([]);
        continue;
      }
      g.globalAlpha = 0.85;
      a.block(g, x - CELL * 0.34, y - CELL * 0.34, CELL * 0.68, CELL * 0.68, mix(c.muted, c.cellAlt, 0.35), 3, false, 0.6);
      g.globalAlpha = 1;
      g.strokeStyle = c.bad;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(x - CELL * 0.22, y - CELL * 0.22);
      g.lineTo(x + CELL * 0.22, y + CELL * 0.22);
      g.moveTo(x + CELL * 0.22, y - CELL * 0.22);
      g.lineTo(x - CELL * 0.22, y + CELL * 0.22);
      g.stroke();
    }
  // Scenery.
  for (let r = 0; r < ROWS; r++)
    for (let k = 0; k < COLS; k++) {
      const ch = s.level.rows[r][k];
      const x = (k + 0.5) * CELL;
      const y = TOP + (r + 0.5) * CELL;
      if (ch === '~') {
        g.fillStyle = alpha(c.p[1], a.dark ? 0.35 : 0.3);
        g.fillRect(k * CELL, TOP + r * CELL, CELL, CELL);
        g.strokeStyle = alpha(c.p[1], 0.6);
        g.lineWidth = 1.2;
        g.beginPath();
        for (const dy of [-6, 5]) {
          g.moveTo(x - 10, y + dy);
          g.quadraticCurveTo(x - 5, y + dy - 3, x, y + dy);
          g.quadraticCurveTo(x + 5, y + dy + 3, x + 10, y + dy);
        }
        g.stroke();
      } else if (ch === '^') {
        a.block(g, x - 11, y - 5, 14, 12, mix(c.muted, c.cellAlt, 0.3), 4);
        a.block(g, x - 1, y - 9, 12, 16, mix(c.muted, c.cellAlt, 0.15), 4);
      } else if (ch === '*') {
        g.fillStyle = mix(c.p[0], c.coal, 0.45);
        g.fillRect(x - 2, y + 2, 4, 10);
        a.ball(g, x, y - 3, 10, mix(c.p[2], c.coal, a.dark ? 0.35 : 0.2));
      }
    }
}

/** Dashed flight lines from each entrance to the keep (flyers take them). */
export function drawFlight(a: Arena, g: CanvasRenderingContext2D, s: State) {
  g.strokeStyle = alpha(a.colors.p[3], 0.55);
  g.lineWidth = 1.5;
  g.setLineDash([4, 6]);
  g.lineDashOffset = -a.time * 12;
  g.beginPath();
  for (const e of s.level.entrances) {
    g.moveTo(cellX(e), cellY(e));
    g.lineTo(cellX(s.level.exit), cellY(s.level.exit));
  }
  g.stroke();
  g.setLineDash([]);
  g.lineDashOffset = 0;
}

/** Entrances (dark burrows) and the keep (a little castle with a flag). */
export function drawEnds(a: Arena, g: CanvasRenderingContext2D, s: State, hurt: number) {
  const c = a.colors;
  for (const e of s.level.entrances) {
    const x = cellX(e);
    const y = cellY(e);
    g.fillStyle = mix(c.coal, c.cellAlt, 0.25);
    g.strokeStyle = c.ink;
    g.lineWidth = a.lw * 0.7;
    g.beginPath();
    g.ellipse(x, y, CELL * 0.4, CELL * 0.32, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = c.bad;
    const blink = Math.sin(a.time * 3 + e) > 0.9 ? 0.3 : 1.6;
    g.fillRect(x - 6, y - 2, 3, blink);
    g.fillRect(x + 3, y - 2, 3, blink);
  }
  const x = cellX(s.level.exit);
  const y = cellY(s.level.exit);
  const wall = hurt > 0 ? mix(c.accent, c.bad, Math.min(1, hurt * 2)) : c.accent;
  a.block(g, x - 14, y - 10, 28, 22, wall, 2);
  // Crenellations, door and flag.
  for (const dx of [-14, -4, 6]) a.block(g, x + dx, y - 16, 8, 7, wall, 1, false, 0.4);
  g.fillStyle = c.coal;
  g.beginPath();
  g.roundRect(x - 4, y + 1, 8, 11, [4, 4, 0, 0]);
  g.fill();
  g.strokeStyle = c.ink;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(x, y - 16);
  g.lineTo(x, y - 30);
  g.stroke();
  const wave = Math.sin(a.time * 6) * 2;
  g.fillStyle = c.bad;
  g.beginPath();
  g.moveTo(x, y - 30);
  g.quadraticCurveTo(x + 6, y - 28 + wave, x + 12, y - 27);
  g.lineTo(x, y - 23);
  g.closePath();
  g.fill();
}

/** An empty build spot: a stone ring that glows when you can afford a tower. */
export function drawSpot(a: Arena, g: CanvasRenderingContext2D, cell: number, can: boolean, selected: boolean) {
  const c = a.colors;
  const x = cellX(cell);
  const y = cellY(cell);
  g.fillStyle = alpha(c.ink, a.dark ? 0.25 : 0.1);
  g.beginPath();
  g.arc(x, y, CELL * 0.36, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = selected ? c.accent : can ? alpha(c.fg, 0.55 + 0.2 * Math.sin(a.time * 3)) : alpha(c.muted, 0.6);
  g.lineWidth = selected ? 2.4 : 1.4;
  g.setLineDash(selected ? [] : [3.5, 3]);
  g.beginPath();
  g.arc(x, y, CELL * 0.36, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  if (can && !selected) {
    g.fillStyle = alpha(c.fg, 0.5);
    g.fillRect(x - 4, y - 0.8, 8, 1.6);
    g.fillRect(x - 0.8, y - 4, 1.6, 8);
  }
}

/** A tower: a stone base, its weapon (crystal, snow orb or mortar barrel) and pips for its level. */
export function drawTower(a: Arena, g: CanvasRenderingContext2D, t: Tower, x: number, y: number, scale = 1, overcharge = false) {
  const c = a.colors;
  const col = towerColor(a, t.type);
  const r = CELL * 0.42 * scale;
  a.block(g, x - r, y - r * 0.55, r * 2, r * 1.35, mix(c.muted, c.cellAlt, a.dark ? 0.45 : 0.25), 4);
  const kick = t.fired < 0.12 ? (1 - t.fired / 0.12) * 2.5 : 0;
  if (t.type === 'bolt') {
    // A crystal spire.
    const h = r * (0.95 + t.lvl * 0.12);
    a.gem(
      g,
      x,
      y - r * 0.35,
      h,
      col,
      (gg, rr) => {
        gg.beginPath();
        gg.moveTo(0, -rr);
        gg.lineTo(rr * 0.42, 0);
        gg.lineTo(0, rr * 0.45);
        gg.lineTo(-rr * 0.42, 0);
        gg.closePath();
      },
      true,
      1 + kick * 0.04,
    );
  } else if (t.type === 'frost') {
    a.ball(g, x, y - r * 0.3, r * (0.6 + t.lvl * 0.06), col);
    g.strokeStyle = c.paper;
    g.lineWidth = 1.3;
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const ang = (k * Math.PI) / 3 + a.time * 0.6;
      const rr = r * 0.4;
      g.moveTo(x + Math.cos(ang) * rr, y - r * 0.3 + Math.sin(ang) * rr);
      g.lineTo(x - Math.cos(ang) * rr, y - r * 0.3 - Math.sin(ang) * rr);
    }
    g.stroke();
  } else {
    // A squat mortar, its barrel turned towards the last target.
    const ang = t.angle;
    const bx = x + Math.cos(ang) * (r * 0.35 - kick);
    const by = y - r * 0.4 + Math.sin(ang) * (r * 0.35 - kick) * 0.6;
    g.strokeStyle = a.tone(col).edge;
    g.lineWidth = r * 0.62 + 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y - r * 0.3);
    g.lineTo(bx, by);
    g.stroke();
    g.strokeStyle = col;
    g.lineWidth = r * 0.62 - 1;
    g.stroke();
    g.lineCap = 'butt';
    a.ball(g, x, y - r * 0.25, r * 0.5, col);
  }
  // Level pips.
  for (let k = 0; k < t.lvl; k++) {
    g.fillStyle = overcharge ? c.p[3] : c.paper;
    g.strokeStyle = c.ink;
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(x - (t.lvl - 1) * 3.5 + k * 7, y + r * 0.55, 2.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}

/** A creep: its body by type, eyes facing its way, a health bar once hurt, frost when chilled. */
export function drawCreep(a: Arena, g: CanvasRenderingContext2D, cr: Creep, dir: number, frozen: boolean) {
  const c = a.colors;
  const spec = CREEPS[cr.type];
  const x = wx(cr.x);
  const bob = Math.sin(a.time * 10 + cr.id) * (spec.air ? 2.5 : 1);
  const y = wy(cr.y) + bob;
  const col = creepColor(a, cr.type);
  const r = { runner: 8, swift: 6, brute: 10, flyer: 8, boss: 14 }[cr.type];
  if (spec.air) {
    // Shadow on the ground, and flapping wings.
    g.fillStyle = alpha(c.ink, 0.18);
    g.beginPath();
    g.ellipse(x, wy(cr.y) + 12, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
    g.fill();
    const flap = Math.sin(a.time * 18 + cr.id) * 5;
    g.fillStyle = a.tone(col).hi;
    g.strokeStyle = a.tone(col).edge;
    g.lineWidth = 1;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(x + side * r * 0.5, y);
      g.quadraticCurveTo(x + side * r * 1.6, y - 6 - flap, x + side * r * 1.5, y + 2);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }
  if (cr.type === 'brute') a.block(g, x - r, y - r, r * 2, r * 2, col, 4);
  else if (cr.type === 'swift') {
    g.save();
    g.translate(x, y);
    g.rotate(dir);
    g.scale(1.35, 0.85);
    a.ball(g, 0, 0, r, col);
    g.restore();
  } else a.ball(g, x, y, r, col);
  if (cr.type === 'brute' || cr.type === 'boss') {
    // Armour plates.
    g.strokeStyle = a.tone(col).edge;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(x - r * 0.7, y + r * 0.2);
    g.lineTo(x + r * 0.7, y + r * 0.2);
    g.stroke();
    g.fillStyle = mix(c.muted, c.paper, 0.4);
    g.fillRect(x - r * 0.55, y + r * 0.3, r * 1.1, r * 0.25);
  }
  if (cr.type === 'boss') {
    // A spiky crown.
    g.fillStyle = c.p[3];
    g.strokeStyle = c.ink;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x - 9, y - r + 3);
    g.lineTo(x - 9, y - r - 6);
    g.lineTo(x - 4, y - r - 1);
    g.lineTo(x, y - r - 8);
    g.lineTo(x + 4, y - r - 1);
    g.lineTo(x + 9, y - r - 6);
    g.lineTo(x + 9, y - r + 3);
    g.closePath();
    g.fill();
    g.stroke();
  }
  // Eyes looking where it walks.
  const ex = Math.cos(dir) * r * 0.25;
  const ey = Math.sin(dir) * r * 0.25;
  for (const side of [-1, 1]) {
    const px = x + ex + side * r * 0.32;
    const py = y + ey - r * 0.15;
    g.fillStyle = c.paper;
    g.beginPath();
    g.arc(px, py, r * 0.24, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = c.coal;
    g.beginPath();
    g.arc(px + Math.cos(dir) * r * 0.08, py + Math.sin(dir) * r * 0.08, r * 0.12, 0, Math.PI * 2);
    g.fill();
  }
  if (cr.hit < 0.08) {
    g.fillStyle = alpha(c.paper, 0.6);
    g.beginPath();
    g.arc(x, y, r + 1, 0, Math.PI * 2);
    g.fill();
  }
  if (cr.chill > 0 || frozen) {
    g.strokeStyle = alpha(c.p[5], 0.9);
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, r + 3, 0, Math.PI * 2);
    g.stroke();
  }
  if (cr.hp < cr.max) {
    const bw = r * 2 + 4;
    g.fillStyle = alpha(c.ink, 0.55);
    g.fillRect(x - bw / 2, y - r - 7, bw, 3.5);
    g.fillStyle = cr.hp / cr.max > 0.4 ? c.good : c.bad;
    g.fillRect(x - bw / 2, y - r - 7, (bw * Math.max(0, cr.hp)) / cr.max, 3.5);
  }
}

/** The reach of a tower type at a level, as a soft disc around (x, y). */
export function drawRange(a: Arena, g: CanvasRenderingContext2D, x: number, y: number, type: TowerType, lvl: number) {
  const r = TOWERS[type].range[lvl - 1] * CELL;
  const col = towerColor(a, type);
  g.fillStyle = alpha(col, 0.14);
  g.strokeStyle = alpha(col, 0.7);
  g.lineWidth = 1.5;
  g.setLineDash([5, 4]);
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.setLineDash([]);
}

/** A small coin, for gold amounts. */
export function drawCoin(a: Arena, g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  a.ball(g, x, y, r, a.colors.p[3], false);
  g.fillStyle = a.tone(a.colors.p[3]).lo;
  g.fillRect(x - r * 0.15, y - r * 0.5, r * 0.3, r);
}

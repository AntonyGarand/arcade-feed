/** Duel's court and mid-field pieces: blocks, bumpers, stars, portals and wind, and how the ball flies among them. */
import type { Rng } from '../../core/rng';
import { type Layout, PACK_COLS, PACK_ROW, PACK_TOP } from './pack';

/** Playfield in world units (the canvas scales it to the card). */
export const W = 300;
export const H = 400;
export const BALL_R = 6;

export interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Sideways sway (0 = still) around `x0`, and which way it starts. */
  amp: number;
  x0: number;
  phase: number;
}

/** A round bumper in mid-field: the ball bounces straight off it. */
export interface Bumper {
  x: number;
  y: number;
  r: number;
}

/** A bonus star: send the ball through it (after your hit) for points and a combo step. */
export interface Target {
  x: number;
  y: number;
  r: number;
  /** Seconds before it shows up again after being taken (0 = up). */
  cool: number;
}

/** One end of a portal pair: a ball that enters one leaves the other, same speed and heading. */
export interface Portal {
  x: number;
  y: number;
  r: number;
}
export const PORTAL_R = 13;

/** Sideways wind on the ball: its strength (units/s²) swings with time. */
export interface Wind {
  amp: number;
  phase: number;
}

/** What the ball flies through. */
export interface Field {
  blocks: Block[];
  bumpers: Bumper[];
  portals: Portal[];
  wind: Wind | null;
}

export type Ball = { bx: number; by: number; vx: number; vy: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The wind's push at time `t`. */
export const windAt = (w: Wind | null, t: number) => (w ? w.amp * Math.sin(t * 0.7 + w.phase) : 0);

/** Up to `n` spots in mid-field, at least `gap` apart and clear of the serve spot. */
export function spots(rng: Rng, n: number, gap: number, xm: number, y0: number, y1: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let tries = 0; out.length < n && tries < 400; tries++) {
    const p = { x: rng.int(xm, W - xm), y: rng.int(y0, y1) };
    if (Math.hypot(p.x - W / 2, p.y - H / 2) < 48) continue;
    if (out.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < gap)) continue;
    out.push(p);
  }
  return out;
}

/** Where a block sits at time `t` (some sway). */
export function blockAt(b: Block, t: number): Block {
  if (!b.amp) return b;
  return { ...b, x: b.x0 - b.w / 2 + Math.sin(t * 0.9 + b.phase) * b.amp };
}

/** A hand-made mid-field: runs of `#` or `~` become blocks, plus its bumpers, stars and portals. */
export function packField(l: Layout) {
  const blocks: Block[] = [];
  const bumpers: Bumper[] = [];
  const targets: Target[] = [];
  const portals: Portal[] = [];
  const cw = W / PACK_COLS;
  l.map.forEach((row, r) => {
    const y = PACK_TOP + r * PACK_ROW;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      const x = (c + 0.5) * cw;
      if (ch === 'o') bumpers.push({ x, y, r: 12 });
      else if (ch === '*') targets.push({ x, y, r: 11, cool: 0 });
      else if (ch === '@') portals.push({ x, y, r: PORTAL_R });
      else if (ch === '#' || ch === '~') {
        let end = c;
        while (row[end + 1] === ch) end++;
        const w = (end - c + 1) * cw;
        const x0 = c * cw + w / 2;
        blocks.push({ x: c * cw, y: y - 7, w, h: 14, amp: ch === '~' ? 40 : 0, x0, phase: r < 3 ? 0 : Math.PI });
        c = end;
      }
    }
  });
  return { blocks, bumpers, targets, portals };
}

/** Bounce a ball off the block if they overlap (along the axis it went in least). True on a hit. */
function bounceBlock(o: Ball, b: Block): boolean {
  const nx = clamp(o.bx, b.x, b.x + b.w);
  const ny = clamp(o.by, b.y, b.y + b.h);
  if ((o.bx - nx) ** 2 + (o.by - ny) ** 2 > BALL_R * BALL_R) return false;
  const overX = Math.min(o.bx + BALL_R - b.x, b.x + b.w - (o.bx - BALL_R));
  const overY = Math.min(o.by + BALL_R - b.y, b.y + b.h - (o.by - BALL_R));
  if (overX < overY) {
    o.vx = o.bx < b.x + b.w / 2 ? -Math.abs(o.vx) : Math.abs(o.vx);
    o.bx = o.bx < b.x + b.w / 2 ? b.x - BALL_R : b.x + b.w + BALL_R;
  } else {
    o.vy = o.by < b.y + b.h / 2 ? -Math.abs(o.vy) : Math.abs(o.vy);
    o.by = o.by < b.y + b.h / 2 ? b.y - BALL_R : b.y + b.h + BALL_R;
  }
  return true;
}

/** Bounce a ball straight off a round bumper (same speed, never too flat). True on a hit. */
function bounceBumper(o: Ball, b: Bumper): boolean {
  const dx = o.bx - b.x;
  const dy = o.by - b.y;
  const dist = Math.hypot(dx, dy);
  const reach = b.r + BALL_R;
  if (dist >= reach || dist === 0) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  o.bx = b.x + nx * reach;
  o.by = b.y + ny * reach;
  const dot = o.vx * nx + o.vy * ny;
  if (dot >= 0) return false;
  const sp = Math.hypot(o.vx, o.vy);
  o.vx -= 2 * dot * nx;
  o.vy -= 2 * dot * ny;
  keepUpright(o, sp, nx, ny);
  return true;
}

/** Keep the ball heading for an end: at least a third of its speed goes up or down. */
function keepUpright(o: Ball, sp: number, nx = 0, ny = 0) {
  const minVy = sp * 0.35;
  if (Math.abs(o.vy) < minVy) {
    o.vy = (o.vy < 0 || (o.vy === 0 && ny < 0) ? -1 : 1) * minVy;
    o.vx = (Math.sign(o.vx) || Math.sign(nx) || 1) * Math.sqrt(sp * sp - minVy * minVy);
  }
}

/** Through a portal: out of its twin, just past its rim, same heading. True when it went through. */
function warp(o: Ball, ps: Portal[]): Portal | null {
  if (ps.length < 2) return null;
  for (const [i, p] of ps.entries()) {
    if (Math.hypot(o.bx - p.x, o.by - p.y) >= p.r) continue;
    const out = ps[1 - i];
    const sp = Math.hypot(o.vx, o.vy) || 1;
    o.bx = clamp(out.x + (o.vx / sp) * (out.r + BALL_R + 1), BALL_R, W - BALL_R);
    o.by = out.y + (o.vy / sp) * (out.r + BALL_R + 1);
    return out;
  }
  return null;
}

/** Move a ball by `dt` against the side walls, blocks, bumpers and portals, in the wind: what it hit, or null. */
export function fly(o: Ball, dt: number, f: Field, t: number): 'wall' | Bumper | Portal | null {
  if (f.wind) {
    // The wind pushes sideways without changing the ball's speed much (capped so it never goes flat).
    const sp = Math.hypot(o.vx, o.vy);
    o.vx += windAt(f.wind, t) * dt;
    const k = sp / (Math.hypot(o.vx, o.vy) || 1);
    o.vx *= k;
    o.vy *= k;
    keepUpright(o, sp);
  }
  o.bx += o.vx * dt;
  o.by += o.vy * dt;
  let hit: 'wall' | Bumper | Portal | null = null;
  if (o.bx < BALL_R) {
    o.bx = BALL_R;
    o.vx = Math.abs(o.vx);
    hit = 'wall';
  } else if (o.bx > W - BALL_R) {
    o.bx = W - BALL_R;
    o.vx = -Math.abs(o.vx);
    hit = 'wall';
  }
  for (const b of f.blocks) if (bounceBlock(o, blockAt(b, t))) hit = 'wall';
  for (const b of f.bumpers) if (bounceBumper(o, b)) hit = b;
  return warp(o, f.portals) ?? hit;
}

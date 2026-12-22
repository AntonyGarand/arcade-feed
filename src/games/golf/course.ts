import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind } from '../../core/variety';
import { type Hole, HOLES, PACK_COLS, PACK_ROWS } from './pack';
import {
  aimAtCup,
  BALL_R,
  clamp,
  clearance,
  CUP_R,
  distanceField,
  fieldAt,
  H,
  KINDS,
  type KindId,
  nearGate,
  open,
  PAD,
  type Point,
  PORTAL_R,
  SINK_SPEED,
  type State,
  TWIST_FROM,
  TWISTS,
  type TwistId,
  W,
  WALL,
  type Wall,
  type Zone,
  zoneDist,
} from './rules';

/** Level generation: the procedural holes and the hand-built ones from the pack. */
/** Cell size of the hand-built holes' maps. */
const CELL = 20;
/** Fast greens: rolling resistance multiplier. */
const FAST_FRICTION = 0.72;
const SLOPE_PULL = 58;
const WIND_PULL = 30;
/** Arm length of a hand-built windmill (procedural ones fit their gap). */
const PACK_ARM = 38;

export const parFor = (d: Difficulty) => byLevel(d, [2, 2, 4, 4, 4]);
/** Strokes allowed: par plus a few (fewer spare strokes at the top levels). */
const slackFor = (d: Difficulty) => byLevel(d, [3, 3, 2, 2, 2]);
export const limitFor = (d: Difficulty) => parFor(d) + slackFor(d);
const bandsFor = (d: Difficulty) => byLevel(d, [1, 2, 3, 3, 3]);
export const gapFor = (d: Difficulty) => byLevel(d, [105, 88, 72, 66, 54]);
const angledFor = (d: Difficulty) => byLevel(d, [0, 0.35, 0.55, 0.7, 0.8]);
const bumpersFor = (d: Difficulty) => byLevel(d, [0, 1, 2, 3, 3]);
const sandFor = (d: Difficulty) => byLevel(d, [0, 1, 2, 2, 3]);
const waterFor = (d: Difficulty) => byLevel(d, [0, 0, 1, 2, 2]);
/** Moving parts (gates, windmills) turn faster at the top levels. */
const paceFor = (d: Difficulty) => byLevel(d, [0.85, 1, 1.15, 1.3, 1.45]);
/** Coins on every hole (the same count whatever the kind, so scores stay comparable). */
export const coinsFor = (d: Difficulty) => byLevel(d, [2, 2, 3, 3, 3]);
/** A blank course: the border walls, the tee and the cup, the level's physics and the twist. */
function blank(d: Difficulty, kind: KindId, tee: Point, cup: Point, twist: TwistId | null): State {
  return {
    d,
    kind,
    hole: '',
    twist,
    walls: [
      { kind: 'rect', x: 0, y: 0, w: W, h: WALL },
      { kind: 'rect', x: 0, y: H - WALL, w: W, h: WALL },
      { kind: 'rect', x: 0, y: 0, w: WALL, h: H },
      { kind: 'rect', x: W - WALL, y: 0, w: WALL, h: H },
    ],
    sand: [],
    water: [],
    gates: [],
    pads: [],
    coins: [],
    spinners: [],
    slopes: [],
    portals: [],
    wind: { x: 0, y: 0 },
    friction: twist === 'fast' ? FAST_FRICTION : 1,
    cupR: twist === 'tiny' ? CUP_R - 1.5 : CUP_R,
    sink: twist === 'tiny' ? SINK_SPEED * 0.88 : SINK_SPEED,
    fog: twist === 'fog',
    warpLock: -1,
    t: 0,
    onPad: -1,
    tricks: 0,
    tier: 0,
    guide: false,
    magnet: false,
    free: 0,
    tee,
    cup,
    bx: tee.x,
    by: tee.y,
    vx: 0,
    vy: 0,
    rest: { ...tee },
    rolling: false,
    acc: 0,
    aim: 0,
    power: 0.5,
    turn: 0,
    pump: 0,
    turnT: 0,
    strokes: 0,
    par: parFor(d),
    limit: limitFor(d),
    score: 0,
    done: false,
  };
}

/** A unit pull in one of eight directions (0: right, then clockwise in screen space). */
const compass = (i: number): Point => ({
  x: Math.round(Math.cos((i * Math.PI) / 4) * 1000) / 1000,
  y: Math.round(Math.sin((i * Math.PI) / 4) * 1000) / 1000,
});

/** Lay out a hole: walls across the course with gaps, then bumpers, sand and water from the seed. */
function layout(d: Difficulty, rng: Rng, kind: KindId, twist: TwistId | null, hazards: boolean): State {
  const s = blank(d, kind, { x: rng.int(60, W - 60), y: H - 40 }, { x: rng.int(50, W - 50), y: rng.int(48, 72) }, twist);
  const { tee, cup, walls } = s;
  // Bands across the course, each with one gap; from level 2 the gaps zigzag so there's no straight line.
  const fewer = kind === 'lakes' || kind === 'island' || (kind === 'pinball' && d >= 4);
  const k = fewer ? Math.max(1, bandsFor(d) - 1) : bandsFor(d);
  const gap = kind === 'gates' ? gapFor(d) + 14 : kind === 'windmill' ? gapFor(d) + 26 : gapFor(d);
  // Moving gates or windmills: one in every gap.
  const gated = kind === 'gates';
  const mills = kind === 'windmill';
  const top = kind === 'island' ? 150 : 110;
  let prev = -1;
  // Gap centres: the choke points stay clear of bumpers and pads, so no gap is ever a trap.
  const gaps: Point[] = [];
  const inGap = (x: number, y: number, m: number) => gaps.some((p) => Math.hypot(x - p.x, y - p.y) < gap / 2 + m);
  for (let i = 0; i < k; i++) {
    const y = Math.round(top + ((315 - top) * (i + 0.5)) / k + rng.int(-8, 8));
    const lo = WALL + gap / 2;
    const hi = W - WALL - gap / 2;
    let gx = lo + rng.next() * (hi - lo);
    if (d >= 2 && prev >= 0) gx = prev < W / 2 ? W / 2 + 15 + rng.next() * (hi - W / 2 - 15) : lo + rng.next() * (W / 2 - 15 - lo);
    prev = gx;
    gaps.push({ x: gx, y });
    if (gated)
      s.gates.push({
        y,
        lo: gx - gap / 2,
        hi: gx + gap / 2,
        w: Math.round(gap * 0.36),
        speed: (0.7 + rng.next() * 0.5) * paceFor(d),
        phase: rng.next() * 6.28,
      });
    if (mills)
      s.spinners.push({
        x: Math.round(gx),
        y,
        arm: Math.round(gap / 2 - 9),
        speed: (1 + rng.next() * 0.4) * paceFor(d) * (rng.chance(0.5) ? 1 : -1),
        phase: rng.next() * 6.28,
      });
    for (const [a, b] of [
      [WALL, gx - gap / 2],
      [gx + gap / 2, W - WALL],
    ]) {
      if (b - a < 8) continue;
      if (!gated && !mills && rng.chance(angledFor(d))) {
        const tilt = rng.int(10, 22) * (rng.chance(0.5) ? 1 : -1);
        walls.push({ kind: 'seg', x1: a, y1: y + tilt, x2: b, y2: y - tilt, r: 4 });
      } else walls.push({ kind: 'rect', x: a, y: y - 4, w: b - a, h: 8 });
    }
  }
  if (kind === 'island') moat(s, rng);
  else if (d >= 4) {
    // A short rail guards the cup's front; at Master a side rail makes it a pocket.
    const fx = cup.x - 24 + rng.int(-14, 14);
    walls.push({ kind: 'rect', x: fx, y: cup.y + 22, w: 48, h: 6 });
    if (d >= 5) {
      const side = cup.x < W / 2 ? 1 : -1;
      walls.push({ kind: 'rect', x: cup.x + side * 24 - (side < 0 ? 6 : 0), y: Math.max(WALL, cup.y - 20), w: 6, h: 42 });
    }
  }
  // Boost pads (floor markings, so they never block the way): a speedway is full of them.
  const pads = kind === 'speedway' ? byLevel(d, [2, 3, 3, 4, 4]) : kind === 'classic' && d >= 3 ? 1 : 0;
  for (let n = pads, tries = 0; n > 0 && tries < 200; tries++) {
    const x = rng.int(WALL + 4, W - WALL - 4 - PAD);
    const y = rng.int(90, H - 80 - PAD);
    const cx = x + PAD / 2;
    const cy = y + PAD / 2;
    // Mostly up the course (towards the cup), sometimes across.
    const dir = rng.chance(0.65) ? -Math.PI / 2 + (rng.next() - 0.5) * 1.2 : rng.chance(0.5) ? 0 : Math.PI;
    if (
      Math.hypot(cx - tee.x, cy - tee.y) < 40 ||
      Math.hypot(cx - cup.x, cy - cup.y) < 50 ||
      nearGate(s, cx, cy, PAD) ||
      inGap(cx, cy, PAD / 2) ||
      walls.some((w) => clearance(w, cx, cy) < PAD * 0.75) ||
      // Room to run along the arrow, so a pad never pins the ball against a wall.
      walls.some((w) => clearance(w, cx + Math.cos(dir) * 40, cy + Math.sin(dir) * 40) < BALL_R + 2) ||
      s.pads.some((p) => Math.hypot(p.x - x, p.y - y) < PAD * 1.6)
    )
      continue;
    s.pads.push({ x, y, w: PAD, h: PAD, dir });
    n--;
  }
  // Hills: tilted patches of green that bend a rolling ball (never enough to move a resting one).
  if (kind === 'hills')
    for (let n = byLevel(d, [2, 2, 3, 3, 4]), tries = 0; n > 0 && tries < 60; tries++) {
      const w = rng.int(70, 130);
      const h = rng.int(50, 90);
      const z = { x: rng.int(WALL, W - WALL - w), y: rng.int(80, H - 60 - h), w, h };
      if (zoneDist(z, cup.x, cup.y) < 16 || zoneDist(z, tee.x, tee.y) < 10) continue;
      if (s.slopes.some((o) => zoneDist(o, z.x + w / 2, z.y + h / 2) < Math.max(w, h) / 2 + 6)) continue;
      const p = compass(rng.int(0, 7));
      s.slopes.push({ ...z, ax: p.x * SLOPE_PULL, ay: p.y * SLOPE_PULL });
      n--;
    }
  // Portals: a shortcut from the lower course to the upper one (two pairs at Master).
  if (kind === 'portals')
    for (let n = d >= 5 ? 2 : 1, tries = 0; n > 0 && tries < 200; tries++) {
      const a = { x: rng.int(30, W - 30), y: rng.int(230, 320) };
      const b = { x: rng.int(30, W - 30), y: rng.int(100, 190) };
      const ok = (p: Point) =>
        walls.every((w) => clearance(w, p.x, p.y) > PORTAL_R + 14) &&
        !nearGate(s, p.x, p.y, PORTAL_R + 8) &&
        Math.hypot(p.x - tee.x, p.y - tee.y) > 50 &&
        Math.hypot(p.x - cup.x, p.y - cup.y) > 90 &&
        s.portals.every((o) => Math.hypot(o.a.x - p.x, o.a.y - p.y) > 50 && Math.hypot(o.b.x - p.x, o.b.y - p.y) > 50);
      if (!ok(a) || !ok(b)) continue;
      s.portals.push({ a, b });
      n--;
    }
  if (!hazards) return s;
  const near = (x: number, y: number, r: number) => Math.hypot(x - tee.x, y - tee.y) < r + 34 || Math.hypot(x - cup.x, y - cup.y) < r + 30;
  const nearPortal = (x: number, y: number, m: number) =>
    s.portals.some((p) => Math.hypot(p.a.x - x, p.a.y - y) < PORTAL_R + m || Math.hypot(p.b.x - x, p.b.y - y) < PORTAL_R + m);
  const bumpers =
    kind === 'pinball'
      ? bumpersFor(d) + (d >= 3 ? 2 : 3)
      : kind === 'gates' || kind === 'windmill' || kind === 'island'
        ? Math.max(0, bumpersFor(d) - 2)
        : bumpersFor(d);
  for (let n = bumpers, tries = 0; n > 0 && tries < 150; tries++) {
    const b: Wall = { kind: 'disc', x: rng.int(30, W - 30), y: rng.int(90, H - 80), r: rng.int(9, 13) };
    if (
      near(b.x, b.y, b.r) ||
      nearGate(s, b.x, b.y, b.r + 10) ||
      inGap(b.x, b.y, b.r + 8) ||
      nearPortal(b.x, b.y, b.r + 12) ||
      s.pads.some((p) => zoneDist(p, b.x, b.y) < b.r + 6) ||
      s.water.some((z) => hits(z, b, 3)) ||
      walls.some((w) => clearance(w, b.x, b.y) < b.r + 14)
    )
      continue;
    walls.push(b);
    n--;
  }
  const zone = (wMin: number, wMax: number, hMin: number, hMax: number): Zone => {
    const w = rng.int(wMin, wMax);
    const h = rng.int(hMin, hMax);
    return { x: rng.int(WALL, W - WALL - w), y: rng.int(80, H - 70 - h), w, h };
  };
  const onPad = (z: Zone) =>
    s.pads.some((p) => zoneDist(z, p.x + p.w / 2, p.y + p.h / 2) < PAD) ||
    s.portals.some((p) => zoneDist(z, p.a.x, p.a.y) < PORTAL_R + 10 || zoneDist(z, p.b.x, p.b.y) < PORTAL_R + 10);
  // Bumpers and rails keep clear of sand and water, and sand of water: what the ball will meet stays plain.
  const crowded = (z: Zone, others: Zone[]) =>
    walls.slice(4).some((w) => hits(z, w, 3)) ||
    others.some((o) => z.x < o.x + o.w + 4 && z.x + z.w > o.x - 4 && z.y < o.y + o.h + 4 && z.y + z.h > o.y - 4);
  const sands = kind === 'pinball' || kind === 'island' ? Math.max(0, sandFor(d) - 1) : sandFor(d);
  for (let n = sands, tries = 0; n > 0 && tries < 200; tries++) {
    const z = zone(50, 90, 24, 38);
    if (zoneDist(z, tee.x, tee.y) < 24 || zoneDist(z, cup.x, cup.y) < 18 || onPad(z) || crowded(z, [...s.sand, ...s.water])) continue;
    s.sand.push(z);
    n--;
  }
  const ponds =
    kind === 'lakes'
      ? waterFor(d) + 2
      : kind === 'gates' || kind === 'windmill' || kind === 'hills' || kind === 'speedway'
        ? Math.max(0, waterFor(d) - 1)
        : kind === 'island'
          ? 0
          : waterFor(d);
  for (let n = ponds, tries = 0; n > 0 && tries < 300; tries++) {
    const z = zone(40, 80, 20, 30);
    if (
      zoneDist(z, tee.x, tee.y) < 34 ||
      zoneDist(z, cup.x, cup.y) < 30 ||
      onPad(z) ||
      s.gates.some((g) => zoneDist(z, (g.lo + g.hi) / 2, g.y) < (g.hi - g.lo) / 2 + 12) ||
      s.spinners.some((p) => zoneDist(z, p.x, p.y) < p.arm + 26) ||
      crowded(z, [...s.sand, ...s.water])
    )
      continue;
    s.water.push(z);
    n--;
  }
  return s;
}

/** Does a wall come within `m` of a zone? */
export function hits(z: Zone, w: Wall, m: number): boolean {
  if (w.kind === 'rect') return w.x < z.x + z.w + m && w.x + w.w > z.x - m && w.y < z.y + z.h + m && w.y + w.h > z.y - m;
  if (w.kind === 'disc') return zoneDist(z, w.x, w.y) < w.r + m;
  // A rail: test points along it, closer together than it is thick.
  const n = Math.ceil(Math.hypot(w.x2 - w.x1, w.y2 - w.y1) / 6);
  for (let i = 0; i <= n; i++) if (zoneDist(z, w.x1 + ((w.x2 - w.x1) * i) / n, w.y1 + ((w.y2 - w.y1) * i) / n) < w.r + m) return true;
  return false;
}

/** Island green: a moat around the cup, crossed by one narrow bridge at the front. */
function moat(s: State, rng: Rng) {
  const { cup } = s;
  const inner = 34;
  const wide = 22;
  const bridge = byLevel(s.d, [40, 40, 36, 32, 28]);
  const clip = (x0: number, y0: number, x1: number, y1: number) => {
    const z = { x: Math.max(WALL, x0), y: Math.max(WALL, y0), w: 0, h: 0 };
    z.w = Math.min(W - WALL, x1) - z.x;
    z.h = Math.min(H - WALL, y1) - z.y;
    if (z.w > 4 && z.h > 4) s.water.push(z);
  };
  const left = cup.x - inner - wide;
  const right = cup.x + inner + wide;
  const yb = cup.y + inner;
  clip(left, WALL, cup.x - inner, yb + wide);
  clip(cup.x + inner, WALL, right, yb + wide);
  // The bridge sits somewhere along the front strip, never right under the cup.
  const span = Math.max(WALL, left) + 6;
  const bx = clamp(
    cup.x + (rng.chance(0.5) ? -1 : 1) * rng.int(8, inner - bridge / 2),
    span + bridge / 2,
    Math.min(W - WALL, right) - 6 - bridge / 2,
  );
  clip(cup.x - inner, yb, bx - bridge / 2, yb + wide);
  clip(bx + bridge / 2, yb, cup.x + inner, yb + wide);
}

/** Build a hand-built hole from its map (mirrored left to right when `flip`). */
function buildHole(d: Difficulty, hole: Hole, rng: Rng, twist: TwistId | null, flip: boolean): State {
  const at = (c: number, r: number) => (c < 0 || r < 0 || c >= PACK_COLS || r >= PACK_ROWS ? '' : hole.map[r][c]);
  const x0 = (c: number) => WALL + c * CELL;
  const y0 = (r: number) => WALL + r * CELL;
  let tee: Point = { x: W / 2, y: H - 40 };
  let cup: Point = { x: W / 2, y: 60 };
  const ports: Point[] = [];
  const coins: Point[] = [];
  for (let r = 0; r < PACK_ROWS; r++)
    for (let c = 0; c < PACK_COLS; c++) {
      const p = { x: x0(c) + CELL / 2, y: y0(r) + CELL / 2 };
      const ch = at(c, r);
      if (ch === 'T') tee = p;
      else if (ch === 'O') cup = p;
      else if (ch === 'P') ports.push(p);
      else if (ch === '$') coins.push(p);
    }
  const s = blank(d, 'designed', tee, cup, twist);
  s.hole = hole.id;
  // The hole keeps its own par; the limit and so the score scale shift with it, so stars stay comparable.
  s.par = hole.par;
  s.limit = s.par + slackFor(d);
  // Runs of the same cell along a row become one block, zone or gate track.
  const runs = (ch: string, each: (c: number, r: number, n: number) => void) => {
    for (let r = 0; r < PACK_ROWS; r++)
      for (let c = 0; c < PACK_COLS; c++) {
        if (at(c, r) !== ch || at(c - 1, r) === ch) continue;
        let n = 1;
        while (at(c + n, r) === ch) n++;
        each(c, r, n);
      }
  };
  runs('#', (c, r, n) => s.walls.push({ kind: 'rect', x: x0(c), y: y0(r), w: n * CELL, h: CELL }));
  runs('s', (c, r, n) => s.sand.push({ x: x0(c), y: y0(r), w: n * CELL, h: CELL }));
  runs('~', (c, r, n) => s.water.push({ x: x0(c), y: y0(r), w: n * CELL, h: CELL }));
  runs('=', (c, r, n) =>
    s.gates.push({
      y: y0(r) + CELL / 2,
      lo: x0(c),
      hi: x0(c + n),
      w: Math.round(n * CELL * 0.36),
      speed: (0.7 + rng.next() * 0.5) * paceFor(d),
      phase: rng.next() * 6.28,
    }),
  );
  const pulls: Record<string, Point> = { U: { x: 0, y: -1 }, D: { x: 0, y: 1 }, L: { x: -1, y: 0 }, R: { x: 1, y: 0 } };
  for (const [ch, p] of Object.entries(pulls))
    runs(ch, (c, r, n) => s.slopes.push({ x: x0(c), y: y0(r), w: n * CELL, h: CELL, ax: p.x * SLOPE_PULL, ay: p.y * SLOPE_PULL }));
  const dirs: Record<string, number> = { '^': -Math.PI / 2, v: Math.PI / 2, '<': Math.PI, '>': 0 };
  for (let r = 0; r < PACK_ROWS; r++)
    for (let c = 0; c < PACK_COLS; c++) {
      const ch = at(c, r);
      const cx = x0(c) + CELL / 2;
      const cy = y0(r) + CELL / 2;
      if (ch === 'o') s.walls.push({ kind: 'disc', x: cx, y: cy, r: 10 });
      else if (ch === 'X')
        s.spinners.push({
          x: cx,
          y: cy,
          arm: PACK_ARM,
          speed: (1 + rng.next() * 0.4) * paceFor(d) * (rng.chance(0.5) ? 1 : -1),
          phase: rng.next() * 6.28,
        });
      else if (ch in dirs) s.pads.push({ x: cx - PAD / 2, y: cy - PAD / 2, w: PAD, h: PAD, dir: dirs[ch] });
      // A diagonal rail starts at its first cell and runs on while the next diagonal cell matches.
      else if (ch === '/' && at(c + 1, r - 1) !== '/') {
        let n = 1;
        while (at(c - n, r + n) === '/') n++;
        s.walls.push({ kind: 'seg', x1: x0(c + 1), y1: y0(r), x2: x0(c - n + 1), y2: y0(r + n), r: 4 });
      } else if (ch === '\\' && at(c - 1, r - 1) !== '\\') {
        let n = 1;
        while (at(c + n, r + n) === '\\') n++;
        s.walls.push({ kind: 'seg', x1: x0(c), y1: y0(r), x2: x0(c + n), y2: y0(r + n), r: 4 });
      }
    }
  for (let i = 0; i + 1 < ports.length; i += 2) s.portals.push({ a: ports[i], b: ports[i + 1] });
  // Keep the level's share of coins (the same count as any generated hole).
  rng.shuffle(coins);
  s.coins = coins.slice(0, coinsFor(d)).map((p) => ({ ...p, taken: false }));
  if (flip) mirror(s);
  return s;
}

/** Flip a course left to right. */
function mirror(s: State) {
  const fx = (x: number) => W - x;
  for (const p of [s.tee, s.cup, s.rest, ...s.coins, ...s.spinners, ...s.portals.flatMap((q) => [q.a, q.b])]) p.x = fx(p.x);
  s.bx = s.tee.x;
  for (const z of [...s.sand, ...s.water, ...s.pads, ...s.slopes]) z.x = W - z.x - z.w;
  for (const z of s.slopes) z.ax = -z.ax;
  for (const p of s.pads) p.dir = Math.PI - p.dir;
  for (const p of s.spinners) {
    p.speed = -p.speed;
    p.phase = Math.PI - p.phase;
  }
  for (const g of s.gates) {
    [g.lo, g.hi] = [fx(g.hi), fx(g.lo)];
    g.phase += Math.PI;
  }
  for (const w of s.walls)
    if (w.kind === 'rect') w.x = W - w.x - w.w;
    else if (w.kind === 'disc') w.x = fx(w.x);
    else [w.x1, w.x2] = [fx(w.x1), fx(w.x2)];
}

/** The hand-built holes that can be dealt at level `d`. */
export const holesAt = (d: Difficulty) => HOLES.filter((h) => d >= h.min && d <= h.max);

/** Stack a twist from Expert up. */
function dealTwist(d: Difficulty, rng: Rng): TwistId | null {
  return d >= TWIST_FROM ? rng.pick(TWISTS) : null;
}

/** Wind blows one way for the whole hole. */
function blow(s: State, rng: Rng) {
  if (s.twist !== 'wind') return;
  const p = compass(rng.pick([0, 1, 3, 4, 5, 7]));
  s.wind = { x: p.x * WIND_PULL, y: p.y * WIND_PULL };
}

/**
 * Deal a hole that can be played out: the cup must be reachable from the tee around walls and water.
 * `holeId` forces a hand-built hole (and the `designed` kind).
 */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, holeId?: string): State {
  const kind = holeId ? 'designed' : (kindId ?? dealKind(rng, d, KINDS).id);
  const twist = dealTwist(d, rng);
  if (kind === 'designed') {
    const pool = holesAt(d);
    const hole = HOLES.find((h) => h.id === holeId) ?? (pool.length ? rng.pick(pool) : HOLES[0]);
    const s = buildHole(d, hole, rng, twist, rng.chance(0.5));
    blow(s, rng);
    aimAtCup(s);
    return s;
  }
  for (let attempt = 0; ; attempt++) {
    // After many tries, fall back to the walls alone (their gaps are always wide enough; gates fill half at most).
    const s = layout(d, rng, kind, twist, attempt < 25);
    const field = distanceField(s);
    if (fieldAt(field, s.tee.x, s.tee.y) < Infinity) {
      blow(s, rng);
      placeCoins(s, rng, field);
      aimAtCup(s);
      return s;
    }
  }
}

/** Scatter the coins on open, reachable grass, away from the tee, the cup and each other. */
function placeCoins(s: State, rng: Rng, field: Float64Array) {
  const n = coinsFor(s.d);
  for (let tries = 0; s.coins.length < n && tries < 400; tries++) {
    const x = rng.int(WALL + 14, W - WALL - 14);
    const y = rng.int(80, H - 70);
    const loose = tries > 300;
    if (
      !open(s, x, y, 3) ||
      nearGate(s, x, y, BALL_R + 4) ||
      Math.hypot(x - s.tee.x, y - s.tee.y) < 36 ||
      Math.hypot(x - s.cup.x, y - s.cup.y) < 28 ||
      !(fieldAt(field, x, y) < Infinity) ||
      (!loose && s.coins.some((c) => Math.hypot(c.x - x, c.y - y) < 50))
    )
      continue;
    s.coins.push({ x, y, taken: false });
  }
}

import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { cellX, cellY, type Layout, PACK, PACK_COLS } from './pack';

/** Table in world units: the playfield spans x 4…232 (centre 118), the plunger lane x 232…258. */
export const W = 262;
export const H = 420;
export const BALL_R = 6;
export const BALLS = 3;
/** Playfield centre line: the bottom of the table is symmetric around it. */
export const MID = 118;
const mirror = (x: number) => 2 * MID - x;
/** Plunger lane: the ball rests at (LANE_X, PLUNGER_Y). */
export const LANE_X = 245;
export const LANE_L = 232;
const LANE_TOP = 150;
export const PLUNGER_Y = 398;
/** Top of the table: a half circle over the whole width. */
export const ARC = { x: 131, y: 131, r: 127 };
/** Top rollover lanes: their sensors sit between separator posts. */
export const LANE_Y0 = 38;
export const LANE_Y1 = 58;
export const LANE_GAP = 24;
export const FLIP_REST = 0.52;
/** Flipper capsule radius at the pivot and at the tip. */
export const FLIP_R0 = 7;
export const FLIP_R1 = 4;
/** Seconds the ball waits on the plunger before it launches by itself. */
export const HOLD_S = 1.2;

export const PTS = {
  bumper: 50,
  sling: 10,
  pin: 20,
  target: 250,
  bank: 1500,
  lane: 100,
  lanes: 1000,
  star: 300,
  stars: 2000,
  saucer: 400,
  jackpot: 2000,
} as const;

/** The kinds of table a level can deal; `pack` deals one of the hand-made layouts (`pack.ts`). */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'pack', weight: 2 },
  { id: 'storm' },
  { id: 'gallery' },
  { id: 'stars' },
  { id: 'pins' },
  { id: 'saucer', min: 2 },
  { id: 'shooter', min: 2 },
  { id: 'vortex', min: 3 },
  { id: 'ghost', min: 3 },
  { id: 'mines', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/**
 * Twists stacked on the kind at Expert and Master: a crosswind, a tilted table, a clock, a heavier
 * ball, shorter flippers, or no ball save at all.
 */
export const TWISTS = ['wind', 'tilt', 'fuse', 'heavy', 'stubby', 'nosave'] as const;
export type TwistId = (typeof TWISTS)[number];
/** Crosswind: its peak sideways pull (it swings both ways), and the tilt's steady one. */
const WIND = 65;
const TILT = 35;
/** Crosswind: how fast it swings from one side to the other (radians per second). */
export const WIND_W = 0.7;
/** Seconds the clock gives on a fuse table (Expert, Master). */
export const fuseFor = (d: Difficulty) => byLevel(d, [150, 140, 130, 120, 105]);

/** Seconds between two scoring hits before the combo runs out. */
export const COMBO_WINDOW = 3;
/** Combo lengths that unlock a reward: frenzy, ball save, drain guard, then jackpots. */
export const COMBO_TIERS = [8, 16, 26, 40, 60] as const;
export type Reward = 'save' | 'frenzy' | 'guard' | 'jackpot';
/** Seconds a frenzy (every hit ×2) and the drain guard post last. */
export const FRENZY_S = 10;
export const GUARD_S = 8;
/** The post that rises between the flippers while the drain guard runs. */
export const GUARD = { x: 118, y: 404, r: 6 };
/** Star pickups: their radius. */
export const STAR_R = 7;
/** Kickout saucer: its catch radius. */
export const SAUCER_R = 9;
/** Black hole: its pull radius and its core radius (it swallows the ball). */
export const VORTEX_R = 62;
export const VORTEX_CORE = 7;
/** Rubber pins and mines: their radius. */
const PIN_R = 3;
const MINE_R = 6;
/** Bonus per ball left unplayed when the goal is reached. */
export const BALL_BONUS = 2500;
/** Points per second left on the speed clock when the goal is reached (a fast clear pays). */
export const SPEED_PTS = 50;
export const speedFor = (d: Difficulty) => byLevel(d, [90, 95, 100, 110, 120]);

export const goalFor = (d: Difficulty) => byLevel(d, [7000, 9000, 11500, 14000, 16000]);
const bumpersFor = (d: Difficulty) => byLevel(d, [3, 3, 4, 5, 5]);
const bumperR = (d: Difficulty) => byLevel(d, [15, 14, 12, 11, 10]);
const banksFor = (d: Difficulty) => byLevel(d, [1, 1, 2, 2, 2]);
const bankSize = (d: Difficulty) => byLevel(d, [3, 3, 4, 4, 5]);
const lanesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 4, 4]);
const flipLen = (d: Difficulty) => byLevel(d, [46, 43, 40, 38, 36]);
const gravityFor = (d: Difficulty) => byLevel(d, [290, 320, 350, 375, 395]);
const minesFor = (d: Difficulty) => byLevel(d, [2, 2, 3, 3, 3]);
/** Seconds after a launch during which a drained ball comes back (once per ball). */
export const saveFor = (d: Difficulty) => byLevel(d, [10, 7, 5, 3, 2]);
/** Side outlanes (a drain past the slingshots): closed, one side, then both, with a wider mouth. */
const outlanesFor = (d: Difficulty) => byLevel(d, [0, 1, 2, 2, 2]);
/** Radius of the post that splits the inlane from the outlane: a smaller post leaves a wider mouth. */
const outPostR = (d: Difficulty) => byLevel(d, [3, 3.6, 3.2, 2.6, 2.2]);

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
  kind: 'wall' | 'sling' | 'gate';
  /** Sling side (0 left, 1 right). */
  side: number;
}
export interface Circle {
  x: number;
  y: number;
  r: number;
}
/** A round bumper; drifting ones sway `amp` either side of `x0`; ghost ones fade in and out. */
interface Bumper extends Circle {
  x0: number;
  amp: number;
  ph: number;
  ghost: boolean;
  /** Solid right now (a ghost bumper lets the ball through while it's faded). */
  on: boolean;
}
/** A star pickup: the ball collects it by rolling through. */
interface Star {
  x: number;
  y: number;
  on: boolean;
  /** Seconds until a collected star shows up again. */
  back: number;
}
/** Kickout saucer: catches the ball, scores more each time, and kicks it back up. */
interface Saucer {
  x: number;
  y: number;
  /** Catches so far. */
  n: number;
  /** Seconds before it can catch again. */
  cool: number;
}
/** A mine: touching it flings the ball away and ends the combo; it re-arms after a while. */
interface Mine extends Circle {
  /** Seconds until it's armed again (0: armed). */
  cool: number;
}
interface Target {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  down: boolean;
  bank: number;
}
interface Bank {
  ids: number[];
  /** Seconds until a cleared bank stands back up (0: standing). */
  reset: number;
  /** A sliding bank sways `amp` either side of where it was dealt; `dx` is its offset now. */
  amp: number;
  ph: number;
  dx: number;
}
export interface Flipper {
  px: number;
  py: number;
  len: number;
  /** 1: left flipper (points right), -1: right flipper. */
  side: number;
  a: number;
  /** Angular speed in the last sub-step (radians per second). */
  w: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-made layout dealt (kind `pack`), or null. */
  layout: Layout | null;
  /** The twist stacked on top at Expert and Master, or null. */
  twist: TwistId | null;
  rng: Rng;
  segs: Seg[];
  posts: Circle[];
  bumpers: Bumper[];
  /** Scoring rubber pins (pin gardens and fences). */
  pins: Circle[];
  mines: Mine[];
  stars: Star[];
  /** Star hunt: collecting every star scores a set bonus and they all come back. */
  starSet: boolean;
  saucer: Saucer | null;
  /** Black hole in the field: it pulls the ball in and swallows it (the multiplier drops one step). */
  vortex: Circle | null;
  /** Areas new stars keep clear of (target banks). */
  boxes: [number, number, number, number][];
  /** Ball held by the saucer or the black hole for `lock` more seconds, then kicked out at `kick`. */
  lock: number;
  kick: [number, number];
  /** Seconds since the table was dealt (drifting bumpers, ghosts, wind, the speed bonus). */
  t: number;
  /** Sideways pull: a steady tilt, plus a crosswind of `wind` that swings with phase `windPh`. */
  tilt: number;
  wind: number;
  windPh: number;
  /** Seconds left on a fuse table's clock (Infinity: no clock). */
  clock: number;
  /** Seconds of ball save after each launch. */
  saveS: number;
  /** Combo milestones never grant a ball save (they start a frenzy instead). */
  noSave: boolean;
  /** Scoring hits in a row, each within `COMBO_WINDOW` of the last. */
  combo: number;
  comboLeft: number;
  /** Combo milestones reached (index into `COMBO_TIERS`). */
  tier: number;
  /** Seconds of frenzy (every point ×2) and drain guard left. */
  frenzy: number;
  guard: number;
  /** This ball already got its combo ball save. */
  comboSaved: boolean;
  targets: Target[];
  banks: Bank[];
  /** Rollover lane centres and their lamps. */
  lanes: number[];
  lit: boolean[];
  /** Outlanes open on the left and right (closed ones are capped). */
  outlanes: [boolean, boolean];
  /** Lane the ball is in (-1: none), so a lane lights once per pass. */
  inLaneSensor: number;
  flippers: [Flipper, Flipper];
  /** Flipper buttons held (left, right). */
  press: [boolean, boolean];
  /** Buttons as they were last step (a press flips the lane lamps once). */
  was: [boolean, boolean];
  bx: number;
  by: number;
  vx: number;
  vy: number;
  gravity: number;
  /** Ball resting on the plunger, launching after `hold` seconds unless the plunger is being pulled. */
  held: boolean;
  hold: number;
  charging: boolean;
  charge: number;
  /** Ball still in the plunger lane (the lane gate stays open). */
  inLane: boolean;
  save: number;
  saveUsed: boolean;
  balls: number;
  mult: number;
  score: number;
  goal: number;
  /** Bonus added at the goal: balls to spare and the speed bonus. */
  bonus: number;
  stuck: number;
  done: boolean;
}

const seg = (ax: number, ay: number, bx: number, by: number, kind: Seg['kind'] = 'wall', r = 0, side = 0): Seg => ({
  ax,
  ay,
  bx,
  by,
  r,
  kind,
  side,
});

/** The sling triangle on the left (mirrored for the right): its kick face runs from A to C. */
export const SLING = { ax: 38, ay: 284, bx: 38, by: 318, cx: 58, cy: 336 };
const GUIDE = { x: 20, top: 300, knee: 330, ex: 64, ey: 364 };
const PIVOT = { x: 66, y: 372 };
const DEFLECT = { x: 22, y0: 248, y1: 280 };
/** The post at the top left that stops the orbit and turns the ball back into the field. */
const KICKER = { x: 34, y: 63, r: 9 };
/** How far a sliding bank sways either side. */
const SLIDE = 30;

export const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;

const bumper = (x: number, y: number, r: number, amp = 0, ph = 0, ghost = false): Bumper => ({
  x: x + amp * Math.sin(ph),
  y,
  r,
  x0: x,
  amp,
  ph,
  ghost,
  on: true,
});

/** A free spot of radius `r` in the upper field, clear of bumpers (their whole sway), banks, pins, mines, the saucer, the black hole's core and other stars. */
export function freeSpot(
  s: Pick<State, 'rng' | 'bumpers' | 'boxes' | 'saucer' | 'vortex' | 'stars' | 'pins' | 'mines'>,
  r: number,
): { x: number; y: number } | null {
  for (let tries = 0; tries < 200; tries++) {
    const x = s.rng.int(34, 202);
    const y = s.rng.int(LANE_Y1 + 26, 238);
    if (s.bumpers.some((b) => Math.max(0, Math.abs(x - b.x0) - b.amp) ** 2 + (y - b.y) ** 2 < (b.r + r + 6) ** 2)) continue;
    if (s.boxes.some(([x0, y0, x1, y1]) => x > x0 - r - 12 && x < x1 + r + 12 && y > y0 - r - 12 && y < y1 + r + 12)) continue;
    if ([...s.pins, ...s.mines].some((p) => dist2(x, y, p.x, p.y) < (p.r + r + 2 * BALL_R + 2) ** 2)) continue;
    if (s.saucer && dist2(x, y, s.saucer.x, s.saucer.y) < (SAUCER_R + r + 14) ** 2) continue;
    if (s.vortex && dist2(x, y, s.vortex.x, s.vortex.y) < (VORTEX_CORE + r + 18) ** 2) continue;
    if (s.stars.some((q) => q.on && dist2(x, y, q.x, q.y) < (2 * r + 16) ** 2)) continue;
    return { x, y };
  }
  return null;
}

/** What a hand-made layout places, parsed from its rows. */
interface Parsed {
  bumpers: { x: number; y: number; drift: boolean; ghost: boolean }[];
  pins: { x: number; y: number }[];
  mines: { x: number; y: number }[];
  stars: { x: number; y: number }[];
  saucer: { x: number; y: number } | null;
  vortex: { x: number; y: number } | null;
  /** Centre banks (x of their middle, y, sliding) and wall banks (side, top y). */
  banks: ({ k: 'C'; x: number; y: number; slide: boolean } | { k: 'L' | 'R'; y: number })[];
}

/** Read a layout's rows (see `pack.ts` for the cells). */
function parseLayout(l: Layout): Parsed {
  const p: Parsed = { bumpers: [], pins: [], mines: [], stars: [], saucer: null, vortex: null, banks: [] };
  l.rows.forEach((row, r) => {
    const y = cellY(r);
    for (let c = 0; c < PACK_COLS; c++) {
      const ch = row[c];
      const x = cellX(c);
      if (ch === 'O' || ch === '~' || ch === 'G') p.bumpers.push({ x, y, drift: ch === '~', ghost: ch === 'G' });
      else if (ch === 'o') p.pins.push({ x, y });
      else if (ch === 'X') p.mines.push({ x, y });
      else if (ch === '*') p.stars.push({ x, y });
      else if (ch === 'S') p.saucer = { x, y };
      else if (ch === 'V') p.vortex = { x, y };
      else if (ch === 'L' || ch === 'R') p.banks.push({ k: ch, y });
      else if ((ch === '=' || ch === '-') && row[c - 1] !== ch) {
        let e = c;
        while (row[e + 1] === ch) e++;
        p.banks.push({ k: 'C', x: (cellX(c) + cellX(e)) / 2, y, slide: ch === '-' });
      }
    }
  });
  return p;
}

/** Deal the extras options: a fixed kind, layout and twist (tests), or all of them from the seed. */
export interface Deal {
  /** Hand-made layout id for kind `pack`. */
  layout?: string;
  /** Twist to stack (null: none). Left out, it's dealt from the seed at Expert and Master, unless the kind was given. */
  twist?: TwistId | null;
}

/** Deal a table of kind `kindId` (or one dealt from the seed): bumpers, banks, lanes and the kind's extras; flippers, slings and walls fixed. */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, deal: Deal = {}): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const layouts = PACK.filter((l) => d >= l.min && d <= l.max);
  const layout = kind === 'pack' ? (PACK.find((l) => l.id === deal.layout) ?? rng.pick(layouts)) : null;
  const twist: TwistId | null = deal.twist !== undefined ? deal.twist : kindId || d < 4 ? null : rng.pick(TWISTS);
  const plan = layout && parseLayout(layout);
  const segs: Seg[] = [];
  const posts: Circle[] = [];
  const open = outlanesFor(d);
  const one = rng.int(0, 1);
  const outlanes: [boolean, boolean] = [open === 2 || (open === 1 && one === 0), open === 2 || (open === 1 && one === 1)];
  // Outer walls, the lane and its gate, then the arched top.
  segs.push(seg(4, ARC.y, 4, H + 30), seg(258, ARC.y, 258, H + 30), seg(LANE_L, LANE_TOP, LANE_L, H + 30));
  segs.push(seg(LANE_L, LANE_TOP, 258, ARC.y, 'gate'));
  const N = 32;
  for (let i = 0; i < N; i++) {
    const a0 = Math.PI + (i / N) * Math.PI;
    const a1 = Math.PI + ((i + 1) / N) * Math.PI;
    segs.push(seg(ARC.x + Math.cos(a0) * ARC.r, ARC.y + Math.sin(a0) * ARC.r, ARC.x + Math.cos(a1) * ARC.r, ARC.y + Math.sin(a1) * ARC.r));
  }
  // Bottom: inlane guides, slings, outlane covers on the easy levels; the left side, then its mirror.
  for (const side of [0, 1]) {
    const m = side ? mirror : (x: number) => x;
    segs.push(seg(m(GUIDE.x), GUIDE.top, m(GUIDE.x), GUIDE.knee), seg(m(GUIDE.x), GUIDE.knee, m(GUIDE.ex), GUIDE.ey));
    posts.push({ x: m(GUIDE.x), y: GUIDE.top, r: outPostR(d) });
    // A rubber on the wall turns balls coming down the side into the inlane, not the outlane.
    segs.push(seg(m(4), DEFLECT.y0, m(DEFLECT.x), DEFLECT.y1));
    posts.push({ x: m(DEFLECT.x), y: DEFLECT.y1, r: 2 });
    if (!outlanes[side]) segs.push(seg(m(4), GUIDE.top - 16, m(GUIDE.x), GUIDE.top - 2));
    const { ax, ay, bx, by, cx, cy } = SLING;
    segs.push(seg(m(ax), ay, m(bx), by), seg(m(bx), by, m(cx), cy), seg(m(ax), ay, m(cx), cy, 'sling', 0, side));
    for (const [x, y] of [
      [ax, ay],
      [bx, by],
      [cx, cy],
    ])
      posts.push({ x: m(x), y, r: 2.5 });
  }
  // Top rollover lanes between separator posts.
  const nl = lanesFor(d);
  const lanes: number[] = [];
  const lx0 = 124 - (nl * LANE_GAP) / 2;
  for (let i = 0; i <= nl; i++) segs.push(seg(lx0 + i * LANE_GAP, LANE_Y0, lx0 + i * LANE_GAP, LANE_Y1, 'wall', 2.5));
  for (let i = 0; i < nl; i++) lanes.push(lx0 + (i + 0.5) * LANE_GAP);

  // Drop-target banks: along the left wall, the right wall or across the middle (a shooting gallery's slides).
  const targets: Target[] = [];
  const banks: Bank[] = [];
  const boxes: [number, number, number, number][] = [];
  const n = bankSize(d);
  const len = n * 20 - 5;
  const addBank = (k: 'L' | 'R' | 'C', x: number, y: number, slide: boolean) => {
    const bank: Bank = { ids: [], reset: 0, amp: slide ? SLIDE : 0, ph: slide ? rng.next() * Math.PI * 2 : 0, dx: 0 };
    if (k === 'C') {
      const x0 = x - len / 2;
      for (let i = 0; i < n; i++) targets.push({ ax: x0 + i * 20, ay: y, bx: x0 + i * 20 + 15, by: y, down: false, bank: banks.length });
      boxes.push([x0 - bank.amp, y, x0 + len + bank.amp, y]);
      if (slide) {
        bank.dx = bank.amp * Math.sin(bank.ph);
        for (const t of targets.slice(-n)) {
          t.ax += bank.dx;
          t.bx += bank.dx;
        }
      }
    } else {
      const wx = k === 'L' ? 8 : LANE_L - 4;
      const y0 = Math.max(140, Math.min(y, 240 - len));
      for (let i = 0; i < n; i++) targets.push({ ax: wx, ay: y0 + i * 20, bx: wx, by: y0 + i * 20 + 15, down: false, bank: banks.length });
      boxes.push([wx, y0, wx, y0 + len]);
    }
    for (let i = 0; i < n; i++) bank.ids.push(targets.length - n + i);
    banks.push(bank);
  };

  // Kickout saucer and black hole sit in the middle of the field; banks and bumpers keep clear of them.
  const saucer: Saucer | null = plan
    ? plan.saucer && { ...plan.saucer, n: 0, cool: 0 }
    : kind === 'saucer'
      ? { x: MID + rng.int(-30, 30), y: rng.int(108, 136), n: 0, cool: 0 }
      : null;
  const vortex: Circle | null = plan
    ? plan.vortex && { ...plan.vortex, r: VORTEX_CORE }
    : kind === 'vortex'
      ? { x: MID + rng.int(-24, 24), y: rng.int(160, 190), r: VORTEX_CORE }
      : null;

  const bumpers: Bumper[] = [bumper(KICKER.x, KICKER.y, KICKER.r)];
  const pins: Circle[] = [];
  const mines: Mine[] = [];
  const stars: Star[] = [];
  const br = bumperR(d);
  const table = { rng, bumpers, boxes, saucer, vortex, stars, pins, mines };

  if (plan) {
    for (const b of plan.banks) addBank(b.k, b.k === 'C' ? b.x : 0, b.y, b.k === 'C' && b.slide);
    for (const b of plan.bumpers)
      bumpers.push(bumper(b.x, b.y, br, b.drift ? 18 : 0, b.drift || b.ghost ? rng.next() * Math.PI * 2 : 0, b.ghost));
    for (const p of plan.pins) pins.push({ ...p, r: PIN_R });
    for (const p of plan.mines) mines.push({ ...p, r: MINE_R, cool: 0 });
    for (const q of plan.stars) stars.push({ ...q, on: true, back: 0 });
  } else {
    const nBanks = kind === 'gallery' ? 3 : kind === 'storm' ? Math.min(1, banksFor(d)) : banksFor(d);
    // A shooting gallery always slides its centre bank; the rest come from the seed.
    const sides =
      kind === 'shooter'
        ? ['C' as const, ...rng.shuffle(['L' as const, 'R' as const])]
        : rng.shuffle(['L' as const, 'R' as const, 'C' as const]);
    for (const k of sides.slice(0, nBanks)) {
      if (k === 'C')
        addBank(
          'C',
          MID + (kind === 'shooter' ? 0 : rng.int(-12, 12)),
          kind === 'shooter' ? rng.int(200, 230) : rng.int(246, 258),
          kind === 'shooter',
        );
      else addBank(k, 0, rng.int(150, 240 - len), false);
    }

    // Round bumpers: spread out in the upper field, clear of the banks, lanes, each other and the extras.
    // A bumper storm deals two more (two of them drifting), a target gallery one fewer; a ghost table
    // one more (they fade in and out). Most tables mirror them around the centre line, as a designer would.
    const extra = kind === 'storm' ? 2 : kind === 'gallery' || kind === 'pins' ? -1 : kind === 'ghost' ? 1 : 0;
    const want = bumpersFor(d) + extra;
    const drifting = kind === 'storm' ? 2 : kind === 'classic' && d >= 4 ? 1 : 0;
    const symmetric = kind !== 'storm' && rng.chance(0.6);
    const keep = [
      saucer && { x: saucer.x, y: saucer.y, r: SAUCER_R + 16 },
      vortex && { x: vortex.x, y: vortex.y, r: VORTEX_CORE + 34 },
    ].filter((k): k is Circle => !!k);
    const fits = (x: number, y: number, r: number, amp: number) =>
      !bumpers.some((b) => Math.max(0, Math.abs(x - b.x0) - amp - b.amp) ** 2 + (y - b.y) ** 2 < (b.r + r + 2 * BALL_R + 8) ** 2) &&
      !boxes.some(([x0, y0, x1, y1]) => x + amp > x0 - r - 18 && x - amp < x1 + r + 18 && y > y0 - r - 18 && y < y1 + r + 18) &&
      !keep.some((k) => Math.max(0, Math.abs(x - k.x) - amp) ** 2 + (y - k.y) ** 2 < (k.r + r) ** 2);
    const ghost = kind === 'ghost';
    for (let tries = 0; tries < 600 && bumpers.length < want + 1; tries++) {
      const amp = bumpers.length <= drifting ? rng.int(16, 26) : 0;
      const r = br + (tries % 3 === 0 ? 2 : 0);
      const x = rng.int(50 + amp, 186 - amp);
      const y = rng.int(LANE_Y1 + br + 18, kind === 'pins' ? 176 : 232);
      if (!fits(x, y, r, amp)) continue;
      const ph = amp || ghost ? rng.next() * Math.PI * 2 : 0;
      // Symmetric tables place a mirrored pair, or one on the centre line when one is left to place.
      const left = want + 1 - bumpers.length;
      if (symmetric && !amp && left >= 2 && Math.abs(x - MID) > r + BALL_R + 4) {
        bumpers.push(bumper(x, y, r, 0, ph, ghost));
        if (fits(mirror(x), y, r, 0)) bumpers.push(bumper(mirror(x), y, r, 0, ph + Math.PI, ghost));
        continue;
      }
      if (symmetric && !amp && left === 1 && fits(MID, y, r, 0)) {
        bumpers.push(bumper(MID, y, r, 0, ph, ghost));
        continue;
      }
      bumpers.push(bumper(x, y, r, amp, ph, ghost));
    }

    // A pin garden: staggered rows of rubber pins below the bumpers, mirrored around the centre line.
    if (kind === 'pins') {
      const rows = d >= 3 ? 3 : 2;
      const y0 = rng.int(166, 176);
      const gap = rng.pick([26, 30]);
      for (let r = 0; r < rows; r++) {
        const y = y0 + r * 22;
        const off = r % 2 ? gap / 2 : 0;
        for (let x = MID + off; x < 206; x += gap) {
          for (const px of x === MID ? [x] : [x, mirror(x)]) {
            if (boxes.some(([x0, by0, x1, by1]) => px > x0 - 20 && px < x1 + 20 && y > by0 - 20 && y < by1 + 20)) continue;
            if (bumpers.some((b) => Math.max(0, Math.abs(px - b.x0) - b.amp) ** 2 + (y - b.y) ** 2 < (b.r + PIN_R + 2 * BALL_R + 4) ** 2))
              continue;
            pins.push({ x: px, y, r: PIN_R });
          }
        }
      }
    }

    if (kind === 'mines')
      for (let i = 0; i < minesFor(d); i++) {
        const at = freeSpot(table, MINE_R + BALL_R);
        if (at) mines.push({ ...at, r: MINE_R, cool: 0 });
      }

    // Star pickups: five to hunt as a set, a few around the black hole, a lone one on a classic table.
    const nStars = kind === 'stars' ? 5 : kind === 'vortex' ? 3 : kind === 'classic' && d >= 2 ? 1 : 0;
    for (let i = 0; i < nStars; i++) {
      const at = freeSpot(table, STAR_R);
      if (at) stars.push({ ...at, on: true, back: 0 });
    }
  }

  const flen = flipLen(d) - (twist === 'stubby' ? 4 : 0);
  const flipper = (side: number): Flipper => ({
    px: side > 0 ? PIVOT.x : mirror(PIVOT.x),
    py: PIVOT.y,
    len: flen,
    side,
    a: FLIP_REST,
    w: 0,
  });
  const noSave = twist === 'nosave';
  return {
    d,
    kind,
    layout,
    twist,
    rng,
    segs,
    posts,
    bumpers,
    pins,
    mines,
    stars,
    starSet: stars.length >= 5,
    saucer,
    vortex,
    boxes,
    lock: 0,
    kick: [0, 0],
    t: 0,
    tilt: twist === 'tilt' ? rng.pick([-TILT, TILT]) : 0,
    wind: twist === 'wind' ? WIND : 0,
    windPh: twist === 'wind' ? rng.next() * Math.PI * 2 : 0,
    clock: twist === 'fuse' ? fuseFor(d) : Infinity,
    saveS: noSave ? 0 : saveFor(d),
    noSave,
    combo: 0,
    comboLeft: 0,
    tier: 0,
    frenzy: 0,
    guard: 0,
    comboSaved: false,
    targets,
    banks,
    lanes,
    lit: lanes.map(() => false),
    outlanes,
    inLaneSensor: -1,
    flippers: [flipper(1), flipper(-1)],
    press: [false, false],
    was: [false, false],
    bx: LANE_X,
    by: PLUNGER_Y,
    vx: 0,
    vy: 0,
    gravity: gravityFor(d) * (twist === 'heavy' ? 1.12 : 1),
    held: true,
    hold: HOLD_S,
    charging: false,
    charge: 0,
    inLane: true,
    save: 0,
    saveUsed: false,
    balls: BALLS,
    mult: 1,
    score: 0,
    goal: goalFor(d),
    bonus: 0,
    stuck: 0,
    done: false,
  };
}

/** A flipper's tip. */
export function flipperTip(f: Flipper) {
  return { x: f.px + f.side * f.len * Math.cos(f.a), y: f.py + f.len * Math.sin(f.a) };
}

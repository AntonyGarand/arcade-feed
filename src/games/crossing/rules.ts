import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { DX, DY, type Dir } from '../../kits/gesture/gesture';
import { PACK, type Layout } from './pack';

/**
 * A grid hopper: the field is ROWS lanes of COLS cells. The hopper's row is whole, its column is
 * whole on land and on roads but drifts with the log it rides on the river. Lanes are periodic, so
 * where every car and log sits is a pure function of the lane clock (which is what lets the solver
 * plan ahead). The lane clock runs with time, except while traffic is frozen (a combo reward).
 */
export const COLS = 9;
export const ROWS = 13;
/** Row of the far bank with the home slots, and of the start bank. */
export const GOAL_ROW = 0;
export const START_ROW = ROWS - 1;
const START_COL = 4;
/** Columns of the home slots in the goal row (the rest is hedge). */
export const SLOTS = [0, 2, 4, 6, 8];
/** Cells beyond each side edge where cars and logs wrap around, out of sight. */
const MARGIN = 4;
/** Seconds between two hops (the hop animation). */
export const HOP_S = 0.15;
/** Seconds the hopper stays splashed or squashed before it comes back at the start. */
export const RESPAWN_S = 0.8;
/** Half the hopper's width in cells, for collisions with cars. */
const HALF = 0.34;
export const ROW_POINTS = 10;
export const HOME_POINTS = 100;
export const TIME_POINTS = 10;
export const LIFE_BONUS = 50;

/** Home slots to fill. */
export const homesFor = (d: Difficulty) => byLevel(d, [2, 3, 4, 5, 5]);
/** Seconds for the whole level. */
export const timeFor = (d: Difficulty) => byLevel(d, [40, 50, 60, 68, 64]);
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 2, 2]);
/** River and road lanes in play (the other rows of each zone are grass). */
export const riverFor = (d: Difficulty) => byLevel(d, [3, 4, 5, 5, 5]);
export const roadFor = (d: Difficulty) => byLevel(d, [3, 4, 5, 5, 5]);
/** Speed multiplier for everything that moves. */
export const paceFor = (d: Difficulty) => byLevel(d, [1, 1.2, 1.45, 1.65, 1.85]);
/** Log length range in cells. */
const logFor = (d: Difficulty) =>
  byLevel(d, [
    [3, 4.5],
    [2.8, 3.8],
    [2.2, 3.2],
    [2, 2.8],
    [1.8, 2.5],
  ] as const);
/** Road gap range in cells between two cars. */
const gapFor = (d: Difficulty) =>
  byLevel(d, [
    [3.5, 7],
    [2.8, 5.5],
    [2.5, 4.5],
    [2.3, 4],
    [2.1, 3.6],
  ] as const);
/** Share of river items that are crocodiles. */
const crocFor = (d: Difficulty) => byLevel(d, [0, 0, 0.25, 0.35, 0.4]);

type LaneKind = 'goal' | 'river' | 'road' | 'grass';

/**
 * What moves in a lane: cars and trains on roads; logs, turtles, crocodiles and lily pads on the
 * river; snakes on the median.
 */
export type ItemType = 'car' | 'train' | 'log' | 'turtle' | 'croc' | 'lily' | 'snake';

interface Item {
  /** Position at time 0 along the lane's loop. */
  x0: number;
  len: number;
  /** Palette slot (cars). */
  tone: number;
  type: ItemType;
  /** Diving turtles: phase in their dive cycle (undefined: they never dive). */
  dive?: number | undefined;
}

/** The kinds of level: what fills the lanes, or a hand-made layout. */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'rush' },
  { id: 'railway', min: 2 },
  { id: 'turtles', min: 2 },
  { id: 'flood', min: 2 },
  { id: 'night', min: 3 },
  { id: 'lilies', min: 2 },
  { id: 'snakes', min: 3 },
  { id: 'surge', min: 3 },
  { id: 'gators', min: 4 },
  { id: 'pack', weight: 2 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/**
 * A second modifier stacked on the kind at Expert and Master: faster everything, shorter logs, packed
 * roads, less time, more crocodiles, or a snake on the median.
 */
export const TWISTS = ['swift', 'shortLogs', 'crowded', 'hurry', 'crocs', 'snake'] as const;
export type TwistId = (typeof TWISTS)[number];
const CLASH: Partial<Record<KindId, readonly TwistId[]>> = {
  snakes: ['snake'],
  rush: ['crowded'],
  turtles: ['crocs'],
  pack: ['shortLogs', 'crowded', 'crocs'],
};
export const twistsFor = (kind: KindId): TwistId[] => TWISTS.filter((t) => !CLASH[kind]?.includes(t));
/** The level from which a twist is stacked on the kind. */
export const TWIST_FROM: Difficulty = 4;

/** Diving turtles: seconds per cycle, and how long they stay under at the end of it (sinking before). */
const DIVE_S = 5;
const UNDER_S = 1.3;
/** Lily pads sink on a quicker cycle. */
const LILY_S = 4;
/** Gators in the home slots: seconds per cycle, and how long a head is up (deadly) in each. */
const GATOR_S = 7;
const GATOR_UP = 2.2;
/** A crocodile's jaws: this much of its front end bites. */
export const JAWS = 0.9;

/** Seconds between two forward hops before the streak ends. */
export const STREAK_WINDOW = 1.2;
/** Streak lengths that fire a combo event: freeze, shield, big freeze. */
export const STREAK_TIERS = [6, 12, 20] as const;
export type Reward = 'freeze' | 'shield' | 'bigFreeze';
const REWARDS: readonly Reward[] = ['freeze', 'shield', 'bigFreeze'];
/** Seconds traffic and the river stop for, by reward. */
const FREEZE_S = 2.5;
export const BIG_FREEZE_S = 4;

/** Advance a lane clock by `dt`, spending any freeze first. */
function tick(clock: number, freeze: number, dt: number) {
  const f = Math.min(freeze, dt);
  return { clock: clock + (dt - f), freeze: freeze - f, moved: dt - f };
}

export interface Lane {
  kind: LaneKind;
  /** Train tracks (a road lane with one long, fast train and a signal). */
  rail?: boolean;
  /** The median, with snakes on it (a road lane drawn as grass). */
  median?: boolean;
  /** Surging lane: it speeds up and slows down (`a` share of its speed, `w` radians/s, phase). */
  surge?: { a: number; w: number; ph: number };
  /** Goal lane: each slot's phase in the gator cycle. */
  gators?: number[];
  /** Cells per second, signed (positive = rightwards). */
  speed: number;
  /** Length of the loop the items travel around. */
  period: number;
  items: Item[];
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** How far a lane has moved by lane clock `t` (in cells; a surging lane speeds up and slows down). */
export function travel(lane: Lane, t: number): number {
  const u = lane.surge;
  return lane.speed * (u ? t + (u.a * Math.sin(u.w * t + u.ph)) / u.w : t);
}

/** Left edge of an item at lane clock `t` (between -MARGIN and period - MARGIN). */
export const itemX = (lane: Lane, it: Item, t: number) => mod(it.x0 + travel(lane, t), lane.period) - MARGIN;

/** How far a diving turtle group or lily pad has gone under at lane clock `t`: 0 up, 1 under (sinking between). */
export function sunk(it: Item, t: number): number {
  if (it.dive == null) return 0;
  const cycle = it.type === 'lily' ? LILY_S : DIVE_S;
  const p = mod(t + it.dive, cycle);
  const start = cycle - UNDER_S - 0.8;
  return p < start ? 0 : p >= cycle - UNDER_S ? 1 : (p - start) / 0.8;
}

/** Is a gator's head up in home slot `slot` at lane clock `t`? */
export function gatorAt(lanes: Lane[], slot: number, t: number): boolean {
  const g = lanes[GOAL_ROW].gators;
  return !!g && mod(t + g[slot], GATOR_S) < GATOR_UP;
}

/** Seconds until a gator's head comes up in home slot `slot` (Infinity without gators), for a warning. */
export function gatorSoon(lanes: Lane[], slot: number, t: number): number {
  const g = lanes[GOAL_ROW].gators;
  return g ? GATOR_S - mod(t + g[slot], GATOR_S) : Infinity;
}

/** Would a hopper at column `x` (left edge of its cell) of `row` be hit, drowned or swept away at lane clock `t`? `at`: its items' places then, if known. */
export function hazard(lanes: Lane[], row: number, x: number, t: number, at?: readonly number[]): boolean {
  const lane = lanes[row];
  if (lane.kind === 'goal') {
    const slot = SLOTS.indexOf(Math.round(x));
    return slot >= 0 && gatorAt(lanes, slot, t);
  }
  if (lane.kind === 'road')
    return lane.items.some((it, k) => {
      const ix = at ? at[k] : itemX(lane, it, t);
      return ix < x + 0.5 + HALF && ix + it.len > x + 0.5 - HALF;
    });
  if (lane.kind !== 'river') return false;
  if (x < -0.45 || x > COLS - 0.55) return true;
  const c = x + 0.5;
  return !lane.items.some((it, k) => {
    const ix = at ? at[k] : itemX(lane, it, t);
    if (c < ix || c >= ix + it.len) return false;
    if (it.type === 'turtle' || it.type === 'lily') return sunk(it, t) < 1;
    // A crocodile's back is safe; its jaws (the end it swims towards) bite.
    if (it.type === 'croc') return lane.speed > 0 ? c < ix + it.len - JAWS : c >= ix + JAWS;
    return true;
  });
}

/** Where a hop from (row, x) in `dir` lands, or null if it's refused (edge, hedge or full slot). */
function hopTarget(lanes: Lane[], filled: boolean[], row: number, x: number, dir: Dir) {
  const r = row + DY[dir];
  let nx = x + DX[dir];
  if (r < GOAL_ROW || r > START_ROW || nx < -0.3 || nx > COLS - 0.7) return null;
  if (lanes[r].kind !== 'river') nx = Math.max(0, Math.min(COLS - 1, Math.round(nx)));
  if (r === GOAL_ROW) {
    const slot = SLOTS.indexOf(nx);
    if (slot < 0 || filled[slot]) return null;
    return { row: r, x: nx, slot };
  }
  return { row: r, x: nx, slot: -1 };
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The stacked modifier (Expert and Master), and the hand-made layout (pack kind). */
  twist: TwistId | null;
  layout: Layout | null;
  lanes: Lane[];
  /** Seconds since the start. */
  time: number;
  /** Lane clock: where traffic and the river are (it stops while frozen). */
  clock: number;
  /** Seconds of frozen traffic left. */
  freeze: number;
  /** A freeze earned by a hop starts once that hop has landed (so it never changes the hop itself). */
  pending: number;
  /** A shield: the next hit costs no heart. */
  shield: boolean;
  /** Forward hops in a row, each within `STREAK_WINDOW` of the last; seconds left; milestones reached. */
  streak: number;
  streakLeft: number;
  tier: number;
  /** Reward of the milestone the last hop reached (null: none), for the card to celebrate. */
  reward: Reward | null;
  limit: number;
  row: number;
  x: number;
  /** Seconds before the next hop is allowed. */
  cool: number;
  /** A hop asked for mid-hop: it goes off as soon as this one lands (-1: none). Only the last one counts. */
  next: Dir | -1;
  /** Seconds left of the splash/squash before respawning (0 = alive). */
  dead: number;
  lives: number;
  maxLives: number;
  score: number;
  filled: boolean[];
  homes: number;
  need: number;
  /** Highest row (smallest index) reached on this crossing: only new rows score. */
  best: number;
  done: boolean;
}

/** What a lane builder reads: the level, and its twist's knobs. */
interface Tune {
  d: Difficulty;
  pace: number;
  log: number;
  gap: number;
  croc: number;
}

/** A road lane; rush hour packs the cars closer and drives them faster. */
function roadLane(t: Tune, rng: Rng, dir: number, rush = false): Lane {
  const truck = t.d >= 3 && rng.chance(0.35);
  const speed = dir * t.pace * (truck ? rng.next() * 0.4 + 0.7 : rng.next() * 0.9 + 0.9) * (rush ? 1.1 : 1);
  const [gMin, gMax] = gapFor(t.d).map((g) => g * t.gap * (rush ? 0.85 : 1));
  const items: Item[] = [];
  let at = 0;
  const tone = rng.pick([0, 3, 4, 5, 6]);
  while (at < COLS + 2 * MARGIN) {
    const len = truck ? rng.pick([2, 3]) : rng.pick(t.d >= 2 ? [1, 1, 2] : [1, 1, 1, 2]);
    items.push({ x0: at, len, tone, type: 'car' });
    at += len + gMin + rng.next() * (gMax - gMin) + Math.abs(speed) * 0.25;
  }
  return shift(rng, { kind: 'road', speed, period: at, items });
}

/** Train tracks: one long, fast train now and then (a signal blinks before it comes). */
function railLane(t: Tune, rng: Rng, dir: number): Lane {
  const speed = dir * (5.5 + rng.next() * 1.5) * Math.sqrt(t.pace);
  const len = rng.int(6, 8);
  // Seconds between two trains.
  const every = 6 + rng.next() * 3;
  return shift(rng, {
    kind: 'road',
    rail: true,
    speed,
    period: Math.max(len + COLS + 2 * MARGIN + 4, Math.abs(speed) * every),
    items: [{ x0: 0, len, tone: 7, type: 'train' }],
  });
}

/** A river lane of logs (now and then a crocodile from Hard up), or of turtle groups, some diving. */
function riverLane(t: Tune, rng: Rng, dir: number, turtles = false): Lane {
  const speed = dir * t.pace * (rng.next() * 0.6 + 0.6);
  const [lMin, lMax] = logFor(t.d).map((l) => l * t.log);
  const items: Item[] = [];
  let at = 0;
  while (at < COLS + 2 * MARGIN) {
    if (turtles) {
      const len = rng.pick([2, 3, 3]);
      items.push({ x0: at, len, tone: 0, type: 'turtle', dive: rng.chance(0.5) ? rng.next() * DIVE_S : undefined });
      at += len + 1 + rng.next() * (0.5 + t.d * 0.3);
      continue;
    }
    const croc = rng.chance(t.croc);
    const len = croc ? 3 + rng.next() * 0.6 : lMin + rng.next() * (lMax - lMin);
    items.push({ x0: at, len, tone: 0, type: croc ? 'croc' : 'log' });
    at += len + 1.2 + rng.next() * (0.6 + t.d * 0.35);
  }
  return shift(rng, { kind: 'river', speed, period: at, items });
}

/**
 * Lily pads: still pads on most columns, each sinking now and then on its own beat (neighbours out of
 * step, so there's always a way on).
 */
function lilyLane(t: Tune, rng: Rng): Lane {
  const items: Item[] = [];
  const gaps = new Set(rng.shuffle([1, 3, 5, 7]).slice(0, t.d >= 4 ? 2 : 1));
  const beat = rng.next() * LILY_S;
  for (let c = 0; c < COLS; c++)
    if (!gaps.has(c)) items.push({ x0: c + MARGIN, len: 1, tone: 0, type: 'lily', dive: mod(beat + c * 1.3 + rng.next() * 0.4, LILY_S) });
  return { kind: 'river', speed: 0, period: COLS + 2 * MARGIN, items };
}

/** The median with snakes slithering along it: no safe rest halfway. */
function snakeLane(t: Tune, rng: Rng): Lane {
  const n = t.d >= 5 ? 2 : 1;
  const period = COLS + 2 * MARGIN + 3;
  const items: Item[] = Array.from({ length: n }, (_, k) => ({ x0: (k * period) / n, len: 1.6, tone: 2, type: 'snake' as const }));
  const speed = (rng.chance(0.5) ? 1 : -1) * t.pace * (0.9 + rng.next() * 0.4);
  return shift(rng, { kind: 'road', median: true, speed, period, items });
}

/** Start the loop at a random phase. */
function shift(rng: Rng, lane: Lane): Lane {
  const off = rng.next() * lane.period;
  for (const it of lane.items) it.x0 = mod(it.x0 + off, lane.period);
  return lane;
}

const grass = (): Lane => ({ kind: 'grass', speed: 0, period: 1, items: [] });

function makeLanes(t: Tune, rng: Rng, kind: KindId): Lane[] {
  const d = t.d;
  const lanes: Lane[] = [{ kind: 'goal', speed: 0, period: 1, items: [] }];
  // Rows 1-5: river; 6: median; 7-11: road; 12: start. Lanes left out of play become grass strips.
  // Rush hour fills the road and dries a river lane; a flood turns road lanes into river.
  const rivers = kind === 'rush' ? Math.max(2, riverFor(d) - 1) : riverFor(d);
  const roads = kind === 'rush' ? 5 : roadFor(d);
  const dryRiver = new Set(rng.shuffle([2, 3, 4, 5]).slice(0, 5 - rivers));
  const dryRoad = new Set(rng.shuffle([7, 8, 9, 10, 11]).slice(0, 5 - roads));
  const open = [7, 8, 9, 10, 11].filter((r) => !dryRoad.has(r));
  const special = new Set(rng.shuffle(open).slice(0, kind === 'railway' ? 2 : kind === 'flood' ? Math.max(2, open.length - 2) : 0));
  const wet = [1, 2, 3, 4, 5].filter((r) => !dryRiver.has(r));
  const lily = new Set(kind === 'lilies' ? rng.shuffle(wet).slice(0, 2) : []);
  let dir = rng.chance(0.5) ? 1 : -1;
  for (let r = 1; r <= 5; r++) {
    lanes.push(dryRiver.has(r) ? grass() : lily.has(r) ? lilyLane(t, rng) : riverLane(t, rng, dir, kind === 'turtles' && r % 2 === 1));
    dir = -dir;
  }
  lanes.push(grass());
  for (let r = 7; r <= 11; r++) {
    if (dryRoad.has(r)) lanes.push(grass());
    else if (!special.has(r)) lanes.push(roadLane(t, rng, dir, kind === 'rush'));
    else lanes.push(kind === 'railway' ? railLane(t, rng, dir) : riverLane(t, rng, dir));

    dir = -dir;
  }
  lanes.push(grass());
  return lanes;
}

/** Lanes of a hand-made layout at the level's pace (each moving loop starts at a seeded phase). */
function layoutLanes(lay: Layout, t: Tune, rng: Rng): Lane[] {
  const lanes = lay.lanes.map((spec): Lane => {
    if (spec.type === 'grass') return grass();
    const pace = spec.type === 'rail' ? Math.sqrt(t.pace) : t.pace;
    const items: Item[] = spec.items.map(([type, len, x0, dives]) => ({
      x0,
      len,
      tone: type === 'car' ? rng.pick([0, 3, 4, 5, 6]) : type === 'train' ? 7 : type === 'snake' ? 2 : 0,
      type,
      dive: dives ? rng.next() * (type === 'lily' ? LILY_S : DIVE_S) : undefined,
    }));
    const lane: Lane = { kind: spec.type === 'river' ? 'river' : 'road', speed: spec.speed * pace, period: spec.period, items };
    if (spec.type === 'rail') lane.rail = true;
    if (spec.type === 'snake') lane.median = true;
    // Lily lanes stand still: the pads stay on their columns.
    return spec.speed ? shift(rng, lane) : lane;
  });
  return [{ kind: 'goal', speed: 0, period: 1, items: [] }, ...lanes, grass()];
}

/** Hand-made layouts dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

/** Options for tests: force the twist (null: none) or the hand-made layout. */
interface Deal {
  twist?: TwistId | null | undefined;
  layout?: string;
}

/**
 * Deal a level. Lanes are drawn from the seed, then checked with the solver: every home slot must be
 * reachable from the start (from a few start times), or the lanes are dealt again a little slower.
 */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, deal: Deal = {}): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const sites = packAt(d);
  const layout = kind === 'pack' ? (PACK.find((p) => p.id === deal.layout) ?? (sites.length ? rng.pick(sites) : PACK[0])) : null;
  const twist = deal.twist !== undefined ? deal.twist : d >= TWIST_FROM ? rng.pick(twistsFor(kind)) : null;
  const t: Tune = {
    d,
    pace: paceFor(d) * (twist === 'swift' ? 1.12 : 1),
    log: twist === 'shortLogs' ? 0.8 : 1,
    gap: twist === 'crowded' ? 0.8 : 1,
    croc: Math.min(0.6, crocFor(d) + (twist === 'crocs' ? 0.3 : 0)),
  };
  const lay = () => {
    const lanes = layout ? layoutLanes(layout, t, rng) : makeLanes(t, rng, kind);
    if (kind === 'snakes' || twist === 'snake') lanes[6] = snakeLane(t, rng);
    if (kind === 'surge')
      for (const l of lanes)
        if (l.speed && !l.rail)
          l.surge = { a: 0.55 + rng.next() * 0.3, w: (Math.PI * 2) / (4 + rng.next() * 3), ph: rng.next() * Math.PI * 2 };
    if (kind === 'gators') lanes[GOAL_ROW].gators = SLOTS.map((_, k) => mod(k * 2.9 + rng.next() * 1.5, GATOR_S));
    return lanes;
  };
  let lanes = lay();
  for (let tries = 0; tries < 30 && !fair(lanes); tries++) {
    // Dealt again, then a little slower each time (a hand-made layout keeps its lanes and only slows).
    if (!layout) lanes = lay();
    if (layout || tries > 10) for (const l of lanes) l.speed *= 0.9 ** (layout ? 1 : tries - 10);
  }
  const lives = livesFor(d);
  return {
    d,
    kind,
    twist,
    layout,
    lanes,
    time: 0,
    clock: 0,
    freeze: 0,
    pending: 0,
    shield: false,
    streak: 0,
    streakLeft: 0,
    tier: 0,
    reward: null,
    limit: Math.round(timeFor(d) * (twist === 'hurry' ? 0.88 : 1)),
    row: START_ROW,
    x: START_COL,
    cool: 0,
    next: -1,
    dead: 0,
    lives,
    maxLives: lives,
    score: 0,
    filled: SLOTS.map(() => false),
    homes: 0,
    need: homesFor(d),
    best: START_ROW,
    done: false,
  };
}

const fair = (lanes: Lane[]) => [0, 6.3, 13.7].every((t0) => reaches(lanes, t0, 20, 2).every(Boolean));

/** Steps per hop slot used by the solver (and by anything that wants to replay its plan exactly). */
export const SUBSTEPS = 3;
const SUB = HOP_S / SUBSTEPS;

/**
 * Fastest plan from (row, x) at lane clock t0 into a free home slot. Null when none gets there within
 * `maxS` seconds. With `every` > 1 it only hops on every `every`-th slot (a slower player). `freeze` is
 * the frozen traffic left (seconds) at the start.
 */
export function route(
  lanes: Lane[],
  filled: boolean[],
  row: number,
  x: number,
  t0: number,
  maxS: number,
  every = 1,
  freeze = 0,
): (Dir | -1)[] | null {
  let found: (Dir | -1)[] | null = null;
  explore(lanes, filled, row, x, t0, maxS, every, freeze, (_, plan) => {
    found = plan();
    return true;
  });
  return found;
}

/** Which home slots a player hopping every `every`-th slot can reach from the start within `maxS` seconds. */
export function reaches(lanes: Lane[], t0: number, maxS: number, every: number): boolean[] {
  const got = SLOTS.map(() => false);
  explore(lanes, got.slice(), START_ROW, START_COL, t0, maxS, every, 0, (slot) => {
    got[slot] = true;
    return got.every(Boolean);
  });
  return got;
}

/**
 * Search hop slots in time (BFS): one action per HOP_S (-1 = wait), each followed by SUBSTEPS steps of
 * HOP_S / SUBSTEPS. Calls `home` each time a path gets into a free slot (with its plan), until it returns true.
 */
function explore(
  lanes: Lane[],
  filled: boolean[],
  row: number,
  x: number,
  t0: number,
  maxS: number,
  every: number,
  freeze: number,
  home: (slot: number, plan: () => (Dir | -1)[]) => boolean,
): void {
  interface Node {
    row: number;
    x: number;
    prev: number;
    act: Dir | -1;
  }
  const nodes: Node[] = [{ row, x, prev: -1, act: -1 }];
  let layer = [0];
  let t = t0;
  let frz = freeze;
  const acts: (Dir | -1)[] = [0, -1, 1, 3, 2];
  const WAIT: (Dir | -1)[] = [-1];
  for (let k = 0; k * HOP_S < maxS && layer.length; k++) {
    // Lane clock after each of this slot's substeps (and how far the river moved), accumulated like the game does.
    const times: number[] = [];
    let tt = t;
    for (let j = 0; j < SUBSTEPS; j++) {
      const k2 = tick(tt, frz, SUB);
      tt = k2.clock;
      frz = k2.freeze;
      times.push(tt);
    }
    // How far each lane carries a rider in each substep (the same for every path in this slot).
    const drift = lanes.map((lane) =>
      lane.kind === 'river' && lane.speed !== 0 ? times.map((u, j) => travel(lane, u) - travel(lane, j ? times[j - 1] : t)) : null,
    );
    // Where each lane's items are after each substep, worked out the first time a path needs them.
    const spots: (number[] | undefined)[] = [];
    const itemsAt = (r: number, j: number) => (spots[r * SUBSTEPS + j] ??= lanes[r].items.map((it) => itemX(lanes[r], it, times[j])));
    const seen = new Set<number>();
    const next: number[] = [];
    for (const i of layer) {
      const n = nodes[i];
      for (const a of k % every ? WAIT : acts) {
        const to = a === -1 ? { row: n.row, x: n.x, slot: -1 } : hopTarget(lanes, filled, n.row, n.x, a);
        if (!to) continue;
        if (to.slot >= 0) {
          if (gatorAt(lanes, to.slot, t)) continue;
          const plan = () => {
            const out: (Dir | -1)[] = [a];
            for (let p = i; nodes[p].prev >= 0; p = nodes[p].prev) out.push(nodes[p].act);
            return out.reverse();
          };
          if (home(to.slot, plan)) return;
          continue;
        }
        let nx = to.x;
        let dead = false;
        const carry = drift[to.row];
        for (let j = 0; j < SUBSTEPS; j++) {
          if (carry) nx += carry[j];
          if (hazard(lanes, to.row, nx, times[j], itemsAt(to.row, j))) {
            dead = true;
            break;
          }
        }
        if (dead) continue;
        const key = to.row * 10000 + Math.round((nx + MARGIN) * 8);
        if (seen.has(key)) continue;
        seen.add(key);
        nodes.push({ row: to.row, x: nx, prev: i, act: a });
        next.push(nodes.length - 1);
      }
    }
    layer = next;
    t = tt;
  }
}

export type HopResult = '' | 'move' | 'home' | 'win';

/** Give a streak reward: frozen traffic, or a shield. */
export function grant(s: State, r: Reward) {
  if (r === 'shield') s.shield = true;
  else s.freeze = Math.max(s.freeze, r === 'freeze' ? FREEZE_S : BIG_FREEZE_S);
}

/** The queued hop, once the hopper has landed from the last one (-1: none, or not yet). */
export const queuedHop = (s: State): Dir | -1 => (s.next !== -1 && s.cool <= 1e-6 && s.dead <= 0 && !s.done ? s.next : -1);

/** Hop one cell in `dir` (if the hopper is alive; mid-hop, it's queued for the landing). Scores new rows and home slots; quick forward hops build a streak. */
export function hop(s: State, dir: Dir): HopResult {
  if (s.done || s.dead > 0) return '';
  if (s.cool > 1e-6) {
    s.next = dir;
    return '';
  }
  s.next = -1;
  const to = hopTarget(s.lanes, s.filled, s.row, s.x, dir);
  if (!to) return '';
  s.cool = HOP_S;
  s.reward = null;
  if (dir === 0) {
    s.streak++;
    s.streakLeft = STREAK_WINDOW;
    if (s.tier < STREAK_TIERS.length && s.streak >= STREAK_TIERS[s.tier]) {
      s.reward = REWARDS[s.tier++];
      if (s.reward === 'shield') grant(s, s.reward);
      else s.pending = s.reward === 'freeze' ? FREEZE_S : BIG_FREEZE_S;
    }
  }
  if (to.row < s.best) {
    s.score += ROW_POINTS * (s.best - to.row);
    s.best = to.row;
  }
  if (to.slot < 0) {
    s.row = to.row;
    s.x = to.x;
    return 'move';
  }
  if (gatorAt(s.lanes, to.slot, s.clock)) {
    // Into a gator's mouth: the next step finds the hopper in the slot, and that's a hit.
    s.row = to.row;
    s.x = to.x;
    return 'move';
  }
  s.filled[to.slot] = true;
  s.homes++;
  s.score += HOME_POINTS;
  s.row = START_ROW;
  s.x = START_COL;
  s.best = START_ROW;
  if (s.homes < s.need) return 'home';
  s.done = true;
  s.score += Math.ceil(Math.max(0, s.limit - s.time)) * TIME_POINTS + s.lives * LIFE_BONUS;
  return 'win';
}

export interface StepEvents {
  /** Hit by a car or fell in the water this step. */
  died: boolean;
  /** The shield took the hit: no heart lost. */
  shielded: boolean;
  /** The streak of forward hops ran out (after this many). */
  streakEnd: number;
  respawned: boolean;
  /** Out of lives or out of time. */
  over: boolean;
}

/** Advance by `dt` seconds: ride the log, check for cars and water, count down the clock. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = { died: false, shielded: false, streakEnd: 0, respawned: false, over: false };
  if (s.done) return ev;
  s.time += dt;
  const k = tick(s.clock, s.freeze, dt);
  const before = s.clock;
  s.clock = k.clock;
  s.freeze = k.freeze;
  s.cool = Math.max(0, s.cool - dt);
  if (s.pending && s.cool <= 1e-6) {
    s.freeze = Math.max(s.freeze, s.pending);
    s.pending = 0;
  }
  if (s.streak && (s.streakLeft -= dt) <= 0) endStreak(s, ev);
  if (s.time >= s.limit) {
    s.done = true;
    ev.over = true;
    return ev;
  }
  if (s.dead > 0) {
    s.dead -= dt;
    if (s.dead <= 0) {
      s.dead = 0;
      s.row = START_ROW;
      s.x = START_COL;
      ev.respawned = true;
    }
    return ev;
  }
  const lane = s.lanes[s.row];
  if (lane.kind === 'river' && lane.speed) s.x += travel(lane, s.clock) - travel(lane, before);
  if (hazard(s.lanes, s.row, s.x, s.clock)) {
    ev.died = true;
    s.next = -1;
    endStreak(s, ev);
    if (s.shield) {
      // The shield takes it: back to the start, no heart lost.
      s.shield = false;
      ev.shielded = true;
      s.dead = RESPAWN_S;
      return ev;
    }
    s.lives--;

    if (s.lives <= 0) {
      s.done = true;
      ev.over = true;
    } else s.dead = RESPAWN_S;
  }
  return ev;
}

/** The streak of forward hops is over (timed out, or the hopper went down). */
function endStreak(s: State, ev: StepEvents) {
  if (s.streak >= 2) ev.streakEnd = s.streak;
  s.streak = s.tier = 0;
  s.streakLeft = 0;
}

import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { Combo } from '../../kits/combo/combo';
import { DX, DY, type Dir } from '../../kits/gesture/gesture';
import { PACK, type ArenaDef } from './pack';

/**
 * Trails: light cycles on a grid. Every rider moves on its own, one cell at a time, and leaves a solid
 * trail; running into a wall or any trail ends it. Outlast the rivals. Pure logic, no drawing.
 */
export const COLS = 20;
export const ROWS = 24;
export const EMPTY = -1;
export const WALL = -2;

export const KINDS = [
  { id: 'open', weight: 2 },
  { id: 'blocks' },
  { id: 'wrap' },
  { id: 'boost', min: 2 },
  { id: 'shrink', min: 2 },
  { id: 'teams', min: 3 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** Cells per second. */
const speedFor = (d: Difficulty) => byLevel(d, [6, 7, 8, 8.5, 9.5]);
/** Rivals in the arena (teams levels: two rivals and an ally). */
const rivalsFor = (d: Difficulty) => byLevel(d, [1, 2, 2, 3, 3]);
/**
 * How clever each rival is, 1 (wanders, sometimes crashes) to 5 (claims space and hunts you down): the
 * leader first, then the pack.
 */
const brainsFor = (d: Difficulty): readonly number[] => byLevel(d, [[1], [2, 1], [2, 2], [3, 2, 1], [4, 3, 2]] as const);
/** Seconds before sudden death: the arena starts closing in on everyone. */
const limitFor = (d: Difficulty) => byLevel(d, [45, 40, 36, 32, 30]);
/** Shrinking arenas close in by one ring this often (seconds). */
const shrinkFor = (d: Difficulty) => byLevel(d, [9, 8, 7, 6.5, 6]);
/** Seconds of countdown before anyone moves. */
export const READY_S = 1.5;

/** Points: each cell you ride, each rival out, a rival out on your own trail, a clear, a near miss, a pad. */
const CELL_POINTS = 1;
export const KO_POINTS = 100;
export const CUT_POINTS = 100;
const WIN_POINTS = 200;
/** A clear also pays this much per second under `QUICK_S`: a clean, quick win is good play, not a poor score. */
export const QUICK_POINTS = 15;
export const QUICK_S = 20;
/** Teams levels: a clear with your ally still riding. */
export const ALLY_POINTS = 100;
const NEAR_POINTS = 5;
const PAD_POINTS = 25;

/** Near misses (riding right alongside a rival's trail) within this many seconds keep a streak going. */
const STREAK_S = 0.7;
export const STREAK_TIERS = [4, 10, 18, 28] as const;
export type Perk = 'shield' | 'jam' | 'erase' | 'surge';
const PERKS: readonly Perk[] = ['shield', 'jam', 'erase', 'surge'];
/** Shield: the next trail you hit, you ride through (it lasts this long). */
const SHIELD_S = 6;
/** Jam: rivals ride at this speed factor for this long. */
const JAM_S = 3;
const JAM_K = 0.6;
/** Erase: rival trail cells this close to you vanish. */
export const ERASE_R = 5;
/** Boost pads: speed factor and seconds, and how long a pad takes to light up again. */
const BOOST_K = 1.6;
const BOOST_S = 1.5;
const PAD_COOL = 6;
/** A crashed rider's trail fades out after this long. */
const FADE_S = 1;

export interface Rider {
  /** 0 is you; on teams levels 1 is your ally. */
  id: number;
  team: number;
  /** 0: steered by the player; 1–5: the AI's cleverness. */
  brain: number;
  x: number;
  y: number;
  dir: Dir;
  /** Where it was before its last move (for gliding), and progress towards the next move (0–1). */
  px: number;
  py: number;
  acc: number;
  alive: boolean;
  /** When it crashed (seconds), and whether its trail was cleared yet. */
  deadAt: number;
  faded: boolean;
  boost: number;
  /** Turns waiting for the next moves (the player can swipe faster than it moves). */
  turns: Dir[];
  /** Cells of its trail, oldest first. */
  trail: number[];
}

export interface State {
  d: Difficulty;
  kind: KindId;
  arena: string;
  wrap: boolean;
  /** Per cell: EMPTY, WALL, or the id of the rider whose trail it is. */
  grid: Int16Array;
  riders: Rider[];
  /** Boost pad cells, and seconds until each lights up again (0: ready). */
  pads: number[];
  padCool: number[];
  speed: number;
  time: number;
  ready: number;
  /** Rings the arena has closed in by, and when the next one closes. */
  ring: number;
  nextRing: number;
  /** The player's points, near-miss streak, perks running. */
  score: number;
  kos: number;
  cuts: number;
  streak: Combo;
  perks: Perk[];
  shield: number;
  jam: number;
  rng: Rng;
  ended: '' | 'won' | 'lost';
}

export const at = (x: number, y: number) => y * COLS + x;
/** How deep a cell sits from the outer edge (0: the edge). */
const depth = (x: number, y: number) => Math.min(x, y, COLS - 1 - x, ROWS - 1 - y);

/** Unfold a quarter into the full field (walls only; the border is added separately). */
export function unfold(quarter: readonly string[]): boolean[] {
  const walls = Array<boolean>(COLS * ROWS).fill(false);
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const qx = x < COLS / 2 ? x : COLS - 1 - x;
      const qy = y < ROWS / 2 ? y : ROWS - 1 - y;
      walls[at(x, y)] = quarter[qy][qx] === '#';
    }
  return walls;
}

/** Start cells and headings: you at the bottom, rivals top, left and right (the right one is the ally on teams levels). */
export const STARTS: readonly { x: number; y: number; dir: Dir }[] = [
  { x: 9, y: 20, dir: 0 },
  { x: 10, y: 3, dir: 2 },
  { x: 2, y: 10, dir: 1 },
  { x: 17, y: 13, dir: 3 },
];

/** A fresh symmetric arena: a few random wall blocks in the quarter, off the start lanes. */
export function generateQuarter(rng: Rng, blocks: number): string[] {
  const q = Array.from({ length: ROWS / 2 }, () => Array<string>(COLS / 2).fill('.'));
  const lane = (x: number, y: number) => (x >= 8 && y >= 2 && y <= 9) || (y >= 9 && y <= 11 && x >= 1 && x <= 8) || x === 0 || y === 0;
  for (let k = 0, tries = 0; k < blocks && tries < 200; tries++) {
    const horiz = rng.chance(0.5);
    const len = rng.int(1, 4);
    const x0 = rng.int(1, 8);
    const y0 = rng.int(1, 11);
    const cells = Array.from({ length: len }, (_, i) => (horiz ? [x0 + i, y0] : [x0, y0 + i]));
    if (cells.some(([x, y]) => x > 9 || y > 11 || lane(x, y) || q[y][x] === '#')) continue;
    for (const [x, y] of cells) q[y][x] = '#';
    k++;
  }
  return q.map((r) => r.join(''));
}

/** Arenas from the pack for a kind at a level. */
export const arenasFor = (kind: KindId, d: Difficulty): ArenaDef[] =>
  PACK.filter((a) => d >= a.min && d <= a.max && a.dense === (kind === 'blocks'));

/** Deal a level: kind, arena, riders. Same seed, same level (and the same rival choices). */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, arenaId?: string): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const fit = arenasFor(kind, d);
  let id = 'generated';
  let quarter: readonly string[];
  const fixed = arenaId ? PACK.find((a) => a.id === arenaId) : undefined;
  if (fixed) {
    id = fixed.id;
    quarter = fixed.quarter;
  } else if (arenaId !== 'generated' && fit.length && !rng.chance(0.25)) {
    const a = rng.pick(fit);
    id = a.id;
    quarter = a.quarter;
  } else quarter = generateQuarter(rng, kind === 'blocks' ? rng.int(7, 10) : rng.int(2, 5));
  const wrap = kind === 'wrap';
  const walls = unfold(quarter);
  const grid = new Int16Array(COLS * ROWS).fill(EMPTY);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (walls[at(x, y)] || (!wrap && depth(x, y) === 0)) grid[at(x, y)] = WALL;

  const teams = kind === 'teams';
  const count = teams ? 4 : 1 + rivalsFor(d);
  const riders: Rider[] = [];
  for (let i = 0; i < count; i++) {
    // On teams levels the ally takes the right start (3) and comes second.
    const s0 = STARTS[teams ? [0, 3, 1, 2][i] : i];
    riders.push({
      id: i,
      team: i === 0 || (teams && i === 1) ? 0 : 1,
      brain: i === 0 ? 0 : teams && i === 1 ? Math.max(2, brainsFor(d)[1] ?? 2) : (brainsFor(d)[teams ? i - 2 : i - 1] ?? 2),
      x: s0.x,
      y: s0.y,
      dir: s0.dir,
      px: s0.x,
      py: s0.y,
      acc: 0,
      alive: true,
      deadAt: 0,
      faded: false,
      boost: 0,
      turns: [],
      trail: [at(s0.x, s0.y)],
    });
    grid[at(s0.x, s0.y)] = i;
  }

  // Boost pads: four mirrored pairs on open floor, off the start lanes.
  const pads: number[] = [];
  if (kind === 'boost') {
    const spots: [number, number][] = [];
    for (let y = 2; y < ROWS / 2 - 1; y++)
      for (let x = 2; x < COLS / 2 - 1; x++) if (!walls[at(x, y)] && x < 8 && y !== 10) spots.push([x, y]);
    for (const [x, y] of rng.shuffle(spots).slice(0, 2))
      for (const [mx, my] of [
        [x, y],
        [COLS - 1 - x, y],
        [x, ROWS - 1 - y],
        [COLS - 1 - x, ROWS - 1 - y],
      ])
        pads.push(at(mx, my));
  }

  const s: State = {
    d,
    kind,
    arena: id,
    wrap,
    grid,
    riders,
    pads,
    padCool: pads.map(() => 0),
    speed: speedFor(d),
    time: 0,
    ready: READY_S,
    ring: 0,
    nextRing: kind === 'shrink' ? shrinkFor(d) : limitFor(d),
    score: 0,
    kos: 0,
    cuts: 0,
    streak: new Combo(),
    perks: [],
    shield: 0,
    jam: 0,
    rng,
    ended: '',
  };
  s.streak = new Combo({ window: STREAK_S, tiers: STREAK_TIERS, onTier: (tier) => s.perks.push(PERKS[tier - 1]) });
  return s;
}

/** The cell one step from (x, y) heading `dir`, or -1 off the field (wrap-around arenas never are). */
export function ahead(s: State, x: number, y: number, dir: Dir): number {
  let nx = x + DX[dir];
  let ny = y + DY[dir];
  if (s.wrap) {
    nx = (nx + COLS) % COLS;
    ny = (ny + ROWS) % ROWS;
  } else if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return -1;
  return at(nx, ny);
}

const open = (s: State, i: number) => i >= 0 && s.grid[i] === EMPTY;

/** Queue a turn for the player. Turning straight back, or repeating the heading, is ignored. */
export function turn(s: State, dir: Dir) {
  const me = s.riders[0];
  const last = me.turns.at(-1) ?? me.dir;
  if (dir === last || (dir + 2) % 4 === last || me.turns.length >= 2) return;
  me.turns.push(dir);
}

/** Neighbour table (4 per cell, -1 off the field), one for walled arenas and one for wrap-around. */
const NEIGHBOURS = [false, true].map((wrap) => {
  const t = new Int16Array(COLS * ROWS * 4);
  for (let i = 0; i < COLS * ROWS; i++)
    for (let dd = 0; dd < 4; dd++) {
      let nx = (i % COLS) + DX[dd];
      let ny = Math.floor(i / COLS) + DY[dd];
      if (wrap) {
        nx = (nx + COLS) % COLS;
        ny = (ny + ROWS) % ROWS;
      }
      t[i * 4 + dd] = nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS ? -1 : at(nx, ny);
    }
  return t;
});

/** Scratch buffers for the searches below (reused: they run many times a second). */
const queue = new Int16Array(COLS * ROWS);
const seen = new Uint8Array(COLS * ROWS);

/** Open cells reachable from `from` (counting up to `cap`). */
function area(s: State, from: number, cap: number): number {
  if (!open(s, from)) return 0;
  const nb = NEIGHBOURS[s.wrap ? 1 : 0];
  seen.fill(0);
  seen[from] = 1;
  queue[0] = from;
  let n = 1;
  for (let k = 0; k < n && n < cap; k++) {
    const i = queue[k];
    for (let dd = 0; dd < 4; dd++) {
      const j = nb[i * 4 + dd];
      if (j < 0 || seen[j] || s.grid[j] !== EMPTY) continue;
      seen[j] = 1;
      queue[n++] = j;
    }
  }
  return n;
}

/** Distances (steps over open floor) from the given cells; 9999 where it can't reach. */
function dist(s: State, from: number[]): Int16Array {
  const nb = NEIGHBOURS[s.wrap ? 1 : 0];
  const out = new Int16Array(COLS * ROWS).fill(9999);
  let n = 0;
  for (const f of from)
    if (f >= 0 && out[f] === 9999) {
      out[f] = 0;
      queue[n++] = f;
    }
  for (let k = 0; k < n; k++) {
    const i = queue[k];
    for (let dd = 0; dd < 4; dd++) {
      const j = nb[i * 4 + dd];
      if (j < 0 || out[j] !== 9999 || s.grid[j] !== EMPTY) continue;
      out[j] = out[i] + 1;
      queue[n++] = j;
    }
  }
  return out;
}

/** Cells `me` would reach first from `cell`, minus the ones the other team would (a territory score). */
function territory(s: State, cell: number, theirs: Int16Array): number {
  const mine = dist(s, [cell]);
  let score = 0;
  for (let i = 0; i < mine.length; i++) {
    if (mine[i] === 9999 && theirs[i] === 9999) continue;
    if (mine[i] < theirs[i]) score++;
    else if (theirs[i] < mine[i]) score--;
  }
  return score;
}

/** How far a rider could go straight from `cell` heading `dir` (up to `cap`). */
function run(s: State, cell: number, dir: Dir, cap: number): number {
  let n = 0;
  for (let i = cell; n < cap; n++) {
    i = ahead(s, i % COLS, Math.floor(i / COLS), dir);
    if (!open(s, i)) break;
  }
  return n;
}

/** Chance of a careless move, by cleverness. */
const SLIP = [0, 0.25, 0.12, 0.06, 0.03, 0];

/** The heading an AI (or the test autopilot, as rider 0) picks for its next move. */
export function think(s: State, r: Rider, brain = r.brain): Dir {
  const dirs = ([0, 1, 2, 3] as Dir[]).filter((dd) => dd !== (r.dir + 2) % 4);
  const ok = dirs.filter((dd) => open(s, ahead(s, r.x, r.y, dd)));
  if (!ok.length) return r.dir;
  const straight = ok.includes(r.dir);
  if (brain <= 1) {
    // Wanders: keeps going until it's about to hit something (and doesn't always notice).
    if (straight && !s.rng.chance(0.06)) return r.dir;
    if (!straight && s.rng.chance(0.2)) return r.dir;
    return s.rng.pick(ok);
  }
  if (s.rng.chance(SLIP[brain])) return s.rng.pick(ok);
  if (brain === 2) {
    // Looks a few cells ahead and turns towards the longer run.
    const best = Math.max(...ok.map((dd) => run(s, ahead(s, r.x, r.y, dd), dd, 8)));
    if (straight && run(s, ahead(s, r.x, r.y, r.dir), r.dir, 8) >= Math.min(best, 3) && !s.rng.chance(0.04)) return r.dir;
    return s.rng.pick(ok.filter((dd) => run(s, ahead(s, r.x, r.y, dd), dd, 8) === best));
  }
  // Clever riders weigh the room behind each move (never ride into a pocket smaller than the best).
  const rooms = ok.map((dd) => area(s, ahead(s, r.x, r.y, dd), 400));
  const most = Math.max(...rooms);
  let cand = ok.filter((_, k) => rooms[k] >= most * (brain >= 4 ? 0.85 : 1));
  if (brain === 3) return cand.includes(r.dir) ? r.dir : s.rng.pick(cand);
  if (cand.length === 1) return cand[0];
  // Where the other team can get to (from the cells around their heads).
  const foes = s.riders.filter((o) => o.alive && o.team !== r.team).flatMap((o) => [0, 1, 2, 3].map((dd) => ahead(s, o.x, o.y, dd as Dir)));
  const reach = foes.filter((f) => open(s, f));
  const theirs = dist(s, reach);
  // Experts claim territory (cells they'd reach before anyone else); masters also hunt the player.
  const me = s.riders[0];
  const scored = cand.map((dd) => {
    const cell = ahead(s, r.x, r.y, dd);
    let v =
      territory(
        s,
        cell,
        reach.includes(cell)
          ? dist(
              s,
              reach.filter((f) => f !== cell),
            )
          : theirs,
      ) + (dd === r.dir ? 0.5 : 0);
    if (brain >= 5 && r.team !== me.team && me.alive) {
      // Aim for the cell a few moves ahead of the player: cut in front of it.
      let tx = me.x;
      let ty = me.y;
      for (let k = 0; k < 4; k++) {
        const n = ahead(s, tx, ty, me.dir);
        if (!open(s, n)) break;
        tx = n % COLS;
        ty = Math.floor(n / COLS);
      }
      const cx = cell % COLS;
      const cy = Math.floor(cell / COLS);
      v -= (Math.abs(cx - tx) + Math.abs(cy - ty)) * 0.8;
    }
    return v;
  });
  const top = Math.max(...scored);
  cand = cand.filter((_, k) => scored[k] === top);
  return cand.includes(r.dir) ? r.dir : cand[0];
}

interface Crash {
  id: number;
  x: number;
  y: number;
  /** Whose trail it hit (a rider id), or WALL. */
  by: number;
}

export interface Events {
  /** The riders moved (a tick happened). */
  moved: boolean;
  crashes: Crash[];
  /** Trails of crashed riders that just faded out. */
  faded: number[];
  /** Points the player scored this step. */
  points: number;
  /** The part of a clear's points that came from being quick. */
  quick: number;
  /** Near-miss streak after this step (0: no near miss), the milestone reached and what it unlocked. */
  near: number;
  tier: number;
  perk: Perk | null;
  /** The shield took a hit. */
  shielded: boolean;
  /** Riders that hit a boost pad (their ids). */
  pads: number[];
  /** The arena closed in by a ring. */
  shrank: boolean;
  /** The countdown finished: go! */
  go: boolean;
  won: boolean;
  lost: boolean;
}

const noEvents = (): Events => ({
  moved: false,
  crashes: [],
  faded: [],
  points: 0,
  quick: 0,
  near: 0,
  tier: 0,
  perk: null,
  shielded: false,
  pads: [],
  shrank: false,
  go: false,
  won: false,
  lost: false,
});

const foesOf = (s: State, team: number) => s.riders.filter((r) => r.alive && r.team !== team);

function crash(s: State, r: Rider, by: number, ev: Events) {
  r.alive = false;
  r.deadAt = s.time;
  ev.crashes.push({ id: r.id, x: r.x, y: r.y, by });
  if (r.team !== 0) {
    let pts = KO_POINTS;
    s.kos++;
    // Out on your trail: you cut it off.
    if (by === 0) {
      pts += CUT_POINTS;
      s.cuts++;
    }
    s.score += pts;
    ev.points += pts;
  }
}

/** Move one rider by one cell. */
function advance(s: State, r: Rider, ev: Events) {
  if (r.id === 0) r.dir = r.turns.shift() ?? r.dir;
  else r.dir = think(s, r);
  const next = ahead(s, r.x, r.y, r.dir);
  r.px = r.x;
  r.py = r.y;
  if (next < 0) return crash(s, r, WALL, ev);
  const owner = s.grid[next];
  if (owner !== EMPTY) {
    // The shield rides through one trail (never a wall).
    if (r.id === 0 && s.shield > 0 && owner !== WALL) {
      s.shield = 0;
      ev.shielded = true;
    } else {
      r.x = next % COLS;
      r.y = Math.floor(next / COLS);
      return crash(s, r, owner, ev);
    }
  }
  r.x = next % COLS;
  r.y = Math.floor(next / COLS);
  s.grid[next] = r.id;
  r.trail.push(next);
  const pad = s.pads.indexOf(next);
  if (pad >= 0 && s.padCool[pad] <= 0) {
    s.padCool[pad] = PAD_COOL;
    r.boost = BOOST_S;
    ev.pads.push(r.id);
    if (r.id === 0) {
      s.score += PAD_POINTS;
      ev.points += PAD_POINTS;
    }
  }
  if (r.id !== 0) return;
  s.score += CELL_POINTS;
  ev.points += CELL_POINTS;
  // Near miss: a rival's trail right alongside.
  const near = ([1, 3] as const).some((side) => {
    const j = ahead(s, r.x, r.y, ((r.dir + side) % 4) as Dir);
    if (j < 0) return false;
    const o = s.grid[j];
    return o >= 0 && s.riders[o].team !== 0;
  });
  if (near) {
    const tier = s.streak.hit();
    const pts = NEAR_POINTS * (1 + s.streak.tier);
    s.score += pts;
    ev.points += pts;
    ev.near = s.streak.count;
    if (tier) {
      ev.tier = tier;
      ev.perk = s.perks.at(-1) ?? null;
    }
  }
}

/** Turn on what a streak milestone unlocks. */
export function grant(s: State, perk: Perk) {
  if (perk === 'shield' || perk === 'surge') s.shield = SHIELD_S;
  if (perk === 'jam' || perk === 'surge') s.jam = JAM_S;
  if (perk === 'erase') {
    const me = s.riders[0];
    for (let i = 0; i < s.grid.length; i++) {
      const o = s.grid[i];
      if (o < 0 || s.riders[o].team === 0) continue;
      if (Math.abs((i % COLS) - me.x) + Math.abs(Math.floor(i / COLS) - me.y) > ERASE_R) continue;
      // A rider's own head stays.
      const r = s.riders[o];
      if (r.alive && i === at(r.x, r.y)) continue;
      s.grid[i] = EMPTY;
    }
  }
}

/** Close the arena in by a ring: open floor on it turns to wall, except right around a head. */
function shrink(s: State, ev: Events) {
  s.ring++;
  const heads = s.riders.filter((r) => r.alive);
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      if (depth(x, y) !== s.ring - (s.wrap ? 1 : 0) || s.grid[at(x, y)] !== EMPTY) continue;
      if (heads.some((r) => Math.abs(r.x - x) <= 1 && Math.abs(r.y - y) <= 1)) continue;
      s.grid[at(x, y)] = WALL;
    }
  ev.shrank = true;
}

/** Will the next ring close soon (seconds left), for a warning blink? */
export const ringWarning = (s: State) => s.nextRing - s.time;
/** Cells of the next ring to close. */
export const nextRingDepth = (s: State) => s.ring + 1 - (s.wrap ? 1 : 0);
export const depthOf = depth;

/** Advance the run by `dt` seconds. */
export function step(s: State, dt: number): Events {
  const ev = noEvents();
  if (s.ended) return ev;
  if (s.ready > 0) {
    s.ready -= dt;
    if (s.ready <= 0) ev.go = true;
    return ev;
  }
  s.time += dt;
  s.shield = Math.max(0, s.shield - dt);
  s.jam = Math.max(0, s.jam - dt);
  for (let k = 0; k < s.padCool.length; k++) s.padCool[k] = Math.max(0, s.padCool[k] - dt);

  for (const r of s.riders) {
    if (!r.alive) continue;
    r.boost = Math.max(0, r.boost - dt);
    r.acc += dt * s.speed * (r.boost > 0 ? BOOST_K : 1) * (s.jam > 0 && r.team !== 0 ? JAM_K : 1);
  }
  // Moves happen in rounds so riders stay in step: everyone due moves once, then again if still due.
  for (let guard = 0; guard < 4; guard++) {
    const due = s.riders.filter((r) => r.alive && r.acc >= 1);
    if (!due.length) break;
    for (const r of due) {
      if (!r.alive) continue;
      r.acc -= 1;
      advance(s, r, ev);
      ev.moved = true;
    }
  }

  s.streak.update(dt);
  while (s.perks.length) grant(s, s.perks.shift()!);

  // Crashed riders' trails fade out after a moment, freeing the floor.
  for (const r of s.riders)
    if (!r.alive && !r.faded && s.time - r.deadAt >= FADE_S) {
      r.faded = true;
      for (const i of r.trail) if (s.grid[i] === r.id) s.grid[i] = EMPTY;
      ev.faded.push(r.id);
    }

  // Shrinking arenas close in on a timer; every arena does after the time limit (sudden death).
  if (s.time >= s.nextRing && s.ring < Math.min(COLS, ROWS) / 2 - 2) {
    shrink(s, ev);
    s.nextRing = s.time + (s.kind === 'shrink' && s.time < limitFor(s.d) ? shrinkFor(s.d) : 3);
  }

  const me = s.riders[0];
  if (!me.alive) {
    s.ended = 'lost';
    ev.lost = true;
  } else if (!foesOf(s, 0).length) {
    s.ended = 'won';
    const quick = Math.round(Math.max(0, QUICK_S - s.time) * QUICK_POINTS);
    ev.quick = quick;
    const bonus = WIN_POINTS + quick + (s.riders.some((r) => r.id !== 0 && r.team === 0 && r.alive) ? ALLY_POINTS : 0);
    s.score += bonus;
    ev.points += bonus;
    ev.won = true;
  }
  return ev;
}

import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import type { Dir } from '../../kits/gesture/gesture';
import {
  ALL,
  COLS,
  connected,
  depth,
  DIRS,
  idx,
  inStartLane,
  makesDeadEnd,
  manhattan,
  mazeWalls,
  neighbour,
  packWalls,
  reachable,
  ROWS,
  scatterWalls,
  START_ROW,
} from './grid';
import { PACK, packAt, type PackMap } from './pack';

const START_LEN = 3;
/** A pellet is worth this much, plus a bonus for reaching it quickly. */
export const PELLET_POINTS = 10;
/** Fast bonus: QUICK points minus one per step taken since the last pellet. */
export const QUICK = 30;
/** A golden pellet: worth this much, gone after `GOLD_STEPS` steps. It doesn't count towards the goal. */
export const GOLD_POINTS = 40;
export const GOLD_STEPS = 26;
/** A natural golden pellet shows up after every `GOLD_EVERY` pellets eaten. */
const GOLD_EVERY = 4;
/** Pellets (golden ones too) eaten within this many steps of each other keep a chain going. */
export const CHAIN_STEPS = 16;
/** Chain lengths that fire an event: golden pellet, slow-mo, ghost, then a feast (golden + slow-mo). */
export const CHAIN_TIERS = [3, 5, 8, 12] as const;
/** Seconds of slow motion, and the speed factor while it runs. */
const SLOW_S = 6;
const SLOW_K = 0.6;
/** Steps of ghost: the snake slips through inner walls, beetles and itself. */
export const GHOST_STEPS = 30;
/** Points for squashing a beetle as a ghost. */
export const BEETLE_POINTS = 25;
/** Gates stay open this many steps, then shut for `GATE_SHUT`; they blink `GATE_WARN` steps before shutting. */
export const GATE_OPEN = 14;
const GATE_SHUT = 10;
export const GATE_WARN = 4;
/** The rival snake's length. */
const RIVAL_LEN = 4;
/** Chance a level that can use a hand-made map deals one. */
const PACK_ODDS = 0.4;

export const goalFor = (d: Difficulty) => byLevel(d, [8, 12, 16, 20, 24]);
/** Steps per second. */
export const speedFor = (d: Difficulty) => byLevel(d, [5, 6.5, 8, 9.5, 10.5]);
/** Inner wall segments on top of the border (classic maps). */
export const wallsFor = (d: Difficulty) => byLevel(d, [0, 4, 7, 10, 12]);
/** Steps a pellet lasts before it rots into a mushroom (rot maps and twist). */
export const rotFor = (d: Difficulty) => byLevel(d, [40, 38, 34, 30, 27]);
/** Mushrooms on the field at most: past that, the oldest withers as a new one sprouts. */
export const maxSporesFor = (d: Difficulty) => byLevel(d, [6, 8, 10, 12, 14]);
const beetlesFor = (d: Difficulty) => byLevel(d, [1, 1, 2, 3, 3]);

/** The kinds of map a level can deal. */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'maze', min: 2 },
  { id: 'portals' },
  { id: 'runaway', min: 2 },
  { id: 'mushrooms', min: 2 },
  { id: 'beetles', min: 3 },
  { id: 'shrink', min: 3 },
  { id: 'gates', min: 3 },
  { id: 'rot', min: 3 },
  { id: 'rival', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['swift', 'spores', 'beetle', 'rot'] as const;
export type TwistId = (typeof TWISTS)[number];
/** Twists that would repeat what the kind already does. */
const CLASH: Partial<Record<TwistId, readonly KindId[]>> = {
  spores: ['mushrooms'],
  beetle: ['beetles'],
  rot: ['rot', 'runaway'],
};

/** Kinds that can play on a hand-made map (shrinking and gated maps build their own; beetles and the rival need open ground). */
const PACK_KINDS: ReadonlySet<KindId> = new Set(['classic', 'maze', 'portals', 'runaway', 'mushrooms', 'rot']);

/** What a chain milestone unlocks. */
export type Perk = 'gold' | 'slow' | 'ghost' | 'feast';
const PERKS: readonly Perk[] = ['gold', 'slow', 'ghost', 'feast'];

/** A beetle crawling back and forth along a line: running into it ends the run. */
interface Beetle {
  at: number;
  dir: Dir;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-made map the walls come from, or null for a generated one. */
  map: PackMap | null;
  twist: TwistId | null;
  /** Row-major: true = wall. */
  walls: boolean[];
  /** Portal cells in pairs: entering `portals[2k]` comes out next to `portals[2k + 1]` and back. */
  portals: number[];
  beetles: Beetle[];
  /** Deadly mushrooms (sprouted or rotted pellets). */
  spores: number[];
  /** A mushroom sprouts after every `sporeEvery` pellets (0: never). */
  sporeEvery: number;
  /** Steps a pellet lasts before rotting (0: never), and the steps the current one has left. */
  rot: number;
  rotLeft: number;
  /** Gate cells (open, or shut and deadly), whether they're open and steps until they flip. */
  gates: number[];
  gateOpen: boolean;
  gateIn: number;
  /** Gate cells shut right now (a gate never shuts on the snake). */
  shut: boolean[];
  /** The rival snake, head first (empty: none), and how often it moves (ticks out of 3). */
  rival: number[];
  rivalPace: number;
  /** Runaway pellets hop every this many steps. */
  hopEvery: number;
  /** Cells from head to tail. */
  body: number[];
  dir: Dir;
  /** Turns waiting for the next steps (swipes can come faster than steps). */
  turns: Dir[];
  pellet: number;
  /** Golden pellet cell (-1: none) and the steps it has left. */
  gold: number;
  goldLeft: number;
  eaten: number;
  goal: number;
  /** Segments still to grow. */
  grow: number;
  steps: number;
  sinceLast: number;
  /** Pellets eaten in a quick chain, steps since the last one, and milestones reached. */
  chain: number;
  sinceChain: number;
  tier: number;
  /** Seconds of slow motion left; steps of ghost left. */
  slow: number;
  ghost: number;
  /** Rings the arena has closed in by (shrink maps), and the pellet counts that close the next ones. */
  ring: number;
  shrinkAt: number[];
  score: number;
  speed: number;
  acc: number;
  rng: Rng;
}

/** Cells that never move and stop the snake: walls, mushrooms and every gate cell (open or not). */
const fixedBlocks = (s: State) => new Set([...s.spores, ...s.gates]);

/** Cells nothing stands on: no wall, snake, portal, beetle, gate, mushroom or pellet (and inside the closing ring). */
function freeCells(s: State): number[] {
  const taken = new Set([...s.body, ...s.portals, ...s.beetles.map((b) => b.at), ...s.spores, ...s.gates, ...s.rival, s.pellet, s.gold]);
  return ALL.filter((i) => !s.walls[i] && !taken.has(i) && depth(i) > s.ring);
}

function placePellet(s: State) {
  s.pellet = -1;
  const open = freeCells(s);
  s.pellet = open.length ? s.rng.pick(open) : -1;
  s.rotLeft = s.rot;
}

/** Put a golden pellet down (if there isn't one yet), away from the head. */
function placeGold(s: State) {
  if (s.gold >= 0) return;
  const head = s.body[0];
  const far = freeCells(s).filter((i) => manhattan(i, head) >= 4);
  if (!far.length) return;
  s.gold = s.rng.pick(far);
  s.goldLeft = GOLD_STEPS;
}

/**
 * Grow a mushroom on `at` (or on a random free cell well away from the head): only where it can't seal
 * off part of the field or leave a dead end. With too many about, the oldest withers first. Returns
 * its cell, or -1.
 */
function sprout(s: State, at = -1): number {
  const head = s.body[0];
  if (s.spores.length >= maxSporesFor(s.d)) s.spores.shift();
  const spots = at >= 0 ? [at] : s.rng.shuffle(freeCells(s).filter((i) => manhattan(i, head) >= 4)).slice(0, 24);
  const blocked = fixedBlocks(s);
  for (const i of spots) {
    if (manhattan(i, head) < 2) continue;
    blocked.add(i);
    if (
      !makesDeadEnd(s.walls, [i], blocked) &&
      reachable(s.walls, head, blocked) === ALL.filter((j) => !s.walls[j] && !blocked.has(j)).length
    ) {
      s.spores.push(i);
      return i;
    }
    blocked.delete(i);
  }
  return -1;
}

/** A rival snake of `RIVAL_LEN` cells along a free row far from the start lane, or none. */
function placeRival(s: State) {
  const taken = new Set([...s.portals, ...s.beetles.map((b) => b.at), ...s.gates]);
  for (const r of [2, ROWS - 3, 3, ROWS - 4, 1, ROWS - 2])
    for (let c = COLS - 2; c - RIVAL_LEN + 1 >= 1; c--) {
      const cells = Array.from({ length: RIVAL_LEN }, (_, k) => idx(c - k, r));
      if (cells.every((i) => !s.walls[i] && !taken.has(i))) {
        s.rival = cells;
        return;
      }
    }
}

/**
 * Beetles patrol stretches of open cells, off the start lane, apart. They start in the open (all eight
 * cells around clear), so none paces up and down a 1-wide corridor, corking it.
 */
function placeBeetles(s: State, count: number) {
  const roomy = (i: number) => [-1, 0, 1].every((dr) => [-1, 0, 1].every((dc) => !s.walls[i + dr * COLS + dc]));
  const spots = s.rng.shuffle(
    ALL.filter(
      (i) => !s.walls[i] && depth(i) >= 2 && Math.abs(Math.floor(i / COLS) - START_ROW) >= 3 && !s.portals.includes(i) && roomy(i),
    ),
  );
  for (const at of spots) {
    if (s.beetles.length >= count) break;
    if (s.beetles.some((b) => manhattan(b.at, at) < 5) || s.rival.some((r) => manhattan(r, at) < 3)) continue;
    s.beetles.push({ at, dir: s.rng.pick(DIRS) });
  }
}

export interface LevelOpts {
  kind?: KindId;
  /** A hand-made map id, or null for a generated one (undefined: dealt). */
  map?: string | null;
  /** A twist, or null for none (undefined: dealt). */
  twist?: TwistId | null;
}

/** Deal a map: border, seeded or hand-made inner walls, the kind's twist and a second twist up top, all from the seed. */
export function createLevel(d: Difficulty, rng: Rng, opts: KindId | LevelOpts = {}): State {
  const o = typeof opts === 'string' ? { kind: opts } : opts;
  const kind = o.kind ?? dealKind(rng, d, KINDS).id;
  let map: PackMap | null = null;
  if (o.map !== undefined) map = PACK.find((m) => m.id === o.map) ?? null;
  else if (PACK_KINDS.has(kind) && rng.chance(kind === 'maze' ? 0.5 : PACK_ODDS))
    map = rng.pick(packAt(d, kind === 'classic' || kind === 'maze'));
  let twist: TwistId | null = null;
  if (o.twist !== undefined) twist = o.twist;
  else if (d >= 4) twist = rng.pick(TWISTS.filter((t) => !CLASH[t]?.includes(kind)));

  let walls = ALL.map((i) => depth(i) === 0);
  let gateSegs: number[][] = [];
  if (map) walls = packWalls(map);
  else if (kind === 'maze') {
    mazeWalls(walls, rng, d);
    if (!connected(walls)) for (let i = 0; i < walls.length; i++) walls[i] = depth(i) === 0;
  } else if (kind === 'portals' || kind === 'runaway' || kind === 'rot') scatterWalls(walls, rng, Math.max(0, wallsFor(d) - 3));
  else if (kind === 'mushrooms') scatterWalls(walls, rng, Math.max(0, wallsFor(d) - 5));
  else if (kind === 'beetles' || kind === 'rival') scatterWalls(walls, rng, Math.max(0, wallsFor(d) - 7));
  else if (kind === 'shrink') scatterWalls(walls, rng, Math.max(0, wallsFor(d) - 8), 4);
  else if (kind === 'gates') {
    // Some segments are gates: they open and shut. The field stays connected with every gate shut.
    gateSegs = scatterWalls(walls, rng, byLevel(d, [2, 2, 2, 3, 3]), 2, true);
    scatterWalls(walls, rng, Math.max(0, wallsFor(d) - 7));
  } else scatterWalls(walls, rng, wallsFor(d), 2, d >= 3 && rng.chance(0.5));
  const gates = gateSegs.flat();
  for (const i of gates) walls[i] = false;

  const body = Array.from({ length: START_LEN }, (_, k) => idx(3 - k, START_ROW));
  const goal = goalFor(d);
  const rot = kind === 'rot' || twist === 'rot' ? rotFor(d) : 0;
  const s: State = {
    d,
    kind,
    map,
    twist,
    walls,
    portals: [],
    beetles: [],
    spores: [],
    sporeEvery: kind === 'mushrooms' ? 1 : twist === 'spores' ? 2 : 0,
    rot,
    rotLeft: rot,
    gates,
    gateOpen: true,
    gateIn: GATE_OPEN,
    shut: ALL.map(() => false),
    rival: [],
    rivalPace: byLevel(d, [1, 1, 1, 2, 2]),
    hopEvery: byLevel(d, [3, 3, 3, 2, 2]),
    body,
    dir: 1,
    turns: [],
    pellet: -1,
    gold: -1,
    goldLeft: 0,
    eaten: 0,
    goal,
    grow: 0,
    steps: 0,
    sinceLast: 0,
    chain: 0,
    sinceChain: 0,
    tier: 0,
    slow: 0,
    ghost: 0,
    ring: 0,
    // Shrinking maps close in once (twice from level 4) as pellets are eaten.
    shrinkAt: kind !== 'shrink' ? [] : d >= 4 ? [Math.round(goal / 3), Math.round((goal * 2) / 3)] : [Math.round(goal / 2)],
    score: 0,
    speed: speedFor(d) * (twist === 'swift' ? 1.12 : 1),
    acc: 0,
    rng,
  };

  if (kind === 'portals') {
    // Portals sit in open cells whose four neighbours are open too, off the start lane, apart.
    const pairs = d >= 3 ? 2 : 1;
    const spots = rng.shuffle(
      ALL.filter((i) => !walls[i] && depth(i) >= 2 && !inStartLane(i) && DIRS.every((k) => !walls[neighbour(i, k)])),
    );
    for (const i of spots) {
      if (s.portals.length >= pairs * 2) break;
      // At least 3 cells from any other portal, and a pair's two ends far apart.
      const partner = s.portals.length % 2 ? s.portals.at(-1)! : -1;
      if (s.portals.some((p) => manhattan(p, i) < 3) || (partner >= 0 && manhattan(partner, i) < 8)) continue;
      s.portals.push(i);
    }
    if (s.portals.length % 2) s.portals.pop();
  }

  if (kind === 'rival') placeRival(s);
  if (kind === 'beetles' || twist === 'beetle') placeBeetles(s, (kind === 'beetles' ? beetlesFor(d) : 0) + (twist === 'beetle' ? 1 : 0));

  placePellet(s);
  return s;
}

/** Queue a turn. Reversing onto yourself or repeating the heading is ignored. */
export function turn(s: State, dir: Dir) {
  const last = s.turns.at(-1) ?? s.dir;
  if (dir === last || (dir + 2) % 4 === last || s.turns.length >= 2) return;
  s.turns.push(dir);
}

export interface StepEvents {
  moved: boolean;
  ate: boolean;
  /** A golden pellet was eaten, or ran out uneaten. */
  goldAte: boolean;
  goldGone: boolean;
  /** Went through a portal this step (the portal cell entered). */
  warped: number;
  /** The pellet hopped away (runaway maps). */
  hopped: boolean;
  /** A beetle squashed by a ghost (its cell), or -1. */
  squashed: number;
  /** The arena closed in by one ring. */
  shrank: boolean;
  /** A mushroom sprouted (its cell), or -1; the pellet rotted (its cell), or -1. */
  sprouted: number;
  rotted: number;
  /** The rival snake ate the pellet. */
  stolen: boolean;
  /** The gates opened or shut. */
  gateFlip: boolean;
  /** Chain length after this step's bite (0: no bite), and a milestone reached with what it unlocked. */
  chain: number;
  tier: number;
  perk: Perk | null;
  /** The chain ran out (after at least 2). */
  chainEnd: boolean;
  won: boolean;
  dead: boolean;
}

const noEvents = (): StepEvents => ({
  moved: false,
  ate: false,
  goldAte: false,
  goldGone: false,
  warped: -1,
  hopped: false,
  squashed: -1,
  shrank: false,
  sprouted: -1,
  rotted: -1,
  stolen: false,
  gateFlip: false,
  chain: 0,
  tier: 0,
  perk: null,
  chainEnd: false,
  won: false,
  dead: false,
});

/**
 * The cell the head lands on moving `dir` from `from`, or -1 off the grid. Walking into a portal comes
 * out on the far side of its partner.
 */
export function ahead(s: State, dir: Dir, from = s.body[0]): number {
  const j = neighbour(from, dir);
  const p = j < 0 ? -1 : s.portals.indexOf(j);
  return p < 0 ? j : neighbour(s.portals[p ^ 1], dir);
}

/** A cell that stops the snake like a wall: a wall, a mushroom or a shut gate. */
export const solid = (s: State, i: number) => s.walls[i] || s.shut[i] || s.spores.includes(i);

/** Turn on what a chain milestone unlocks. */
export function grant(s: State, perk: Perk) {
  if (perk === 'gold' || perk === 'feast') placeGold(s);
  if (perk === 'slow' || perk === 'feast') s.slow = SLOW_S;
  if (perk === 'ghost') s.ghost = GHOST_STEPS;
}

/** One bite (pellet or golden): counts the chain and fires its milestones. */
function bite(s: State, ev: StepEvents) {
  s.chain = s.chain > 0 && s.sinceChain <= CHAIN_STEPS ? s.chain + 1 : 1;
  s.sinceChain = 0;
  ev.chain = s.chain;
  if (s.tier < CHAIN_TIERS.length && s.chain >= CHAIN_TIERS[s.tier]) {
    const perk = PERKS[s.tier];
    s.tier++;
    ev.tier = s.tier;
    ev.perk = perk;
    grant(s, perk);
  }
}

/**
 * Close the arena in by one ring: every free cell on it becomes wall, except under the snake and
 * right around its head (so it always has a way inwards); the pellets move inside.
 */
function shrink(s: State, ev: StepEvents) {
  s.ring++;
  const body = new Set(s.body);
  const head = s.body[0];
  for (let i = 0; i < s.walls.length; i++) if (depth(i) === s.ring && !body.has(i) && manhattan(i, head) > 2) s.walls[i] = true;
  s.beetles = s.beetles.filter((b) => !s.walls[b.at]);
  s.spores = s.spores.filter((i) => !s.walls[i]);
  if (s.pellet >= 0 && depth(s.pellet) <= s.ring) placePellet(s);
  if (s.gold >= 0 && depth(s.gold) <= s.ring) s.gold = -1;
  ev.shrank = true;
}

/** Runaway pellets: when the head comes close, hop to the open neighbour farthest from it. */
function hop(s: State, ev: StepEvents) {
  if (s.kind !== 'runaway' || s.pellet < 0 || s.steps % s.hopEvery) return;
  const head = s.body[0];
  const dist = (i: number) => manhattan(i, head);
  if (dist(s.pellet) > 4) return;
  const taken = new Set([...s.body, ...s.portals, ...s.rival, ...fixedBlocks(s), s.gold]);
  let best = s.pellet;
  for (const k of DIRS) {
    const j = neighbour(s.pellet, k);
    if (j < 0 || s.walls[j] || taken.has(j) || depth(j) <= s.ring) continue;
    if (dist(j) > dist(best)) best = j;
  }
  if (best !== s.pellet) {
    s.pellet = best;
    ev.hopped = true;
  }
}

/** Is `j` a cell a beetle or the rival may move onto? Never next to the snake's head, so nothing cuts in without warning. */
function roamable(s: State, j: number, body: Set<number>) {
  return (
    j >= 0 &&
    !solid(s, j) &&
    !s.gates.includes(j) &&
    !body.has(j) &&
    manhattan(j, s.body[0]) > 1 &&
    !s.portals.includes(j) &&
    !s.beetles.some((o) => o.at === j)
  );
}

/** Beetles take a step every other tick, turning back when blocked. They never walk onto a pellet. */
function crawl(s: State) {
  if (s.steps % 2) return;
  const body = new Set([...s.body, ...s.rival]);
  for (const b of s.beetles) {
    for (const dir of [b.dir, ((b.dir + 2) % 4) as Dir]) {
      const j = neighbour(b.at, dir);
      if (j === s.pellet || j === s.gold || !roamable(s, j, body)) continue;
      b.at = j;
      b.dir = dir;
      break;
    }
  }
}

/** The rival snake heads for the pellet along a shortest path (2 steps in 3, or 1 in 3) and eats it first if it can. */
function slither(s: State, ev: StepEvents) {
  if (!s.rival.length || s.steps % 3 >= s.rivalPace) return;
  const body = new Set([...s.body, ...s.rival.slice(0, -1)]);
  const head = s.rival[0];
  const first = new Map<number, number>();
  const todo: number[] = [];
  let next = -1;
  for (const d of DIRS) {
    const j = neighbour(head, d);
    if (!roamable(s, j, body) || first.has(j)) continue;
    first.set(j, j);
    todo.push(j);
  }
  for (let k = 0; k < todo.length && next < 0; k++) {
    const i = todo[k];
    if (i === s.pellet) next = first.get(i)!;
    else
      for (const d of DIRS) {
        const j = neighbour(i, d);
        if (!roamable(s, j, body) || first.has(j)) continue;
        first.set(j, first.get(i)!);
        todo.push(j);
      }
  }
  // No way to the pellet: wander to any open neighbour (or wait).
  if (next < 0) next = todo[0] ?? -1;
  if (next < 0) return;
  s.rival.unshift(next);
  s.rival.pop();
  if (next === s.pellet) {
    ev.stolen = true;
    placePellet(s);
  }
}

/** Gates flip on their timer; a shutting gate leaves the cells under the snake open until it moves off. */
function swing(s: State, ev: StepEvents) {
  if (!s.gates.length) return;
  if (--s.gateIn <= 0) {
    s.gateOpen = !s.gateOpen;
    s.gateIn = s.gateOpen ? GATE_OPEN : GATE_SHUT;
    ev.gateFlip = true;
  }
  const body = new Set(s.body);
  for (const i of s.gates) s.shut[i] = !s.gateOpen && (s.shut[i] || !body.has(i));
}

/** One grid step. */
export function tick(s: State): StepEvents {
  const ev = noEvents();
  ev.moved = true;
  s.dir = s.turns.shift() ?? s.dir;
  const raw = neighbour(s.body[0], s.dir);
  const next = ahead(s, s.dir);
  // The tail moves out of the way this step unless the snake is growing.
  const body = s.grow > 0 ? s.body : s.body.slice(0, -1);
  const ghost = s.ghost > 0;
  const beetle = s.beetles.findIndex((b) => b.at === next);
  const inner = next >= 0 && depth(next) > s.ring;
  if (next < 0 || (solid(s, next) && !(ghost && inner)) || (!ghost && (body.includes(next) || beetle >= 0 || s.rival.includes(next)))) {
    ev.dead = true;
    return ev;
  }
  if (next !== raw) ev.warped = raw;
  if (beetle >= 0) {
    s.beetles.splice(beetle, 1);
    s.score += BEETLE_POINTS;
    ev.squashed = next;
  }
  // A ghost tramples the mushrooms it slips through.
  if (ghost && s.spores.includes(next)) s.spores = s.spores.filter((i) => i !== next);
  s.body.unshift(next);
  if (s.grow > 0) s.grow--;
  else s.body.pop();
  s.steps++;
  s.sinceLast++;
  s.sinceChain++;
  if (s.ghost > 0) s.ghost--;
  if (next === s.gold) {
    ev.goldAte = true;
    s.score += GOLD_POINTS;
    s.gold = -1;
    s.grow += 1;
    bite(s, ev);
  } else if (s.gold >= 0 && --s.goldLeft <= 0) {
    s.gold = -1;
    ev.goldGone = true;
  }
  if (next === s.pellet) {
    ev.ate = true;
    s.eaten++;
    s.score += PELLET_POINTS + Math.max(0, QUICK - s.sinceLast);
    s.sinceLast = 0;
    s.grow += 1;
    if (s.eaten >= s.goal) {
      ev.won = true;
      return ev;
    }
    bite(s, ev);
    if (s.shrinkAt[s.ring] === s.eaten) shrink(s, ev);
    placePellet(s);
    if (s.eaten % GOLD_EVERY === 0) placeGold(s);
    if (s.sporeEvery && s.eaten % s.sporeEvery === 0) ev.sprouted = sprout(s);
  } else if (s.rot && s.pellet >= 0 && --s.rotLeft <= 0) {
    // An uneaten pellet rots into a mushroom (where that can't seal anything off) and a fresh one grows.
    const at = s.pellet;
    s.pellet = -1;
    ev.rotted = sprout(s, at) >= 0 ? at : -1;
    placePellet(s);
  }
  if (!ev.chain && s.chain && s.sinceChain > CHAIN_STEPS) {
    ev.chainEnd = s.chain >= 2;
    s.chain = s.tier = 0;
  }
  hop(s, ev);
  crawl(s);
  slither(s, ev);
  swing(s, ev);
  return ev;
}

/** Advance by `dt` seconds: as many grid steps as the speed allows (fewer in slow motion). */
export function step(s: State, dt: number): StepEvents {
  const ev = noEvents();
  s.acc += dt * s.speed * (s.slow > 0 ? SLOW_K : 1);
  s.slow = Math.max(0, s.slow - dt);
  while (s.acc >= 1) {
    s.acc -= 1;
    const e = tick(s);
    ev.moved = true;
    ev.ate ||= e.ate;
    ev.goldAte ||= e.goldAte;
    ev.goldGone ||= e.goldGone;
    ev.hopped ||= e.hopped;
    ev.shrank ||= e.shrank;
    ev.chainEnd ||= e.chainEnd;
    ev.stolen ||= e.stolen;
    ev.gateFlip ||= e.gateFlip;
    if (e.warped >= 0) ev.warped = e.warped;
    if (e.squashed >= 0) ev.squashed = e.squashed;
    if (e.sprouted >= 0) ev.sprouted = e.sprouted;
    if (e.rotted >= 0) ev.rotted = e.rotted;
    if (e.chain) ev.chain = e.chain;
    if (e.tier) {
      ev.tier = e.tier;
      ev.perk = e.perk;
    }
    if (e.won || e.dead) return { ...ev, won: e.won, dead: e.dead };
  }
  return ev;
}

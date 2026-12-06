import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind } from '../../core/variety';
import { DX, DY, type Dir } from '../../kits/gesture/gesture';
import { carve, dealTwist, DEN, KINDS, type KindId, type Layout, PATH, type TwistId, WALL } from './maze';
import { bfs, heroCan, isTunnel, nb, owlWay } from './grid';
import { GATE_S, placeBog, placeGates, swingGates } from './hazards';
import { packAt, PACK, parseMaze } from './pack';

/** What lies on a cell. */
export const SEED = 1;
export const BERRY = 2;

export const LIVES = 3;
export const SEED_POINTS = 10;
export const BERRY_POINTS = 50;
/** Scared owls caught in a row, per berry. */
export const CHAIN = [200, 400, 800, 1600];
export const LIFE_BONUS = 300;
/** Seconds of the caught animation before the hero comes back, then of blinking safety. */
export const RESPAWN_S = 1.4;
const SAFE_S = 2;
/** Seconds the acorn stays out, and the share of seeds eaten when each of the two appears. */
const BONUS_S = 9;
const BONUS_AT = [0.3, 0.7];
/** The first owl leaves the nest after this many seconds. */
export const FIRST_OUT = 3.2;
/** Seconds of each chase phase, between the scatters. */
const chaseFor = (d: Difficulty) => byLevel(d, [20, 20, 24, 28, 32]);

/**
 * Owl personalities: in release order 0 chases directly (by the shortest way from Expert up), 1
 * wanders, 2 ambushes ahead of the mouse, 3 patrols its corner, and a fifth (cutter) closes the pincer:
 * it aims past the mouse, on the far side from the lead owl, to cut off its way out. Hawks chase
 * directly and swoop faster down a straight corridor when they see the mouse; ghost owls are slow but
 * drift straight through the hedges.
 */
const RANDOM = 1;
const AMBUSH = 2;
const PATROL = 3;
export const GHOST = 4;
export const HAWK = 5;
export const CUTTER = 6;
type Owl = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** How much faster a hawk flies down a corridor towards the mouse, and how far it sees. */
const SWOOP = 1.5;
const SWOOP_RANGE = 9;
/** A ghost owl's speed as a share of the others'. */
const GHOST_PACE = 0.62;

/** The owls a kind of maze releases, in order: hawks, cutters or a ghost owl stand in for some of the usual ones. */
export function owlsFor(d: Difficulty, kind: KindId, twist: TwistId | null = null): Owl[] {
  const owls: Owl[] = ([0, RANDOM, AMBUSH, PATROL, CUTTER] as const).slice(0, chasersFor(d));
  const swap = (from: readonly Owl[], to: Owl) => owls.forEach((o, k) => from.includes(o) && (owls[k] = to));
  if (kind === 'hawks') swap([RANDOM, PATROL], HAWK);
  else if (kind === 'pincer') swap([RANDOM, PATROL], CUTTER);
  else if (kind === 'ghosts') owls[owls.length - 1] = GHOST;
  // Master: a hawk joins every plain maze.
  else if (d >= 5 && kind !== 'night') owls[owls.includes(PATROL) ? owls.indexOf(PATROL) : owls.length - 1] = HAWK;
  if (twist === 'pincer') {
    const k = owls.findIndex((o) => o === RANDOM || o === PATROL || o === AMBUSH);
    if (k >= 0) owls[k] = CUTTER;
  }
  return owls;
}

/** How many cells around the mouse are lit in a night maze (0: everything). */
const sightFor = (d: Difficulty) => byLevel(d, [4.6, 4.4, 4, 3.6, 3.2]);
/** A bog slows the mouse (not the owls, who fly over it) to this share of its speed. */
export const MUD = 0.65;
/** Owls speed up as the seeds run out in a hungry maze, by up to this share. */
const HUNGER = 0.08;

/**
 * The munch streak: seeds eaten in a row, each within `STREAK_WINDOW` seconds of the last. Its
 * milestones unlock a dash, a seed magnet, a scare, then all three at once.
 */
export const STREAK_WINDOW = 0.5;
export const STREAK_TIERS = [10, 25, 45, 70] as const;
export type Power = 'dash' | 'magnet' | 'scare' | 'frenzy';
const TIER_POWERS: readonly Power[] = ['dash', 'magnet', 'scare', 'frenzy'];
/** Seconds a dash, a magnet and a streak scare last, and the dash speed-up. */
export const DASH_S = 5;
export const MAGNET_S = 8;
const SCARE_S = 4;
const DASH = 1.3;
/** Cells a magnet reaches along each open way. */
const MAGNET_REACH = 2;

export const chasersFor = (d: Difficulty) => byLevel(d, [2, 3, 4, 4, 5]);
/** Hero speed in cells per second, and the owls' speed as a share of it. */
export const heroSpeedFor = (d: Difficulty) => byLevel(d, [5, 5.4, 5.8, 6.1, 6.4]);
export const paceFor = (d: Difficulty) => byLevel(d, [0.72, 0.8, 0.86, 0.88, 0.91]);
/** Seconds a berry scares the owls. */
export const frightFor = (d: Difficulty) => byLevel(d, [7, 5.5, 4, 3, 2.3]);
/** Seconds between two owls leaving the nest. */
const gapFor = (d: Difficulty) => byLevel(d, [7, 5.5, 4, 3.2, 2.6]);
/** Seconds of each scatter phase (owls head for their corners), between the chase phases. */
const scatterFor = (d: Difficulty) => byLevel(d, [7, 6, 4.5, 3.5, 2.5]);
const bonusFor = (d: Difficulty) => byLevel(d, [100, 200, 300, 500, 700]);
/** About the fewest seeds (and berries) a level deals, for the star goals. */
export const seedsFor = (d: Difficulty) => byLevel(d, [74, 86, 122, 139, 153]);

export interface Mover {
  /** The cell it is at or leaving. */
  at: number;
  /** Heading, and whether it's moving at all. */
  dir: Dir;
  moving: boolean;
  /** How far along towards the next cell, 0 to 1. */
  f: number;
}

interface Hero extends Mover {
  /** Buffered turn, taken at the next cell where it's open. */
  want: Dir | -1;
  /** Last heading, for drawing and the ambusher. */
  face: Dir;
}

type Mode = 'den' | 'leave' | 'run' | 'eyes';

export interface Chaser extends Mover {
  kind: Owl;
  mode: Mode;
  fright: boolean;
  /** A hawk swooping down a corridor at the mouse. */
  swoop: boolean;
  /** When it leaves the nest (mode 'den'). */
  out: number;
  /** Its spot in the nest and the corner it heads for when scattering (column, row). */
  home: number;
  corner: [number, number];
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The second modifier stacked on the kind (Expert and Master), or null. */
  twist: TwistId | null;
  /** The hand-made maze it plays on (`garden` kind), or ''. */
  maze: string;
  /** Owls speed up as the seeds run out. */
  hungry: boolean;
  /** Bog cells (1) that slow the mouse. */
  mud: Uint8Array;
  /** Hedge gates: their cells, which of the two sets each is in, the set kept shut, and seconds to the next swing. */
  gates: number[];
  gateSet: number[];
  gateShut: number;
  gateT: number;
  /** Bumped whenever a gate swings (the owls' route maps are rebuilt). */
  gateV: number;
  /** The lead owl's map of steps to the mouse, cached per mouse cell. */
  hunt: { at: number; v: number; dist: Int16Array } | null;
  cols: number;
  rows: number;
  grid: Uint8Array;
  items: Uint8Array;
  /** Seeds and berries left, and how many there were. */
  left: number;
  total: number;
  /** Rows with a side passage. */
  tunnels: number[];
  /** Lit radius around the mouse in a night maze, in cells (0: no darkness). */
  sight: number;
  start: number;
  door: number;
  exit: number;
  den: number;
  /** Steps to the cell above the door and to the nest, over cells the owls can use. */
  toExit: Int16Array;
  toDen: Int16Array;
  hero: Hero;
  chasers: Chaser[];
  time: number;
  /** 0 and 2 scatter, 1 chase, 3 chase for good. */
  phase: number;
  phaseT: number;
  /** Seconds of scare left, and owls caught during it. */
  fright: number;
  chain: number;
  lives: number;
  score: number;
  /** Seconds of the caught animation left (everything waits), then seconds of safety. */
  dying: number;
  safe: number;
  /** Seconds the acorn stays out (0 = none) and acorns dealt so far. */
  bonus: number;
  drops: number;
  heroSpeed: number;
  /** Seeds in the munch streak, seconds before it runs out, and milestones it reached. */
  streak: number;
  streakLeft: number;
  tier: number;
  /** Seconds of dash and magnet left. */
  dash: number;
  magnet: number;
  done: boolean;
  rng: Rng;
}

/** Owl moves: corridors when running; also the nest and its door when leaving or going home. */
function chaserCan(s: State, ch: Chaser, i: number, dir: Dir): boolean {
  const j = nb(s, i, dir);
  if (j < 0) return false;
  const a = s.grid[i];
  const b = s.grid[j];
  if (ch.mode === 'run' && ch.kind === GHOST) return b === PATH || b === WALL;
  if (b === WALL) return false;
  if (ch.mode === 'run') return b === PATH;
  return !((a === DEN && b === PATH) || (a === PATH && b === DEN));
}

/**
 * Deal a level: the maze (carved, or hand-made for a garden), its seeds and berries, the hero at the
 * bottom and the owls in the nest. Tests can force the kind, the twist and the garden maze.
 */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, opts: { twist?: TwistId | null; maze?: string } = {}): State {
  const kind = opts.maze ? 'garden' : (kindId ?? dealKind(rng, d, KINDS).id);
  const twist = opts.twist !== undefined ? opts.twist : dealTwist(d, rng, kind);
  let layout: Layout;
  let maze = '';
  if (kind === 'garden') {
    const m = PACK.find((p) => p.id === opts.maze) ?? rng.pick(packAt(d));
    layout = parseMaze(m);
    maze = m.id;
  } else layout = carve(d, rng, kind);
  const { cols, rows, grid, den, start, tunnels } = layout;
  const items = new Uint8Array(grid.length);
  const s: State = {
    d,
    kind,
    twist,
    maze,
    hungry: kind === 'hungry' || twist === 'hungry',
    mud: new Uint8Array(grid.length),
    gates: [],
    gateSet: [],
    gateShut: 1,
    gateT: GATE_S,
    gateV: 0,
    hunt: null,
    cols,
    rows,
    grid,
    items,
    left: 0,
    total: 0,
    tunnels,
    sight: kind === 'night' || twist === 'night' ? sightFor(d) : 0,
    start,
    door: den - cols,
    exit: layout.exit,
    den,
    toExit: new Int16Array(0),
    toDen: new Int16Array(0),
    hero: { at: start, dir: 3, moving: false, f: 0, want: -1, face: 3 },
    chasers: [],
    time: 0,
    phase: 0,
    phaseT: 0,
    fright: 0,
    chain: 0,
    lives: LIVES,
    score: 0,
    dying: 0,
    safe: 0,
    bonus: 0,
    drops: 0,
    heroSpeed: heroSpeedFor(d),
    streak: 0,
    streakLeft: 0,
    tier: 0,
    dash: 0,
    magnet: 0,
    done: false,
    rng,
  };
  for (let i = 0; i < grid.length; i++) if (grid[i] === PATH && i !== start && !isTunnel(s, i)) items[i] = SEED;
  for (const i of layout.bare) items[i] = 0;
  // A lean maze keeps only the two berries far from the start.
  const berries = twist === 'lean' ? layout.berries.slice(0, layout.berries.length / 2) : layout.berries;
  for (const i of berries) items[i] = BERRY;
  if (kind === 'gates') placeGates(s);
  if (kind === 'bog' || twist === 'bog') placeBog(s);
  s.total = s.left = items.reduce((n, v) => n + (v ? 1 : 0), 0);
  routes(s);
  const corners: [number, number][] = [
    [cols - 1, -2],
    [0, rows + 1],
    [0, -2],
    [cols - 1, rows + 1],
    [(cols - 1) / 2, rows + 1],
  ];
  const homes = chasersFor(d) === 2 ? [den - 1, den + 1] : [den, den - 1, den + 1, den, den];
  owlsFor(d, kind, twist).forEach((owl, k) =>
    s.chasers.push({
      at: homes[k],
      dir: 0,
      moving: false,
      f: 0,
      kind: owl,
      mode: 'den',
      fright: false,
      swoop: false,
      out: 0,
      home: homes[k],
      corner: corners[k],
    }),
  );
  releaseAll(s, FIRST_OUT, twist === 'rush' ? 1.2 : gapFor(d));
  return s;
}

/** The owls' maps to the nest's exit and back home, rebuilt when a gate swings. */
function routes(s: State) {
  s.toExit = bfs(s, s.exit, owlWay(s));
  s.toDen = bfs(s, s.den, owlWay(s));
}

/** Is a gate cell free to shut (nobody on it or stepping into it)? */
function gateFree(s: State, i: number): boolean {
  const on = (m: Mover) => m.at === i || (m.moving && nb(s, m.at, m.dir) === i);
  if (on(s.hero)) return false;
  return !s.chasers.some((c) => c.mode !== 'den' && !(c.kind === GHOST && c.mode === 'run') && on(c));
}

function releaseAll(s: State, first: number, gap: number) {
  s.chasers.forEach((ch, k) => {
    Object.assign(ch, {
      at: ch.home,
      dir: 0,
      moving: false,
      f: 0,
      mode: 'den',
      fright: false,
      swoop: false,
      out: s.time + first + k * gap,
    });
  });
}

/** Where a mover is, in cells (centre of cell (c, r) = (c + 0.5, r + 0.5)); x runs past the edges in the side passage. */
export function pos(s: State, m: Mover): { x: number; y: number } {
  const d = m.moving ? m.f : 0;
  const k = m.dir;
  return { x: (m.at % s.cols) + 0.5 + DX[k] * d, y: Math.floor(m.at / s.cols) + 0.5 + DY[k] * d };
}

/** Distance between two movers, across the side passage. */
function apart(s: State, a: Mover, b: Mover): number {
  const p = pos(s, a);
  const q = pos(s, b);
  let dx = Math.abs(p.x - q.x);
  if (dx > s.cols / 2) dx = s.cols - dx;
  return Math.hypot(dx, p.y - q.y);
}

/**
 * Steer the hero: from a standstill it sets off at once if it can; a turn straight back is taken at
 * once; any other turn waits for the next cell where it's open.
 */
export function steer(s: State, dir: Dir) {
  const h = s.hero;
  if (s.done) return;
  if (s.dying > 0 || !h.moving) {
    if (s.dying <= 0 && heroCan(s, h.at, dir)) {
      Object.assign(h, { dir, moving: true, f: 0, face: dir, want: -1 });
    } else h.want = dir;
    return;
  }
  if (dir === h.dir) h.want = -1;
  else if (dir === (h.dir + 2) % 4) {
    h.at = nb(s, h.at, h.dir);
    h.f = 1 - h.f;
    h.dir = h.face = dir;
    h.want = -1;
  } else h.want = dir;
}

const reverse = (s: State, m: Mover) => {
  if (!m.moving) return;
  m.at = nb(s, m.at, m.dir);
  m.f = 1 - m.f;
  m.dir = ((m.dir + 2) % 4) as Dir;
};

const scattering = (s: State) => s.phase === 0 || s.phase === 2;

/** Where a running owl is heading: its corner when scattering, else its own idea of the hero. */
function target(s: State, ch: Chaser): [number, number] {
  const h = s.hero;
  const hc = h.at % s.cols;
  const hr = Math.floor(h.at / s.cols);
  if (scattering(s)) return ch.corner;
  if (ch.kind === AMBUSH) return [hc + DX[h.face] * 4, hr + DY[h.face] * 4];
  if (ch.kind === CUTTER) {
    // Twice the way from the lead owl to two cells ahead of the mouse: the far side of the pincer.
    const lead = s.chasers.find((c) => c.kind === 0 && c.mode === 'run') ?? ch;
    const ax = hc + DX[h.face] * 2;
    const ay = hr + DY[h.face] * 2;
    return [2 * ax - (lead.at % s.cols), 2 * ay - Math.floor(lead.at / s.cols)];
  }
  if (ch.kind === PATROL) {
    const dc = (ch.at % s.cols) - hc;
    const dr = Math.floor(ch.at / s.cols) - hr;
    return dc * dc + dr * dr > 64 ? [hc, hr] : ch.corner;
  }
  return [hc, hr];
}

const ORDER: Dir[] = [0, 3, 2, 1];

/** Steps from the mouse to every corridor cell, for the lead owl. */
function huntMap(s: State): Int16Array {
  const at = s.hero.at;
  if (s.hunt?.at !== at || s.hunt.v !== s.gateV) s.hunt = { at, v: s.gateV, dist: bfs(s, at, (_, j) => s.grid[j] === PATH) };
  return s.hunt.dist;
}

/** An owl reached a cell: pick its next heading (never straight back while running). */
function choose(s: State, ch: Chaser) {
  const was = ch.moving;
  ch.moving = true;
  const opts = ORDER.filter((d) => chaserCan(s, ch, ch.at, d));
  if (ch.mode === 'leave' || ch.mode === 'eyes') {
    const map = ch.mode === 'leave' ? s.toExit : s.toDen;
    let best = opts[0];
    for (const d of opts) if (map[nb(s, ch.at, d)] < map[nb(s, ch.at, best)]) best = d;
    ch.dir = best;
    return;
  }
  const fwd = !was ? opts : opts.filter((d) => d !== (ch.dir + 2) % 4);
  const ways = fwd.length ? fwd : opts;
  if (ch.fright || (ch.kind === RANDOM && !scattering(s))) {
    ch.dir = s.rng.pick(ways);
    return;
  }
  if (ch.kind === 0 && s.d >= 4 && !scattering(s)) {
    // From Expert up, the lead owl takes the shortest way to the mouse.
    const dist = huntMap(s);
    const steps = (d: Dir) => {
      const v = dist[nb(s, ch.at, d)];
      return v < 0 ? 9999 : v;
    };
    ch.dir = ways.reduce((a, b) => (steps(b) < steps(a) ? b : a));
    return;
  }
  const [tc, tr] = target(s, ch);
  let best = ways[0];
  let bestD = Infinity;
  for (const d of ways) {
    const j = nb(s, ch.at, d);
    const dc = (j % s.cols) - tc;
    const dr = Math.floor(j / s.cols) - tr;
    if (dc * dc + dr * dr < bestD) {
      bestD = dc * dc + dr * dr;
      best = d;
    }
  }
  ch.dir = best;
}

function chaserSpeed(s: State, ch: Chaser): number {
  if (ch.mode === 'eyes') return s.heroSpeed * 1.7;
  const base = s.heroSpeed * paceFor(s.d) * (ch.kind === GHOST ? GHOST_PACE : 1);
  if (ch.mode === 'leave') return base * 0.6;
  let v = ch.fright ? base * 0.6 : base;
  if (s.hungry && !ch.fright) v *= 1 + (HUNGER * (s.total - s.left)) / s.total;
  if (isTunnel(s, ch.at) || (ch.moving && isTunnel(s, nb(s, ch.at, ch.dir)))) v *= 0.5;
  return ch.swoop ? v * SWOOP : v;
}

/** Can a hawk at cell `i` see the mouse straight down an open row or column, close enough to swoop? */
function sees(s: State, i: number): boolean {
  const h = s.hero.at;
  const sameRow = Math.floor(i / s.cols) === Math.floor(h / s.cols);
  const sameCol = i % s.cols === h % s.cols;
  if (!sameRow && !sameCol) return false;
  const stride = sameRow ? 1 : s.cols;
  const n = Math.abs(h - i) / stride;
  if (n > SWOOP_RANGE) return false;
  for (let k = 1, j = i; k < n; k++) if (s.grid[(j += h > i ? stride : -stride)] === WALL) return false;
  return true;
}

interface Caught {
  kind: Owl;
  x: number;
  y: number;
  points: number;
}

export interface StepEvents {
  /** Seeds eaten this step (the magnet's included), and the munch streak after them. */
  seeds: number;
  streak: number;
  /** Cells the magnet pulled seeds from this step. */
  pulled: number[];
  /** A streak milestone reached this step (1-based) and the power it unlocked; 0 / null for none. */
  tier: number;
  unlocked: Power | null;
  berry: boolean;
  caught: Caught[];
  /** Points from an acorn picked up, and whether one appeared. */
  bonus: number;
  bonusUp: boolean;
  /** Owls that just left the nest. */
  released: number;
  lostLife: boolean;
  /** The hero is back at the start after being caught. */
  respawned: boolean;
  /** Points from the lives left, on a clear. */
  lifeBonus: number;
  won: boolean;
  over: boolean;
}

const noEvents = (): StepEvents => ({
  seeds: 0,
  streak: 0,
  pulled: [],
  tier: 0,
  unlocked: null,
  berry: false,
  caught: [],
  bonus: 0,
  bonusUp: false,
  released: 0,
  lostLife: false,
  respawned: false,
  lifeBonus: 0,
  won: false,
  over: false,
});

/** Scare every owl out hunting for `secs` (a new scare restarts the catch chain). */
function scare(s: State, secs: number) {
  if (s.fright <= 0) s.chain = 0;
  s.fright = Math.max(s.fright, secs);
  for (const ch of s.chasers)
    if (ch.mode === 'run') {
      if (!ch.fright) reverse(s, ch);
      ch.fright = true;
      ch.swoop = false;
    }
}

/** Turn a streak power on. */
export function grant(s: State, p: Power) {
  if (p === 'dash' || p === 'frenzy') s.dash = DASH_S;
  if (p === 'magnet' || p === 'frenzy') s.magnet = MAGNET_S;
  if (p === 'scare' || p === 'frenzy') scare(s, SCARE_S);
}

/** Eat what lies on cell `i`: a seed feeds the munch streak, a berry scares the owls. */
function eat(s: State, i: number, ev: StepEvents) {
  const it = s.items[i];
  if (!it) return;
  s.items[i] = 0;
  s.left--;
  if (it === SEED) {
    s.score += SEED_POINTS;
    ev.seeds++;
    ev.streak = ++s.streak;
    s.streakLeft = STREAK_WINDOW;
    if (s.tier < STREAK_TIERS.length && s.streak >= STREAK_TIERS[s.tier]) {
      const p = TIER_POWERS[s.tier++];
      grant(s, p);
      ev.tier = s.tier;
      ev.unlocked = p;
    }
  } else {
    s.score += BERRY_POINTS;
    ev.berry = true;
    s.chain = 0;
    s.fright = 0;
    scare(s, frightFor(s.d));
  }
  const eaten = s.total - s.left;
  if (s.drops < BONUS_AT.length && eaten >= s.total * BONUS_AT[s.drops]) {
    s.drops++;
    s.bonus = BONUS_S;
    ev.bonusUp = true;
  }
}

function heroArrive(s: State, ev: StepEvents) {
  const h = s.hero;
  eat(s, h.at, ev);
  // The magnet pulls in the seeds a couple of cells down every open way.
  if (s.magnet > 0)
    for (let d = 0; d < 4; d++)
      for (let k = 0, j = h.at; k < MAGNET_REACH; k++) {
        j = nb(s, j, d as Dir);
        if (j < 0 || s.grid[j] !== PATH) break;
        if (s.items[j] !== SEED) continue;
        eat(s, j, ev);
        ev.pulled.push(j);
      }
  if (h.want >= 0 && heroCan(s, h.at, h.want as Dir)) {
    h.dir = h.face = h.want as Dir;
    h.want = -1;
  }
  if (h.moving && !heroCan(s, h.at, h.dir)) {
    h.moving = false;
    h.f = 0;
  }
}

function tick(s: State, dt: number, ev: StepEvents) {
  if (s.dying > 0) {
    s.dying -= dt;
    if (s.dying <= 0) {
      s.dying = 0;
      Object.assign(s.hero, { at: s.start, dir: 3, moving: false, f: 0, face: 3 });
      s.fright = 0;
      s.bonus = 0;
      s.safe = SAFE_S;
      releaseAll(s, 1.5, s.twist === 'rush' ? 1 : 1.5);
      ev.respawned = true;
      // A turn pressed during the animation sets off at once.
      const want = s.hero.want;
      s.hero.want = -1;
      if (want >= 0) steer(s, want as Dir);
    }
    return;
  }
  s.time += dt;
  s.safe = Math.max(0, s.safe - dt);
  s.bonus = Math.max(0, s.bonus - dt);
  s.dash = Math.max(0, s.dash - dt);
  s.magnet = Math.max(0, s.magnet - dt);
  if (s.streak && (s.streakLeft -= dt) <= 0) s.streak = s.tier = 0;
  if (s.fright > 0) {
    s.fright -= dt;
    if (s.fright <= 0) {
      s.fright = 0;
      for (const ch of s.chasers) ch.fright = false;
    }
  } else if (s.phase < 3 && (s.phaseT += dt) >= (s.phase % 2 ? chaseFor(s.d) : scatterFor(s.d))) {
    s.phase++;
    s.phaseT = 0;
    for (const ch of s.chasers) if (ch.mode === 'run') reverse(s, ch);
  }

  if (swingGates(s, dt, (i) => gateFree(s, i))) {
    s.gateV++;
    routes(s);
  }
  const h = s.hero;
  if (h.moving) {
    const here = h.f < 0.5 ? h.at : nb(s, h.at, h.dir);
    h.f += s.heroSpeed * (s.dash > 0 ? DASH : 1) * (s.mud[here] ? MUD : 1) * dt;
    while (h.f >= 1 && h.moving) {
      h.f -= 1;
      h.at = nb(s, h.at, h.dir);
      heroArrive(s, ev);
    }
  }

  for (const ch of s.chasers) {
    ch.swoop = ch.kind === HAWK && ch.mode === 'run' && !ch.fright && !scattering(s) && sees(s, ch.at);
    if (ch.mode === 'den') {
      if (s.time < ch.out) continue;
      ch.mode = 'leave';
      ev.released++;
      choose(s, ch);
    }
    ch.f += chaserSpeed(s, ch) * dt;
    while (ch.f >= 1 && ch.moving) {
      ch.f -= 1;
      ch.at = nb(s, ch.at, ch.dir);
      if (ch.mode === 'leave' && ch.at === s.exit) ch.mode = 'run';
      if (ch.mode === 'eyes' && ch.at === s.den) {
        Object.assign(ch, { mode: 'den', moving: false, f: 0, out: s.time + 0.8 });
        break;
      }
      choose(s, ch);
    }
  }

  for (const ch of s.chasers) {
    if ((ch.mode !== 'run' && ch.mode !== 'leave') || apart(s, h, ch) > 0.6) continue;
    const p = pos(s, ch);
    if (ch.fright) {
      const points = CHAIN[Math.min(s.chain, CHAIN.length - 1)];
      s.chain++;
      s.score += points;
      ch.fright = false;
      ch.mode = 'eyes';
      // A ghost owl caught inside a hedge flies home from the mouse's cell.
      if (s.grid[ch.at] === WALL) Object.assign(ch, { at: h.at, f: 0, moving: false });
      choose(s, ch);
      ev.caught.push({ kind: ch.kind, x: p.x, y: p.y, points });
    } else if (s.safe <= 0) {
      s.lives--;
      s.streak = s.tier = 0;
      s.dash = s.magnet = 0;
      ev.lostLife = true;
      if (s.lives <= 0) {
        s.done = true;
        ev.over = true;
      } else s.dying = RESPAWN_S;
      return;
    }
  }

  if (s.bonus > 0 && h.at === s.start && h.f < 0.5) {
    s.bonus = 0;
    s.score += bonusFor(s.d);
    ev.bonus = bonusFor(s.d);
  }
  if (s.left === 0) {
    ev.lifeBonus = s.lives * LIFE_BONUS;
    s.score += ev.lifeBonus;
    s.done = true;
    ev.won = true;
  }
}

/** Advance by `dt` seconds, in small slices so nothing slips past anything. */
export function step(s: State, dt: number): StepEvents {
  const ev = noEvents();
  const n = Math.max(1, Math.ceil(dt * 120));
  for (let k = 0; k < n && !s.done; k++) tick(s, dt / n, ev);
  return ev;
}

/** Formation's tuning by level, its kinds and twists, its pieces, and dealing a level from the seed. */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { Combo } from '../../kits/combo/combo';
import { type Layout, PACK } from './pack';

/** Playfield in world units. */
export const W = 300;
export const H = 400;
/** Hearts per run: three, two at Master. */
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 3, 2]);
/** Formation cell (one critter per cell) and critter half-size. */
export const CELL_W = 30;
export const CELL_H = 28;
export const CRITTER_R = 11;
const TOP = 40;
export const MARGIN = 8;
/** Sideways step per march tick, and the drop at an edge. */
export const STEP_X = 6;
/** Shields: a grid of small cells. */
export const SHIELD_Y = 318;
export const BLOCK = 5;
export const SHIELD_COLS = 6;
export const SHIELD_ROWS = 4;
/** Seconds a combo lives after a hit (taking a hit ends it too), shorter up the levels. */
export const comboWindow = (d: Difficulty) => byLevel(d, [2.6, 2.4, 2.2, 2, 1.8]);
/** Hits in a row (each within the window of the last, without being hit) that fire a combo event. */
export const COMBO_TIERS = [5, 10, 16, 24, 34] as const;

export const rowsFor = (d: Difficulty) => byLevel(d, [3, 4, 5, 5, 6]);
export const colsFor = (d: Difficulty) => byLevel(d, [6, 7, 8, 8, 8]);
/** Seconds between march ticks with the full formation (it speeds up as it thins out). */
export const tickFor = (d: Difficulty) => byLevel(d, [0.5, 0.42, 0.34, 0.28, 0.24]);
/** Enemy fire: seconds between shots, shot speed, shots on screen. */
export const fireGapFor = (d: Difficulty) => byLevel(d, [1.5, 1.1, 0.85, 0.68, 0.58]);
export const enemyShotVFor = (d: Difficulty) => byLevel(d, [120, 140, 160, 180, 200]);
export const enemyShotsFor = (d: Difficulty) => byLevel(d, [2, 3, 4, 4, 5]);
/** Player shots allowed on screen at once. */
export const shotsFor = (d: Difficulty) => byLevel(d, [2, 2, 2, 1, 1]);
const shieldsFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 2, 2]);
export const parFor = (d: Difficulty) => byLevel(d, [40, 48, 56, 64, 70]);
/** Divers: seconds between dives, how many dive at once, their speed down. */
export const diveGapFor = (d: Difficulty) => byLevel(d, [3.2, 2.6, 2.1, 1.7, 1.4]);
export const diversAtOnce = (d: Difficulty) => byLevel(d, [1, 1, 2, 2, 3]);
export const diveVFor = (d: Difficulty) => byLevel(d, [105, 120, 135, 150, 165]);
/** The mothership's hits and seconds between its volleys. */
export const bossHpFor = (d: Difficulty) => byLevel(d, [6, 8, 12, 15, 18]);
export const bossGapFor = (d: Difficulty) => byLevel(d, [2.8, 2.4, 2, 1.7, 1.4]);
/** Reserves: seconds between two critters flying in to fill a hole. */
export const reserveGapFor = (d: Difficulty) => byLevel(d, [4, 4, 3.6, 3.2, 2.8]);
/** Shield bearers: their shield is up for the first half of each cycle (seconds). */
export const SHIELD_CYCLE = 2.2;

/** The kinds of formation a level can deal; `pack` deals a hand-made one from `pack.ts`. */
export const KINDS = [
  { id: 'block', weight: 2 },
  { id: 'pack', weight: 2 },
  { id: 'wedge' },
  { id: 'armour', min: 2 },
  { id: 'swoop', min: 2 },
  { id: 'splitter', min: 2 },
  { id: 'mothership', min: 3 },
  { id: 'shielded', min: 3 },
  { id: 'snipers', min: 3 },
  { id: 'reserves', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['fast', 'barrage', 'bare', 'divers', 'armour', 'low'] as const;
export type TwistId = (typeof TWISTS)[number];

/** The twists that make sense on a kind (no armour on armour, no divers on divers). */
export const twistsFor = (kind: KindId): TwistId[] =>
  TWISTS.filter((t) => !(t === 'armour' && kind === 'armour') && !(t === 'divers' && kind === 'swoop'));

/**
 * A critter's type: `armour` takes two hits, `diver` peels off and swoops at the cannon, `splitter`
 * bursts into two `mini` divers, `shielded` carries a flickering shield, `sniper` aims its shots.
 */
type CritterType = 'plain' | 'armour' | 'diver' | 'splitter' | 'mini' | 'shielded' | 'sniper';

/** A diver out of the formation: diving at the cannon, or flying back to its slot from the top. */
interface Dive {
  x: number;
  y: number;
  t: number;
  back: boolean;
}

export interface Critter {
  /** Column and row in the formation. */
  c: number;
  r: number;
  /** Look: glyph and palette colour, by row from the top. */
  k: number;
  type: CritterType;
  /** Hits left. */
  hp: number;
  /** Points it's worth. */
  pts: number;
  /** Points each of its two minis is worth (splitters). */
  split: number;
  alive: boolean;
  dive: Dive | null;
}

interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** An outer shot of a spread: it doesn't count towards the shot limit. */
  side?: boolean;
}

export interface Shield {
  x: number;
  /** Row-major cells, true while standing. */
  cells: boolean[];
}

/** The mothership hovering over the formation. */
export interface Boss {
  x: number;
  dir: number;
  hp: number;
  max: number;
  pts: number;
  fireIn: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-made formation (pack kind), or null. */
  layout: Layout | null;
  /** The second modifier at Expert and Master, or null. */
  twist: TwistId | null;
  critters: Critter[];
  /** Critters waiting to fly in and fill holes (reserves). */
  reserves: Critter[];
  reserveIn: number;
  boss: Boss | null;
  /** Formation origin (top-left of cell 0,0) and march direction. */
  ox: number;
  oy: number;
  dir: number;
  tick: number;
  /** March and fire pace factors (twists). */
  tickK: number;
  fireK: number;
  /** Extra enemy shots allowed on screen (barrage). */
  moreShots: number;
  /** Leg pose, flips each tick. */
  pose: number;
  /** Cannon centre; keyboard direction held; drag target; fire held. */
  px: number;
  kdir: number;
  target: number | null;
  fire: boolean;
  cool: number;
  shots: Shot[];
  bombs: Shot[];
  bombIn: number;
  diveIn: number;
  shields: Shield[];
  lives: number;
  maxLives: number;
  safe: number;
  score: number;
  time: number;
  /** Hits in quick succession; its milestones fire powers. */
  combo: Combo;
  /** Seconds of rapid fire and spread shot left; a guard bubble that takes the next hit. */
  rapid: number;
  spread: number;
  guard: boolean;
  rng: Rng;
}

/** Points for a critter of row `r` (top rows are worth more). */
const pointsFor = (rows: number, r: number) => 10 * (rows - r);

/** Every critter's points (and the mothership's): the same in every kind. */
export const formationPoints = (d: Difficulty) => {
  let n = 0;
  for (let r = 0; r < rowsFor(d); r++) n += colsFor(d) * pointsFor(rowsFor(d), r);
  return n;
};

const SHIELD_SHAPE = (c: number, r: number) =>
  // A bunker: rounded top corners, an arch cut out of the bottom middle.
  !((r === 0 && (c === 0 || c === SHIELD_COLS - 1)) || (r === SHIELD_ROWS - 1 && c >= 2 && c <= 3));

/** The formation's cells (column, row) for a kind: always `rows × cols` of them, but a row fewer with a mothership or reserves. */
function cells(kind: KindId, rows: number, cols: number): [number, number][] {
  const out: [number, number][] = [];
  const mid = (cols - 1) / 2;
  for (let c = 0; c < cols; c++) {
    // A wedge: each column drops by up to two rows towards the middle (an arrowhead pointing down).
    const drop = kind === 'wedge' ? Math.round(2 * (1 - Math.abs(c - mid) / mid)) : 0;
    const n = kind === 'mothership' || kind === 'reserves' ? rows - 1 : rows;
    for (let r = 0; r < n; r++) out.push([c, r + drop + (kind === 'reserves' ? 1 : 0)]);
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

/** Map letters to critter types. */
const TYPES: Record<string, CritterType> = { x: 'plain', A: 'armour', v: 'diver', s: 'splitter', S: 'shielded', r: 'sniper' };

/** A layout's cells and types, top row first. */
function layoutCells(l: Layout): { c: number; r: number; type: CritterType }[] {
  const out: { c: number; r: number; type: CritterType }[] = [];
  l.map.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (TYPES[row[c]]) out.push({ c, r, type: TYPES[row[c]] });
  });
  return out;
}

/** Spread `total` points over critters by row (top rows worth more), summing exactly to `total`. */
function spread(rows: number[], total: number): number[] {
  const top = Math.max(...rows) + 1;
  const w = rows.map((r) => top - r);
  const sum = w.reduce((a, b) => a + b, 0);
  const pts = w.map((x) => Math.floor((x * total) / sum));
  let left = total - pts.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % pts.length, left--) pts[i]++;
  return pts;
}

/** Make a critter; a splitter keeps half its points and gives a quarter to each mini. */
function critter(c: number, r: number, k: number, type: CritterType, pts: number): Critter {
  const split = type === 'splitter' ? Math.floor(pts / 4) : 0;
  return { c, r, k, type, hp: type === 'armour' ? 2 : 1, pts: pts - 2 * split, split, alive: true, dive: null };
}

const armour = (k: Critter) => Object.assign(k, { type: 'armour', hp: 2 });

/**
 * Deal a level: the kind (a hand-made formation for `pack`), a twist at Expert and Master, the
 * formation with its special critters, shields, and the first enemy shot time. `opts` pins the twist or layout.
 */
export function createLevel(
  d: Difficulty,
  rng: Rng,
  kindId?: KindId,
  opts: { twist?: TwistId | null | undefined; layout?: string | undefined } = {},
): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const fits = PACK.filter((l) => d >= l.min && d <= l.max);
  const pinned = PACK.find((l) => l.id === opts.layout);
  const layout = kind === 'pack' ? (pinned ?? (fits.length ? rng.pick(fits) : PACK[0])) : null;
  const twist = opts.twist !== undefined ? opts.twist : d >= 4 ? rng.pick(twistsFor(kind)) : null;
  const rows = rowsFor(d);
  const cols = colsFor(d);
  const total = formationPoints(d);
  // Looks by row: a seeded pick of distinct glyph/colour pairs.
  const looks = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
  let critters: Critter[];
  const reserves: Critter[] = [];
  let bossPts = 0;
  if (layout) {
    const at = layoutCells(layout);
    const pts = spread(
      at.map((p) => p.r),
      total,
    );
    critters = at.map((p, i) => critter(p.c, p.r, looks[p.r % 8], p.type, pts[i]));
  } else {
    // Points by rank from the top, the same total in every kind: the mothership or reserves take the top row's.
    const ranks: number[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) ranks.push(pointsFor(rows, r));
    const spots = cells(kind, rows, cols);
    const top = ranks.slice(0, ranks.length - spots.length);
    const pts = ranks.slice(ranks.length - spots.length);
    critters = spots.map(([c, r], i) => critter(c, r, looks[r % 8], 'plain', pts[i]));
    if (kind === 'reserves') for (const [i, p] of top.entries()) reserves.push(critter(i % cols, 0, looks[0], 'plain', p));
    else bossPts = top.reduce((a, b) => a + b, 0);
    const maxR = Math.max(...spots.map(([, r]) => r));
    // Special critters by kind (and a few more at higher levels).
    const pool = rng.shuffle(critters.slice());
    const plain = () => pool.filter((q) => q.type === 'plain');
    if (kind === 'armour') {
      for (const k of critters) if (k.r === maxR) armour(k);
      for (const k of plain().slice(0, byLevel(d, [0, 2, 4, 6, 8]))) armour(k);
    } else if (kind !== 'swoop') for (const k of pool.slice(0, byLevel(d, [0, 0, 2, 4, 6]))) armour(k);
    const divers = kind === 'swoop' ? Math.round(critters.length / 3) : byLevel(d, [0, 0, 0, 2, 3]);
    for (const k of plain()
      .filter((q) => q.r < maxR)
      .slice(0, divers))
      k.type = 'diver';
    const turn = (type: CritterType, ks: Critter[]) => {
      for (const k of ks) Object.assign(k, critter(k.c, k.r, k.k, type, k.pts));
    };
    // Splitters: a third of the plain ones; shield bearers: the two front rows; snipers: half the plain ones.
    if (kind === 'splitter') turn('splitter', plain().slice(0, Math.round(critters.length * byLevel(d, [0.33, 0.33, 0.28, 0.22, 0.18]))));
    if (kind === 'shielded')
      turn(
        'shielded',
        critters.filter((k) => k.r >= maxR - 1 && k.type === 'plain'),
      );
    if (kind === 'snipers') turn('sniper', plain().slice(0, Math.round(critters.length / 2)));
  }
  if (twist === 'armour') for (const k of rng.shuffle(critters.filter((q) => q.type === 'plain')).slice(0, 4)) armour(k);
  if (twist === 'divers') {
    const maxR = Math.max(...critters.map((k) => k.r));
    for (const k of rng.shuffle(critters.filter((q) => q.type === 'plain' && q.r < maxR)).slice(0, 3)) k.type = 'diver';
  }

  const n = twist === 'bare' ? 0 : shieldsFor(d);
  const shields: Shield[] = [];
  for (let i = 0; i < n; i++) {
    const cs: boolean[] = [];
    for (let r = 0; r < SHIELD_ROWS; r++) for (let c = 0; c < SHIELD_COLS; c++) cs.push(SHIELD_SHAPE(c, r));
    shields.push({ x: ((i + 0.5) * W) / n - (SHIELD_COLS * BLOCK) / 2, cells: cs });
  }
  const width = (Math.max(...critters.map((k) => k.c)) + 1) * CELL_W;
  const boss: Boss | null =
    kind === 'mothership'
      ? { x: W / 2, dir: rng.chance(0.5) ? 1 : -1, hp: bossHpFor(d), max: bossHpFor(d), pts: bossPts, fireIn: 2 }
      : null;
  const lives = livesFor(d);
  return {
    d,
    kind,
    layout,
    twist,
    critters,
    reserves,
    reserveIn: 4,
    boss,
    ox: MARGIN + rng.int(0, Math.floor((W - 2 * MARGIN - width) / STEP_X)) * STEP_X,
    // A wedge starts higher so its point is no lower than a classic block; the mothership's formation
    // sits under it; the low twist starts a row down.
    oy: (kind === 'wedge' ? TOP - CELL_H : kind === 'mothership' ? TOP + 4 : TOP) + (twist === 'low' ? CELL_H : 0),
    dir: rng.chance(0.5) ? 1 : -1,
    tick: tickFor(d),
    tickK: twist === 'fast' ? 0.8 : 1,
    fireK: twist === 'barrage' ? 0.75 : 1,
    moreShots: twist === 'barrage' ? 1 : 0,
    pose: 0,
    px: W / 2,
    kdir: 0,
    target: null,
    fire: false,
    cool: 0,
    shots: [],
    bombs: [],
    bombIn: fireGapFor(d) * (1 + rng.next()),
    diveIn: diveGapFor(d) + 1.5,
    shields,
    lives,
    maxLives: lives,
    safe: 0,
    score: 0,
    time: 0,
    combo: new Combo({ tiers: COMBO_TIERS, window: comboWindow(d) }),
    rapid: 0,
    spread: 0,
    guard: false,
    rng,
  };
}

/** Points on offer: every critter (and its minis), the reserves and the mothership. Equal to `formationPoints`. */
export const offered = (s: State) => [...s.critters, ...s.reserves].reduce((n, k) => n + k.pts + 2 * k.split, 0) + (s.boss?.pts ?? 0);

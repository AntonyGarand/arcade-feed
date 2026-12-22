import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { Combo } from '../../kits/combo/combo';
import { colOf, generateMap, mapsFor, parseMap, rowOf, type Level } from './map';
import { PACK } from './pack';

/**
 * Bastion: a short real-time tower defense. Creeps walk the road from the entrances to the keep in
 * waves; towers on build spots shoot them. Everything here is pure (no drawing); positions are in
 * cell units (the centre of cell (c, r) is (c + 0.5, r + 0.5)).
 */
export const KINDS = [
  { id: 'road', weight: 2 },
  { id: 'flyers' },
  { id: 'twin', min: 2 },
  { id: 'swarm', min: 2 },
  { id: 'armour', min: 3 },
  { id: 'shift', min: 3 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

export type TowerType = 'bolt' | 'frost' | 'splash';
export const TOWER_TYPES: readonly TowerType[] = ['bolt', 'frost', 'splash'];

interface TowerSpec {
  /** Build cost, then the cost of each upgrade (to level 2, to level 3). */
  cost: readonly [number, number, number];
  /** Per tower level (1 to 3): reach in cells, damage per hit, shots per second. */
  range: readonly [number, number, number];
  dmg: readonly [number, number, number];
  rate: readonly [number, number, number];
  /** Can it hit flying creeps? */
  air: boolean;
  /** Frost: speed factor while chilled. Splash: blast radius in cells. */
  slow?: readonly [number, number, number];
  radius?: readonly [number, number, number];
}

export const TOWERS: Record<TowerType, TowerSpec> = {
  // Quick single shots that hit anything, flyers included.
  bolt: { cost: [45, 55, 85], range: [2.3, 2.6, 2.9], dmg: [7, 11, 17], rate: [1.6, 1.9, 2.3], air: true },
  // Weak shots that chill (slow) their target and ignore armour.
  frost: { cost: [55, 50, 75], range: [2.1, 2.4, 2.7], dmg: [2, 4, 6], rate: [1.1, 1.3, 1.5], air: true, slow: [0.55, 0.45, 0.35] },
  // Slow lobbed shells that blast every walker around the impact; they can't reach the air.
  splash: { cost: [75, 75, 110], range: [2.4, 2.7, 3], dmg: [10, 16, 26], rate: [0.55, 0.65, 0.75], air: false, radius: [0.95, 1.05, 1.2] },
};
/** Selling refunds this share of what the tower cost. */
const REFUND = 0.6;
/** Seconds a frost hit keeps a creep chilled. */
const CHILL_S = 1.6;
/** Seconds a splash shell flies. */
const SHELL_S = 0.45;

export type CreepType = 'runner' | 'swift' | 'brute' | 'flyer' | 'boss';
interface CreepSpec {
  /** Cells per second. */
  speed: number;
  hp: number;
  /** Taken off every hit (frost and meteors ignore it); a hit always does at least 1. */
  armour: number;
  gold: number;
  /** Threat units: wave budgets are spent in them, and a kill scores 10 points per unit. */
  units: number;
  /** Lives lost if it reaches the keep. */
  lives: number;
  air: boolean;
  /** Seconds before the next creep of a group walks in. */
  gap: number;
}
export const CREEPS: Record<CreepType, CreepSpec> = {
  runner: { speed: 1.2, hp: 22, armour: 0, gold: 7, units: 1, lives: 1, air: false, gap: 0.85 },
  swift: { speed: 2.1, hp: 10, armour: 0, gold: 4, units: 0.5, lives: 1, air: false, gap: 0.38 },
  brute: { speed: 0.85, hp: 40, armour: 2, gold: 12, units: 3, lives: 1, air: false, gap: 1.2 },
  flyer: { speed: 0.95, hp: 17, armour: 0, gold: 8, units: 1.2, lives: 1, air: true, gap: 0.9 },
  boss: { speed: 0.65, hp: 200, armour: 4, gold: 50, units: 10, lives: 3, air: false, gap: 2 },
};
const POINTS_PER_UNIT = 10;
/** End-of-run bonuses: points per life left, and gold left is worth half its value. */
export const LIFE_POINTS = 25;
const GOLD_DIV = 2;

export const wavesFor = (d: Difficulty) => byLevel(d, [5, 6, 6, 7, 8]);
export const livesFor = (d: Difficulty) => byLevel(d, [15, 12, 10, 8, 6]);
const goldFor = (d: Difficulty) => byLevel(d, [180, 175, 170, 170, 170]);
/** Seconds before the first wave, and between the end of a wave's spawns and the next wave. */
const prepFor = (d: Difficulty) => byLevel(d, [10, 9, 8, 7, 7]);
const gapFor = (d: Difficulty) => byLevel(d, [6, 5, 4.5, 4, 3.5]);
/** Creep toughness for the level (times a growth per wave). */
const hpFor = (d: Difficulty) => byLevel(d, [0.7, 0.82, 0.95, 1.2, 1.4]);
const HP_GROWTH = 0.15;
/** Creeps are softer at the top levels where the kind already asks more of the defence: split roads, and armour that blunts most towers. */
const softFor = (d: Difficulty, kind: KindId) =>
  kind === 'armour' ? byLevel(d, [1, 1, 1, 0.95, 0.86]) : kind === 'twin' || kind === 'shift' ? byLevel(d, [1, 1, 1, 0.97, 0.9]) : 1;
/** Threat units in wave `w` (0-based). */
const budgetFor = (d: Difficulty, w: number) => byLevel(d, [5, 5.5, 6, 6.5, 7]) + w * byLevel(d, [2.5, 3.2, 3.8, 4.4, 5]);

/** Two entrances or gates split the defence: each wave brings this share of the threat. */
const SPLIT_K = 0.75;

/** Kill streak (kills less than `STREAK_S` apart) milestones, and what each unlocks. */
export const STREAK_S = 1.6;
export const STREAK_TIERS = [6, 12, 20, 30] as const;
export type Perk = 'bounty' | 'overcharge' | 'freeze' | 'meteor';
const PERKS: readonly Perk[] = ['bounty', 'overcharge', 'freeze', 'meteor'];
export const BOUNTY_GOLD = 30;
/** Overcharge: towers fire twice as fast for this long. */
const OVERCHARGE_S = 5;
/** Freeze: every creep crawls at this speed for this long. */
const FREEZE_S = 3;
const FREEZE_K = 0.2;
/** Meteor: every walker loses this share of its health (a boss half as much). */
const METEOR = 0.5;

export interface Creep {
  id: number;
  type: CreepType;
  hp: number;
  max: number;
  /** Which route it walks (an index into `routes[gate]`), and the gate state when it set out. */
  route: number;
  gate: number;
  /** Distance walked (cells) and the route's length. */
  d: number;
  len: number;
  /** Seconds left chilled, and the speed factor while chilled. */
  chill: number;
  chillK: number;
  x: number;
  y: number;
  /** Seconds since it was last hit (for a flash). */
  hit: number;
}

export interface Tower {
  cell: number;
  type: TowerType;
  lvl: 1 | 2 | 3;
  cool: number;
  /** Angle it last aimed at (radians), and seconds since it fired. */
  angle: number;
  fired: number;
  /** Gold spent on it (selling refunds part of it). */
  spent: number;
}

interface Shell {
  x0: number;
  y0: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  t: number;
  dmg: number;
  radius: number;
}

interface Spawn {
  at: number;
  type: CreepType;
  entrance: number;
}

interface Wave {
  spawns: Spawn[];
  boss: boolean;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  level: Level;
  gate: number;
  towers: Tower[];
  creeps: Creep[];
  shells: Shell[];
  waves: Wave[];
  /** Waves started so far, and the ones whose creeps are all gone. */
  wave: number;
  cleared: number;
  /** Spawns of started waves still to walk in (time-sorted), against `time`. */
  queue: Spawn[];
  /** Seconds until the next wave starts (Infinity after the last). */
  nextIn: number;
  gold: number;
  lives: number;
  maxLives: number;
  /** Points from kills, and from calling waves early; the end bonus is added on a clear. */
  killPts: number;
  bonusPts: number;
  endPts: number;
  kills: number;
  leaks: number;
  /** Kill points factor: lighter waves (two entrances) pay more per kill, swarms less (they chain). */
  ptsK: number;
  streak: Combo;
  /** Milestones reached by the current streak (filled by the combo's callback, read by `step`). */
  perks: Perk[];
  overcharge: number;
  freeze: number;
  time: number;
  ended: '' | 'won' | 'lost';
  nextId: number;
}

/** The creep mix of each kind of level: relative odds of each type (by wave index `w`). */
function mixFor(kind: KindId, w: number): [CreepType, number][] {
  switch (kind) {
    case 'flyers':
      return [
        ['runner', 4],
        ['flyer', 4],
        ['swift', w >= 1 ? 1 : 0],
      ];
    case 'swarm':
      return [
        ['swift', 7],
        ['runner', 2],
        ['brute', w >= 3 ? 1 : 0],
      ];
    case 'armour':
      return [
        ['brute', w >= 2 ? 5 : w + 1],
        ['runner', 3],
        ['swift', 1],
      ];
    default:
      return [
        ['runner', 6],
        ['swift', w >= 1 ? 2 : 0],
        ['brute', w >= 2 ? 2 : 0],
        ['flyer', w >= 3 ? 1 : 0],
      ];
  }
}

/**
 * Deal the waves: each spends its threat budget on groups of creeps from the kind's mix. `split`: the
 * map splits the defence (two entrances or gates), so each wave brings a little less.
 */
function makeWaves(d: Difficulty, kind: KindId, rng: Rng, entrances: number, split: boolean): Wave[] {
  const n = wavesFor(d);
  const waves: Wave[] = [];
  const pace = byLevel(d, [1.15, 1.05, 1, 0.92, 0.85]);
  for (let w = 0; w < n; w++) {
    // Two entrances split the defence: a little less threat each wave.
    let budget = budgetFor(d, w) * (split ? SPLIT_K : 1);
    const last = w === n - 1;
    const boss = last && (kind === 'armour' || d >= 4);
    const types: CreepType[] = [];
    if (boss) budget -= CREEPS.boss.units * 0.6;
    const mix = mixFor(kind, w).filter(([, k]) => k > 0);
    const total = mix.reduce((t, [, k]) => t + k, 0);
    while (budget > 0.25) {
      let x = rng.next() * total;
      let type = mix[0][0];
      for (const [t, k] of mix)
        if ((x -= k) < 0) {
          type = t;
          break;
        }
      // A group of 2–4 of the same type.
      const size = rng.int(2, type === 'swift' ? 5 : 3);
      for (let k = 0; k < size && budget > 0.25; k++) {
        types.push(type);
        budget -= CREEPS[type].units;
      }
    }
    if (boss) types.push('boss');
    const spawns: Spawn[] = [];
    let at = 0;
    let entrance = rng.int(0, entrances - 1);
    for (let k = 0; k < types.length; k++) {
      // Twin maps switch entrance between groups.
      if (k && types[k] !== types[k - 1] && entrances > 1) entrance = (entrance + 1) % entrances;
      spawns.push({ at, type: types[k], entrance });
      at += CREEPS[types[k]].gap * pace * (kind === 'swarm' && types[k] === 'swift' ? 0.7 : 1);
    }
    waves.push({ spawns, boss });
  }
  return waves;
}

/** Deal a level: kind, map (hand-made from the pack, or generated), waves. Same seed, same level. */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, mapId?: string): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const fit = mapsFor(kind, d);
  let level: Level;
  const fixed = mapId ? PACK.find((m) => m.id === mapId) : undefined;
  if (mapId === 'generated') level = generateMap(rng);
  else if (fixed) level = parseMap(fixed.id, fixed.rows);
  else if (kind !== 'twin' && kind !== 'shift' && (!fit.length || rng.chance(0.3))) level = generateMap(rng);
  else {
    const m = rng.pick(fit.length ? fit : PACK.filter((p) => mapsFor(kind, p.min).includes(p)));
    level = parseMap(m.id, m.rows);
  }
  const split = level.entrances.length > 1 || level.gated;
  const s: State = {
    d,
    kind,
    level,
    gate: 0,
    towers: [],
    creeps: [],
    shells: [],
    waves: makeWaves(d, kind, rng, level.entrances.length, split),
    wave: 0,
    cleared: 0,
    queue: [],
    nextIn: prepFor(d),
    gold: goldFor(d),
    lives: livesFor(d),
    maxLives: livesFor(d),
    killPts: 0,
    bonusPts: 0,
    endPts: 0,
    kills: 0,
    leaks: 0,
    ptsK: (split ? 1 / SPLIT_K : 1) * (kind === 'swarm' ? 0.82 : 1),
    streak: new Combo(),
    perks: [],
    overcharge: 0,
    freeze: 0,
    time: 0,
    ended: '',
    nextId: 1,
  };
  s.streak = new Combo({ window: STREAK_S, tiers: STREAK_TIERS, onTier: (tier) => s.perks.push(PERKS[tier - 1]) });
  return s;
}

/** The score so far: kills, early calls, and (once cleared) lives and gold left. */
export const scoreOf = (s: State) => s.killPts + s.bonusPts + s.endPts;

export const towerAt = (s: State, cell: number) => s.towers.find((t) => t.cell === cell);

/** Gold an upgrade of `t` costs (Infinity at the top level). */
export const upgradeCost = (t: Tower): number => (t.lvl === 3 ? Infinity : TOWERS[t.type].cost[t.lvl]);
export const refundOf = (t: Tower) => Math.floor(t.spent * REFUND);

/** Build a tower on an empty spot. Returns false if it's not a free spot or there isn't enough gold. */
export function build(s: State, cell: number, type: TowerType): boolean {
  const cost = TOWERS[type].cost[0];
  if (s.ended || !s.level.spots.includes(cell) || towerAt(s, cell) || s.gold < cost) return false;
  s.gold -= cost;
  s.towers.push({ cell, type, lvl: 1, cool: 0.2, angle: -Math.PI / 2, fired: 9, spent: cost });
  return true;
}

export function upgrade(s: State, cell: number): boolean {
  const t = towerAt(s, cell);
  if (s.ended || !t || s.gold < upgradeCost(t)) return false;
  const cost = upgradeCost(t);
  s.gold -= cost;
  t.spent += cost;
  t.lvl = (t.lvl + 1) as 2 | 3;
  return true;
}

/** Sell a tower: part of its cost comes back. Returns the refund (0: nothing there). */
export function sell(s: State, cell: number): number {
  const t = towerAt(s, cell);
  if (s.ended || !t) return 0;
  const back = refundOf(t);
  s.gold += back;
  s.towers.splice(s.towers.indexOf(t), 1);
  return back;
}

/** Can the next wave be called now (there is one, and the current one has finished walking in)? */
export const canCall = (s: State) => !s.ended && s.wave < s.waves.length && !s.queue.length;

/** Gold and points for calling the next wave now: two gold and two points per second skipped. */
export const callBonus = (s: State) => (canCall(s) ? Math.floor(s.nextIn * 2) : 0);

/** Call the next wave early. Returns the bonus (0: couldn't). */
export function callWave(s: State, ev = noEvents()): number {
  if (!canCall(s)) return 0;
  const bonus = callBonus(s);
  s.gold += bonus;
  s.bonusPts += bonus;
  startWave(s, ev);
  return bonus || 1;
}

function startWave(s: State, ev: Events) {
  const w = s.waves[s.wave];
  if (s.level.gated && s.wave > 0) {
    s.gate = s.wave % 2;
    ev.shifted = true;
  }
  for (const sp of w.spawns) s.queue.push({ ...sp, at: sp.at + s.time });
  ev.waveStarted = s.wave;
  ev.boss ||= w.boss;
  s.wave++;
  const span = w.spawns.at(-1)?.at ?? 0;
  s.nextIn = s.wave < s.waves.length ? span + gapFor(s.d) : Infinity;
}

/** Cell-unit centre of a cell. */
const cx = (i: number) => colOf(i) + 0.5;
const cy = (i: number) => rowOf(i) + 0.5;

/** Where a creep stands at distance `d` along its way. */
function placeAt(s: State, c: Creep, d: number): [number, number] {
  const { entrances, exit } = s.level;
  if (CREEPS[c.type].air) {
    const e = entrances[c.route];
    const k = Math.min(1, d / c.len);
    // Flyers wobble a little on their straight line.
    const wob = Math.sin(d * 2.2 + c.id) * 0.25 * (1 - k);
    return [cx(e) + (cx(exit) - cx(e)) * k + wob, cy(e) + (cy(exit) - cy(e)) * k];
  }
  const route = s.level.routes[c.gate][c.route];
  const i = Math.max(0, Math.min(route.length - 1, Math.floor(d)));
  const j = Math.min(route.length - 1, i + 1);
  const f = Math.max(0, Math.min(1, d - i));
  return [cx(route[i]) + (cx(route[j]) - cx(route[i])) * f, cy(route[i]) + (cy(route[j]) - cy(route[i])) * f];
}

function spawn(s: State, sp: Spawn) {
  const spec = CREEPS[sp.type];
  const w = s.wave - 1;
  const hp = Math.round(spec.hp * hpFor(s.d) * softFor(s.d, s.kind) * (1 + HP_GROWTH * w));
  const gate = s.gate;
  const route = s.level.routes[gate][sp.entrance];
  const e = s.level.entrances[sp.entrance];
  const len = spec.air ? Math.hypot(cx(s.level.exit) - cx(e), cy(s.level.exit) - cy(e)) : route.length - 1;
  const c: Creep = {
    id: s.nextId++,
    type: sp.type,
    hp,
    max: hp,
    route: sp.entrance,
    gate,
    d: 0,
    len,
    chill: 0,
    chillK: 1,
    x: 0,
    y: 0,
    hit: 9,
  };
  [c.x, c.y] = placeAt(s, c, 0);
  s.creeps.push(c);
}

interface Kill {
  x: number;
  y: number;
  type: CreepType;
  gold: number;
  pts: number;
}
interface Shot {
  type: TowerType;
  x0: number;
  y0: number;
  x: number;
  y: number;
}
export interface Events {
  kills: Kill[];
  /** Creeps that reached the keep (where, and lives lost). */
  leaks: { x: number; y: number; lives: number }[];
  shots: Shot[];
  /** Splash shells landing. */
  booms: { x: number; y: number; r: number }[];
  /** A wave started (its index), a boss walks in it, the road shifted. */
  waveStarted: number;
  boss: boolean;
  shifted: boolean;
  /** A wave was wiped out (its index), with the gold it paid. */
  cleared: number;
  clearGold: number;
  /** Kill streak after this step's kills (0: none), the milestone reached, and what it unlocked. */
  streak: number;
  tier: number;
  perk: Perk | null;
  won: boolean;
  lost: boolean;
}

export const noEvents = (): Events => ({
  kills: [],
  leaks: [],
  shots: [],
  booms: [],
  waveStarted: -1,
  boss: false,
  shifted: false,
  cleared: -1,
  clearGold: 0,
  streak: 0,
  tier: 0,
  perk: null,
  won: false,
  lost: false,
});

/** Damage a creep; `pierce` ignores armour. Kills are collected in `ev`. */
function hurt(s: State, c: Creep, dmg: number, pierce: boolean, ev: Events) {
  if (c.hp <= 0) return;
  c.hp -= pierce ? dmg : Math.max(1, dmg - CREEPS[c.type].armour);
  c.hit = 0;
  if (c.hp > 0) return;
  const spec = CREEPS[c.type];
  s.kills++;
  s.gold += spec.gold;
  const tier = s.streak.hit();
  const pts = Math.round(spec.units * POINTS_PER_UNIT * s.ptsK * (1 + 0.25 * s.streak.tier));
  s.killPts += pts;
  ev.kills.push({ x: c.x, y: c.y, type: c.type, gold: spec.gold, pts });
  ev.streak = s.streak.count;
  if (tier) {
    ev.tier = tier;
    ev.perk = s.perks.at(-1) ?? null;
  }
}

/** Turn on what a streak milestone unlocks. */
export function grant(s: State, perk: Perk, ev = noEvents()) {
  if (perk === 'bounty') s.gold += BOUNTY_GOLD;
  else if (perk === 'overcharge') s.overcharge = OVERCHARGE_S;
  else if (perk === 'freeze') s.freeze = FREEZE_S;
  else
    for (const c of s.creeps.slice())
      if (!CREEPS[c.type].air) hurt(s, c, Math.ceil(c.max * METEOR * (c.type === 'boss' ? 0.5 : 1)), true, ev);
}

/** The creep a tower should shoot: the one in reach closest to the keep. */
function target(s: State, t: Tower): Creep | null {
  const spec = TOWERS[t.type];
  const range = spec.range[t.lvl - 1];
  const x = cx(t.cell);
  const y = cy(t.cell);
  let best: Creep | null = null;
  let left = Infinity;
  for (const c of s.creeps) {
    if (c.hp <= 0 || (CREEPS[c.type].air && !spec.air)) continue;
    if (Math.hypot(c.x - x, c.y - y) > range) continue;
    const l = c.len - c.d;
    if (l < left) {
      left = l;
      best = c;
    }
  }
  return best;
}

/** Advance the run by `dt` seconds. */
export function step(s: State, dt: number): Events {
  const ev = noEvents();
  if (s.ended) return ev;
  s.time += dt;
  s.overcharge = Math.max(0, s.overcharge - dt);
  s.freeze = Math.max(0, s.freeze - dt);

  // Waves start on their own when the countdown runs out.
  if (s.wave < s.waves.length) {
    s.nextIn -= dt;
    if (s.nextIn <= 0) startWave(s, ev);
  }
  while (s.queue.length && s.queue[0].at <= s.time) spawn(s, s.queue.shift()!);

  // Creeps walk (slower when chilled or frozen).
  for (const c of s.creeps) {
    c.hit += dt;
    c.chill = Math.max(0, c.chill - dt);
    const k = Math.min(c.chill > 0 ? c.chillK : 1, s.freeze > 0 ? FREEZE_K : 1);
    c.d += CREEPS[c.type].speed * k * dt;
    [c.x, c.y] = placeAt(s, c, c.d);
    if (c.d >= c.len) {
      const lives = CREEPS[c.type].lives;
      s.lives = Math.max(0, s.lives - lives);
      s.leaks++;
      c.hp = 0;
      s.streak.break();
      ev.leaks.push({ x: c.x, y: c.y, lives });
    }
  }

  // Towers fire.
  for (const t of s.towers) {
    t.fired += dt;
    t.cool -= dt * (s.overcharge > 0 ? 2 : 1);
    if (t.cool > 0) continue;
    const c = target(s, t);
    if (!c) {
      t.cool = 0;
      continue;
    }
    const spec = TOWERS[t.type];
    const L = t.lvl - 1;
    t.cool = 1 / spec.rate[L];
    t.fired = 0;
    const x0 = cx(t.cell);
    const y0 = cy(t.cell);
    t.angle = Math.atan2(c.y - y0, c.x - x0);
    if (t.type === 'splash') {
      // Lead the target: aim where it will be when the shell lands.
      const k = Math.min(c.chill > 0 ? c.chillK : 1, s.freeze > 0 ? FREEZE_K : 1);
      const [tx, ty] = placeAt(s, c, Math.min(c.len, c.d + CREEPS[c.type].speed * k * SHELL_S));
      s.shells.push({ x0, y0, x: x0, y: y0, tx, ty, t: 0, dmg: spec.dmg[L], radius: spec.radius![L] });
      ev.shots.push({ type: t.type, x0, y0, x: tx, y: ty });
      continue;
    }
    ev.shots.push({ type: t.type, x0, y0, x: c.x, y: c.y });
    if (t.type === 'frost') {
      c.chillK = c.chill > 0 ? Math.min(c.chillK, spec.slow![L]) : spec.slow![L];
      c.chill = CHILL_S;
      hurt(s, c, spec.dmg[L], true, ev);
    } else hurt(s, c, spec.dmg[L], false, ev);
  }

  // Shells fly, then blast every walker around where they land.
  for (const sh of s.shells) {
    sh.t += dt;
    const k = Math.min(1, sh.t / SHELL_S);
    sh.x = sh.x0 + (sh.tx - sh.x0) * k;
    sh.y = sh.y0 + (sh.ty - sh.y0) * k;
    if (k < 1) continue;
    ev.booms.push({ x: sh.tx, y: sh.ty, r: sh.radius });
    for (const c of s.creeps)
      if (c.hp > 0 && !CREEPS[c.type].air && Math.hypot(c.x - sh.tx, c.y - sh.ty) <= sh.radius) hurt(s, c, sh.dmg, false, ev);
  }
  s.shells = s.shells.filter((sh) => sh.t < SHELL_S);

  s.streak.update(dt);
  // Streak milestones unlock their perk (a meteor's kills can chain into the next one).
  for (let guard = 0; s.perks.length && guard < 4; guard++) {
    const perk = s.perks.shift()!;
    grant(s, perk, ev);
  }
  s.creeps = s.creeps.filter((c) => c.hp > 0);

  // A wave is cleared when its creeps are all gone and the next hasn't started walking in.
  if (s.cleared < s.wave && !s.queue.length && !s.creeps.length) {
    s.cleared = s.wave;
    const gold = 15 + 4 * s.wave;
    s.gold += gold;
    ev.cleared = s.wave - 1;
    ev.clearGold = gold;
  }

  if (s.lives <= 0) {
    s.ended = 'lost';
    ev.lost = true;
  } else if (s.wave >= s.waves.length && !s.queue.length && !s.creeps.length) {
    s.ended = 'won';
    s.endPts = s.lives * LIFE_POINTS + Math.floor(s.gold / GOLD_DIV);
    ev.won = true;
  }
  return ev;
}

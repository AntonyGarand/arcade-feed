import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { PACK, steps, type Tower } from './pack';

/** Playfield in world units (the canvas scales it to the card). Heights ("alt") grow upwards. */
export const W = 300;
export const H = 400;
/** Hopper: half width and body height (its feet are at `alt`). */
export const PR = 10;
export const PH = 20;
/** Platform thickness. */
export const PLAT_H = 10;
const G = 1500;
/** Take-off speed of a bounce, of a spring and of a stomp. */
const JUMP = 620;
export const SPRING = 980;
const STOMP = 680;
/** Highest point of a plain bounce above the platform. */
export const JUMP_H = (JUMP * JUMP) / (2 * G);
const SPRING_H = (SPRING * SPRING) / (2 * G);
/** Sideways: top speed, acceleration while steering, braking when let go. */
const VX = 260;
const ACC = 2200;
const BRAKE = 1800;
/** Half width of a spring pad: land within it to be launched. */
export const SPRING_W = 9;
export const CRIT_R = 11;
export const COIN_R = 7;
export const GEM_R = 8;
const INVULNERABLE_S = 1.5;
/** The camera keeps the hopper in the lower part of the screen. */
const CAM_FRAC = 0.55;
/** Falling this far below the screen's bottom costs a heart. */
const FALL_MARGIN = 30;
/** Screen space below the ground at the start. */
export const CAM_START = -60;

export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 2, 2]);
export const COIN_POINTS = 10;
export const GEM_POINTS = 50;
export const STOMP_POINTS = 25;
export const LIFE_BONUS = 50;
/** Points per second left under par at the finish. */
export const TIME_POINTS = 10;
/** Every this many height units scores a point. */
export const HEIGHT_UNIT = 10;

/** Height of the finish line. */
export const goalFor = (d: Difficulty) => byLevel(d, [1600, 2200, 2900, 3500, 4000]);
/** Vertical gap between platforms of the climbing path: [least, most]. The most stays well under a bounce. */
const gapFor = (d: Difficulty) =>
  byLevel<[number, number]>(d, [
    [40, 64],
    [48, 74],
    [56, 82],
    [60, 86],
    [64, 88],
  ]);
export const widthFor = (d: Difficulty) => byLevel(d, [66, 58, 50, 44, 40]);
/** Most sideways shift between path platforms. */
const shiftFor = (d: Difficulty) => byLevel(d, [70, 90, 110, 120, 125]);
const movingFor = (d: Difficulty) => byLevel(d, [0, 0.3, 0.3, 0.35, 0.4]);
const ampFor = (d: Difficulty) => byLevel(d, [0, 30, 40, 46, 52]);
const swayFor = (d: Difficulty) => byLevel(d, [0, 1.3, 1.6, 1.9, 2.2]);
const crumbleFor = (d: Difficulty) => byLevel(d, [0, 0.1, 0.25, 0.3, 0.35]);
export const springsFor = (d: Difficulty) => byLevel(d, [0, 0, 2, 3, 3]);
export const crittersFor = (d: Difficulty) => byLevel(d, [0, 0, 3, 6, 9]);
/** Chance of an extra platform off the path in each gap, and of it crumbling. */
const decoyFor = (d: Difficulty) => byLevel(d, [0.5, 0.45, 0.4, 0.35, 0.3]);
const decoyCrumbleFor = (d: Difficulty) => byLevel(d, [0, 0.25, 0.55, 0.7, 0.8]);
/** A typical clear, in seconds. */
export const parFor = (d: Difficulty) => byLevel(d, [18, 26, 34, 40, 46]);
/** Rising lava: how fast it climbs (units/s). */
const lavaFor = (d: Difficulty) => byLevel(d, [60, 70, 80, 90, 100]);
/** Meteors: seconds between two. */
const rainFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 2.4, 1.9]);

/** The kinds of climb a level can deal. */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'springs' },
  { id: 'crumbly', min: 2 },
  { id: 'clouds', min: 2 },
  { id: 'windy', min: 3 },
  { id: 'swarm', min: 3 },
  { id: 'conveyor', min: 2 },
  { id: 'rising', min: 3 },
  { id: 'meteors', min: 4 },
  { id: 'pack', weight: 2 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/**
 * A second modifier stacked on the kind at Expert and Master: narrower ledges, gusts, more cracks,
 * sluggish steering, bats, or slowly rising lava.
 */
export const TWISTS = ['narrow', 'gusty', 'brittle', 'sluggish', 'bats', 'lava'] as const;
export type TwistId = (typeof TWISTS)[number];
const CLASH: Partial<Record<KindId, readonly TwistId[]>> = {
  windy: ['gusty'],
  swarm: ['bats'],
  rising: ['lava'],
  crumbly: ['brittle'],
  pack: ['brittle', 'sluggish'],
};
export const twistsFor = (kind: KindId): TwistId[] => TWISTS.filter((t) => !CLASH[kind]?.includes(t));
/** The level from which a twist is stacked on the kind. */
export const TWIST_FROM: Difficulty = 4;
/** Conveyor belts: the sideways shove of a bounce (units/s). */
const BELT = 200;
/** Meteors: falling speed, and their radius (for hits). */
const METEOR_V = 260;
export const METEOR_R = 9;

/** Seconds before a crumbled platform grows back. */
export const REGROW_S = 3.5;
/** Cloud platforms: seconds per cycle, and how long of it they're solid (they fade before vanishing). */
export const CLOUD_CYCLE = 3.2;
export const CLOUD_ON = 2;
/** Strongest wind push (units/s) in a windy climb. */
const WIND = 55;
/** Bats: half width (for hits), and speed range. */
export const BAT_R = 10;

/** Seconds after a climb (landing higher up, or a stomp) before the chain breaks. */
export const CHAIN_WINDOW = 1.6;
/** Chain lengths that fire a combo event: super jumps, a shield, a rocket. */
export const CHAIN_TIERS = [6, 12, 20] as const;
export type Reward = 'super' | 'shield' | 'rocket';
const REWARDS: readonly Reward[] = ['super', 'shield', 'rocket'];
/** Super jumps granted, and their take-off speed; the rocket's. */
const SUPER_JUMPS = 3;
const SUPER = 820;
const ROCKET = 1250;

type PlatKind = 'ground' | 'normal' | 'moving' | 'crumble' | 'cloud';

export interface Plat {
  kind: PlatKind;
  /** Centre x now, centre of its sway, and height of its top. */
  x: number;
  x0: number;
  alt: number;
  w: number;
  /** Sideways sway (moving platforms): amplitude, speed (rad/s), phase. */
  amp: number;
  sway: number;
  phase: number;
  /** Spring pad offset from the centre, if any. */
  spring: number | null;
  /** On the guaranteed climbing path. */
  path: boolean;
  /** Conveyor belt: the sideways speed a bounce gives (0: none). */
  belt: number;
  /** Crumbled away; seconds before it grows back. */
  gone: boolean;
  regrow: number;
}

interface Critter {
  x: number;
  x0: number;
  /** Height of its centre. */
  alt: number;
  amp: number;
  phase: number;
  /** Bats fly straight across at `v` units/s (0: a critter swaying in place). */
  v: number;
  dead: boolean;
}

interface Coin {
  x: number;
  alt: number;
  gem: boolean;
  taken: boolean;
}

/** A meteor falling from the top of the screen. */
interface Meteor {
  x: number;
  alt: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The stacked modifier (Expert and Master), and the hand-made tower (pack kind). */
  twist: TwistId | null;
  layout: Tower | null;
  /** How quickly steering bites (1; less with the sluggish twist). */
  grip: number;
  /** Rising lava: its top's height, and how fast it climbs (0: none). */
  lava: number;
  lavaV: number;
  /** Meteors: those falling, and when (and where) the next ones come. */
  meteors: Meteor[];
  rain: { t: number; x: number }[];
  /** Strongest wind push (0: calm). */
  wind: number;
  /** Platforms climbed in a row (and stomps), each within `CHAIN_WINDOW`; seconds left; milestones. */
  chain: number;
  chainLeft: number;
  tier: number;
  /** Super jumps left, a shield against the next hit. */
  supers: number;
  shield: boolean;
  goal: number;
  plats: Plat[];
  critters: Critter[];
  coins: Coin[];
  /** Hopper: centre x, feet height, speeds. */
  x: number;
  alt: number;
  vx: number;
  vy: number;
  /** Steering: -1 left, 0 none, 1 right. */
  dir: -1 | 0 | 1;
  /** Height at the bottom of the screen. */
  cam: number;
  /** Highest the feet have been. */
  best: number;
  lives: number;
  maxLives: number;
  invulnerable: number;
  /** Last solid platform landed on: where a lost heart puts you back. */
  safe: Plat;
  /** Height of the last platform bounced off. */
  landedAlt: number;
  coinsTaken: number;
  gemsTaken: number;
  stomps: number;
  /** Bonuses added at the finish. */
  bonus: number;
  score: number;
  time: number;
  won: boolean;
  over: boolean;
}

/** x wrapped into [0, W). */
const wrap = (x: number) => ((x % W) + W) % W;
/** Horizontal distance on the wrapping field. */
const wdist = (a: number, b: number) => {
  const d = Math.abs(wrap(a) - wrap(b));
  return Math.min(d, W - d);
};
/** Signed shortest step from `a` to `b` on the wrapping field. */
export const wdelta = (a: number, b: number) => {
  const d = wrap(b) - wrap(a);
  return d > W / 2 ? d - W : d < -W / 2 ? d + W : d;
};

function plat(kind: PlatKind, x: number, alt: number, w: number, path: boolean): Plat {
  return { kind, x, x0: x, alt, w, amp: 0, sway: 0, phase: 0, spring: null, path, belt: 0, gone: false, regrow: 0 };
}

/** Is a cloud platform solid at time `t`? (Other platforms always are.) */
export const solid = (p: Plat, t: number) => p.kind !== 'cloud' || (((t + p.phase) % CLOUD_CYCLE) + CLOUD_CYCLE) % CLOUD_CYCLE < CLOUD_ON;

/** The wind's push at time `t`: it swells and turns around slowly. */
export const windAt = (s: State, t: number) => s.wind * Math.sin(t * 0.5);

/** Span of x a jump from `a` to `b` sweeps: its centre and half length (sway included). */
function arc(a: Plat, b: Plat) {
  const d = wdelta(a.x0, b.x0);
  return { c: wrap(a.x0 + d / 2), r: Math.abs(d) / 2 + Math.max(a.amp, b.amp) + PR };
}

/** Hand-made towers dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

/** Options for tests: force the twist (null: none) or the hand-made tower. */
interface Deal {
  twist?: TwistId | null | undefined;
  layout?: string;
}

/** Set a platform sliding around its centre. */
function slide(p: Plat, d: Difficulty, rng: Rng) {
  p.kind = 'moving';
  p.amp = ampFor(d) || 30;
  p.sway = (swayFor(d) || 1.2) * (0.8 + rng.next() * 0.4);
  p.phase = rng.next() * Math.PI * 2;
  p.x = wrap(p.x0 + p.amp * Math.sin(p.phase));
}

/** The climb of a hand-made tower: its motif repeated up to the goal, and its extra platforms. */
function tower(t: Tower, d: Difficulty, goal: number, pw: number, rng: Rng) {
  const path: Plat[] = [plat('ground', W / 2, 0, W, true)];
  const extras: Plat[] = [];
  const motif = steps(t);
  let x = W / 2;
  let alt = 0;
  for (let k = 0; alt < goal - 60; k++) {
    const st = motif[k % motif.length];
    const w = Math.round(pw * (st.flags.includes('w') ? 1.4 : st.flags.includes('n') ? 0.75 : 1));
    const kind: PlatKind = st.flags.includes('c') ? 'crumble' : st.flags.includes('k') ? 'cloud' : 'normal';
    const p = plat(kind, wrap(x + st.shift), alt + st.rise, w, !st.extra);
    if (kind === 'cloud') p.phase = rng.next() * CLOUD_CYCLE;
    if (st.flags.includes('m')) slide(p, d, rng);
    if (st.flags.includes('s')) p.spring = 0;
    if (st.flags.includes('r') || st.flags.includes('l')) p.belt = st.flags.includes('r') ? BELT : -BELT;
    if (st.extra) {
      extras.push(p);
      continue;
    }
    path.push(p);
    x = p.x0;
    alt = p.alt;
  }
  return { path, extras };
}

/**
 * Deal a climb from the seed: a path of platforms whose gaps all fit inside one bounce (and one
 * sideways dash), or a hand-made tower; then extras, springs, critters kept away from the path, coins
 * and gems, and the kind's and twist's hazards.
 */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId, deal: Deal = {}): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const towers = packAt(d);
  const layout = kind === 'pack' ? (PACK.find((p) => p.id === deal.layout) ?? (towers.length ? rng.pick(towers) : PACK[0])) : null;
  const twist = deal.twist !== undefined ? deal.twist : d >= TWIST_FROM ? rng.pick(twistsFor(kind)) : null;
  const goal = goalFor(d);
  const crumble = (kind === 'crumbly' ? 0.45 : crumbleFor(d)) + (twist === 'brittle' ? 0.15 : 0);
  const cloud = kind === 'clouds' ? 0.4 : 0;
  const [gmin, gmax] = gapFor(d);
  const pw = Math.round(widthFor(d) * (twist === 'narrow' ? 0.85 : 1));
  const shift = Math.round(shiftFor(d) * (twist === 'sluggish' ? 0.85 : 1));
  const ground = plat('ground', W / 2, 0, W, true);
  const built = layout ? tower(layout, d, goal, pw, rng) : null;
  const path: Plat[] = built ? built.path : [ground];
  let x = W / 2;
  let alt = 0;
  if (!built)
    while (alt < goal - 60) {
      alt += rng.int(gmin, gmax);
      const n = path.length;
      // The first step sits off to the side, so a hopper left alone keeps bouncing on the ground.
      const dx = n === 1 ? rng.pick([-1, 1]) * rng.int(64, Math.max(70, shift)) : rng.int(-shift, shift);
      x = wrap(x + dx);
      const r = rng.next();
      // A cloud only follows a platform you can bounce on while waiting for it (not a cloud or a crumbling one).
      const wait = path[n - 1].kind !== 'cloud' && path[n - 1].kind !== 'crumble';
      const pk: PlatKind =
        n > 3 && r < crumble
          ? 'crumble'
          : n > 2 && r < crumble + cloud
            ? wait
              ? 'cloud'
              : 'normal'
            : n > 2 && r < crumble + cloud + movingFor(d)
              ? 'moving'
              : 'normal';
      const p = plat(pk === 'moving' ? 'normal' : pk, x, alt, pw, true);
      if (pk === 'cloud') p.phase = rng.next() * CLOUD_CYCLE;
      if (pk === 'moving') slide(p, d, rng);
      // Conveyors: every other plain ledge pushes, the belts taking turns left and right.
      if (kind === 'conveyor' && p.kind === 'normal' && n > 1 && n % 2 === 0) p.belt = (n % 4 ? 1 : -1) * BELT;
      path.push(p);
    }
  // Springs on a few plain platforms of the path, spread along the climb.
  const plain = built ? [] : path.filter((p, i) => p.kind === 'normal' && !p.belt && i > 3 && i < path.length - 3);
  // A spring park has plenty more springs (but no more gems than usual: one over each of the first few).
  const gems = springsFor(d) + (kind === 'springs' ? 1 : 0);
  const springs = springsFor(d) + (kind === 'springs' ? 5 : 0);
  for (let k = 0; k < springs && plain.length; k++) {
    const band = plain.filter((_, i) => Math.floor((i * springs) / plain.length) === k);
    const p = rng.pick(band.length ? band : plain);
    p.spring = rng.int(-pw / 2 + SPRING_W, pw / 2 - SPRING_W);
  }

  // Critters hover in a gap, as far as possible from every jump that passes their height.
  const critters: Critter[] = [];
  const want = crittersFor(d) + (kind === 'swarm' ? 2 : 0);
  if (want) {
    const slots = rng.shuffle(path.map((_, i) => i).filter((i) => i >= 5 && i < path.length - 2));
    for (const i of slots) {
      if (critters.length >= want) break;
      const calt = (path[i].alt + path[i + 1].alt) / 2;
      if (critters.some((c) => Math.abs(c.alt - calt) < 200)) continue;
      const arcs = path.slice(0, -1).flatMap((a, j) => {
        const b = path[j + 1];
        const top = a.alt + (a.spring != null ? SPRING_H : JUMP_H) + PH;
        return calt + CRIT_R + 30 > a.alt && calt - CRIT_R - 30 < top ? [arc(a, b)] : [];
      });
      let bestX = 0;
      let bestD = -1;
      for (let k = 0; k < 30; k++) {
        const cx = (k * W) / 30 + rng.next() * 4;
        const dd = Math.min(...arcs.map((a) => wdist(cx, a.c) - a.r));
        if (dd > bestD) [bestX, bestD] = [cx, dd];
      }
      const amp = 14;
      if (bestD < amp + CRIT_R + PR + 26) continue;
      const phase = rng.next() * Math.PI * 2;
      critters.push({ x: wrap(bestX + amp * Math.sin(phase)), x0: bestX, alt: calt, amp, phase, v: 0, dead: false });
    }
  }
  // A swarm (or the bats twist) adds bats flying straight across, each in its own band of the climb.
  const bats = (kind === 'swarm' ? byLevel(d, [0, 0, 3, 4, 5]) : 0) + (twist === 'bats' ? 2 : 0);
  if (bats) {
    const band = (goal - 500) / bats;
    for (let k = 0; k < bats; k++) {
      const balt = 400 + band * (k + 0.2 + rng.next() * 0.6);
      critters.push({
        x: rng.next() * W,
        x0: rng.next() * W,
        alt: balt,
        amp: 0,
        phase: 0,
        v: rng.int(55, 85) * (rng.chance(0.5) ? -1 : 1),
        dead: false,
      });
    }
  }

  // Extra platforms between the path ones, clear of critters and of the start.
  const extras: Plat[] = built ? built.extras : [];
  if (!built)
    for (let i = 1; i < path.length - 1; i++) {
      const lo = path[i].alt + 18;
      const hi = path[i + 1].alt - 18;
      if (hi <= lo || lo < 140 || !rng.chance(decoyFor(d))) continue;
      const dalt = rng.int(lo, hi);
      const dx = rng.next() * W;
      if (critters.some((c) => Math.abs(c.alt - dalt) < 90 && wdist(c.x0, dx) < 80)) continue;
      extras.push(
        plat(
          rng.chance(decoyCrumbleFor(d) + (twist === 'brittle' ? 0.2 : 0)) ? 'crumble' : 'normal',
          dx,
          dalt,
          Math.round(pw * 0.9),
          false,
        ),
      );
    }

  // Coins just above the next platform of the path; gems high over each spring.
  const coins: Coin[] = [];
  for (let i = 1; i < path.length; i++) {
    const p = path[i];
    if (i % 4 === 0) for (let k = 0; k < 3; k++) coins.push({ x: p.x0, alt: p.alt + 26 + k * 18, gem: false, taken: false });
    else if (rng.chance(0.5)) coins.push({ x: p.x0, alt: p.alt + 30, gem: false, taken: false });
    if (p.spring != null && coins.filter((c) => c.gem).length < gems)
      coins.push({ x: wrap(p.x0 + p.spring), alt: p.alt + SPRING_H * 0.8, gem: true, taken: false });
  }

  const plats = [...path, ...extras].sort((a, b) => a.alt - b.alt);
  // Meteors: a seeded schedule of when and where they drop, for well over a slow climb.
  const rain: State['rain'] = [];
  if (kind === 'meteors') for (let t = 3; t < 240; t += rainFor(d) * (0.7 + rng.next() * 0.6)) rain.push({ t, x: rng.next() * W });
  const lives = livesFor(d);
  return {
    d,
    kind,
    twist,
    layout,
    grip: twist === 'sluggish' ? 0.6 : 1,
    lava: kind === 'rising' || twist === 'lava' ? -160 : -Infinity,
    lavaV: kind === 'rising' ? lavaFor(d) : twist === 'lava' ? lavaFor(d) * 0.7 : 0,
    meteors: [],
    rain,
    wind: kind === 'windy' ? WIND * (rng.chance(0.5) ? -1 : 1) : twist === 'gusty' ? WIND * 0.65 * (rng.chance(0.5) ? -1 : 1) : 0,
    chain: 0,
    chainLeft: 0,
    tier: 0,
    supers: 0,
    shield: false,
    goal,
    plats,
    critters,
    coins,
    x: W / 2,
    alt: 0,
    vx: 0,
    vy: JUMP,
    dir: 0,
    cam: CAM_START,
    best: 0,
    lives,
    maxLives: lives,
    invulnerable: 0,
    safe: ground,
    landedAlt: 0,
    coinsTaken: 0,
    gemsTaken: 0,
    stomps: 0,
    bonus: 0,
    score: 0,
    time: 0,
    won: false,
    over: false,
  };
}

export const progress = (s: State) => Math.min(1, Math.max(0, s.best / s.goal));

export interface StepEvents {
  /** Platform landed on (and bounced off), if any. */
  landed: Plat | null;
  spring: boolean;
  crumbled: Plat | null;
  taken: Coin[];
  stomped: Critter | null;
  /** A heart lost: bumped a critter or a meteor, fell off the bottom, or caught by the lava. */
  hurt: 'bump' | 'fall' | 'lava' | null;
  /** The shield took a hit instead (no heart lost). */
  shielded: boolean;
  /** Chain milestone reached this step (1-based, 0: none), and its reward. */
  tier: number;
  reward: Reward | null;
  /** A super jump or the rocket took off this step. */
  boost: 'super' | 'rocket' | null;
  won: boolean;
  over: boolean;
}

/** Advance the game by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    landed: null,
    spring: false,
    crumbled: null,
    taken: [],
    stomped: null,
    hurt: null,
    shielded: false,
    tier: 0,
    reward: null,
    boost: null,
    won: false,
    over: false,
  };
  if (s.won || s.over) return ev;
  s.time += dt;
  s.invulnerable = Math.max(0, s.invulnerable - dt);
  for (const p of s.plats) {
    if (p.amp) p.x = wrap(p.x0 + p.amp * Math.sin(p.sway * s.time + p.phase));
    if (p.gone && (p.regrow -= dt) <= 0) p.gone = false;
  }
  for (const c of s.critters) c.x = wrap(c.v ? c.x0 + c.v * s.time : c.x0 + c.amp * Math.sin(1.3 * s.time + c.phase));
  if (s.chain && (s.chainLeft -= dt) <= 0) s.chain = s.tier = s.chainLeft = 0;

  // Sideways: speed towards the steering, with a quick brake when let go; the wind pushes on top.
  const target = s.dir * VX;
  const a = (s.dir ? ACC : BRAKE) * s.grip;
  s.vx = s.vx < target ? Math.min(target, s.vx + a * dt) : Math.max(target, s.vx - a * dt);
  s.x = wrap(s.x + (s.vx + windAt(s, s.time)) * dt);

  const before = s.alt;
  // The mean of the speeds before and after: a jump reaches the same height at any frame rate.
  s.vy -= G * dt;
  s.alt += (s.vy + (G * dt) / 2) * dt;

  // Platforms only catch you from above, while falling.
  if (s.vy < 0) {
    let hit: Plat | null = null;
    for (const p of s.plats)
      if (
        !p.gone &&
        solid(p, s.time) &&
        before >= p.alt &&
        s.alt <= p.alt &&
        wdist(s.x, p.x) <= p.w / 2 + PR * 0.7 &&
        (!hit || p.alt > hit.alt)
      )
        hit = p;
    if (hit) {
      // Climbing to a higher platform keeps the chain going.
      if (hit.alt > s.landedAlt + 1) climb(s, ev);
      s.alt = hit.alt;
      s.landedAlt = hit.alt;
      ev.landed = hit;
      ev.spring = hit.spring != null && wdist(s.x, hit.x + hit.spring) <= SPRING_W + PR * 0.5;
      s.vy = ev.spring ? SPRING : JUMP;
      if (hit.belt) s.vx = hit.belt;
      if (ev.reward === 'rocket') s.vy = ROCKET;
      else if (s.supers > 0 && !ev.spring) {
        s.supers--;
        s.vy = SUPER;
        ev.boost = 'super';
      }
      if (hit.kind === 'crumble') {
        hit.gone = true;
        hit.regrow = REGROW_S;
        ev.crumbled = hit;
      } else if (hit.kind !== 'cloud') s.safe = hit;
    }
  }

  for (const c of s.critters) {
    if (c.dead) continue;
    const dy = s.alt + PH / 2 - c.alt;
    if (Math.hypot(wdist(s.x, c.x), dy) >= CRIT_R + PR) continue;
    if (s.vy < 0 && s.alt >= c.alt - 2) {
      c.dead = true;
      s.vy = STOMP;
      s.stomps++;
      ev.stomped = c;
      climb(s, ev);
    } else if (!s.invulnerable) ev.hurt = 'bump';
  }

  // Meteors drop in from above the screen on their schedule, and fall straight down.
  while (s.rain.length && s.rain[0].t <= s.time) s.meteors.push({ x: s.rain.shift()!.x, alt: s.cam + H + 30 });
  for (const m of s.meteors) m.alt -= METEOR_V * dt;
  s.meteors = s.meteors.filter((m) => m.alt > s.cam - 60);
  if (!s.invulnerable && s.meteors.some((m) => Math.hypot(wdist(s.x, m.x), s.alt + PH / 2 - m.alt) < METEOR_R + PR)) ev.hurt = 'bump';

  for (const c of s.coins) {
    if (c.taken) continue;
    if (Math.hypot(wdist(s.x, c.x), s.alt + PH / 2 - c.alt) < (c.gem ? GEM_R : COIN_R) + PR + 2) {
      c.taken = true;
      if (c.gem) s.gemsTaken++;
      else s.coinsTaken++;
      ev.taken.push(c);
    }
  }

  s.best = Math.max(s.best, s.alt);
  s.cam = Math.max(s.cam, s.alt - H * CAM_FRAC);
  if (s.lavaV) s.lava = Math.min(s.goal, s.lava + s.lavaV * dt);
  if (!ev.hurt && s.alt < s.cam - FALL_MARGIN) ev.hurt = 'fall';
  if (!ev.hurt && s.alt < s.lava) ev.hurt = 'lava';
  if (ev.hurt) s.chain = s.tier = s.chainLeft = 0;
  if (ev.hurt && s.shield) {
    // The shield takes the hit: a bump only makes the hopper blink; a fall puts it back on its platform.
    s.shield = false;
    ev.shielded = true;
    if (ev.hurt !== 'bump') respawn(s);
    else s.invulnerable = INVULNERABLE_S;
    ev.hurt = null;
  }
  if (ev.hurt) {
    s.lives--;
    if (s.lives <= 0) {
      s.over = ev.over = true;
      return ev;
    }
    respawn(s);
  }

  if (s.best >= s.goal) {
    s.won = ev.won = true;
    s.bonus = s.lives * LIFE_BONUS + Math.max(0, Math.round((parFor(s.d) - s.time) * TIME_POINTS));
  }
  s.score = scoreOf(s);
  return ev;
}

/** One more step in the chain (a climb or a stomp): milestones grant rewards. */
function climb(s: State, ev: StepEvents) {
  s.chain++;
  s.chainLeft = CHAIN_WINDOW;
  if (s.tier < CHAIN_TIERS.length && s.chain >= CHAIN_TIERS[s.tier]) {
    ev.reward = REWARDS[s.tier];
    ev.tier = ++s.tier;
    grant(s, ev.reward);
    if (ev.reward === 'rocket') ev.boost = 'rocket';
  }
}

/** Give a chain reward: super jumps, a shield, or a rocket (on the next bounce, or right away in the air). */
export function grant(s: State, r: Reward) {
  if (r === 'super') s.supers = SUPER_JUMPS;
  else if (r === 'shield') s.shield = true;
  else {
    s.vy = ROCKET;
    s.invulnerable = Math.max(s.invulnerable, 1);
  }
}

const scoreOf = (s: State) =>
  Math.floor(Math.min(s.best, s.goal) / HEIGHT_UNIT) +
  s.coinsTaken * COIN_POINTS +
  s.gemsTaken * GEM_POINTS +
  s.stomps * STOMP_POINTS +
  s.bonus;

/** Back over the last solid platform, blinking, with the camera brought down to it. */
function respawn(s: State) {
  // Over the lava, back on the lowest solid ledge of the climb well above it (the lava backs off a bit).
  if (s.safe.alt < s.lava + 60) {
    s.lava -= 60;
    s.safe = s.plats.find((q) => q.path && q.kind !== 'cloud' && q.kind !== 'crumble' && q.alt > s.lava + 80) ?? s.safe;
  }
  const p = s.safe;
  s.x = p.x;
  s.alt = p.alt + 40;
  s.vx = 0;
  s.vy = 0;
  s.landedAlt = p.alt;
  s.invulnerable = INVULNERABLE_S;
  s.cam = Math.min(s.cam, p.alt - 90);
}

/**
 * A simple pilot (tests): steer towards the lowest path platform above the last one bounced off (and
 * still on screen after a spring), where it is now, easing off before it overshoots.
 */
export function pilot(s: State): -1 | 0 | 1 {
  const floor = Math.max(s.landedAlt + 4, s.cam + 50);
  let next = s.plats.find((p) => p.path && !p.gone && p.alt > floor);
  if (!next) return 0;
  // A cloud that won't be there when the hopper comes down on it: bounce in place a while longer.
  const rise = s.vy * s.vy + 2 * G * (s.alt - next.alt);
  const land = rise >= 0 ? (s.vy + Math.sqrt(rise)) / G : 0;
  const here = s.plats.find((p) => p.alt === s.landedAlt && !p.gone);
  // Falling below it already: come back down onto the platform underneath instead.
  if (here && ((next.kind === 'cloud' && !solid(next, s.time + land)) || (s.vy <= 0 && s.alt < next.alt))) next = here;
  let d = wdelta(s.x, next.x);
  // A meteor coming down this column: sidestep it first.
  const m = s.meteors.find((q) => q.alt > s.alt && q.alt - s.alt < 160 && wdist(q.x, s.x) < METEOR_R + PR + 8);
  if (m) d = wdelta(m.x, s.x) >= 0 ? 60 : -60;

  const stop = Math.sign(s.vx) === Math.sign(d) ? (s.vx * s.vx) / (2 * BRAKE) : 0;
  return Math.abs(d) < 4 + stop ? 0 : d > 0 ? 1 : -1;
}

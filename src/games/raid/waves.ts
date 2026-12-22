/**
 * Sky Raid's level script: a hand-authored pack of wave scripts (enemy formations and the bullet
 * patterns they fire, each tagged with the levels and kinds it suits), a generator for one extra wave
 * per level, and the boss at the end. `buildLevel` stitches them into concrete spawns, scaled to the
 * difficulty. Pure data and maths: no rendering, every pick from the level's rng.
 */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';

/** Playfield in world units. */
export const W = 300;
export const H = 440;
/** Ground speed: turrets ride the scrolling ground. */
export const SCROLL = 42;

/** The kinds of raid a level can deal. */
export const KINDS = [
  { id: 'belt' },
  { id: 'swarm' },
  { id: 'turrets' },
  { id: 'gunship' },
  { id: 'curtain', min: 2 },
  { id: 'escort', min: 2 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

export type EType = 'dart' | 'gunner' | 'kamikaze' | 'rock' | 'turret' | 'weaver' | 'carrier' | 'escort';
export type Pattern = 'aimed' | 'fan' | 'ring' | 'spiral' | 'curtain';

/** How an enemy moves (speeds in world units per second). */
export type Path =
  | { k: 'line'; vx: number; vy: number }
  | { k: 'sine'; vy: number; amp: number; f: number }
  /** Fly down to `y`, hold `hold` seconds, then leave sideways (`exit` ±1) or straight down (0). */
  | { k: 'stop'; y: number; hold: number; exit: -1 | 0 | 1 }
  /** Fly down to `y`, flash for a moment, then dash at where the ship was. */
  | { k: 'dive'; y: number }
  | { k: 'ground' }
  /** Circle the spawn `of` (an index in the same wave) at radius `r`, from angle `a`. */
  | { k: 'orbit'; r: number; a: number; of: number };

/** A gun: what it fires and how often. */
export interface Fire {
  p: Pattern;
  /** Seconds between volleys. */
  every: number;
  /** Bullets per volley (arms for a spiral; unused for a curtain). */
  n: number;
  /** Total angle of an aimed or fanned volley (radians). */
  spread: number;
  speed: number;
  /** Seconds before the first volley. */
  delay: number;
  /** Spiral: angle turned per volley. */
  turn: number;
  /** Offset of the gun from the enemy's centre (bosses). */
  gx: number;
}

/** One enemy of a wave, concrete: time after the wave starts, where it appears and what it's worth. */
export interface Spawn {
  t: number;
  type: EType;
  x: number;
  y: number;
  path: Path;
  fire: Fire | null;
  hp: number;
  pts: number;
}

export interface Wave {
  id: string;
  /** The wave ends after `len` seconds, or sooner once all of it is down. */
  len: number;
  spawns: Spawn[];
}

/** An authored spawn: `x` in fractions of the width. */
interface Entry {
  t: number;
  e: EType;
  x: number;
  path: Path;
  fire?: FireSpec | undefined;
  y?: number | undefined;
}
type FireSpec = Partial<Fire> & { p: Pattern; every: number };

export interface Script {
  id: string;
  min: Difficulty;
  max: Difficulty;
  /** Kinds it suits ([] = any kind). */
  tags: readonly KindId[];
  len: number;
  spawns: readonly Entry[];
}

const at = (t: number, e: EType, x: number, path: Path, fire?: FireSpec, y?: number): Entry => ({ t, e, x, path, fire, y });
const line = (vy: number, vx = 0): Path => ({ k: 'line', vx, vy });
const sine = (vy: number, amp: number, f = 2): Path => ({ k: 'sine', vy, amp, f });
const stop = (y: number, hold: number, exit: -1 | 0 | 1 = 0): Path => ({ k: 'stop', y, hold, exit });
const dive = (y: number): Path => ({ k: 'dive', y });
const ground: Path = { k: 'ground' };
const orbit = (of: number, r: number, a: number): Path => ({ k: 'orbit', r, a, of });
const fire = (p: Pattern, every: number, n = 1, spread = 0, more: Partial<Fire> = {}): FireSpec => ({ p, every, n, spread, ...more });
/** `n` copies of an entry, `dt` seconds and `dx` width apart. */
const run = (n: number, dt: number, dx: number, f: (i: number) => Entry): Entry[] =>
  Array.from({ length: n }, (_, i) => {
    const e = f(i);
    return { ...e, t: e.t + i * dt, x: e.x + i * dx };
  });

/** The hand-made wave pack. */
export const PACK: readonly Script[] = [
  {
    id: 'vee',
    min: 1,
    max: 5,
    tags: [],
    len: 7,
    spawns: [0.5, 0.38, 0.62, 0.26, 0.74, 0.14, 0.86].map((x, i) =>
      at(Math.ceil(i / 2) * 0.3, 'dart', x, line(95), i % 2 ? fire('aimed', 2.4, 1, 0, { delay: 1 }) : undefined),
    ),
  },
  {
    id: 'zipper',
    min: 1,
    max: 5,
    tags: [],
    len: 8,
    spawns: [
      ...run(4, 0.7, 0, (i) => at(0, 'dart', 0.3, sine(80, 50, 2.2), i % 2 ? fire('aimed', 2) : undefined)),
      ...run(4, 0.7, 0, (i) => at(0.35, 'dart', 0.7, sine(80, -50, 2.2), i % 2 ? undefined : fire('aimed', 2))),
    ],
  },
  {
    id: 'drift',
    min: 1,
    max: 2,
    tags: [],
    len: 7,
    spawns: run(6, 0.45, 0.13, () => at(0, 'dart', 0.17, line(70, 12), fire('fan', 3, 3, 0.7, { delay: 1.2 }))),
  },
  {
    id: 'gunline',
    min: 1,
    max: 5,
    tags: ['belt', 'curtain', 'gunship'],
    len: 8,
    spawns: [0.22, 0.5, 0.78].map((x, i) =>
      at(i * 0.4, 'gunner', x, stop(80 + (i % 2) * 30, 4.5, i === 0 ? -1 : i === 2 ? 1 : 0), fire('fan', 1.9, 5, 1.1, { delay: 0.8 })),
    ),
  },
  {
    id: 'pinwheel',
    min: 2,
    max: 5,
    tags: ['gunship', 'curtain'],
    len: 9,
    spawns: [
      at(0, 'gunner', 0.5, stop(100, 5.5), fire('spiral', 0.17, 2, 0, { turn: 0.34, delay: 1 })),
      at(1.2, 'dart', 0.15, line(85), fire('aimed', 1.8)),
      at(1.6, 'dart', 0.85, line(85), fire('aimed', 1.8)),
    ],
  },
  {
    id: 'rockfall',
    min: 1,
    max: 5,
    tags: ['belt'],
    len: 9,
    spawns: [
      ...[0.2, 0.7, 0.45, 0.85, 0.1, 0.6, 0.35].map((x, i) => at(i * 0.75, 'rock', x, line(62 + (i % 3) * 9, (i % 2 ? -1 : 1) * 10))),
      at(2, 'dart', 0.5, sine(90, 70, 1.6), fire('aimed', 1.7, 2, 0.35)),
    ],
  },
  {
    id: 'boulders',
    min: 2,
    max: 5,
    tags: ['belt'],
    len: 9,
    spawns: [
      ...[0.15, 0.85, 0.5, 0.3, 0.7].map((x, i) => at(i * 1.1, 'rock', x, line(55, (0.5 - x) * 30))),
      at(1, 'gunner', 0.5, stop(70, 5, 1), fire('aimed', 1.3, 3, 0.5, { delay: 1 })),
    ],
  },
  {
    id: 'hornets',
    min: 1,
    max: 5,
    tags: ['swarm'],
    len: 8,
    spawns: run(8, 0.55, 0, (i) => at(0, 'kamikaze', i % 2 ? 0.2 + (i % 4) * 0.1 : 0.8 - (i % 4) * 0.1, dive(60 + (i % 3) * 25))),
  },
  {
    id: 'hive',
    min: 3,
    max: 5,
    tags: ['swarm'],
    len: 9,
    spawns: [
      at(0, 'gunner', 0.5, stop(70, 5.5), fire('ring', 2.1, 12, 0, { delay: 1.4 })),
      ...run(10, 0.4, 0, (i) => at(0.8, 'kamikaze', 0.5 + Math.cos(i * 2.4) * 0.38, dive(90 + Math.sin(i * 2.4) * 40))),
    ],
  },
  {
    id: 'battery',
    min: 1,
    max: 5,
    tags: ['turrets'],
    len: 10,
    spawns: [
      ...[0.25, 0.75].map((x) => at(0, 'turret', x, ground, fire('aimed', 1.9, 1, 0, { delay: 1 }))),
      ...[0.4, 0.6].map((x) => at(2.2, 'turret', x, ground, fire('aimed', 1.9, 1, 0, { delay: 0.6 }))),
      at(3.5, 'dart', 0.1, line(80, 30)),
      at(3.9, 'dart', 0.9, line(80, -30)),
    ],
  },
  {
    id: 'bunkers',
    min: 2,
    max: 5,
    tags: ['turrets'],
    len: 11,
    spawns: [
      ...run(3, 1.4, 0, (i) => at(0, 'turret', i % 2 ? 0.82 : 0.18, ground, fire('fan', 2.3, 3, 0.6, { delay: 0.7 }))),
      ...run(3, 1.4, 0, (i) => at(0.7, 'turret', i % 2 ? 0.35 : 0.65, ground, fire('aimed', 2, 1, 0, { delay: 0.7 }))),
      at(4, 'gunner', 0.5, stop(60, 3.5, -1), fire('fan', 1.8, 5, 1)),
    ],
  },
  {
    id: 'weave',
    min: 2,
    max: 5,
    tags: ['curtain'],
    len: 9,
    spawns: [
      at(0, 'weaver', 0.5, stop(40, 6.5, 1), fire('curtain', 1.6, 0, 0, { delay: 0.8 })),
      at(2, 'dart', 0.2, line(90), fire('aimed', 1.6)),
      at(3.2, 'dart', 0.8, line(90), fire('aimed', 1.6)),
    ],
  },
  {
    id: 'lattice',
    min: 4,
    max: 5,
    tags: ['curtain'],
    len: 10,
    spawns: [
      at(0, 'weaver', 0.3, stop(36, 7, -1), fire('curtain', 2.1, 0, 0, { delay: 0.8 })),
      at(0.2, 'gunner', 0.75, stop(100, 6, 1), fire('aimed', 1.4, 3, 0.45, { delay: 1.5 })),
    ],
  },
  {
    id: 'convoy',
    min: 2,
    max: 5,
    tags: ['escort'],
    len: 11,
    spawns: [
      at(0, 'carrier', 0.5, line(30), fire('ring', 2.6, 10, 0, { delay: 2 })),
      ...run(4, 0, 0, (i) =>
        at(0, 'escort', 0.5, orbit(0, 38, (i * Math.PI) / 2), i % 2 ? fire('aimed', 2.2, 1, 0, { delay: 1 + i * 0.4 }) : undefined),
      ),
    ],
  },
  {
    id: 'flotilla',
    min: 3,
    max: 5,
    tags: ['escort'],
    len: 12,
    spawns: [
      at(0, 'carrier', 0.27, line(26), fire('fan', 2.4, 4, 0.8, { delay: 1.5 })),
      at(0.6, 'carrier', 0.73, line(26), fire('fan', 2.4, 4, 0.8, { delay: 2.7 })),
      ...run(3, 0, 0, (i) => at(0, 'escort', 0.27, orbit(0, 34, (i * Math.PI * 2) / 3))),
      ...run(3, 0, 0, (i) => at(0.6, 'escort', 0.73, orbit(1, 34, (i * Math.PI * 2) / 3), fire('aimed', 2.6, 1, 0, { delay: 1 + i }))),
    ],
  },
  {
    id: 'crossfire',
    min: 3,
    max: 5,
    tags: [],
    len: 8,
    spawns: [
      ...run(4, 0.5, 0, () => at(0, 'dart', -0.05, line(55, 110), fire('aimed', 1.5, 1, 0, { delay: 0.5 }), 40)),
      ...run(4, 0.5, 0, () => at(0.25, 'dart', 1.05, line(55, -110), fire('aimed', 1.5, 1, 0, { delay: 0.5 }), 90)),
    ],
  },
  {
    id: 'starburst',
    min: 3,
    max: 5,
    tags: ['gunship', 'escort'],
    len: 9,
    spawns: [
      at(0, 'gunner', 0.3, stop(70, 5, -1), fire('ring', 1.9, 10, 0, { delay: 1 })),
      at(0.95, 'gunner', 0.7, stop(110, 5, 1), fire('ring', 1.9, 10, 0, { delay: 1 })),
    ],
  },
  {
    id: 'pincer',
    min: 1,
    max: 5,
    tags: ['swarm', 'turrets'],
    len: 8,
    spawns: [
      ...run(3, 0.5, 0.12, () => at(0, 'dart', 0.06, sine(75, 18, 3), fire('fan', 2.6, 3, 0.6, { delay: 1 }))),
      ...run(3, 0.5, -0.12, () => at(0.25, 'dart', 0.94, sine(75, -18, 3))),
      ...run(2, 0.8, 0.3, () => at(2.5, 'kamikaze', 0.35, dive(110))),
    ],
  },
];

/** Enemy toughness and size. */
const HP: Record<EType, number> = { dart: 2, gunner: 9, kamikaze: 1, rock: 6, turret: 5, weaver: 12, carrier: 26, escort: 3 };
export const RADIUS: Record<EType, number> = { dart: 9, gunner: 13, kamikaze: 8, rock: 14, turret: 11, weaver: 14, carrier: 18, escort: 7 };
/**
 * Enemies are drawn this much bigger than their radius and shots hit what's drawn, while bumping into one
 * still takes its smaller core: easy to see and to hit, never unfair to fly past.
 */
export const LOOK_K = 1.3;
const BASE_SPEED: Record<Pattern, number> = { aimed: 128, fan: 112, ring: 96, spiral: 100, curtain: 86 };

/** Bullet speed, time between volleys and bullets per volley, by level (the curve is steep). */
export const speedFor = (d: Difficulty) => byLevel(d, [0.75, 0.9, 1.02, 1.15, 1.28]);
export const rateFor = (d: Difficulty) => byLevel(d, [1.5, 1.15, 0.9, 0.7, 0.56]);
export const countFor = (d: Difficulty) => byLevel(d, [0.6, 0.9, 1.15, 1.45, 1.8]);
const hpFor = (d: Difficulty) => byLevel(d, [1, 1.25, 1.5, 1.85, 2.2]);
export const wavesFor = (d: Difficulty) => byLevel(d, [4, 5, 5, 6, 7]);
/**
 * Time between volleys by kind at Expert and Master (above 1: calmer), so no kind is much deadlier than the
 * others there: escorts and gunships fill the sky on their own, a swarm hardly fires.
 */
const CALM: Record<KindId, number> = { belt: 1, swarm: 0.75, turrets: 1.12, gunship: 1.35, curtain: 1.3, escort: 1.3 };
const calmFor = (kind: KindId, d: Difficulty) => 1 + (CALM[kind] - 1) * byLevel(d, [0, 0, 0, 0.6, 1]);
const gapFor = (d: Difficulty) => byLevel(d, [2, 1.6, 1.3, 1.1, 0.9]);
/** Curtains: the width of their gap and the bullet spacing elsewhere. */
export const curtainGapFor = (d: Difficulty) => byLevel(d, [96, 80, 66, 56, 48]);
export const curtainStepFor = (d: Difficulty) => byLevel(d, [28, 24, 21, 19, 17]);
/** Points on offer at a level (kills; the boss takes `BOSS_SHARE` of it), the same in every kind. */
export const pointsFor = (d: Difficulty) => byLevel(d, [2000, 2500, 3000, 3500, 4000]);
const BOSS_SHARE = 0.3;
/** Bullet caps that keep volleys readable: at most this many bullets in a ring, a fan, an aimed burst. */
export const RING_MAX = 22;
const FAN_MAX = 11;
const AIMED_MAX = 5;
const SPIRAL_MAX = 4;
/** Narrowest angle between two bullets of a fan or aimed burst. */
export const FAN_STEP = 0.16;

/** A gun scaled to the level. */
export function scaleFire(f: FireSpec, d: Difficulty, calm = 1): Fire {
  const n = Math.max(1, Math.round((f.n ?? 1) * countFor(d)));
  const max = { aimed: AIMED_MAX, fan: FAN_MAX, ring: RING_MAX, spiral: SPIRAL_MAX, curtain: 1 }[f.p];
  const count = f.p === 'ring' ? Math.max(6, Math.min(max, n)) : Math.min(max, n);
  const spread = f.p === 'aimed' || f.p === 'fan' ? Math.max(f.spread ?? 0, (count - 1) * FAN_STEP) : 0;
  return {
    p: f.p,
    // Spirals speed up less: their arms must keep gaps a ship can slip through.
    every: f.every * (f.p === 'spiral' ? Math.sqrt(rateFor(d)) : rateFor(d)) * calm,
    n: count,
    spread,
    speed: (f.speed ?? BASE_SPEED[f.p]) * speedFor(d),
    delay: f.delay ?? 0.6,
    turn: f.turn ?? 0,
    gx: f.gx ?? 0,
  };
}

/** An authored wave made concrete (points come later, once the whole level is known). */
function expand(sc: Script, d: Difficulty, kind: KindId): Wave {
  const hp = hpFor(d);
  const calm = calmFor(kind, d);
  return {
    id: sc.id,
    len: sc.len,
    spawns: sc.spawns.map((e) => ({
      t: e.t,
      type: e.e,
      x: e.x * W,
      y: e.y ?? -RADIUS[e.e] - 6,
      path: e.path,
      // From Expert up, every dart shoots back.
      fire: e.fire
        ? scaleFire(e.fire, d, calm)
        : e.e === 'dart' && d >= 4
          ? scaleFire(fire('aimed', 2.6, 1, 0, { delay: 0.8 }), d, calm)
          : null,
      hp: Math.max(1, Math.round(HP[e.e] * hp)),
      pts: 0,
    })),
  };
}

/** The generated wave: a seeded formation of the kind's signature enemy. */
function generate(kind: KindId, d: Difficulty, rng: Rng): Script {
  const xs = (n: number) => rng.shuffle([0.15, 0.27, 0.39, 0.5, 0.61, 0.73, 0.85]).slice(0, n);
  const pat = (): FireSpec =>
    rng.pick<FireSpec>([
      fire('aimed', 1.6, 2, 0.3),
      fire('fan', 2.1, 5, 1),
      fire('ring', 2.2, 10),
      ...(d >= 3 ? [fire('spiral', 0.2, 2, 0, { turn: 0.3 })] : []),
    ]);
  const spawns: Entry[] = [];
  if (kind === 'belt') {
    xs(rng.int(5, 7)).forEach((x, i) => spawns.push(at(i * 0.6, 'rock', x, line(rng.int(55, 75), rng.int(-14, 14)))));
    spawns.push(at(1.5, 'dart', rng.pick([0.3, 0.7]), sine(85, 60, 1.8), fire('aimed', 1.8)));
  } else if (kind === 'swarm') {
    xs(rng.int(6, 7)).forEach((x, i) => spawns.push(at(i * 0.5, 'kamikaze', x, dive(rng.int(50, 120)))));
  } else if (kind === 'turrets') {
    xs(rng.int(3, 4)).forEach((x, i) =>
      spawns.push(at(i * 0.9, 'turret', x, ground, rng.chance(0.5) ? fire('aimed', 1.8) : fire('fan', 2.4, 3, 0.6))),
    );
  } else if (kind === 'curtain') {
    spawns.push(at(0, 'weaver', rng.pick([0.3, 0.5, 0.7]), stop(40, 6, rng.chance(0.5) ? 1 : -1), fire('curtain', 1.8)));
    spawns.push(at(2, 'dart', rng.pick([0.2, 0.8]), line(85), fire('aimed', 1.7)));
  } else if (kind === 'escort') {
    const x = rng.pick([0.35, 0.5, 0.65]);
    spawns.push(at(0, 'carrier', x, line(30), pat()));
    const n = rng.int(3, 4);
    for (let i = 0; i < n; i++)
      spawns.push(at(0, 'escort', x, orbit(0, 36, (i * Math.PI * 2) / n), i % 2 ? fire('aimed', 2.4) : undefined));
  } else {
    xs(2).forEach((x, i) => spawns.push(at(i * 0.8, 'gunner', x, stop(rng.int(60, 120), 4.5, x < 0.5 ? -1 : 1), pat())));
  }
  return { id: `gen-${kind}`, min: 1, max: 5, tags: [kind], len: 9, spawns };
}

/** The boss at the end of the raid. */
export interface BossSpec {
  id: 'warden' | 'hive' | 'fortress' | 'dreadnought';
  hp: number;
  pts: number;
  /** Half size. */
  w: number;
  h: number;
  /** Guns by phase (a new phase at two thirds and one third of its hits). */
  phases: Fire[][];
  /** Seconds between the kamikazes it launches (0: none). */
  minions: number;
}

const BOSS_OF: Record<KindId, BossSpec['id']> = {
  belt: 'warden',
  curtain: 'warden',
  swarm: 'hive',
  escort: 'hive',
  turrets: 'fortress',
  gunship: 'dreadnought',
};
export const bossHpFor = (d: Difficulty) => byLevel(d, [240, 330, 420, 520, 620]);

function bossGuns(id: BossSpec['id']): FireSpec[][] {
  switch (id) {
    case 'warden':
      return [
        [fire('aimed', 1.6, 3, 0.35), fire('fan', 2.3, 5, 1.1, { delay: 1.2 })],
        [fire('ring', 1.6, 12), fire('aimed', 1.1, 1, 0, { delay: 0.5 })],
        [fire('spiral', 0.17, 2, 0, { turn: 0.33 }), fire('aimed', 1.9, 3, 0.4)],
      ];
    case 'hive':
      return [[fire('fan', 2, 6, 1.2)], [fire('ring', 1.8, 14)], [fire('spiral', 0.21, 3, 0, { turn: 0.26 })]];
    case 'fortress':
      return [
        [fire('aimed', 1.3, 2, 0.3, { gx: -42 }), fire('aimed', 1.3, 2, 0.3, { gx: 42, delay: 1.25 })],
        [fire('fan', 1.9, 7, 1.3), fire('aimed', 1.1, 1, 0, { gx: -42 }), fire('aimed', 1.1, 1, 0, { gx: 42 })],
        [fire('ring', 1.7, 14), fire('curtain', 2.6, 0, 0, { delay: 1.3 })],
      ];
    case 'dreadnought':
      return [
        [fire('fan', 2.1, 5, 1, { gx: -48 }), fire('fan', 2.1, 5, 1, { gx: 48, delay: 1.05 }), fire('aimed', 1.6, 3, 0.4)],
        [fire('curtain', 2.2, 0, 0, { delay: 0.5 }), fire('ring', 2.2, 12, 0, { delay: 1.6 })],
        [fire('spiral', 0.17, 3, 0, { turn: 0.29 }), fire('aimed', 1.4, 1, 0)],
      ];
    default:
      return [];
  }
}

export function makeBoss(kind: KindId, d: Difficulty): BossSpec {
  const id = BOSS_OF[kind];
  const big = id === 'dreadnought' ? 1.2 : 1;
  return {
    id,
    hp: Math.round(bossHpFor(d) * big),
    pts: Math.round(pointsFor(d) * BOSS_SHARE),
    w: id === 'dreadnought' ? 62 : id === 'fortress' ? 56 : 44,
    h: id === 'dreadnought' ? 24 : 20,
    // From Expert up, a chin gun joins every phase: aimed bursts (and a fan at Master).
    phases: bossGuns(id).map((guns) =>
      [
        ...guns,
        ...(d >= 4 ? [fire('aimed', 1.7, 3, 0.5, { delay: 0.9 })] : []),
        ...(d >= 5 ? [fire('fan', 2.6, 5, 1.4, { delay: 1.7 })] : []),
      ].map((f) => scaleFire(f, d, calmFor(kind, d))),
    ),
    minions: id === 'hive' ? byLevel(d, [3, 2.6, 2.2, 1.9, 1.6]) : 0,
  };
}

/** The scripts a level of this kind may draw from. */
export const scriptsFor = (kind: KindId, d: Difficulty) => ({
  own: PACK.filter((sc) => sc.tags.includes(kind) && d >= sc.min && d <= sc.max),
  any: PACK.filter((sc) => !sc.tags.length && d >= sc.min && d <= sc.max),
});

export interface Plan {
  kind: KindId;
  waves: Wave[];
  /** Seconds between waves. */
  gap: number;
  boss: BossSpec;
}

/**
 * Deal a raid: the kind, its waves (mostly the kind's own scripts, some general ones, and a generated
 * one; or just script `only`), the boss, and every enemy's points (the level's kill points shared by
 * toughness, so every kind offers the same total).
 */
export function buildLevel(d: Difficulty, rng: Rng, kindId?: KindId, only?: string): Plan {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  let scripts: Script[];
  if (only) scripts = PACK.filter((sc) => sc.id === only);
  else {
    const { own, any } = scriptsFor(kind, d);
    const n = wavesFor(d) - (kind === 'gunship' ? 1 : 0) - 1;
    const nOwn = Math.min(n, Math.ceil(n * 0.6));
    const ownPick = rng.shuffle(own.slice());
    const anyPick = rng.shuffle(any.slice());
    scripts = [];
    for (let i = 0; i < nOwn; i++) scripts.push(ownPick[i % ownPick.length]);
    for (let i = nOwn; i < n; i++) scripts.push(anyPick[(i - nOwn) % anyPick.length]);
    rng.shuffle(scripts);
    scripts.splice(rng.int(1, scripts.length), 0, generate(kind, d, rng));
  }
  const waves = scripts.map((sc) => expand(sc, d, kind));
  const boss = makeBoss(kind, d);
  const hp = waves.reduce((t, w) => t + w.spawns.reduce((u, sp) => u + sp.hp, 0), 0);
  const pool = pointsFor(d) - boss.pts;
  let given = 0;
  const all = waves.flatMap((w) => w.spawns);
  all.forEach((sp, i) => {
    sp.pts = i === all.length - 1 ? pool - given : Math.round((pool * sp.hp) / hp);
    given += sp.pts;
  });
  return { kind, waves, gap: gapFor(d), boss };
}

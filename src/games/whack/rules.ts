import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { PACK, parseField } from './pack';

/** Points for a hit, plus up to QUICK more for a fast one and STREAK more per hit in a row. */
export const HIT_POINTS = 10;
export const GOLD_POINTS = 40;
/** Points for finishing off a helmeted critter, or catching a hopper or a thief. */
export const TOUGH_POINTS = 25;
/** Bonus for whacking both twins, or a whole count-off in order. */
export const PAIR_BONUS = 15;
export const ORDER_BONUS = 30;
const QUICK = 10;
const STREAK = 2;
const STREAK_MAX = 5;
export const TIME_POINTS = 5;
export const LIFE_BONUS = 30;
/** First pop-up, after a short breath. */
const FIRST_S = 0.8;
/** Seconds between two critters of a burst (waves). */
const WAVE_GAP = 0.24;
/** Gap kept between two pop-ups in the same hole. */
const REST_S = 0.2;
/** Seconds a critter stays up at least once its helmet is knocked off. */
const BARE_S = 0.55;
/** Seconds a twin stays up once its twin is whacked. */
export const TWIN_S = 0.5;
/** Holes a hopper visits (it jumps to the next one when you're too slow). */
const HOPS = 3;
/** Critters in a count-off. */
const COUNT = 3;
/** Share of the dealt layouts drawn from the hand-made pack (when one fits the level). */
const PACK_ODDS = 0.4;

/** Hits in a row that fire a combo event, and what each one unlocks. */
export const STREAK_TIERS = [5, 10, 16, 24, 34] as const;
export type Power = 'slow' | 'frenzy' | 'golden';
const TIER_POWERS: readonly Power[] = ['slow', 'frenzy', 'golden', 'frenzy', 'golden'];
/** Seconds each power lasts (slow-mo in real seconds, the others in game time). */
export const POWER_S: Record<Power, number> = { slow: 4, frenzy: 3, golden: 4 };
/** How fast the game runs during slow-mo. */
export const SLOW_RATE = 0.55;
/** Seconds between two bonus critters during a frenzy. */
const FRENZY_GAP = 0.4;

/** Holes per side of a generated grid. */
export const sizeFor = (d: Difficulty) => byLevel(d, [3, 3, 4, 4, 4]);
/** Seconds the level lasts. */
export const durationFor = (d: Difficulty) => byLevel(d, [30, 32, 34, 36, 38]);
/** Hearts at the start. */
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 2, 2]);
/** Seconds the mallet is stuck after hitting an empty hole (so mashing every hole doesn't pay). */
export const whiffFor = (d: Difficulty) => byLevel(d, [0.35, 0.35, 0.4, 0.45, 0.5]);
/** Seconds a critter stays up (±15%). */
export const upFor = (d: Difficulty) => byLevel(d, [1.35, 1.1, 0.92, 0.8, 0.67]);
/** Seconds between pop-ups. */
const gapFor = (d: Difficulty) =>
  byLevel(d, [
    [0.75, 1.15],
    [0.56, 0.9],
    [0.44, 0.74],
    [0.36, 0.62],
    [0.31, 0.54],
  ] as const);
/** Critters up at once, at most. */
const maxUpFor = (d: Difficulty) => byLevel(d, [2, 2, 3, 4, 5]);
/** Share of pop-ups that are decoys (don't hit them). */
export const decoyFor = (d: Difficulty) => byLevel(d, [0, 0.12, 0.2, 0.26, 0.3]);
const GOLD = 0.08;
/** Share of the hittable critters you must hit. */
const shareFor = (d: Difficulty) => byLevel(d, [0.6, 0.64, 0.68, 0.74, 0.8]);

/**
 * What pops out: a plain critter, a golden one, a spiky decoy, a helmeted one (two hits), a hopper,
 * or a thief (letting it get away costs a heart).
 */
type Critter = 'normal' | 'gold' | 'decoy' | 'helmet' | 'hopper' | 'thief';

/** The kinds of round a level can deal. */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'goldrush' },
  { id: 'spiky', min: 2 },
  { id: 'helmets', min: 2 },
  { id: 'hoppers', min: 2 },
  { id: 'twins', min: 2 },
  { id: 'waves', min: 3 },
  { id: 'turncoats', min: 3 },
  { id: 'thieves', min: 3 },
  { id: 'countoff', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['swift', 'spikes', 'thief', 'turn', 'heavy'] as const;
export type TwistId = (typeof TWISTS)[number];
/** Twists that would just repeat what the kind already does. */
const CLASH: Partial<Record<KindId, TwistId>> = { spiky: 'spikes', thieves: 'thief', turncoats: 'turn' };
/** Twists a kind can take at level `d` (none below Expert). */
export const twistsFor = (kind: KindId, d: Difficulty): TwistId[] => (d < 4 ? [] : TWISTS.filter((t) => CLASH[kind] !== t));

/** The critter mix and pacing of a kind of round at a level. */
interface Mix {
  decoy: number;
  gold: number;
  helmet: number;
  hopper: number;
  thief: number;
  /** Share of plain critters that turn spiky halfway up. */
  turn: number;
  /** Share of pop-ups that come as a pair of twins. */
  twins: number;
  /** Share of pop-ups that come as a numbered count-off. */
  count: number;
  /** Share of the hittable critters to hit. */
  share: number;
  /** Pop-ups come in bursts, all at once, with lulls between. */
  waves: boolean;
  /** Points are scaled by this, so every kind of round can reach the same star goals. */
  pay: number;
  /** Gold critters stay up this much of the usual time. */
  goldUp: number;
  /** Gaps between pop-ups scale by this, up times by `up`, and this many more can be up at once. */
  pace: number;
  up: number;
  crowd: number;
  /** The mallet jams this much longer after a whiff. */
  jam: number;
}

/** Kinds that break streaks (bursts, twins, helmets) pay a bit more per hit, generous ones a bit less. */
const PAY: Record<KindId, number> = {
  classic: 1,
  goldrush: 0.95,
  spiky: 1.09,
  helmets: 1.12,
  hoppers: 1.05,
  twins: 1.12,
  waves: 1.14,
  turncoats: 1.01,
  thieves: 0.96,
  countoff: 0.88,
};

function mixFor(kind: KindId, twist: TwistId | null, d: Difficulty): Mix {
  const base: Mix = {
    decoy: decoyFor(d),
    gold: GOLD,
    helmet: d >= 3 ? 0.08 : 0,
    hopper: d >= 3 ? 0.05 : 0,
    thief: d >= 5 ? 0.04 : 0,
    turn: 0,
    twins: 0,
    count: 0,
    share: shareFor(d),
    waves: false,
    // Medium deals fewer other tough critters, so hoppers cost more there.
    pay: PAY[kind] * (kind === 'hoppers' && d === 2 ? 1.1 : 1),
    goldUp: 0.6,
    pace: 1,
    up: 1,
    crowd: 0,
    jam: 1,
  };
  const m: Mix = (() => {
    switch (kind) {
      case 'goldrush':
        return { ...base, gold: 0.25, goldUp: 0.7, share: base.share - 0.04 };
      case 'spiky':
        // More decoys on top of the usual critters: busier holes, about the same number to hit.
        return { ...base, decoy: Math.min(0.46, base.decoy * 1.8 + 0.08), pace: 0.8, crowd: 1, share: base.share - 0.04 };
      case 'helmets':
        return { ...base, helmet: 0.4, share: base.share - 0.1 };
      case 'hoppers':
        return { ...base, hopper: 0.32, share: base.share - 0.09 };
      case 'twins':
        return { ...base, twins: 0.45, pace: 1.25, share: base.share - 0.09 };
      case 'waves':
        return { ...base, waves: true, up: 1.25, share: base.share };
      case 'turncoats':
        return { ...base, turn: 0.45, decoy: base.decoy * 0.6, share: base.share - 0.1 };
      case 'thieves':
        return { ...base, thief: 0.22, share: base.share - 0.04 };
      case 'countoff':
        return { ...base, count: 0.5, pace: 1.1, share: base.share - 0.03 };
      default:
        return base;
    }
  })();
  switch (twist) {
    case 'swift':
      return { ...m, up: m.up * 0.88, pace: m.pace * 0.92 };
    case 'spikes':
      return { ...m, decoy: Math.min(0.46, m.decoy + 0.1) };
    case 'thief':
      return { ...m, thief: m.thief + 0.1, share: m.share - 0.02 };
    case 'turn':
      return { ...m, turn: m.turn + 0.2, share: m.share - 0.03 };
    case 'heavy':
      return { ...m, jam: 1.8 };
    default:
      return m;
  }
}

export interface Pop {
  /** Time it comes up, and how long it stays. */
  t: number;
  dur: number;
  hole: number;
  kind: Critter;
  /** When it was whacked (-1 = not yet). */
  hit: number;
  /** Helmet hits left before it can be whacked. */
  armor: number;
  /** Hopper: which run of hops it belongs to (-1: none), and whether this is its last hop. */
  chain: number;
  last: boolean;
  /** Gone for good (a hopper caught on another hop). */
  gone: boolean;
  /** A frenzy bonus: letting it go doesn't break the streak. */
  bonus: boolean;
  /** Turncoat: seconds after `t` it turns spiky (-1: never). */
  turn: number;
  /** Twins and count-offs: the group it pops with (-1: none), and its number in a count-off (0: twins). */
  group: number;
  num: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  twist: TwistId | null;
  /** The hand-made field's id, or `'grid'` / `'carved'` for generated ones. */
  layout: string;
  cols: number;
  rows: number;
  /** Cells that are holes, row by row, and how often critters pick each (0: no hole). */
  holes: number[];
  weight: number[];
  pops: Pop[];
  time: number;
  duration: number;
  /** Hits needed to win. */
  target: number;
  hits: number;
  lives: number;
  maxLives: number;
  score: number;
  /** Score factor of the kind of round. */
  pay: number;
  /** Hits in a row (a miss, a whiff or a decoy resets it). */
  streak: number;
  /** Streak milestones reached (index into `STREAK_TIERS`). */
  tier: number;
  /** Seconds left of the mallet being stuck after a whiff, and how long a whiff jams it. */
  whiff: number;
  jam: number;
  /** Seconds left of each power (0: off). */
  slow: number;
  frenzy: number;
  golden: number;
  /** Seconds to the next frenzy critter. */
  spawnIn: number;
  done: boolean;
  rng: Rng;
}

/** Is `p` up and hittable at time `t`? */
export const isUp = (p: Pop, t: number) => p.hit < 0 && !p.gone && t >= p.t && t < p.t + p.dur;
/** Is `p` spiky at time `t` (a decoy, or a turncoat past its turn)? */
export const isSpiky = (p: Pop, t: number) => p.kind === 'decoy' || (p.turn >= 0 && t >= p.t + p.turn);

/** Holes free from `at` to `until` (with a rest before and after anything else in them). */
function freeHoles(pops: Pop[], holes: number[], at: number, until: number): number[] {
  return holes.filter(
    (h) => !pops.some((p) => p.hole === h && !p.gone && p.t < until + REST_S && (p.hit >= 0 ? p.hit + 0.3 : p.t + p.dur) + REST_S > at),
  );
}

const pop = (t: number, dur: number, hole: number, kind: Critter, extra: Partial<Pop> = {}): Pop => ({
  t,
  dur,
  hole,
  kind,
  hit: -1,
  armor: kind === 'helmet' ? 1 : 0,
  chain: -1,
  last: true,
  gone: false,
  bonus: false,
  turn: -1,
  group: -1,
  num: 0,
  ...extra,
});

/** Hand-made fields that can be dealt at level `d`. */
export const packAt = (d: Difficulty) => PACK.filter((f) => d >= f.min && d <= f.max);

/**
 * A generated field: the plain square grid, or from Hard a mirrored field carved out of a wider grid
 * with a couple of busy holes (what the hand-made fields showed plays best: symmetric, gappy, with hot spots).
 */
function generateField(d: Difficulty, rng: Rng): { layout: string; cols: number; rows: number; weight: number[] } {
  const n = sizeFor(d);
  if (d < 3 || !rng.chance(0.35)) return { layout: 'grid', cols: n, rows: n, weight: Array<number>(n * n).fill(1) };
  const cols = d >= 5 ? 5 : 4;
  const rows = 4;
  const weight = Array<number>(cols * rows).fill(1);
  const mirror = (c: number, r: number, v: number) => {
    weight[r * cols + c] = v;
    weight[r * cols + (cols - 1 - c)] = v;
  };
  const half = Math.ceil(cols / 2);
  for (let k = rng.int(2, 3); k > 0; k--) mirror(rng.int(0, half - 1), rng.int(0, rows - 1), 0);
  for (let k = 0; k < 2; k++) {
    const c = rng.int(0, half - 1);
    const r = rng.int(0, rows - 1);
    if (weight[r * cols + c]) mirror(c, r, 2);
  }
  return { layout: 'carved', cols, rows, weight };
}

export interface Deal {
  kind?: KindId;
  /** A twist to force (`null`: none); dealt with the rng when left out. */
  twist?: TwistId | null;
  /** A hand-made field's id, or `'grid'` for a generated one; dealt with the rng when left out. */
  layout?: string;
}

/** Deal the whole run of pop-ups from the seed (they don't depend on how you play, bar frenzies). */
export function createLevel(d: Difficulty, rng: Rng, deal: KindId | Deal = {}): State {
  const opts = typeof deal === 'string' ? { kind: deal } : deal;
  const kind = opts.kind ?? dealKind(rng, d, KINDS).id;
  const twists = twistsFor(kind, d);
  const twist = opts.twist !== undefined ? opts.twist : twists.length ? rng.pick(twists) : null;
  const fits = packAt(d);
  const packed =
    opts.layout === undefined
      ? fits.length && rng.chance(PACK_ODDS)
        ? rng.pick(fits)
        : null
      : (PACK.find((f) => f.id === opts.layout) ?? null);
  const field = packed ? { layout: packed.id, ...parseField(packed.rows) } : generateField(d, rng);
  const { cols, rows, weight } = field;
  const holes = weight.flatMap((w, i) => (w ? [i] : []));
  const mix = mixFor(kind, twist, d);
  const duration = durationFor(d);
  const [gMin, gMax] = gapFor(d);
  const up = upFor(d) * mix.up;
  const maxUp = Math.min(holes.length - 1, maxUpFor(d) + mix.crowd);
  const pops: Pop[] = [];
  let chains = 0;
  let groups = 0;
  /** A free hole, busy ones twice as likely. */
  const pickHole = (free: number[]) => {
    const total = free.reduce((t, h) => t + weight[h], 0);
    let r = rng.next() * total;
    for (const h of free) if ((r -= weight[h]) < 0) return h;
    return free[free.length - 1];
  };
  // Critters come from a shuffled deck of 25, so each kind's mix shows up as dealt, seed after seed.
  let deck: Critter[] = [];
  const roll = (): Critter => {
    if (!deck.length) {
      const share = (k: Critter, p: number) => Array<Critter>(Math.round(p * 25)).fill(k);
      deck = [
        ...share('decoy', mix.decoy),
        ...share('gold', mix.gold),
        ...share('helmet', mix.helmet),
        ...share('hopper', mix.hopper),
        ...share('thief', mix.thief),
      ];
      deck = rng.shuffle([...deck, ...Array<Critter>(Math.max(0, 25 - deck.length)).fill('normal')]);
    }
    return deck.pop()!;
  };
  const durOf = (what: Critter) =>
    up *
    (0.85 + rng.next() * 0.3) *
    (what === 'gold' ? mix.goldUp : what === 'helmet' ? 1.25 : what === 'hopper' ? 0.7 : what === 'thief' ? 1.15 : 1);
  /** Place one critter (or a hopper's run of hops) at `t` if there's room; returns how many holes it took. */
  const place = (t: number, what: Critter): number => {
    const dur = durOf(what);
    const free = freeHoles(pops, holes, t, t + dur);
    if (!free.length) return 0;
    if (what === 'hopper') {
      const chain = chains++;
      let at = t;
      let hole = pickHole(free);
      for (let i = 0; i < HOPS && at < duration - 0.3; i++) {
        pops.push(pop(at, dur, hole, 'hopper', { chain, last: false }));
        at += dur + 0.06;
        const next = freeHoles(pops, holes, at, at + dur).filter((h) => h !== hole);
        if (!next.length) break;
        hole = pickHole(next);
      }
      pops[pops.length - 1].last = true;
      return 1;
    }
    if (what === 'normal' && mix.count > 0 && free.length >= COUNT + 1 && rng.chance(mix.count)) {
      // A count-off: three numbered critters together, to hit in order; they stay up long enough.
      const group = groups++;
      const cdur = up * 1.7;
      for (let i = 0; i < COUNT; i++) {
        const at = t + i * 0.1;
        const room = freeHoles(pops, holes, at, at + cdur);
        if (!room.length) break;
        pops.push(pop(at, cdur, pickHole(room), 'normal', { group, num: i + 1 }));
      }
      return COUNT;
    }
    if (what === 'normal' && mix.twins > 0 && free.length >= 2 && rng.chance(mix.twins)) {
      const group = groups++;
      const a = pickHole(free);
      const b = pickHole(free.filter((h) => h !== a));
      pops.push(pop(t, dur * 1.1, a, 'normal', { group }), pop(t, dur * 1.1, b, 'normal', { group }));
      return 2;
    }
    // A turncoat stays up a little longer, but turns spiky after about two thirds of it.
    const turncoat = what === 'normal' && mix.turn > 0 && rng.chance(mix.turn);
    const tdur = turncoat ? dur * 1.15 : dur;
    pops.push(pop(t, tdur, pickHole(free), what, { turn: turncoat ? tdur * (0.6 + rng.next() * 0.1) : -1 }));
    return 1;
  };
  const upAt = (at: number) => pops.filter((p) => p.t <= at && p.t + p.dur > at).length;
  let t = FIRST_S;
  while (t < duration - 0.6) {
    if (mix.waves) {
      // A burst: a hole-full of critters springing up one after the other, then a lull.
      const k = Math.min(holes.length - 2, maxUp + 2);
      let placed = 0;
      for (let i = 0; i < k && t + i * WAVE_GAP < duration - 0.6; i++) placed += Math.min(1, place(t + i * WAVE_GAP, roll()));
      t += ((gMin + gMax) / 2) * Math.max(2, placed) + rng.next() * gMin;
      continue;
    }
    if (upAt(t) >= maxUp) {
      t += 0.1;
      continue;
    }
    const took = place(t, roll());
    if (!took) {
      t += 0.1;
      continue;
    }
    t += (gMin + rng.next() * (gMax - gMin)) * mix.pace * (took > 1 ? 1 + 0.6 * (took - 1) : 1);
  }
  const hittable = pops.filter((p) => p.kind !== 'decoy' && p.last).length;
  const lives = livesFor(d);
  return {
    d,
    kind,
    twist,
    layout: field.layout,
    cols,
    rows,
    holes,
    weight,
    pops,
    time: 0,
    duration,
    target: Math.round(hittable * mix.share),
    hits: 0,
    lives,
    maxLives: lives,
    score: 0,
    pay: mix.pay,
    streak: 0,
    tier: 0,
    whiff: 0,
    jam: whiffFor(d) * mix.jam,
    slow: 0,
    frenzy: 0,
    golden: 0,
    spawnIn: 0,
    done: false,
    rng,
  };
}

/** Turn a power on. A frenzy tames every decoy and turncoat now up or about to pop, and brings bonus critters. */
function grant(s: State, p: Power) {
  if (p === 'slow') s.slow = POWER_S.slow;
  else if (p === 'golden') s.golden = POWER_S.golden;
  else {
    s.frenzy = POWER_S.frenzy;
    s.spawnIn = 0;
    for (const q of s.pops) {
      if (q.hit >= 0 || q.t + q.dur <= s.time || q.t >= s.time + POWER_S.frenzy) continue;
      if (q.kind === 'decoy') Object.assign(q, { kind: 'normal', bonus: true });
      else if (q.turn >= 0) q.turn = -1;
    }
  }
}

type WhackResult = '' | 'hit' | 'gold' | 'clank' | 'wrong' | 'decoy' | 'whiff' | 'win' | 'lose';

export interface BopResult {
  out: WhackResult;
  pop: Pop | null;
  points: number;
  /** A streak milestone reached by this hit (1-based), with the power it unlocked; 0 for none. */
  tier: number;
  power: Power | null;
  /** Twins both whacked, or a count-off finished in order. */
  set: boolean;
}

/** Lower-numbered critters of `p`'s count-off still waiting to be hit. */
export const waitingFor = (s: State, p: Pop) =>
  p.num > 1 ? s.pops.filter((q) => q.group === p.group && q.num < p.num && q.hit < 0 && !q.gone && q.t + q.dur > s.time) : [];

/** Swing at `hole`. Returns what happened (and the critter it hit, if any). */
export function bop(s: State, hole: number): BopResult {
  const res: BopResult = { out: '', pop: null, points: 0, tier: 0, power: null, set: false };
  if (s.done || s.whiff > 0 || !s.weight[hole]) return res;
  const p = s.pops.find((q) => q.hole === hole && isUp(q, s.time)) ?? null;
  res.pop = p;
  if (!p) {
    s.streak = s.tier = 0;
    s.whiff = s.jam;
    res.out = 'whiff';
    return res;
  }
  if (isSpiky(p, s.time)) {
    p.hit = s.time;
    s.streak = s.tier = 0;
    s.lives--;
    if (s.lives > 0) res.out = 'decoy';
    else {
      s.done = true;
      res.out = 'lose';
    }
    return res;
  }
  if (waitingFor(s, p).length) {
    // Out of turn in a count-off: the critter shrugs it off and the mallet jams.
    s.streak = s.tier = 0;
    s.whiff = s.jam;
    res.out = 'wrong';
    return res;
  }
  if (p.armor > 0) {
    // Knock the helmet off: it stays up a little longer for the second hit.
    p.armor--;
    p.dur = Math.max(p.dur, s.time - p.t + BARE_S);
    res.out = 'clank';
    return res;
  }
  p.hit = s.time;
  if (p.chain >= 0) for (const q of s.pops) if (q.chain === p.chain && q !== p) q.gone = true;
  let bonus = 0;
  if (p.group >= 0) {
    const mates = s.pops.filter((q) => q.group === p.group && q !== p);
    if (p.num === 0) {
      // Twins: whack one and the other ducks soon after.
      if (mates.every((q) => q.hit >= 0)) bonus = PAIR_BONUS;
      else for (const q of mates) if (q.hit < 0) q.dur = Math.min(q.dur, Math.max(0, s.time - q.t) + TWIN_S);
    } else if (p.num === COUNT && mates.every((q) => q.hit >= 0)) bonus = ORDER_BONUS;
  }
  res.set = bonus > 0;
  // Frenzy bonus critters pay, but don't push the streak on to the next milestone.
  if (!p.bonus) s.streak++;
  if (s.tier < STREAK_TIERS.length && s.streak >= STREAK_TIERS[s.tier]) {
    res.power = TIER_POWERS[s.tier];
    res.tier = ++s.tier;
    grant(s, res.power);
  }
  const tough = p.kind === 'helmet' || p.kind === 'hopper' || p.kind === 'thief';
  const base = p.kind === 'gold' || s.golden > 0 ? GOLD_POINTS : tough ? TOUGH_POINTS : HIT_POINTS;
  const quick = Math.round(QUICK * Math.max(0, 1 - (s.time - p.t) / p.dur));
  res.points = Math.round((base + bonus + quick + Math.min(s.streak - 1, STREAK_MAX) * STREAK) * s.pay);
  s.score += res.points;
  // Frenzy bonus critters only pay points: the goal counts the dealt ones.
  if (!p.bonus) s.hits++;
  if (s.hits < s.target) {
    res.out = p.kind === 'gold' || s.golden > 0 ? 'gold' : 'hit';
    return res;
  }
  s.done = true;
  s.score += Math.ceil(Math.max(0, s.duration - s.time)) * TIME_POINTS + s.lives * LIFE_BONUS;
  res.out = 'win';
  return res;
}

export interface StepEvents {
  /** A hittable critter went back down unhit. */
  missed: boolean;
  /** A hopper jumped to its next hole. */
  hopped: boolean;
  /** Thieves that got away (each costs a heart). */
  stolen: Pop[];
  /** Frenzy critters that just popped up. */
  spawned: Pop[];
  /** Time's up short of the target. */
  over: boolean;
  /** The last heart went with a thief. */
  lost: boolean;
}

/** Advance by `dt` seconds (of real time: slow-mo runs the game slower). */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = { missed: false, hopped: false, stolen: [], spawned: [], over: false, lost: false };
  if (s.done) return ev;
  const gdt = s.slow > 0 ? dt * SLOW_RATE : dt;
  s.slow = Math.max(0, s.slow - dt);
  s.whiff = Math.max(0, s.whiff - dt);
  const before = s.time;
  s.time += gdt;
  s.golden = Math.max(0, s.golden - gdt);
  for (const p of s.pops) {
    const end = p.t + p.dur;
    if (p.hit >= 0 || p.gone || p.kind === 'decoy' || end <= before || end > s.time) continue;
    // A turncoat that turned went down a decoy: nothing lost.
    if (p.turn >= 0 && p.turn < p.dur) continue;
    if (!p.last) ev.hopped = true;
    else if (p.bonus) continue;
    else {
      ev.missed = true;
      s.streak = s.tier = 0;
      if (p.kind === 'thief') {
        ev.stolen.push(p);
        if (--s.lives <= 0) {
          s.done = ev.lost = true;
          return ev;
        }
      }
    }
  }
  if (s.frenzy > 0) {
    // Bonus critters spring up in empty holes, quick and harmless.
    s.spawnIn -= gdt;
    while (s.spawnIn <= 0) {
      s.spawnIn += FRENZY_GAP;
      const dur = upFor(s.d) * 0.9;
      const free = freeHoles(s.pops, s.holes, s.time, s.time + dur);
      if (!free.length) break;
      const q = pop(s.time, dur, s.rng.pick(free), 'normal', { bonus: true });
      s.pops.push(q);
      ev.spawned.push(q);
    }
    s.frenzy = Math.max(0, s.frenzy - gdt);
  }
  if (s.time >= s.duration) {
    s.done = true;
    ev.over = true;
  }
  return ev;
}

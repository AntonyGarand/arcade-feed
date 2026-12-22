import { arc, bombEnds, FRUIT_K, GIANT_HP, H, harmful, type Piece, required, sizeOf, type State, W } from './deal';

export {
  createLevel,
  fruitsFor,
  GIANT_HP,
  H,
  harmful,
  KINDS,
  type KindId,
  livesFor,
  patternsAt,
  type Piece,
  required,
  type State,
  toughFor,
  TWISTS,
  type TwistId,
  twistsFor,
  W,
} from './deal';

const FRUIT_POINTS = 10;
const TOUGH_POINTS = 30;
/** A giant melon pays for its many cuts. */
const GIANT_POINTS = 50;
/** A seed from a splitter: a little something, mostly for the streak. */
const SEED_POINTS = 2;
/** Extra points for each fruit after the first in one stroke. */
export const COMBO_POINTS = 10;
/** The combo bonus stops growing after this many extra fruit in one stroke. */
const MAX_CHAIN_BONUS = 4;
export const LIFE_BONUS = 50;
/** A golden fruit: small, flung high and fast, worth a lot. */
export const GOLD_POINTS = 25;
/** Slicing a bomb while the shield is up defuses it for these points. */
const DEFUSE_POINTS = 20;
/** Seconds of slow motion (from a frost fruit or a streak), and how slow the world runs. */
export const SLOW_S = 4;
export const SLOW = 0.45;
/** Seconds of double points from a long streak. */
export const DOUBLE_S = 6;
/** Streak lengths (slices in a row without a miss or a bomb) that fire a combo event. */
export const STREAK_TIERS = [5, 10, 16, 24, 34] as const;
/** What each streak milestone unlocks, in order. */
const TIER_POWERS = ['slow', 'frenzy', 'shield', 'double', 'frenzy'] as const;
export type Power = (typeof TIER_POWERS)[number];
/** Bonus fruit in a frenzy wave (the last milestone throws more). */
const frenzySize = (tier: number) => (tier >= 5 ? 8 : 5);
/** Blade speed (world units per second) a swipe needs to cut; it stays sharp HOT_S after the last fast move. */
const MIN_SPEED = 200;
const HOT_S = 0.15;
/** A stroke stays sharp this far (world units, about three field widths); then lift and swipe again. */
export const STROKE_MAX = 900;
/** The blade cuts a little outside a fruit's outline (fingers are wide). */
const BLADE_PAD = 4;
/** Cuts more than this apart start a new combo. */
const COMBO_S = 0.35;
/** A tough fruit's second cut must come this long after the first. */
const RECUT_S = 0.12;
/** Keyboard blade speed. */
const KEY_SPEED = 460;
/** Pending blade segments kept between frames, at most. */
const MAX_SEGS = 64;
/** Blink twist: fruit fades out for part of each cycle (seconds). */
const BLINK_S = 1.4;

/** Fruits not thrown yet. */
export const toCome = (s: State) => s.schedule.slice(s.next).filter((z) => required(z.kind)).length;

/** How visible a piece is (the blink twist fades fruit in and out; bombs always show). */
export const visible = (s: State, p: Piece) =>
  s.twist !== 'blink' || harmful(p.kind)
    ? 1
    : Math.max(0.12, Math.min(1, Math.abs(Math.sin(((s.time + p.x / 97) * Math.PI) / BLINK_S)) * 2.4 - 0.4));

/** The wind's push at the world time `t`. */
export const windAt = (s: State, t = s.time) => (s.wind ? s.wind.amp * Math.sin(t * 0.8 + s.wind.phase) : 0);

/** The stroke went on too long: the blade is blunt until it's lifted. */
export const blunt = (s: State) => s.down && s.stroke > STROKE_MAX;

/** Press the blade at (x, y): a new stroke. */
export function press(s: State, x: number, y: number) {
  s.bx = x;
  s.by = y;
  s.down = true;
  s.chain = 0;
  s.stroke = 0;
}

/** Move the blade to (x, y); while pressed, the motion is a cut (if it is fast enough by the next step). */
export function drag(s: State, x: number, y: number) {
  if (s.down) {
    const moved = Math.hypot(x - s.bx, y - s.by);
    s.stroke += moved;
    // A blunt blade cuts nothing: scribbling without lifting doesn't pay.
    if (blunt(s)) {
      s.bx = x;
      s.by = y;
      return;
    }
    s.travel += moved;
    if (s.segs.length < MAX_SEGS * 4) s.segs.push(s.bx, s.by, x, y);
  }
  s.bx = x;
  s.by = y;
}

export function release(s: State) {
  s.down = false;
  s.chain = 0;
}

/** Does the segment (ax, ay)–(bx, by) pass within `r` of (cx, cy)? */
export function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const k = l2 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
  return (ax + dx * k - cx) ** 2 + (ay + dy * k - cy) ** 2 <= r * r;
}

interface Cut {
  p: Piece;
  /** Direction of the blade (radians). */
  angle: number;
  points: number;
  /** Fruits in this stroke so far (2+ is a combo). */
  chain: number;
}

interface StepEvents {
  cuts: Cut[];
  /** Tough fruit and giants that took a cut but hold. */
  cracked: Piece[];
  /** Bombs and poison fruit the blade touched. */
  booms: Piece[];
  /** Bombs the shield defused. */
  defused: Piece[];
  /** Fruit that fell off the bottom uncut. */
  missed: Piece[];
  /** A splitter burst into seeds. */
  split: boolean;
  /** A streak milestone reached this step (1-based), and what it unlocked; 0 / null for none. */
  tier: number;
  unlocked: Power | null;
  thrown: number;
  won: boolean;
  over: boolean;
}

function lose(s: State, ev: StepEvents, n: number) {
  s.lives = Math.max(0, s.lives - n);
  s.chain = 0;
  s.streak = s.tier = 0;
  if (s.lives === 0) {
    s.done = true;
    ev.over = true;
  }
}

/** A new piece in the air at (x, y). */
const piece = (s: State, kind: Piece['kind'], k: number, x: number, y: number, vx: number, vy: number): Piece => ({
  t: s.time,
  kind,
  k,
  x,
  y0: y,
  y,
  vx,
  vy,
  spin: (s.rng.next() - 0.5) * 6,
  r: sizeOf(s.r, kind),
  rot: 0,
  hp: 1,
  hitAt: -1,
});

/** Throw a frenzy wave: `n` bonus fruit fanning up from the bottom, peaking high in the field. */
function frenzy(s: State, n: number) {
  const r = sizeOf(s.r, 'bonus');
  for (let i = 0; i < n; i++) {
    const x0 = s.rng.int(40, W - 40);
    const x1 = 30 + ((W - 60) * (i + 0.5)) / n;
    const { vx, vy } = arc(s.g, x0, H + r, x1, s.rng.int(70, 140), r);
    s.live.push(piece(s, 'bonus', FRUIT_K[i % FRUIT_K.length], x0, H + r, vx, vy));
  }
}

/** A splitter bursts: two seeds pop up and apart from where it was cut (they must be sliced too). */
function burst(s: State, p: Piece) {
  for (const side of [-1, 1]) {
    const seed = piece(s, 'seed', p.k, p.x, p.y, side * (50 + s.rng.next() * 30), -Math.min(320, s.g * 0.6));
    // Out of reach of the stroke that freed it, for a moment.
    seed.hitAt = s.time;
    s.live.push(seed);
  }
}

/** Turn a streak reward on. */
export function grant(s: State, p: Power, tier = 1) {
  if (p === 'slow') s.slow = SLOW_S;
  else if (p === 'double') s.double = DOUBLE_S;
  else if (p === 'shield') s.shield = 1;
  else frenzy(s, frenzySize(tier));
}

/** Count `n` more slices in the streak; fire the milestones it crosses. */
function addStreak(s: State, ev: StepEvents, n: number) {
  s.streak += n;
  while (s.tier < STREAK_TIERS.length && s.streak >= STREAK_TIERS[s.tier]) {
    const p = TIER_POWERS[s.tier++];
    grant(s, p, s.tier);
    ev.tier = s.tier;
    ev.unlocked = p;
  }
}

const worthOf = (p: Piece) =>
  p.kind === 'tough'
    ? TOUGH_POINTS
    : p.kind === 'gold'
      ? GOLD_POINTS
      : p.kind === 'giant'
        ? GIANT_POINTS
        : p.kind === 'seed'
          ? SEED_POINTS
          : FRUIT_POINTS;

/** The blade touched a bomb or a poison fruit: the shield defuses a bomb; else a heart, or the run on a bomb from Expert. */
function hitHarm(s: State, p: Piece, ev: StepEvents) {
  p.hp = 0;
  if (p.kind === 'bomb' && s.shield > 0) {
    s.shield--;
    s.score += DEFUSE_POINTS;
    ev.defused.push(p);
    return;
  }
  ev.booms.push(p);
  lose(s, ev, p.kind === 'bomb' && bombEnds(s.d) ? s.lives : 1);
}

/** The blade cut piece `p` (the blade heading at `angle`). */
function cut(s: State, p: Piece, angle: number, ev: StepEvents) {
  if (p.hitAt >= 0 && s.time - p.hitAt < RECUT_S) return;
  p.hitAt = s.time;
  if (--p.hp > 0) {
    // The rind cracks and the fruit gets knocked up a little.
    p.vy = Math.min(p.vy, 0) - 60;
    ev.cracked.push(p);
    return;
  }
  s.chain = s.chainT > 0 ? s.chain + 1 : 1;
  s.chainT = COMBO_S;
  s.bestChain = Math.max(s.bestChain, s.chain);
  // Seeds pay a little and never a stroke combo (they pop out together).
  const bonus = p.kind === 'seed' ? 0 : COMBO_POINTS * Math.min(MAX_CHAIN_BONUS, s.chain - 1);
  const points = (worthOf(p) + bonus) * (s.double > 0 ? 2 : 1);
  s.score += points;
  if (required(p.kind) && p.kind !== 'seed') s.sliced++;
  if (p.kind === 'frost') s.slow = Math.max(s.slow, SLOW_S);
  if (p.kind === 'splitter') {
    burst(s, p);
    ev.split = true;
  }
  ev.cuts.push({ p, angle, points, chain: s.chain });
  // Long strokes feed the streak faster: the third fruit and up in one stroke count double.
  addStreak(s, ev, s.chain >= 3 ? 2 : 1);
}

/** Advance by `dt` seconds: blade cuts, throws, flight, misses. Slow motion slows the world, not the blade. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    cuts: [],
    cracked: [],
    booms: [],
    defused: [],
    missed: [],
    split: false,
    tier: 0,
    unlocked: null,
    thrown: 0,
    won: false,
    over: false,
  };
  if (s.done) return ev;
  const wdt = s.slow > 0 ? dt * SLOW : dt;
  s.slow = Math.max(0, s.slow - dt);
  s.double = Math.max(0, s.double - dt);
  s.time += wdt;
  if (s.kx || s.ky) {
    const n = Math.hypot(s.kx, s.ky);
    drag(s, Math.max(0, Math.min(W, s.bx + (s.kx / n) * KEY_SPEED * dt)), Math.max(0, Math.min(H, s.by + (s.ky / n) * KEY_SPEED * dt)));
  }
  if (dt > 0 && s.travel / dt >= MIN_SPEED) s.hot = HOT_S;
  else s.hot = Math.max(0, s.hot - dt);
  s.chainT = Math.max(0, s.chainT - dt);
  if (s.hot > 0) {
    for (let i = 0; i < s.segs.length && !s.done; i += 4) {
      const [ax, ay, bx, by] = s.segs.slice(i, i + 4);
      for (const p of s.live) {
        if (s.done) break;
        if (p.hp <= 0 || !crosses(ax, ay, bx, by, p.x, p.y, p.r + BLADE_PAD)) continue;
        if (harmful(p.kind)) hitHarm(s, p, ev);
        else cut(s, p, Math.atan2(by - ay, bx - ax), ev);
      }
    }
  }
  s.segs.length = 0;
  s.travel = 0;
  if (s.done) return ev;

  while (s.next < s.schedule.length && s.schedule[s.next].t <= s.time) {
    const z = s.schedule[s.next++];
    const hp = z.kind === 'giant' ? GIANT_HP : z.kind === 'tough' ? (s.twist === 'rind' ? 3 : 2) : 1;
    s.live.push({ ...z, y: z.y0, r: sizeOf(s.r, z.kind), rot: 0, hp, hitAt: -1 });
    ev.thrown++;
  }
  const wind = windAt(s);
  for (const p of s.live) {
    p.vy += s.g * wdt;
    if (wind) {
      // The wind pushes everything sideways; the side walls bounce it back in.
      p.vx += wind * wdt;
      if ((p.x < p.r && p.vx < 0) || (p.x > W - p.r && p.vx > 0)) p.vx = -p.vx * 0.6;
    }
    p.x += p.vx * wdt;
    p.y += p.vy * wdt;
    p.rot += p.spin * wdt;
  }
  const gone = (p: Piece) => p.hp <= 0 || (p.vy > 0 && p.y - p.r > H);
  for (const p of s.live) if (p.hp > 0 && required(p.kind) && gone(p)) ev.missed.push(p);
  s.live = s.live.filter((p) => !gone(p));
  if (ev.missed.length) lose(s, ev, ev.missed.length);
  if (!s.done && s.next >= s.schedule.length && !s.live.length) {
    s.done = true;
    s.score += s.lives * LIFE_BONUS;
    ev.won = true;
  }
  return ev;
}

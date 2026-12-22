import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { PACK, packAt, type Layout } from './pack';

/** Playfield in world units (the canvas scales it to the card). */
export const W = 300;
export const H = 400;
const COLS = 7;
/** Most brick rows that fit above the paddle's reach. */
const MAX_ROWS = 9;
/** Lives on Easy (the most a level gives). */
export const LIVES = 3;
const MARGIN = 10;
const GAP = 5;
const TOP = 54;
const BRICK_H = 18;
const BRICK_W = (W - 2 * MARGIN - (COLS - 1) * GAP) / COLS;
const ROW_H = BRICK_H + GAP;
export const BALL_R = 6;
export const PADDLE_Y = 366;
export const PADDLE_H = 12;
/** A creeping wall that reaches this line costs a life. */
export const DANGER_Y = PADDLE_Y - 84;
/** Seconds the ball rests on the paddle before it launches by itself. */
const HOLD_S = 0.9;
/** Keyboard paddle speed (world units per second). */
const KEY_SPEED = 380;
/** Most balls in play at once (multiball). */
const MAX_BALLS = 5;
/** Streak lengths that fire a combo event: wide paddle, multiball, fireball, then multiball again. */
const STREAK_TIERS = [6, 12, 20, 30, 45] as const;
/** Seconds a wide paddle or a fireball lasts. */
const WIDE_S = 10;
const FIRE_S = 6;
const CAPSULE_SPEED = 95;
const BOLT_SPEED = 150;
/** Seconds the paddle freezes when a turret bolt hits it. */
export const STUN_S = 0.45;
/** Phantom bricks: seconds per solid/ghost cycle. */
const GHOST_PERIOD = 3.6;
/** Share of the cycle a phantom brick is solid (the two groups overlap a little). */
const GHOST_SOLID = 0.6;

const rowsFor = (d: Difficulty) => byLevel(d, [3, 4, 5, 6, 7]);
/** Breakable bricks dealt at a level (every layout deals about this many). */
export const brickCount = (d: Difficulty) => rowsFor(d) * COLS;
/** Lives at a level. */
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 3, 3]);
/** Seconds between two breaks before the streak ends. */
const streakWindow = (d: Difficulty) => byLevel(d, [6, 6, 5, 4.5, 4]);
/** Seconds to beat for the clear's time bonus, and the points per second under it. */
export const parTime = (d: Difficulty) => byLevel(d, [32, 34, 36, 42, 44]);
export const TIME_PTS = 5;
/** The combo (breaks without a paddle bounce) stops raising a brick's points here. */
const COMBO_MAX = 12;

/**
 * A brick's special trait: `bomb` blows up its neighbours, `gift` drops a power-up, `steel` never
 * breaks, `turret` shoots bolts at the paddle.
 */
type Trait = 'plain' | 'bomb' | 'gift' | 'steel' | 'turret';
export type Power = 'wide' | 'multi' | 'fire';

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where it sits when its row isn't sliding or creeping. */
  x0: number;
  y0: number;
  /** Grid cell (sliding rows move together; regrowth needs a neighbour). */
  row: number;
  col: number;
  /** Hits left (2 = tough brick). Steel bricks keep theirs. */
  hp: number;
  /** Palette index. */
  c: number;
  trait: Trait;
  /** Phantom walls: which half of the cycle it's solid in (0 or 1). */
  phase: number;
  /** Turrets: seconds to the next bolt. */
  cool: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** A power-up capsule falling from a gift brick: catch it with the paddle. */
interface Capsule {
  x: number;
  y: number;
  power: Power;
}

/** A turret bolt falling towards the paddle. */
interface Bolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** A broken brick waiting to grow back (regrowth walls). */
interface Sprout {
  brick: Brick;
  at: number;
}

/** The kinds of wall a level can deal. */
export const KINDS = [
  { id: 'wall', weight: 2 },
  { id: 'pyramid' },
  { id: 'diamond', min: 2, max: 3 },
  { id: 'pillars' },
  { id: 'slide', min: 2 },
  { id: 'fortress', min: 3 },
  { id: 'minefield', min: 2 },
  { id: 'phantom', min: 2 },
  { id: 'regrow', min: 3 },
  { id: 'creep', min: 3 },
  { id: 'turrets', min: 4 },
  { id: 'pack', weight: 3 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['fast', 'short', 'armoured', 'bare', 'rush'] as const;
export type TwistId = (typeof TWISTS)[number];

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-made layout (kind `pack`). */
  layout: string | null;
  twist: TwistId | null;
  bricks: Brick[];
  px: number;
  /** Paddle width right now (wider while `wide` runs). */
  pw: number;
  /** Paddle width without power-ups. */
  pw0: number;
  /** Where the player wants the paddle (pointer), or null for keyboard control. */
  target: number | null;
  /** Keyboard direction held: -1, 0 or 1. */
  dir: number;
  /** Balls in play; the first one rests on the paddle while `held`. */
  balls: Ball[];
  speed: number;
  /** Most the ball speeds up to, as a factor of `speed`. */
  maxSpeed: number;
  /** Ball resting on the paddle, launching after `hold` seconds. */
  held: boolean;
  /** Nothing moves (and no time runs) until the player's first input. */
  waiting: boolean;
  hold: number;
  holdS: number;
  /** Launch angle of the resting ball (radians from straight up), rolled when it lands on the paddle. */
  aim: number;
  lives: number;
  maxLives: number;
  score: number;
  /** Bricks hit since a ball last touched the paddle (the next hit scores ×combo). */
  combo: number;
  /** Bricks broken in a row without losing a ball, each within `window` of the last. */
  streak: number;
  /** Seconds left before the streak runs out. */
  streakLeft: number;
  window: number;
  /** Streak milestones reached (index into `STREAK_TIERS`). */
  tier: number;
  /** Seconds of wide paddle and fireball left. */
  wide: number;
  fire: number;
  capsules: Capsule[];
  bolts: Bolt[];
  /** Seconds the paddle stays frozen (turret hit). */
  stun: number;
  sprouts: Sprout[];
  /** Creeping wall: how far it has come down, and seconds to its next step. */
  drop: number;
  creepIn: number;
  /** Seconds since the level started. */
  t: number;
  rng: Rng;
}

const cellX = (c: number) => MARGIN + c * (BRICK_W + GAP);
const cellY = (r: number) => TOP + r * ROW_H;

/** Which grid cells (row, col) a generated layout fills, in the order they're used. */
function cells(kind: KindId, rng: Rng, n: number): [number, number][] {
  const all: [number, number][] = [];
  for (let r = 0; r < MAX_ROWS; r++) for (let c = 0; c < COLS; c++) all.push([r, c]);
  const mid = (COLS - 1) / 2;
  switch (kind) {
    case 'pyramid':
      return all.filter(([r, c]) => Math.abs(c - mid) <= r);
    case 'diamond': {
      const k = 4;
      return all.filter(([r, c]) => Math.abs(c - mid) + Math.abs(r - k) <= k);
    }
    case 'pillars': {
      // Two shafts, or one down the middle when the wall needs the room.
      const pick = rng.pick([1, 3, 5]);
      const gap = MAX_ROWS * (COLS - 2) >= n ? pick : 3;
      return all.filter(([, c]) => c !== gap && c !== COLS - 1 - gap);
    }
    case 'slide':
      // Narrower rows, so they have room to slide.
      return all.filter(([, c]) => c >= 1 && c <= COLS - 2);
    default:
      return all;
  }
}

const brick = (r: number, c: number, colour: number, hp = 1, trait: Trait = 'plain'): Brick => ({
  x: cellX(c),
  x0: cellX(c),
  y: cellY(r),
  y0: cellY(r),
  w: BRICK_W,
  h: BRICK_H,
  row: r,
  col: c,
  hp,
  c: trait === 'steel' ? 1 : colour,
  trait,
  phase: (r + c) % 2,
  cool: 0,
});

/** Build a hand-made layout; a sparse one makes up for it with tougher bricks. */
function fromLayout(layout: Layout, n: number, colours: number[], rng: Rng, mirror: boolean): Brick[] {
  const traits: Record<string, [Trait, number]> = {
    '#': ['plain', 1],
    T: ['plain', 2],
    S: ['steel', 1],
    B: ['bomb', 1],
    G: ['gift', 1],
    U: ['turret', 2],
  };
  const bricks: Brick[] = [];
  layout.rows.forEach((line, r) => {
    for (let c = 0; c < COLS; c++) {
      const t = traits[line[mirror ? COLS - 1 - c : c]];
      if (t) bricks.push(brick(r, c, colours[r % colours.length], t[1], t[0]));
    }
  });
  const plain = rng.shuffle(bricks.filter((b) => b.trait === 'plain' && b.hp === 1));
  let short = n - bricks.filter((b) => b.trait !== 'steel').length;
  while (short-- > 0 && plain.length) plain.pop()!.hp = 2;
  return bricks;
}

/** Give `count` plain bricks a trait, in mirrored pairs where the wall allows it (symmetric walls read better). */
function sprinkle(bricks: Brick[], rng: Rng, count: number, trait: Trait, hp = 1) {
  const plain = rng.shuffle(bricks.filter((b) => b.trait === 'plain'));
  let done = 0;
  for (const b of plain) {
    if (done >= count) break;
    if (b.trait !== 'plain') continue;
    Object.assign(b, { trait, hp, c: trait === 'steel' ? 1 : b.c });
    done++;
    const twin = bricks.find((o) => o.row === b.row && o.col === COLS - 1 - b.col && o.trait === 'plain');
    if (twin && done < count) {
      Object.assign(twin, { trait, hp, c: trait === 'steel' ? 1 : twin.c });
      done++;
    }
  }
}

export interface LevelOptions {
  kind?: KindId;
  twist?: TwistId | null;
  layout?: string;
}

/** Deal a level: brick wall, paddle and ball, all from the seed. */
export function createLevel(d: Difficulty, rng: Rng, opts: LevelOptions = {}): State {
  const kind = opts.kind ?? dealKind(rng, d, KINDS).id;
  const twist = opts.twist !== undefined ? opts.twist : d >= 4 ? rng.pick(TWISTS) : null;
  const n = brickCount(d);
  const layout = kind === 'pack' ? (opts.layout ? PACK.find((p) => p.id === opts.layout)! : rng.pick(packAt(d))) : null;
  // Every palette colour but the paddle's (the accent, --p2), so the paddle never blends into a row.
  const colours = rng.shuffle([0, 2, 3, 4, 5, 6, 7]);
  let bricks: Brick[];
  if (layout) {
    bricks = fromLayout(layout, n, colours, rng, rng.chance(0.5));
    if (twist === 'armoured') for (const b of bricks) if (b.trait === 'plain' && rng.chance(0.75)) b.hp = 2;
    if (twist === 'bare') for (const b of bricks) if (b.trait === 'gift') b.trait = 'plain';
  } else {
    const tough = twist === 'armoured' ? 0.75 : byLevel(d, [0, 0.1, 0.25, 0.3, 0.35]);
    const spots = cells(kind, rng, n);
    // From Hard up: steel bricks in the way, on top of the breakable ones (placed in mirrored pairs).
    const steelN = kind === 'slide' || kind === 'fortress' || kind === 'creep' ? 0 : byLevel(d, [0, 0, 2, 3, 4]);
    const steel = spots.length >= n + steelN ? steelN : 0;
    const used = spots.slice(0, n + steel);
    // A sparse layout that can't fit them all makes up for it with tougher bricks.
    const extraTough = n + steel - used.length;
    bricks = used.map(([r, c], i) => brick(r, c, colours[r % colours.length], i < extraTough || rng.chance(tough) ? 2 : 1));
    // Steel goes in the lower half, so it shelters the bricks above it (choke points).
    if (steel) {
      const low = bricks.filter((b) => b.row >= rowsFor(d) - 2);
      sprinkle(low.length >= steel ? low : bricks, rng, steel, 'steel');
    }
    // Special bricks: a few gifts everywhere, bombs (lots in a minefield), turrets.
    const gifts = twist === 'bare' ? 0 : byLevel(d, [3, 3, 2, 2, 1]);
    const bombs = kind === 'minefield' ? Math.round(n / 5) : twist === 'bare' ? 0 : byLevel(d, [1, 1, 2, 2, 2]);
    sprinkle(bricks, rng, gifts, 'gift');
    sprinkle(bricks, rng, bombs, 'bomb');
    if (kind === 'turrets') {
      // Turrets sit in the top rows, so a bolt has the whole field to fall through.
      const top = bricks.filter((b) => b.row <= 1);
      sprinkle(top, rng, byLevel(d, [2, 2, 2, 2, 3]), 'turret', 2);
    }
    // A fortress hides its wall behind a steel rampart with two gaps.
    if (kind === 'fortress') {
      const below = Math.max(...bricks.map((b) => b.row)) + 1;
      const gaps = new Set([rng.int(0, 2), rng.int(4, 6)]);
      for (let c = 0; c < COLS; c++) {
        if (gaps.has(c)) continue;
        const b = brick(below, c, 1, 1, 'steel');
        b.y = b.y0 = b.y + 8;
        bricks.push(b);
      }
    }
  }
  for (const b of bricks) if (b.trait === 'turret') b.cool = 1.5 + rng.next() * 2;
  let pw = byLevel(d, [84, 70, 58, 50, 46]);
  let speed = byLevel(d, [230, 270, 305, 335, 360]);
  if (twist === 'short') pw = Math.round(pw * 0.88);
  if (twist === 'fast') speed = Math.round(speed * 1.07);
  const lives = livesFor(d);
  const holdS = twist === 'rush' ? 0.35 : HOLD_S;
  return {
    d,
    kind,
    layout: layout?.id ?? null,
    twist,
    bricks,
    px: W / 2,
    pw,
    pw0: pw,
    target: null,
    dir: 0,
    balls: [{ x: W / 2, y: PADDLE_Y - BALL_R, vx: 0, vy: 0 }],
    speed,
    maxSpeed: byLevel(d, [1.25, 1.3, 1.33, 1.36, 1.4]) * (twist === 'rush' ? 1.1 : 1),
    held: true,
    waiting: true,
    hold: holdS,
    holdS,
    aim: rollAim(rng),
    lives,
    maxLives: lives,
    score: 0,
    combo: 0,
    streak: 0,
    streakLeft: 0,
    window: streakWindow(d) * (twist === 'rush' ? 0.75 : 1),
    tier: 0,
    wide: 0,
    fire: 0,
    capsules: [],
    bolts: [],
    stun: 0,
    sprouts: [],
    drop: 0,
    creepIn: creepEvery(d),
    t: 0,
    rng,
  };
}

/** Creeping wall: seconds between two steps down (half a row each). */
const creepEvery = (d: Difficulty) => byLevel(d, [12, 11, 9, 8, 7.5]);
/** Regrowth: seconds before a broken brick grows back (if a neighbour still stands). */
const regrowAfter = (d: Difficulty) => byLevel(d, [12, 11, 10, 9, 8.5]);
/** Turrets: seconds between two bolts from one turret. */
const fireEvery = (d: Difficulty) => byLevel(d, [4, 4, 3.8, 3.6, 3.4]);

/** Bricks still needed to clear (steel ones don't count). */
export const left = (s: State) => s.bricks.reduce((n, b) => n + (b.trait === 'steel' ? 0 : 1), 0);

/** Phantom walls: is brick `b` solid right now? */
export const solid = (s: State, b: Brick) => s.kind !== 'phantom' || (s.t / GHOST_PERIOD + b.phase * 0.5) % 1 < GHOST_SOLID;

/** Score for clearing with lives to spare. */
export const LIFE_BONUS = 150;

/** What one step changed, for the card (score, hearts, end of run). */
export interface StepEvents {
  hit: boolean;
  /** Bricks blown up by bombs this step (centres). */
  blasts: { x: number; y: number }[];
  /** A streak milestone reached this step (1-based), with what it unlocked; 0 for none. */
  tier: number;
  unlocked: Power | null;
  /** A capsule caught this step. */
  caught: Power | null;
  /** A ball fell but others are still in play. */
  lostBall: boolean;
  lostLife: boolean;
  /** The creeping wall reached the line (costs a life). */
  overrun: boolean;
  /** A turret fired, or its bolt hit the paddle. */
  fired: boolean;
  stunned: boolean;
  /** A brick grew back. */
  regrew: boolean;
  /** The creeping wall stepped down. */
  crept: boolean;
  cleared: boolean;
  over: boolean;
}

/** A launch angle from the seed: up to 30° either side of straight up. */
const rollAim = (rng: Rng) => (rng.next() - 0.5) * (Math.PI / 3);

/** Launch the ball off the paddle now (tap or Space), at the angle rolled for it. */
export function launch(s: State) {
  s.waiting = false;
  if (!s.held) return;
  s.held = false;
  const a = s.aim;
  const b = s.balls[0];
  b.vx = Math.sin(a) * s.speed;
  b.vy = -Math.cos(a) * s.speed;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Turn a power on: a wider paddle, two more balls, or a ball that smashes straight through. */
export function grant(s: State, p: Power) {
  if (p === 'wide') s.wide = WIDE_S;
  else if (p === 'fire') s.fire = FIRE_S;
  else {
    const src = s.held ? null : s.balls[0];
    for (const da of [-0.5, 0.5]) {
      if (s.balls.length >= MAX_BALLS) break;
      const x = src?.x ?? s.px;
      const y = src?.y ?? PADDLE_Y - BALL_R * 3;
      const a = (src ? Math.atan2(src.vx, -src.vy) : 0) + da;
      s.balls.push({ x, y, vx: Math.sin(a) * s.speed, vy: -Math.abs(Math.cos(a)) * s.speed });
    }
  }
}

/** Lose a life: reset the balls onto the paddle. True when it was the last one. */
function loseLife(s: State, ev: StepEvents): boolean {
  s.lives--;
  s.combo = s.streak = s.tier = 0;
  s.wide = s.fire = s.stun = 0;
  s.capsules = [];
  s.bolts = [];
  ev.lostLife = true;
  if (s.lives <= 0) {
    ev.over = true;
    s.balls = [{ x: s.px, y: H + BALL_R * 2, vx: 0, vy: 0 }];
    return true;
  }
  s.held = true;
  s.hold = s.holdS;
  s.aim = rollAim(s.rng);
  s.balls = [{ x: s.px, y: PADDLE_Y - BALL_R, vx: 0, vy: 0 }];
  return false;
}

/** Advance the game by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    hit: false,
    blasts: [],
    tier: 0,
    unlocked: null,
    caught: null,
    lostBall: false,
    lostLife: false,
    overrun: false,
    fired: false,
    stunned: false,
    regrew: false,
    crept: false,
    cleared: false,
    over: false,
  };
  // The run starts with the player: a paddle left alone never plays the ball.
  if (s.waiting && s.target == null && !s.dir) return ev;
  s.waiting = false;
  s.t += dt;
  s.wide = Math.max(0, s.wide - dt);
  s.fire = Math.max(0, s.fire - dt);
  s.stun = Math.max(0, s.stun - dt);
  s.pw += ((s.wide > 0 ? s.pw0 * 1.5 : s.pw0) - s.pw) * Math.min(1, dt * 8);
  if (s.streak && (s.streakLeft -= dt) <= 0) s.streak = s.tier = 0;
  // Paddle: straight to the pointer, or at a steady speed with the keys (frozen while stunned).
  if (s.stun <= 0) {
    if (s.target != null) s.px = s.target;
    else s.px += s.dir * KEY_SPEED * dt;
  }
  s.px = clamp(s.px, s.pw / 2, W - s.pw / 2);

  // Sliding rows: every other row glides from side to side.
  if (s.kind === 'slide') {
    const amp = BRICK_W + GAP;
    for (const b of s.bricks) b.x = b.x0 + Math.sin(s.t * 0.9 + b.row * 1.3) * amp * (b.row % 2 ? 1 : -1);
  }
  if (s.kind === 'creep' && !s.held && creep(s, dt, ev)) return ev;
  if (s.kind === 'regrow') regrow(s, ev);
  if (!s.held) turrets(s, dt, ev);

  // Capsules fall; the paddle catches them.
  for (let i = s.capsules.length - 1; i >= 0; i--) {
    const c = s.capsules[i];
    c.y += CAPSULE_SPEED * dt;
    if (c.y >= PADDLE_Y - 4 && c.y <= PADDLE_Y + PADDLE_H + 4 && Math.abs(c.x - s.px) <= s.pw / 2 + 8) {
      s.capsules.splice(i, 1);
      grant(s, c.power);
      ev.caught = c.power;
    } else if (c.y > H + 10) s.capsules.splice(i, 1);
  }

  if (s.held) {
    const b = s.balls[0];
    b.x = s.px;
    b.y = PADDLE_Y - BALL_R;
    s.hold -= dt;
    if (s.hold <= 0) launch(s);
    return ev;
  }

  for (let bi = s.balls.length - 1; bi >= 0; bi--) {
    const ball = s.balls[bi];
    if (moveBall(s, ball, dt, ev)) return ev;
    if (ball.y - BALL_R > H) {
      s.balls.splice(bi, 1);
      if (s.balls.length) ev.lostBall = true;
    }
  }
  if (!s.balls.length) loseLife(s, ev);
  return ev;
}

/** Creeping wall: step down every few seconds; reaching the line costs a life and pushes it back. */
function creep(s: State, dt: number, ev: StepEvents): boolean {
  if ((s.creepIn -= dt) > 0) return false;
  s.creepIn = creepEvery(s.d);
  s.drop += ROW_H / 2;
  ev.crept = true;
  const lowest = () => Math.max(...s.bricks.filter((b) => b.trait !== 'steel').map((b) => b.y0 + BRICK_H)) + s.drop;
  if (lowest() >= DANGER_Y) {
    ev.overrun = true;
    s.drop = Math.max(0, s.drop - ROW_H * 3);
    for (const b of s.bricks) b.y = b.y0 + s.drop;
    return loseLife(s, ev);
  }
  for (const b of s.bricks) b.y = b.y0 + s.drop;
  return false;
}

/** Regrowth: broken bricks come back after a while, unless no neighbour is left standing. */
function regrow(s: State, ev: StepEvents) {
  for (let i = s.sprouts.length - 1; i >= 0; i--) {
    const sp = s.sprouts[i];
    if (sp.at > s.t) continue;
    const b = sp.brick;
    const near = s.bricks.some((o) => o.trait !== 'steel' && Math.abs(o.row - b.row) + Math.abs(o.col - b.col) === 1);
    if (!near) {
      s.sprouts.splice(i, 1);
      continue;
    }
    // Wait for any ball to move out of the way.
    if (s.balls.some((o) => o.x + BALL_R > b.x && o.x - BALL_R < b.x + b.w && o.y + BALL_R > b.y && o.y - BALL_R < b.y + b.h)) continue;
    s.sprouts.splice(i, 1);
    s.bricks.push({ ...b, hp: 1, trait: 'plain' });
    ev.regrew = true;
  }
}

/** Turrets: each fires a bolt at the paddle now and then; a hit freezes the paddle for a moment. */
function turrets(s: State, dt: number, ev: StepEvents) {
  for (const b of s.bricks) {
    if (b.trait !== 'turret' || (b.cool -= dt) > 0) continue;
    b.cool = fireEvery(s.d) * (0.8 + s.rng.next() * 0.4);
    const x = b.x + b.w / 2;
    const y = b.y + b.h;
    // Aim at the paddle, give or take, but never too sideways.
    const dx = clamp(s.px + (s.rng.next() - 0.5) * 40 - x, -(PADDLE_Y - y) * 0.6, (PADDLE_Y - y) * 0.6);
    const a = Math.atan2(dx, PADDLE_Y - y);
    s.bolts.push({ x, y, vx: Math.sin(a) * BOLT_SPEED, vy: Math.cos(a) * BOLT_SPEED });
    ev.fired = true;
  }
  for (let i = s.bolts.length - 1; i >= 0; i--) {
    const o = s.bolts[i];
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    if (o.y >= PADDLE_Y - 3 && o.y <= PADDLE_Y + PADDLE_H && Math.abs(o.x - s.px) <= s.pw / 2 + 3) {
      s.bolts.splice(i, 1);
      s.stun = STUN_S;
      ev.stunned = true;
    } else if (o.y > H + 10) s.bolts.splice(i, 1);
  }
}

/** Move one ball by `dt` in sub-steps. True when the level just got cleared. */
function moveBall(s: State, ball: Ball, dt: number, ev: StepEvents): boolean {
  // Sub-steps of at most half a ball radius, so the ball never tunnels through a brick or the paddle.
  const dist = Math.hypot(ball.vx, ball.vy) * dt;
  const n = Math.max(1, Math.ceil(dist / (BALL_R / 2)));
  for (let i = 0; i < n; i++) {
    ball.x += (ball.vx * dt) / n;
    ball.y += (ball.vy * dt) / n;
    if (ball.x < BALL_R) {
      ball.x = BALL_R;
      ball.vx = Math.abs(ball.vx);
    } else if (ball.x > W - BALL_R) {
      ball.x = W - BALL_R;
      ball.vx = -Math.abs(ball.vx);
    }
    if (ball.y < BALL_R) {
      ball.y = BALL_R;
      ball.vy = Math.abs(ball.vy);
    }
    // Paddle: the bounce angle follows where the ball lands on it (edges send it sideways).
    if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y && ball.y < PADDLE_Y + PADDLE_H && Math.abs(ball.x - s.px) <= s.pw / 2 + BALL_R) {
      const rel = clamp((ball.x - s.px) / (s.pw / 2), -1, 1);
      const a = rel * (Math.PI / 3);
      const sp = Math.hypot(ball.vx, ball.vy);
      ball.vx = Math.sin(a) * sp;
      ball.vy = -Math.cos(a) * sp;
      ball.y = PADDLE_Y - BALL_R;
      s.combo = 0;
    }
    if (hitBrick(s, ball, ev)) {
      ev.hit = true;
      if (!left(s)) {
        s.score += s.lives * LIFE_BONUS + timeBonus(s);
        ev.cleared = true;
        return true;
      }
    }
  }
  return false;
}

/** Points for clearing under the par time. */
const timeBonus = (s: State) => Math.max(0, Math.round((parTime(s.d) - s.t) * TIME_PTS));

/**
 * Break brick `b` (already out of hits): score it, count the streak, drop its gift, set off its bomb.
 * Bricks `blown` up by a bomb pay at the combo so far without raising it.
 */
function breakBrick(s: State, b: Brick, ev: StepEvents, blown = false) {
  const i = s.bricks.indexOf(b);
  if (i < 0) return;
  s.bricks.splice(i, 1);
  if (!blown) s.combo++;
  s.score += 10 * Math.min(COMBO_MAX, s.combo);
  s.streak++;
  s.streakLeft = s.window;
  if (s.kind === 'regrow') s.sprouts.push({ brick: b, at: s.t + regrowAfter(s.d) });
  if (s.tier < STREAK_TIERS.length && s.streak >= STREAK_TIERS[s.tier]) {
    s.tier++;
    const p: Power = (['wide', 'multi', 'fire', 'multi', 'fire'] as const)[s.tier - 1];
    grant(s, p);
    ev.tier = s.tier;
    ev.unlocked = p;
  }
  if (b.trait === 'gift') s.capsules.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, power: s.rng.pick(['wide', 'multi', 'fire'] as const) });
  if (b.trait === 'bomb') {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    ev.blasts.push({ x: cx, y: cy });
    for (const o of s.bricks.slice()) {
      if (o.trait === 'steel') continue;
      if (Math.abs(o.x + o.w / 2 - cx) <= BRICK_W * 1.6 && Math.abs(o.y + o.h / 2 - cy) <= BRICK_H * 1.8) breakBrick(s, o, ev, true);
    }
  }
}

/** Bounce off the first brick the ball overlaps, along the axis it went in least. True on a hit. */
function hitBrick(s: State, ball: Ball, ev: StepEvents): boolean {
  for (const b of s.bricks) {
    if (!solid(s, b)) continue;
    const nx = clamp(ball.x, b.x, b.x + b.w);
    const ny = clamp(ball.y, b.y, b.y + b.h);
    if ((ball.x - nx) ** 2 + (ball.y - ny) ** 2 > BALL_R * BALL_R) continue;
    // A fireball smashes straight through anything but steel.
    const smash = s.fire > 0 && b.trait !== 'steel';
    if (!smash) {
      const overX = Math.min(ball.x + BALL_R - b.x, b.x + b.w - (ball.x - BALL_R));
      const overY = Math.min(ball.y + BALL_R - b.y, b.y + b.h - (ball.y - BALL_R));
      if (overX < overY) ball.vx = ball.x < b.x + b.w / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
      else ball.vy = ball.y < b.y + b.h / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
    }
    if (b.trait === 'steel') return true;
    b.hp = smash ? 0 : b.hp - 1;
    if (b.hp <= 0) {
      breakBrick(s, b, ev);
      // A little faster with every brick, up to the level's cap.
      const sp = Math.hypot(ball.vx, ball.vy);
      const to = Math.min(sp * 1.01, s.speed * s.maxSpeed);
      ball.vx *= to / sp;
      ball.vy *= to / sp;
    } else s.score += 5;
    return true;
  }
  return false;
}

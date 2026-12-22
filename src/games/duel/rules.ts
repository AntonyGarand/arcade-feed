import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import {
  BALL_R,
  type Block,
  type Bumper,
  type Field,
  fly,
  H,
  packField,
  type Portal,
  PORTAL_R,
  spots,
  type Target,
  W,
  type Wind,
} from './field';
import { type Layout, PACK } from './pack';

export { BALL_R, blockAt, H, W, windAt } from './field';

export const PADDLE_H = 10;
/** Top edge of the player's paddle (bottom) and of the rival's (top). */
export const YOU_Y = 368;
export const AI_Y = 22;
/** Seconds the ball waits in the middle before a serve. */
export const SERVE_S = 1.1;
/** Keyboard paddle speed, and the fastest a dragged paddle catches up with the finger. */
const KEY_SPEED = 400;
const DRAG_SPEED = 1100;
/** Steepest bounce off a paddle edge, from straight up or down. */
const MAX_ANGLE = Math.PI / 3;
/** Speed-up per paddle hit, and the cap (× the serve speed). */
const SPEED_UP = 1.06;
const SPEED_CAP = 1.75;
/** Seconds without a paddle touch before the ball is served again (a ball caught among blocks). */
const STALE_S = 9;

/** Points per point won, per hit in the rally that won it (up to 10), per point of margin at the end. */
export const POINT = 100;
export const RALLY_POINTS = 10;
const RALLY_CAP = 10;
export const MARGIN_BONUS = 100;
/** Points for sending the ball through a bonus star. */
export const TARGET_POINTS = 10;
/** Each combo milestone reached adds this much to a point won (×1.25, ×1.5…). */
export const COMBO_PAY = 0.25;

/** Returns in a row (without conceding a point) that fire a combo event, and what each one unlocks. */
export const STREAK_TIERS = [4, 8, 13, 20, 28] as const;
export type Power = 'wide' | 'smash' | 'shrink' | 'double';
const TIER_POWERS: readonly Power[] = ['wide', 'smash', 'shrink', 'double', 'smash'];
/** Seconds a wide paddle or a shrunken rival lasts; smash shots granted at once. */
export const WIDE_S = 10;
export const SHRINK_S = 10;
export const SMASH_N = 3;
const WIDE_K = 1.4;
const SHRINK_K = 0.65;
/** Speed of a smash shot (× the serve speed), past the usual cap; the champion's own smash. */
const SMASH_SPEED = 2;
const CHAMP_SPEED = 1.7;
/** Shrink kind: how much both paddles narrow per hit of a rally, and the narrowest they get. */
const SQUEEZE_STEP = 0.05;
const SQUEEZE_MIN = 0.65;

/** The kinds of match a level can deal: rival styles and mid-field twists; `pack` a hand-made mid-field. */
export const KINDS = [
  { id: 'classic', weight: 2 },
  { id: 'pack', weight: 2 },
  { id: 'wall' },
  { id: 'bullseye' },
  { id: 'smasher', min: 2 },
  { id: 'bumpers', min: 2 },
  { id: 'wind', min: 2 },
  { id: 'shrink', min: 3 },
  { id: 'portals', min: 3 },
  { id: 'twins', min: 4 },
  { id: 'champion', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['fast', 'narrow', 'ghost', 'blocks', 'sharp', 'long'] as const;
export type TwistId = (typeof TWISTS)[number];
/** Kinds with their own mid-field (the others get blocks from Expert up, so no blocks twist). */
const OWN_FIELD: ReadonlySet<KindId> = new Set(['bumpers', 'bullseye', 'portals']);
export const twistsFor = (kind: KindId): TwistId[] => TWISTS.filter((t) => t !== 'blocks' || OWN_FIELD.has(kind));

export const goalFor = (d: Difficulty) => byLevel(d, [3, 4, 5, 5, 6]);
const serveSpeedFor = (d: Difficulty) => byLevel(d, [210, 240, 270, 300, 325]);
const youWidthFor = (d: Difficulty) => byLevel(d, [80, 72, 66, 60, 56]);
const aiWidthFor = (d: Difficulty) => byLevel(d, [56, 57, 58, 60, 62]);
/** The rival: seconds before it reacts, top speed, aim error (world units) and how often it aims for a corner. */
export const aiFor = (d: Difficulty) => ({
  react: byLevel(d, [0.3, 0.24, 0.18, 0.13, 0.1]),
  speed: byLevel(d, [170, 205, 240, 270, 300]),
  error: byLevel(d, [30, 25, 20, 16, 13]),
  aim: byLevel(d, [0, 0.3, 0.5, 0.65, 0.8]),
});

export interface State extends Field {
  d: Difficulty;
  kind: KindId;
  /** The hand-made mid-field (pack kind), or null. */
  layout: Layout | null;
  /** The second modifier at Expert and Master, or null. */
  twist: TwistId | null;
  /** Player paddle centre, width now and without powers or squeeze; where the finger wants it (or null), keyboard direction held. */
  px: number;
  pw: number;
  pw0: number;
  target: number | null;
  dir: number;
  /** Rival paddle centre (the left one of twins), the right twin's centre (or null), width (now and base), where it heads, and its reaction countdown. */
  ax: number;
  ax2: number | null;
  aw: number;
  aw0: number;
  aiTarget: number;
  aiWait: number;
  /** The rival already planned for this approach of the ball. */
  aiPlanned: boolean;
  /** The rival's style; `smash` is how much harder its returns speed the ball up (1 = normal). */
  ai: ReturnType<typeof aiFor> & { smash: number };
  /** Rival returns this rally (the champion smashes every third one). */
  aiHits: number;
  /** Shrink kind: the paddles narrow with each hit of a rally (rival 1 → 0.65, yours half as much), back to full at the serve. */
  squeeze: number;
  bx: number;
  by: number;
  vx: number;
  vy: number;
  /** Serve speed and the ball's current speed. */
  base: number;
  speed: number;
  /** Seconds until the next serve (0 while the ball is in play); which way it goes. */
  serve: number;
  serveDown: boolean;
  /** Seconds since a paddle last touched the ball. */
  idle: number;
  you: number;
  them: number;
  goal: number;
  /** Player hits in the current rally. */
  rally: number;
  /** Longest rally so far (for the status line). */
  best: number;
  targets: Target[];
  /** Who touched the ball last. */
  last: 'you' | 'ai' | '';
  /** Combo: your returns in a row without conceding (plus stars taken), and the milestones reached. */
  streak: number;
  tier: number;
  /** Powers: seconds of wide paddle and of shrunken rival, smash shots left, next point doubled. */
  wide: number;
  shrink: number;
  smash: number;
  double: boolean;
  /** The ball in play is your smash shot (the rival misreads it), or the champion's (it flies at full tilt). */
  hot: boolean;
  aiHot: boolean;
  time: number;
  score: number;
  done: boolean;
  rng: Rng;
}

export interface Events {
  /** Who touched the ball this step. */
  hit: 'you' | 'ai' | '';
  wall: boolean;
  /** The bumper the ball bounced off this step, the portal it came out of. */
  bump: Bumper | null;
  warp: Portal | null;
  /** Where a bonus star was taken this step. */
  star: { x: number; y: number } | null;
  /** A combo milestone reached this step (1-based) and the power it unlocked; 0 / null for none. */
  tier: number;
  unlocked: Power | null;
  /** Who scored this step. */
  point: 'you' | 'ai' | '';
  won: boolean;
  over: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Expert's single block on the rival's side, or Master's swaying mirrored pair. */
function midBlocks(rng: Rng, d: Difficulty): Block[] {
  const w = d === 5 ? 46 : 60;
  const x0 = rng.int(70, W - 70);
  const amp = d === 5 ? rng.int(35, 55) : 0;
  const make = (x: number, y: number, phase: number): Block => ({ x: x - w / 2, y: y - 7, w, h: 14, amp, x0: x, phase });
  return d === 5 ? [make(x0, H / 2 - 60, 0), make(W - x0, H / 2 + 60, Math.PI)] : [make(x0, H / 2 - 50, 0)];
}

/**
 * Set up a match: its kind (a hand-made mid-field for `pack`), a twist at Expert and Master, the rival,
 * paddles, serve and mid-field pieces, all from the seed. `opts` pins the twist or the layout.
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
  let blocks: Block[] = [];
  let bumpers: Bumper[] = [];
  let targets: Target[] = [];
  let portals: Portal[] = [];
  let wind: Wind | null = null;
  if (layout) ({ blocks, bumpers, targets, portals } = packField(layout));
  else if (kind === 'bumpers') {
    for (const p of spots(rng, byLevel(d, [2, 2, 3, 4, 4]), 80, 50, 120, 280)) bumpers.push({ ...p, r: 12 });
  } else if (kind === 'bullseye') {
    for (const p of spots(rng, 2, 60, 30, 110, 290)) targets.push({ ...p, r: 11, cool: 0 });
  } else if (kind === 'portals') {
    // One portal on each half, far apart.
    const [a] = spots(rng, 1, 0, 40, 120, 170);
    const [b] = spots(rng, 1, 0, 40, 230, 280);
    portals = [a, b].filter(Boolean).map((p) => ({ ...p, r: PORTAL_R }));
  } else if (d >= 4) blocks = midBlocks(rng, d);
  if (kind === 'wind') wind = { amp: byLevel(d, [0, 140, 170, 200, 230]), phase: rng.next() * Math.PI * 2 };
  if (twist === 'blocks') blocks = midBlocks(rng, d);
  const base = Math.round(serveSpeedFor(d) * (twist === 'fast' ? 1.12 : 1));
  // Rival styles: a wide but slow wall; a smasher that speeds the ball up but misreads more; twin
  // paddles that each guard a half; a champion that reads well and smashes every third return.
  const ai = { ...aiFor(d), smash: 1 };
  let aw = aiWidthFor(d);
  if (kind === 'wall') {
    aw = Math.round(aw * 1.45);
    Object.assign(ai, { speed: ai.speed * 0.62, react: ai.react + 0.06, aim: 0 });
  } else if (kind === 'smasher') Object.assign(ai, { smash: 1.14, error: ai.error * 1.3, aim: Math.min(0.85, ai.aim + 0.25) });
  else if (kind === 'twins') {
    aw = Math.round(aw * 0.62);
    Object.assign(ai, { speed: ai.speed * 0.7, error: ai.error * 1.2 });
  } else if (kind === 'champion') Object.assign(ai, { error: ai.error * 0.85, aim: 0.9 });
  if (twist === 'sharp') Object.assign(ai, { error: ai.error * 0.85, react: ai.react * 0.9 });
  const pw = Math.round(youWidthFor(d) * (twist === 'narrow' ? 0.85 : 1));
  return {
    d,
    kind,
    layout,
    twist,
    px: W / 2,
    pw,
    pw0: pw,
    target: null,
    dir: 0,
    ax: kind === 'twins' ? W / 4 : W / 2,
    ax2: kind === 'twins' ? (W * 3) / 4 : null,
    aw,
    aw0: aw,
    aiTarget: W / 2,
    aiWait: 0,
    aiPlanned: false,
    ai,
    aiHits: 0,
    squeeze: 1,
    bx: W / 2,
    by: H / 2,
    vx: 0,
    vy: 0,
    base,
    speed: base,
    serve: SERVE_S,
    serveDown: true,
    idle: 0,
    you: 0,
    them: 0,
    goal: goalFor(d) + (twist === 'long' ? 1 : 0),
    rally: 0,
    best: 0,
    blocks,
    bumpers,
    targets,
    portals,
    wind,
    last: '',
    streak: 0,
    tier: 0,
    wide: 0,
    shrink: 0,
    smash: 0,
    double: false,
    hot: false,
    aiHot: false,
    time: 0,
    score: 0,
    done: false,
    rng,
  };
}

/** Where the ball will cross height `y` (walls, blocks, bumpers, portals and wind included), or its x now if it is going away. */
export function predict(s: State, y: number): number {
  const o = { bx: s.bx, by: s.by, vx: s.vx, vy: s.vy };
  const dt = 1 / 120;
  for (let t = 0; t < 4; t += dt) {
    if ((o.vy > 0 && o.by >= y) || (o.vy < 0 && o.by <= y) || !o.vy) return o.bx;
    fly(o, dt, s, s.time + t);
  }
  return o.bx;
}

/** Send the ball off from the middle, towards whoever conceded the last point. */
function launch(s: State) {
  const a = (s.rng.next() - 0.5) * (Math.PI / 3);
  s.speed = s.base;
  s.vx = Math.sin(a) * s.speed;
  s.vy = (s.serveDown ? 1 : -1) * Math.cos(a) * s.speed;
  s.rally = 0;
  s.aiHits = 0;
  s.aiPlanned = false;
  s.hot = s.aiHot = false;
  s.last = '';
  s.squeeze = 1;
  s.idle = 0;
}

/** Slide the rival paddle(s): twins split the court, the one on the ball's side goes for it. */
function slide(s: State, dt: number) {
  const v = s.ai.speed * dt;
  if (s.ax2 == null) {
    s.ax = clamp(s.ax + clamp(s.aiTarget - s.ax, -v, v), s.aw / 2, W - s.aw / 2);
    return;
  }
  const left = s.aiTarget < W / 2;
  const toL = left ? s.aiTarget : W / 4;
  const toR = left ? (W * 3) / 4 : s.aiTarget;
  s.ax = clamp(s.ax + clamp(toL - s.ax, -v, v), s.aw / 2, W / 2 - s.aw / 2);
  s.ax2 = clamp(s.ax2 + clamp(toR - s.ax2, -v, v), W / 2 + s.aw / 2, W - s.aw / 2);
}

/** The rival: once the ball heads its way it waits, then picks a spot (with an error) and slides there. */
function think(s: State, dt: number) {
  if (s.serve > 0 || s.vy > 0) {
    // Ball going away: drift back towards the middle.
    s.aiPlanned = false;
    s.aiWait = s.ai.react;
    s.aiTarget = W / 2 + (s.bx - W / 2) * 0.3;
  } else if (!s.aiPlanned) {
    s.aiWait -= dt;
    if (s.aiWait <= 0) {
      s.aiPlanned = true;
      // Faster balls make it sloppier, and a smash shot fools it badly.
      const err = (s.rng.next() + s.rng.next() - 1) * 2 * s.ai.error * (s.speed / s.base) * (s.hot ? 2.2 : 1);
      let aim = 0;
      if (s.rng.chance(s.ai.aim)) aim = (s.px < W / 2 ? -1 : 1) * s.aw * 0.35;
      s.aiTarget = predict(s, AI_Y + PADDLE_H + BALL_R) + err + aim;
    }
  }
  slide(s, dt);
}

/** Bounce off a paddle: the further from its centre, the steeper; a little faster each time. */
function paddleBounce(s: State, centre: number, width: number, up: boolean) {
  const rel = clamp((s.bx - centre) / (width / 2), -1, 1);
  const a = rel * MAX_ANGLE;
  // A smasher rival hits harder, up to a higher cap; a smash shot of yours flies at full tilt.
  const k = up ? SPEED_UP : SPEED_UP * s.ai.smash;
  const cap = s.base * (up || s.ai.smash === 1 ? SPEED_CAP : SPEED_CAP + 0.3);
  s.speed = Math.max(Math.min(s.speed * k, cap), Math.min(s.speed, cap));
  s.hot = s.aiHot = false;
  if (up && s.smash > 0) {
    s.smash--;
    s.hot = true;
    s.speed = s.base * SMASH_SPEED;
  }
  if (!up && s.kind === 'champion' && ++s.aiHits % 3 === 0) {
    s.aiHot = true;
    s.speed = Math.max(s.speed, s.base * CHAMP_SPEED);
  }
  if (s.kind === 'shrink') s.squeeze = Math.max(SQUEEZE_MIN, s.squeeze - SQUEEZE_STEP);
  s.vx = Math.sin(a) * s.speed;
  s.vy = (up ? -1 : 1) * Math.cos(a) * s.speed;
  s.idle = 0;
}

/** Turn a power on: a wide paddle, smash shots, a shrunken rival or a doubled next point. */
export function grant(s: State, p: Power) {
  if (p === 'wide') s.wide = WIDE_S;
  else if (p === 'shrink') s.shrink = SHRINK_S;
  else if (p === 'smash') s.smash += SMASH_N;
  else s.double = true;
}

/** Count combo steps; past a milestone, unlock its power. */
function addStreak(s: State, n: number, ev: Events) {
  s.streak += n;
  if (s.tier < STREAK_TIERS.length && s.streak >= STREAK_TIERS[s.tier]) {
    const p = TIER_POWERS[s.tier++];
    grant(s, p);
    ev.tier = s.tier;
    ev.unlocked = p;
  }
}

/** The rival paddle the ball is touching, if any (twins have two). */
function rivalAt(s: State): number | null {
  if (!(s.vy < 0 && s.by - BALL_R <= AI_Y + PADDLE_H && s.by > AI_Y)) return null;
  for (const x of s.ax2 == null ? [s.ax] : [s.ax, s.ax2]) if (Math.abs(s.bx - x) <= s.aw / 2 + BALL_R) return x;
  return null;
}

/** Someone scored: points (with the rally, a doubled point and the combo's pay), the end of the match, or the next serve. */
function scorePoint(s: State, out: 'you' | 'ai', ev: Events) {
  ev.point = out;
  if (out === 'you') {
    s.you++;
    s.score += Math.round((POINT + Math.min(s.rally, RALLY_CAP) * RALLY_POINTS) * (s.double ? 2 : 1) * (1 + COMBO_PAY * s.tier));
    s.double = false;
  } else {
    s.them++;
    s.streak = s.tier = 0;
  }
  if (s.you >= s.goal || s.them >= s.goal) {
    s.done = true;
    if (s.you >= s.goal) {
      s.score += (s.goal - s.them) * MARGIN_BONUS;
      ev.won = true;
    } else ev.over = true;
    return;
  }
  reserve(s, out === 'ai');
}

/** Back to the middle for a serve towards `down` (you) or up (the rival). */
function reserve(s: State, down: boolean) {
  s.serve = SERVE_S;
  s.serveDown = down;
  s.bx = W / 2;
  s.by = H / 2;
  s.vx = 0;
  s.vy = 0;
}

/** Advance the match by `dt` seconds. */
export function step(s: State, dt: number): Events {
  const ev: Events = {
    hit: '',
    wall: false,
    bump: null,
    warp: null,
    star: null,
    tier: 0,
    unlocked: null,
    point: '',
    won: false,
    over: false,
  };
  if (s.done) return ev;
  s.time += dt;
  s.wide = Math.max(0, s.wide - dt);
  s.shrink = Math.max(0, s.shrink - dt);
  // Paddles ease towards their width: powers, and the shrink kind's squeeze.
  const ease = Math.min(1, dt * 8);
  s.pw += (s.pw0 * ((1 + s.squeeze) / 2) * (s.wide > 0 ? WIDE_K : 1) - s.pw) * ease;
  s.aw += (s.aw0 * s.squeeze * (s.shrink > 0 ? SHRINK_K : 1) - s.aw) * ease;
  for (const t of s.targets) t.cool = Math.max(0, t.cool - dt);
  // Player paddle: towards the finger (fast, not instant), or at a steady speed with the keys.
  if (s.target != null) s.px += clamp(s.target - s.px, -DRAG_SPEED * dt, DRAG_SPEED * dt);
  else s.px += s.dir * KEY_SPEED * dt;
  s.px = clamp(s.px, s.pw / 2, W - s.pw / 2);
  think(s, dt);

  if (s.serve > 0) {
    s.serve -= dt;
    if (s.serve <= 0) {
      s.serve = 0;
      launch(s);
    }
    return ev;
  }
  // A ball nobody can reach any more (caught among blocks) is served again.
  if ((s.idle += dt) > STALE_S) {
    reserve(s, true);
    return ev;
  }

  // Sub-steps of at most half a ball radius, so the ball never tunnels through a paddle.
  const n = Math.max(1, Math.ceil((s.speed * dt) / (BALL_R / 2)));
  for (let i = 0; i < n; i++) {
    const hit = fly(s, dt / n, s, s.time);
    if (hit === 'wall') ev.wall = true;
    else if (hit && s.portals.includes(hit)) ev.warp = hit;
    else if (hit) ev.bump = hit;
    // Bonus stars: taken by a ball you sent; each comes back elsewhere a moment later.
    if (s.last === 'you')
      for (const t of s.targets)
        if (!t.cool && Math.hypot(s.bx - t.x, s.by - t.y) < t.r + BALL_R) {
          ev.star = { x: t.x, y: t.y };
          t.cool = 1.6;
          s.score += TARGET_POINTS;
          if (!s.layout) {
            const [p] = spots(s.rng, 1, 0, 30, 110, 290);
            if (p) Object.assign(t, p);
          }
          addStreak(s, 1, ev);
        }
    const rival = rivalAt(s);
    if (s.vy > 0 && s.by + BALL_R >= YOU_Y && s.by < YOU_Y + PADDLE_H && Math.abs(s.bx - s.px) <= s.pw / 2 + BALL_R) {
      paddleBounce(s, s.px, s.pw, true);
      s.by = YOU_Y - BALL_R;
      s.rally++;
      s.best = Math.max(s.best, s.rally);
      s.last = 'you';
      ev.hit = 'you';
      addStreak(s, 1, ev);
    } else if (rival != null) {
      paddleBounce(s, rival, s.aw, false);
      s.by = AI_Y + PADDLE_H + BALL_R;
      s.last = 'ai';
      ev.hit = 'ai';
    }
    const out = s.by - BALL_R > H ? 'ai' : s.by + BALL_R < 0 ? 'you' : '';
    if (out) {
      scorePoint(s, out, ev);
      return ev;
    }
  }
  return ev;
}

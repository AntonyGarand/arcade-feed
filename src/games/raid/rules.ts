/**
 * Sky Raid: a vertical scrolling shooter. The ship follows your finger and fires on its own; waves
 * from the level's script fly in, fire bullet patterns, and a boss closes the raid. Pure logic: the
 * card draws the state and feeds `step` the input.
 */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { Combo } from '../../kits/combo/combo';
import {
  buildLevel,
  curtainGapFor,
  curtainStepFor,
  H,
  LOOK_K,
  type BossSpec,
  type EType,
  type Fire,
  type KindId,
  type Path,
  type Pattern,
  RADIUS,
  SCROLL,
  type Spawn,
  type Wave,
  W,
} from './waves';

/** The ship's hit core (the drawn ship is bigger: only its glowing core counts). */
export const SHIP_R = 3.5;
const SHIP_Y = H - 60;
const TOP_Y = H * 0.32;
const BOTTOM_Y = H - 16;
const DRAG_SPEED = 560;
const KEY_SPEED = 200;
/** Auto-fire: seconds between volleys, shot speed, damage. */
const FIRE_GAP = 0.12;
const SHOT_V = 560;
const SHOT_R = 2.5;
/** Seconds of invulnerability after a hit, and how far a hit clears bullets around the ship. */
export const SAFE_S = 2;
const MERCY_R = 64;
/** Dying fliers only burst into bullets this far from the ship. */
const REVENGE_SAFE = 120;
export const LIFE_BONUS = 300;
export const livesFor = (d: Difficulty) => byLevel(d, [4, 3, 3, 3, 3]);
const bombsFor = (d: Difficulty) => byLevel(d, [2, 1, 1, 0, 0]);
export const MAX_BOMBS = 3;
/** Bullets allowed on screen at once. */
const bulletCapFor = (d: Difficulty) => byLevel(d, [60, 90, 130, 170, 220]);
/** Kamikaze dash speed. */
const diveSpeedFor = (d: Difficulty) => byLevel(d, [150, 170, 195, 215, 235]);
/** A kamikaze flashes this long before it dashes. */
export const DIVE_WARN = 0.5;
/** Enemies stop firing below this line (no point-blank shots). */
const FIRE_FLOOR = H * 0.62;
/** A bomb hits every enemy for this much, the boss for `BOMB_BOSS`. */
const BOMB_DMG = 12;
const BOMB_BOSS = 30;
/** Combo: seconds it lives after a kill; kills in a row that unlock a power. */
const COMBO_WINDOW = 2.2;
export const COMBO_TIERS = [6, 14, 24, 36, 50] as const;
const TIER_POWERS = ['spread', 'shield', 'bomb', 'spread', 'bomb'] as const;
export type Power = (typeof TIER_POWERS)[number];
export const SPREAD_S = 12;
export const parFor = (d: Difficulty) => byLevel(d, [40, 54, 62, 78, 95]);

export interface Enemy {
  type: EType;
  x: number;
  y: number;
  /** Velocity over the last step (for aiming and dodging). */
  vx: number;
  vy: number;
  r: number;
  hp: number;
  max: number;
  pts: number;
  path: Path;
  fire: Fire | null;
  fireIn: number;
  spin: number;
  /** Seconds alive, and the path's own clock (hold, warning). */
  t: number;
  pt: number;
  phase: number;
  x0: number;
  parent: Enemy | null;
  /** Wave it belongs to (-1: a boss minion). */
  wave: number;
  alive: boolean;
  /** Seconds since a shot hit it, for a flash. */
  hit: number;
  /** A seeded look (rock shape, tint). */
  seed: number;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  p: Pattern;
}

interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Boss {
  spec: BossSpec;
  x: number;
  y: number;
  hp: number;
  phase: number;
  t: number;
  fireIn: number[];
  spin: number[];
  minionIn: number;
  hit: number;
  alive: boolean;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  waves: Wave[];
  gap: number;
  /** Current wave, its clock, spawns out so far; `rest` counts down the gap before the next one. */
  wave: number;
  waveT: number;
  spawned: number;
  /** This wave's enemies by spawn index (escorts find their carrier here). */
  out: Enemy[];
  rest: number;
  enemies: Enemy[];
  bullets: Bullet[];
  shots: Shot[];
  boss: Boss | null;
  bossSpec: BossSpec;
  /** Centre of the curtains' gap, shared so every curtain lines up with the last. */
  gapX: number;
  px: number;
  py: number;
  /** Drag target, or held key directions. */
  target: { x: number; y: number } | null;
  kx: number;
  ky: number;
  cool: number;
  lives: number;
  safe: number;
  bombs: number;
  /** The player asked for a bomb: it goes off on the next step. */
  wantBomb: boolean;
  spread: number;
  shield: boolean;
  combo: Combo;
  score: number;
  kills: number;
  time: number;
  /** Ground scroll, for the backdrop. */
  scroll: number;
  rng: Rng;
}

export function createLevel(d: Difficulty, rng: Rng, kind?: KindId, only?: string): State {
  const plan = buildLevel(d, rng, kind, only);
  return {
    d,
    kind: plan.kind,
    waves: plan.waves,
    gap: plan.gap,
    wave: 0,
    waveT: 0,
    spawned: 0,
    out: [],
    rest: 1,
    enemies: [],
    bullets: [],
    shots: [],
    boss: null,
    bossSpec: plan.boss,
    gapX: W / 2,
    px: W / 2,
    py: SHIP_Y,
    target: null,
    kx: 0,
    ky: 0,
    cool: 0,
    lives: livesFor(d),
    safe: 0,
    bombs: bombsFor(d),
    wantBomb: false,
    spread: 0,
    shield: false,
    combo: new Combo({ tiers: COMBO_TIERS, window: COMBO_WINDOW }),
    score: 0,
    kills: 0,
    time: 0,
    scroll: 0,
    rng,
  };
}

interface Kill {
  x: number;
  y: number;
  type: EType | 'boss';
  pts: number;
}

export interface StepEvents {
  kills: Kill[];
  /** Hits that didn't finish their target. */
  dents: { x: number; y: number }[];
  fired: boolean;
  hurt: boolean;
  /** The shield took a hit instead of the ship. */
  blocked: boolean;
  bombed: boolean;
  /** Combo count after a kill this step (0: none), a milestone reached and what it unlocked. */
  combo: number;
  tier: number;
  power: Power | null;
  /** A new wave started (its index), the boss arrived or changed phase. */
  wave: number;
  boss: 'in' | 'phase' | null;
  /** Kamikazes that started their dash. */
  dives: { x: number; y: number }[];
  curtain: boolean;
  cleared: boolean;
  over: boolean;
}

const newEvents = (): StepEvents => ({
  kills: [],
  dents: [],
  fired: false,
  hurt: false,
  blocked: false,
  bombed: false,
  combo: 0,
  tier: 0,
  power: null,
  wave: -1,
  boss: null,
  dives: [],
  curtain: false,
  cleared: false,
  over: false,
});

function spawn(s: State, sp: Spawn, wave: number): Enemy {
  const host = sp.path.k === 'orbit' ? (s.out[sp.path.of] ?? null) : null;
  const e: Enemy = {
    type: sp.type,
    x: sp.x,
    y: sp.y,
    vx: 0,
    vy: 0,
    r: RADIUS[sp.type],
    hp: sp.hp,
    max: sp.hp,
    pts: sp.pts,
    path: sp.path,
    fire: sp.fire,
    fireIn: sp.fire?.delay ?? 0,
    spin: s.rng.next() * Math.PI * 2,
    t: 0,
    pt: 0,
    phase: 0,
    x0: sp.x,
    parent: host,
    wave,
    alive: true,
    hit: 1,
    seed: s.rng.next(),
  };
  s.enemies.push(e);
  return e;
}

/** Fire one volley of `f` from (x, y); `spin` carries a ring's or spiral's turning angle. */
function emit(s: State, x: number, y: number, f: Fire, spin: number, ev: StepEvents): number {
  const cap = bulletCapFor(s.d);
  const push = (a: number, r = 3.5) => {
    if (s.bullets.length < cap) s.bullets.push({ x, y, vx: Math.cos(a) * f.speed, vy: Math.sin(a) * f.speed, r, p: f.p });
  };
  const burst = (base: number) => {
    for (let i = 0; i < f.n; i++) push(base + (f.n > 1 ? (i / (f.n - 1) - 0.5) * f.spread : 0));
  };
  switch (f.p) {
    case 'aimed':
      burst(Math.atan2(s.py - y, s.px - x));
      return spin;
    case 'fan':
      burst(Math.PI / 2);
      return spin;
    case 'ring':
      for (let i = 0; i < f.n; i++) push(spin + (i * Math.PI * 2) / f.n, 4);
      return spin + Math.PI / f.n;
    case 'spiral':
      for (let i = 0; i < f.n; i++) push(spin + (i * Math.PI * 2) / f.n, 3);
      return spin + f.turn;
    case 'curtain': {
      // A row across the field with one gap, a short hop from the last one's.
      const gw = curtainGapFor(s.d);
      const hop = Math.min(70, f.every * 60);
      s.gapX = Math.max(gw / 2 + 6, Math.min(W - gw / 2 - 6, s.gapX + (s.rng.next() * 2 - 1) * hop));
      const st = curtainStepFor(s.d);
      for (let bx = 6; bx < W; bx += st)
        if (Math.abs(bx - s.gapX) > gw / 2 && s.bullets.length < cap)
          s.bullets.push({ x: bx, y, vx: 0, vy: f.speed, r: 3.5, p: 'curtain' });
      ev.curtain = true;
      return spin;
    }
    default:
      return spin;
  }
}

function movePath(s: State, e: Enemy, dt: number, ev: StepEvents) {
  const p = e.path;
  e.pt += dt;
  switch (p.k) {
    case 'line':
      e.x += p.vx * dt;
      e.y += p.vy * dt;
      break;
    case 'sine':
      e.y += p.vy * dt;
      e.x = e.x0 + p.amp * Math.sin(p.f * e.t);
      break;
    case 'stop':
      if (e.phase === 0) {
        e.y += Math.max(40, (p.y - e.y) * 3) * dt;
        if (e.y >= p.y) {
          e.y = p.y;
          e.phase = 1;
          e.pt = 0;
        }
      } else if (e.phase === 1) {
        if (e.pt >= p.hold) e.phase = 2;
      } else {
        e.x += p.exit * 120 * dt;
        e.y += (p.exit ? 25 : 95) * dt;
      }
      break;
    case 'dive':
      if (e.phase === 0) {
        e.y += Math.max(60, (p.y - e.y) * 3) * dt;
        if (e.y >= p.y) {
          e.phase = 1;
          e.pt = 0;
        }
      } else if (e.phase === 1) {
        if (e.pt >= DIVE_WARN) {
          // Dash at where the ship is now, and keep going.
          const a = Math.atan2(s.py - e.y, s.px - e.x);
          const v = diveSpeedFor(s.d);
          e.path = { k: 'line', vx: Math.cos(a) * v, vy: Math.sin(a) * v };
          ev.dives.push({ x: e.x, y: e.y });
        }
      }
      break;
    case 'ground':
      e.y += SCROLL * dt;
      break;
    case 'orbit': {
      const h = e.parent;
      if (!h?.alive) {
        // Its carrier is gone: it turns kamikaze.
        e.path = { k: 'dive', y: e.y };
        e.phase = 1;
        e.pt = 0;
        break;
      }
      const a = p.a + e.t * 1.7;
      e.x = h.x + Math.cos(a) * p.r;
      e.y = h.y + Math.sin(a) * p.r * 0.75;
      break;
    }
    default:
      break;
  }
}

/** True once the enemy has left the field for good. */
const offField = (e: Enemy) => e.y > H + 40 || (e.t > 2 && (e.y < -50 || e.x < -50 || e.x > W + 50));

/** Hurt the ship (or pop its shield). True when it's the last life. */
function hurt(s: State, ev: StepEvents): boolean {
  s.combo.break();
  const clear = (r: number) => (s.bullets = s.bullets.filter((b) => Math.hypot(b.x - s.px, b.y - s.py) > r));
  if (s.shield) {
    s.shield = false;
    s.safe = 0.8;
    ev.blocked = true;
    clear(MERCY_R);
    return false;
  }
  s.lives--;
  s.safe = SAFE_S;
  s.spread = 0;
  ev.hurt = true;
  clear(MERCY_R);
  if (s.lives <= 0) {
    ev.over = true;
    return true;
  }
  return false;
}

/** A combo power. */
export function grant(s: State, p: Power) {
  if (p === 'spread') s.spread = SPREAD_S;
  else if (p === 'shield') s.shield = true;
  else s.bombs = Math.min(MAX_BOMBS, s.bombs + 1);
}

function scoreKill(s: State, ev: StepEvents, x: number, y: number, type: Kill['type'], pts: number) {
  s.score += pts;
  s.kills++;
  ev.kills.push({ x, y, type, pts });
  const tier = s.combo.hit();
  ev.combo = s.combo.count;
  if (tier && tier <= TIER_POWERS.length) {
    ev.tier = tier;
    ev.power = TIER_POWERS[tier - 1];
    grant(s, ev.power);
  }
}

function damage(s: State, e: Enemy, n: number, ev: StepEvents) {
  e.hp -= n;
  e.hit = 0;
  if (e.hp > 0) {
    ev.dents.push({ x: e.x, y: e.y });
    return;
  }
  e.alive = false;
  scoreKill(s, ev, e.x, e.y, e.type, e.pts);
  // From Expert up, small fliers burst into a slow ring as they die (never close to the ship).
  if (s.d >= 4 && (e.type === 'dart' || e.type === 'kamikaze') && e.y > 0 && Math.hypot(e.x - s.px, e.y - s.py) > REVENGE_SAFE) {
    const count = s.d >= 5 ? 8 : 6;
    emit(s, e.x, e.y, { p: 'ring', every: 1, n: count, spread: 0, speed: 72, delay: 0, turn: 0, gx: 0 }, e.seed * Math.PI, ev);
  }
}

function damageBoss(s: State, b: Boss, n: number, ev: StepEvents) {
  b.hp -= n;
  b.hit = 0;
  const phase = Math.min(2, Math.floor((3 * (b.spec.hp - Math.max(0, b.hp))) / b.spec.hp));
  if (phase > b.phase && b.hp > 0) {
    b.phase = phase;
    b.fireIn = b.spec.phases[phase].map((f) => f.delay);
    ev.boss = 'phase';
  }
  if (b.hp <= 0) {
    b.alive = false;
    // Its minions go down with it.
    for (const e of s.enemies) if (e.alive && e.wave < 0) e.alive = false;
    s.bullets = [];
    scoreKill(s, ev, b.x, b.y, 'boss', b.spec.pts);
  } else ev.dents.push({ x: b.x, y: b.y + b.spec.h });
}

/** Set off a bomb: every enemy bullet vanishes, every enemy and the boss take a big hit. */
function bomb(s: State, ev: StepEvents): boolean {
  if (s.bombs <= 0) return false;
  s.bombs--;
  s.bullets = [];
  s.safe = Math.max(s.safe, 1);
  ev.bombed = true;
  for (const e of s.enemies) if (e.alive && e.y > -10) damage(s, e, BOMB_DMG, ev);
  if (s.boss?.alive && s.boss.y > 0) damageBoss(s, s.boss, BOMB_BOSS, ev);
  return true;
}

/** Advance the waves: spawn what's due, end a wave when it's over, then bring in the boss. */
function runWaves(s: State, dt: number, ev: StepEvents) {
  if (s.wave >= s.waves.length) {
    if (!s.boss && !s.enemies.some((e) => e.alive)) {
      const spec = s.bossSpec;
      s.boss = {
        spec,
        x: W / 2,
        y: -spec.h - 10,
        hp: spec.hp,
        phase: 0,
        t: 0,
        fireIn: spec.phases[0].map((f) => f.delay + 1),
        spin: [0, 0, 0],
        minionIn: 3,
        hit: 1,
        alive: true,
      };
      ev.boss = 'in';
    }
    return;
  }
  if (s.rest > 0) {
    s.rest -= dt;
    if (s.rest <= 0) ev.wave = s.wave;
    return;
  }
  const w = s.waves[s.wave];
  s.waveT += dt;
  while (s.spawned < w.spawns.length && w.spawns[s.spawned].t <= s.waveT) s.out.push(spawn(s, w.spawns[s.spawned++], s.wave));
  const done = s.spawned >= w.spawns.length && !s.enemies.some((e) => e.alive && e.wave === s.wave);
  if (done || s.waveT >= w.len) {
    s.wave++;
    s.waveT = 0;
    s.spawned = 0;
    s.out = [];
    s.rest = done ? s.gap : s.gap * 0.5;
  }
}

function runBoss(s: State, b: Boss, dt: number, ev: StepEvents) {
  b.t += dt;
  b.hit += dt;
  const spec = b.spec;
  const home = 74 + spec.h;
  if (b.y < home) {
    b.y = Math.min(home, b.y + 55 * dt);
    return;
  }
  const sway = W / 2 - spec.w - 12;
  b.x = W / 2 + sway * Math.sin(b.t * (0.42 + b.phase * 0.12));
  b.y = home + Math.sin(b.t * 0.9) * 10;
  spec.phases[b.phase].forEach((f, i) => {
    b.fireIn[i] -= dt;
    if (b.fireIn[i] <= 0) {
      b.fireIn[i] += f.every;
      b.spin[i] = emit(s, b.x + f.gx, b.y + spec.h * 0.6, f, b.spin[i], ev);
    }
  });
  if (spec.minions) {
    b.minionIn -= dt;
    if (b.minionIn <= 0) {
      b.minionIn = spec.minions;
      const side = s.rng.chance(0.5) ? -1 : 1;
      spawn(s, { t: 0, type: 'kamikaze', x: b.x + side * spec.w, y: b.y, path: { k: 'dive', y: b.y + 40 }, fire: null, hp: 1, pts: 0 }, -1);
    }
  }
}

/** Advance the raid by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev = newEvents();
  s.time += dt;
  s.scroll += SCROLL * dt;
  s.cool -= dt;
  s.safe = Math.max(0, s.safe - dt);
  s.spread = Math.max(0, s.spread - dt);
  s.combo.update(dt);

  // Ship.
  if (s.target) {
    const dx = s.target.x - s.px;
    const dy = s.target.y - s.py;
    const dist = Math.hypot(dx, dy);
    const m = dist > 0 ? Math.min(dist, DRAG_SPEED * dt) / dist : 0;
    s.px += dx * m;
    s.py += dy * m;
  } else {
    const k = s.kx && s.ky ? Math.SQRT1_2 : 1;
    s.px += s.kx * KEY_SPEED * k * dt;
    s.py += s.ky * KEY_SPEED * k * dt;
  }
  s.px = Math.max(10, Math.min(W - 10, s.px));
  s.py = Math.max(TOP_Y, Math.min(BOTTOM_Y, s.py));

  // Auto-fire: twin shots, plus an angled pair with the spread.
  if (s.cool <= 0) {
    s.cool += FIRE_GAP;
    if (s.cool < 0) s.cool = FIRE_GAP;
    for (const dx of [-5, 5]) s.shots.push({ x: s.px + dx, y: s.py - 10, vx: 0, vy: -SHOT_V });
    if (s.spread > 0)
      for (const a of [-0.2, 0.2]) s.shots.push({ x: s.px, y: s.py - 8, vx: Math.sin(a) * SHOT_V, vy: -Math.cos(a) * SHOT_V });
    ev.fired = true;
  }

  if (s.wantBomb) {
    s.wantBomb = false;
    bomb(s, ev);
  }
  runWaves(s, dt, ev);
  const boss = s.boss?.alive ? s.boss : null;
  if (boss) runBoss(s, boss, dt, ev);

  for (const e of s.enemies) {
    if (!e.alive) continue;
    const x = e.x;
    const y = e.y;
    e.t += dt;
    e.hit += dt;
    movePath(s, e, dt, ev);
    e.vx = (e.x - x) / dt;
    e.vy = (e.y - y) / dt;
    if (e.fire && e.y > 6 && e.y < FIRE_FLOOR && e.x > 0 && e.x < W) {
      e.fireIn -= dt;
      if (e.fireIn <= 0) {
        e.fireIn += e.fire.every;
        e.spin = emit(s, e.x, e.y + e.r * 0.5, e.fire, e.spin, ev);
      }
    }
    if (offField(e)) e.alive = false;
  }

  // Your shots.
  for (const sh of s.shots) {
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
  }
  s.shots = s.shots.filter((sh) => {
    if (sh.y < -10 || sh.x < -10 || sh.x > W + 10) return false;
    for (const e of s.enemies)
      if (e.alive && e.y > -e.r && Math.hypot(sh.x - e.x, sh.y - e.y) < e.r * LOOK_K + SHOT_R) {
        damage(s, e, 1, ev);
        return false;
      }
    const b = s.boss;
    if (b?.alive && b.y > -b.spec.h && Math.abs(sh.x - b.x) < b.spec.w && Math.abs(sh.y - b.y) < b.spec.h) {
      damageBoss(s, b, 1, ev);
      return false;
    }
    return true;
  });

  // Enemy bullets: move, and hit the ship's core.
  for (const bl of s.bullets) {
    bl.x += bl.vx * dt;
    bl.y += bl.vy * dt;
  }
  s.bullets = s.bullets.filter((bl) => bl.y < H + 10 && bl.y > -30 && bl.x > -10 && bl.x < W + 10);
  if (s.safe <= 0 && s.bullets.some((bl) => Math.hypot(bl.x - s.px, bl.y - s.py) < SHIP_R + bl.r * 0.8)) {
    if (hurt(s, ev)) return ev;
  }
  // Rams: any airborne enemy touching the ship.
  if (s.safe <= 0)
    for (const e of s.enemies)
      if (e.alive && e.path.k !== 'ground' && Math.hypot(e.x - s.px, e.y - s.py) < SHIP_R + e.r * 0.75) {
        damage(s, e, 6, ev);
        if (hurt(s, ev)) return ev;
        break;
      }
  if (s.safe <= 0 && boss && Math.abs(boss.x - s.px) < boss.spec.w && Math.abs(boss.y - s.py) < boss.spec.h) {
    if (hurt(s, ev)) return ev;
  }
  s.enemies = s.enemies.filter((e) => e.alive);

  if (s.boss && !s.boss.alive) {
    s.score += s.lives * LIFE_BONUS;
    ev.cleared = true;
  }
  return ev;
}

import { byLevel } from '../../core/types';
import {
  BLOCK,
  type Boss,
  bossGapFor,
  CELL_H,
  CELL_W,
  type Critter,
  CRITTER_R,
  diveGapFor,
  diversAtOnce,
  diveVFor,
  enemyShotsFor,
  enemyShotVFor,
  fireGapFor,
  H,
  MARGIN,
  parFor,
  reserveGapFor,
  type Shield,
  SHIELD_COLS,
  SHIELD_CYCLE,
  SHIELD_ROWS,
  SHIELD_Y,
  shotsFor,
  type State,
  STEP_X,
  tickFor,
  W,
} from './level';

export {
  BLOCK,
  bossHpFor,
  CELL_W,
  colsFor,
  COMBO_TIERS,
  comboWindow,
  createLevel,
  type Critter,
  CRITTER_R,
  fireGapFor,
  formationPoints,
  H,
  KINDS,
  type KindId,
  livesFor,
  offered,
  parFor,
  rowsFor,
  SHIELD_COLS,
  SHIELD_Y,
  type State,
  tickFor,
  TWISTS,
  type TwistId,
  twistsFor,
  W,
} from './level';

const STEP_DOWN = 12;
/** Cannon: centre line, half width, speeds. */
export const CANNON_Y = 372;
export const CANNON_HW = 13;
const KEY_SPEED = 190;
const DRAG_SPEED = 420;
const SHOT_V = 400;
const FIRE_GAP = 0.22;
/** Sideways speed of the two outer shots of a spread. */
const SPREAD_VX = 80;
/** Shots: half width and half length (player), length (enemy). */
export const SHOT_HW = 1.5;
export const SHOT_HL = 6;
/** The formation wins if its lowest critter gets this low. */
export const LAND_Y = 338;
const SAFE_S = 1.6;
/** Clear bonus: per life left, per second under par. */
export const LIFE_BONUS = 200;
export const TIME_POINTS = 10;
/** The mothership: its centre line and half size. */
export const BOSS_Y = 22;
export const BOSS_HW = 22;
export const BOSS_HH = 9;
/** What each combo milestone unlocks, in order. */
const TIER_POWERS = ['rapid', 'spread', 'guard', 'bomb', 'spread'] as const;
/** Each combo milestone reached adds this much to every critter's points (×1.25, ×1.5…). */
export const COMBO_PAY = 0.25;
/** Seconds rapid fire and spread shot last. */
export const RAPID_S = 8;
export const SPREAD_S = 8;
/** A mini's half size (the two halves of a splitter). */
export const MINI_R = 7;

export type Power = (typeof TIER_POWERS)[number];

/** Where a critter's formation slot is. */
const slotAt = (s: State, k: Critter) => ({ x: s.ox + (k.c + 0.5) * CELL_W, y: s.oy + (k.r + 0.5) * CELL_H });
/** Centre of a critter in world units (its own spot while diving). */
export const critterAt = (s: State, k: Critter) => (k.dive ? { x: k.dive.x, y: k.dive.y } : slotAt(s, k));
export const shieldCell = (sh: Shield, i: number) => ({
  x: sh.x + (i % SHIELD_COLS) * BLOCK,
  y: SHIELD_Y + Math.floor(i / SHIELD_COLS) * BLOCK,
});
export const aliveCount = (s: State) => s.critters.filter((k) => k.alive).length;
/** Targets left: critters, reserves still to come, plus the mothership while it flies. */
export const leftCount = (s: State) => aliveCount(s) + s.reserves.length + (s.boss && s.boss.hp > 0 ? 1 : 0);
/** A shield bearer's shield is up (it flickers, each column on its own beat). */
export const shieldUp = (s: State, k: Critter, at = s.time) => k.type === 'shielded' && (at + k.c * 0.41) % SHIELD_CYCLE < SHIELD_CYCLE / 2;
const radius = (k: Critter) => (k.type === 'mini' ? MINI_R : CRITTER_R);

/** Seconds per march tick now: from the full pace up to about three times faster for the last critter. */
export const tickNow = (s: State) =>
  tickFor(s.d) * s.tickK * (0.3 + 0.7 * (aliveCount(s) / Math.max(1, s.critters.filter((k) => k.type !== 'mini').length)));

/** Fire a shot from the cannon if one is allowed (rapid fire: twice as often, two more in the air). */
function shoot(s: State) {
  const max = shotsFor(s.d) + (s.rapid > 0 ? 2 : 0);
  if (s.cool > 0 || s.shots.filter((b) => !b.side).length >= max) return false;
  s.cool = FIRE_GAP * (s.rapid > 0 ? 0.5 : 1);
  s.shots.push({ x: s.px, y: CANNON_Y - 10, vx: 0, vy: -SHOT_V });
  if (s.spread > 0) for (const side of [-1, 1]) s.shots.push({ x: s.px, y: CANNON_Y - 10, vx: side * SPREAD_VX, vy: -SHOT_V, side: true });
  return true;
}

/** Knock out the shield cell under (x, y), if any. */
function hitShield(s: State, x: number, y: number): boolean {
  for (const sh of s.shields) {
    if (x < sh.x || x >= sh.x + SHIELD_COLS * BLOCK || y < SHIELD_Y || y >= SHIELD_Y + SHIELD_ROWS * BLOCK) continue;
    const i = Math.floor((y - SHIELD_Y) / BLOCK) * SHIELD_COLS + Math.floor((x - sh.x) / BLOCK);
    if (sh.cells[i]) {
      sh.cells[i] = false;
      return true;
    }
  }
  return false;
}

/** The lowest living critter of each column still in formation (the ones that can shoot). */
export function shooters(s: State): Critter[] {
  const low = new Map<number, Critter>();
  for (const k of s.critters) if (k.alive && !k.dive && (low.get(k.c)?.r ?? -1) < k.r) low.set(k.c, k);
  return [...low.values()];
}

/** A critter popped (or the cannon or the mothership was hit) here, for the card's effects. */
interface Pop {
  x: number;
  y: number;
  /** Look of the critter; -1 for the cannon, -2 for the mothership. */
  k: number;
  /** Points it scored (0 for the cannon, or a hit that didn't finish it). */
  pts: number;
  /** Still alive after the hit (armour, mothership, a raised shield). */
  dent?: boolean;
  /** A raised shield turned the shot away. */
  blocked?: boolean;
}

export interface StepEvents {
  pops: Pop[];
  hit: boolean;
  hurt: boolean;
  /** The guard bubble took a hit instead of the cannon. */
  blocked: boolean;
  fired: boolean;
  /** Combo count after a hit this step (0: no hit). */
  combo: number;
  /** A combo milestone reached this step (1-based) and what it unlocked. */
  tier: number;
  power: Power | null;
  /** A critter peeled off to dive. */
  dove: boolean;
  /** A splitter burst into two minis; a reserve flew in. */
  split: boolean;
  reserve: boolean;
  cleared: boolean;
  over: boolean;
}

/** March one tick: sideways, or down and turn around at an edge. */
function march(s: State) {
  s.pose ^= 1;
  const live = s.critters.filter((k) => k.alive && k.type !== 'mini');
  // Nothing in formation (all diving or flying in): the empty formation holds still.
  if (!live.some((k) => !k.dive)) return;
  const lo = Math.min(...live.map((k) => k.c));
  const hi = Math.max(...live.map((k) => k.c));
  // Only the wall ahead turns the formation: it can never step down two ticks in a row.
  const ahead = s.dir < 0 ? s.ox + lo * CELL_W : s.ox + (hi + 1) * CELL_W;
  if (s.dir < 0 ? ahead - STEP_X < MARGIN : ahead + STEP_X > W - MARGIN) {
    s.oy += STEP_DOWN;
    s.dir = -s.dir;
  } else s.ox += s.dir * STEP_X;
  // Critters chew through the shields they walk over.
  for (const k of live) {
    if (k.dive) continue;
    const p = slotAt(s, k);
    if (p.y + CRITTER_R < SHIELD_Y) continue;
    for (const sh of s.shields)
      sh.cells.forEach((on, i) => {
        const b = shieldCell(sh, i);
        if (on && Math.abs(b.x + BLOCK / 2 - p.x) < CRITTER_R + BLOCK / 2 && Math.abs(b.y + BLOCK / 2 - p.y) < CRITTER_R + BLOCK / 2)
          sh.cells[i] = false;
      });
  }
}

/** Points scored now: the combo's milestones pay extra. */
const pay = (s: State, pts: number) => Math.round(pts * (1 + COMBO_PAY * s.combo.tier));

/** Turn a combo power on. */
export function grant(s: State, p: Power, ev?: StepEvents) {
  if (p === 'rapid') s.rapid = RAPID_S;
  else if (p === 'spread') s.spread = SPREAD_S;
  else if (p === 'guard') s.guard = true;
  else {
    // Smart bomb: the lowest row still in formation goes up in smoke, and every enemy shot with it.
    s.bombs = [];
    const live = s.critters.filter((k) => k.alive && !k.dive);
    if (!live.length) return;
    const low = Math.max(...live.map((k) => k.r));
    for (const k of live)
      if (k.r === low) {
        k.alive = false;
        const pts = k.pts + 2 * k.split;
        s.score += pts;
        ev?.pops.push({ ...critterAt(s, k), k: k.k, pts });
      }
  }
}

/** The cannon takes a hit (or its guard bubble does). True when it's the last heart. */
function hurt(s: State, ev: StepEvents): boolean {
  s.combo.break();
  if (s.guard) {
    s.guard = false;
    s.safe = SAFE_S / 2;
    ev.blocked = true;
    return false;
  }
  s.lives--;
  s.safe = SAFE_S;
  ev.hurt = true;
  ev.pops.push({ x: s.px, y: CANNON_Y, k: -1, pts: 0 });
  if (s.lives <= 0) {
    ev.over = true;
    return true;
  }
  return false;
}

/** A hit landed: count the combo and fire its milestone. */
function scoreHit(s: State, ev: StepEvents) {
  const tier = s.combo.hit();
  ev.combo = s.combo.count;
  if (tier && tier <= TIER_POWERS.length) {
    const p = TIER_POWERS[tier - 1];
    ev.tier = tier;
    ev.power = p;
    grant(s, p, ev);
  }
}

/** A splitter bursts: two minis dive from where it was. */
function burst(s: State, k: Critter, x: number, y: number, ev: StepEvents) {
  for (const side of [-1, 1])
    s.critters.push({
      c: k.c,
      r: k.r,
      k: k.k,
      type: 'mini',
      hp: 1,
      pts: k.split,
      split: 0,
      alive: true,
      dive: { x: Math.max(MINI_R, Math.min(W - MINI_R, x + side * 9)), y, t: side, back: false },
    });
  ev.split = true;
}

/** Divers peel off, swoop at the cannon, and fly back in from the top if they miss (minis just dive again). */
function moveDivers(s: State, dt: number, ev: StepEvents): boolean {
  s.diveIn -= dt;
  const diving = s.critters.filter((k) => k.alive && k.dive);
  if (s.diveIn <= 0) {
    s.diveIn = diveGapFor(s.d) * (0.7 + s.rng.next() * 0.6);
    const ready = s.critters.filter((k) => k.alive && !k.dive && k.type === 'diver');
    if (ready.length && diving.filter((k) => k.type !== 'mini').length < diversAtOnce(s.d)) {
      const k = s.rng.pick(ready);
      k.dive = { ...slotAt(s, k), t: 0, back: false };
      ev.dove = true;
    }
  }
  const v = diveVFor(s.d);
  for (const k of diving) {
    const dv = k.dive!;
    dv.t += dt;
    if (dv.back) {
      // Home in on the slot, which keeps marching.
      const to = slotAt(s, k);
      const dx = to.x - dv.x;
      const dy = to.y - dv.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) k.dive = null;
      else {
        const m = Math.min(dist, 170 * dt) / dist;
        dv.x += dx * m;
        dv.y += dy * m;
      }
      continue;
    }
    // Swoop: drift towards the cannon with a weave (minis a little slower).
    const mini = k.type === 'mini';
    dv.y += v * (mini ? 0.72 : 1) * dt;
    dv.x += Math.max(-75 * dt, Math.min(75 * dt, s.px - dv.x)) + Math.cos(dv.t * 5) * 60 * dt;
    dv.x = Math.max(CRITTER_R, Math.min(W - CRITTER_R, dv.x));
    if (s.safe <= 0 && Math.abs(dv.x - s.px) < CANNON_HW + radius(k) * 0.6 && Math.abs(dv.y - CANNON_Y) < radius(k) + 6) {
      // It rams the cannon and is gone.
      k.alive = false;
      ev.pops.push({ x: dv.x, y: dv.y, k: k.k, pts: 0 });
      if (hurt(s, ev)) return true;
    } else if (dv.y > H + CRITTER_R) {
      if (mini) Object.assign(dv, { y: -CRITTER_R * 2, x: 20 + s.rng.next() * (W - 40) });
      else Object.assign(dv, { y: -CRITTER_R * 2, back: true });
    }
  }
  return false;
}

/** Reserves: now and then one flies in from the top to fill the lowest hole in the formation. */
function moveReserves(s: State, dt: number, ev: StepEvents) {
  if (!s.reserves.length) return;
  s.reserveIn -= dt;
  if (aliveCount(s) <= 3) s.reserveIn = Math.min(s.reserveIn, 1);
  if (s.reserveIn > 0) return;
  const taken = (c: number, r: number) => s.critters.some((q) => q.alive && q.type !== 'mini' && q.c === c && q.r === r);
  // A cleared side column may have marched past the wall: nothing flies in there.
  const inside = (c: number) => s.ox + c * CELL_W >= MARGIN && s.ox + (c + 1) * CELL_W <= W - MARGIN;
  const holes = s.critters.filter((q) => !q.alive && q.type !== 'mini' && inside(q.c) && !taken(q.c, q.r));
  if (!holes.length) return;
  s.reserveIn = reserveGapFor(s.d);
  const k = s.reserves.shift()!;
  // The lowest hole, as long as it leaves room to react; near the ground, the highest one.
  const safe = holes.filter((q) => slotAt(s, q).y + CRITTER_R < LAND_Y - 100);
  const r = safe.length ? Math.max(...safe.map((q) => q.r)) : Math.min(...holes.map((q) => q.r));
  const hole = holes.find((q) => q.r === r)!;
  Object.assign(k, { c: hole.c, r: hole.r });
  k.dive = { x: slotAt(s, k).x, y: -CRITTER_R * 2, t: 0, back: true };
  s.critters.push(k);
  ev.reserve = true;
}

/** The mothership glides over the formation and drops a fan of three shots now and then. */
function moveBoss(s: State, b: Boss, dt: number) {
  b.x += b.dir * byLevel(s.d, [40, 45, 52, 60, 68]) * dt;
  if (b.x < BOSS_HW + 4 || b.x > W - BOSS_HW - 4) {
    b.dir = -b.dir;
    b.x = Math.max(BOSS_HW + 4, Math.min(W - BOSS_HW - 4, b.x));
  }
  b.fireIn -= dt;
  if (b.fireIn <= 0) {
    b.fireIn = bossGapFor(s.d) * (0.8 + s.rng.next() * 0.4);
    const vy = enemyShotVFor(s.d) * 0.9;
    for (const vx of [-35, 0, 35]) s.bombs.push({ x: b.x, y: BOSS_Y + BOSS_HH, vx, vy });
  }
}

/** Enemy fire: a seeded shooter, often the one nearest above the cannon; snipers aim. */
function enemyFire(s: State, dt: number) {
  s.bombIn -= dt;
  if (s.bombIn > 0) return;
  s.bombIn = fireGapFor(s.d) * s.fireK * (0.6 + s.rng.next() * 0.8);
  const can = shooters(s);
  if (!can.length || s.bombs.length >= enemyShotsFor(s.d) + s.moreShots) return;
  let k = s.rng.pick(can);
  if (s.rng.chance(0.4)) {
    const near = [...can].sort((a, b) => Math.abs(critterAt(s, a).x - s.px) - Math.abs(critterAt(s, b).x - s.px));
    k = near[0];
  }
  const p = critterAt(s, k);
  const vy = enemyShotVFor(s.d) * (0.9 + s.rng.next() * 0.2);
  // A sniper leads its shot at where the cannon is now (slanted at most one in two).
  const t = Math.max(0.1, (CANNON_Y - p.y) / vy);
  const vx = k.type === 'sniper' ? Math.max(-vy / 2, Math.min(vy / 2, (s.px - p.x) / t)) : 0;
  s.bombs.push({ x: p.x, y: p.y + CRITTER_R, vx, vy });
}

/** A player shot reached critter `k` at `p`: a raised shield turns it away, armour dents, else it pops. */
function hitCritter(s: State, k: Critter, p: { x: number; y: number }, ev: StepEvents) {
  if (shieldUp(s, k)) {
    // The shield holds; the shot is wasted (the combo keeps ticking down, but doesn't break).
    ev.pops.push({ ...p, k: k.k, pts: 0, dent: true, blocked: true });
    return;
  }
  ev.hit = true;
  if (--k.hp > 0) ev.pops.push({ ...p, k: k.k, pts: 0, dent: true });
  else {
    k.alive = false;
    // A diver shot mid-swoop is worth double.
    const pts = pay(s, k.dive && !k.dive.back && k.type !== 'mini' ? k.pts * 2 : k.pts);
    s.score += pts;
    ev.pops.push({ ...p, k: k.k, pts });
    k.dive = null;
    if (k.type === 'splitter') burst(s, k, p.x, p.y, ev);
  }
  scoreHit(s, ev);
}

/** Advance the game by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = {
    pops: [],
    hit: false,
    hurt: false,
    blocked: false,
    fired: false,
    combo: 0,
    tier: 0,
    power: null,
    dove: false,
    split: false,
    reserve: false,
    cleared: false,
    over: false,
  };
  s.time += dt;
  s.cool -= dt;
  s.safe = Math.max(0, s.safe - dt);
  s.rapid = Math.max(0, s.rapid - dt);
  s.spread = Math.max(0, s.spread - dt);
  s.combo.update(dt);

  // Cannon.
  if (s.target != null) {
    const d = s.target - s.px;
    s.px += Math.sign(d) * Math.min(Math.abs(d), DRAG_SPEED * dt);
  } else s.px += s.kdir * KEY_SPEED * dt;
  s.px = Math.max(CANNON_HW + 2, Math.min(W - CANNON_HW - 2, s.px));
  if (s.fire && shoot(s)) ev.fired = true;

  // Formation.
  s.tick -= dt;
  if (s.tick <= 0 && aliveCount(s)) {
    march(s);
    s.tick += tickNow(s);
  }
  if (moveDivers(s, dt, ev)) return ev;
  moveReserves(s, dt, ev);
  const boss = s.boss && s.boss.hp > 0 ? s.boss : null;
  if (boss) moveBoss(s, boss, dt);
  enemyFire(s, dt);

  // Player shots: shields, then critters, the mothership, then off the top.
  for (let i = s.shots.length - 1; i >= 0; i--) {
    const b = s.shots[i];
    let gone = false;
    for (let h = 0; h < 3 && !gone; h++) {
      b.x += (b.vx * dt) / 3;
      b.y += (b.vy * dt) / 3;
      if (hitShield(s, b.x, b.y - SHOT_HL)) gone = true;
      for (const k of s.critters) {
        if (gone || !k.alive) continue;
        const p = critterAt(s, k);
        const r = radius(k);
        if (Math.abs(b.x - p.x) <= r + SHOT_HW && Math.abs(b.y - p.y) <= r + SHOT_HL) {
          gone = true;
          hitCritter(s, k, p, ev);
        }
      }
      if (!gone && boss && Math.abs(b.x - boss.x) <= BOSS_HW && Math.abs(b.y - BOSS_Y) <= BOSS_HH + SHOT_HL) {
        gone = true;
        ev.hit = true;
        boss.hp--;
        const pts = boss.hp <= 0 ? pay(s, boss.pts) : 0;
        s.score += pts;
        ev.pops.push({ x: b.x, y: BOSS_Y, k: -2, pts, dent: boss.hp > 0 });
        scoreHit(s, ev);
      }
      // Shots cancel each other out.
      const j = s.bombs.findIndex((m) => Math.abs(m.x - b.x) < 4 && Math.abs(m.y - b.y) < 8);
      if (!gone && j >= 0) {
        s.bombs.splice(j, 1);
        gone = true;
      }
    }
    if (gone || b.y < -SHOT_HL || b.x < -4 || b.x > W + 4) s.shots.splice(i, 1);
  }

  // Enemy shots: shields, then the cannon, then the ground.
  for (let i = s.bombs.length - 1; i >= 0; i--) {
    const m = s.bombs[i];
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    let gone = hitShield(s, m.x, m.y + SHOT_HL) || m.y > H || m.x < -6 || m.x > W + 6;
    if (!gone && s.safe <= 0 && Math.abs(m.x - s.px) <= CANNON_HW && m.y + SHOT_HL >= CANNON_Y - 8 && m.y < CANNON_Y + 10) {
      gone = true;
      if (hurt(s, ev)) return ev;
    }
    if (gone) s.bombs.splice(i, 1);
  }

  if (!leftCount(s)) {
    s.score += s.lives * LIFE_BONUS + Math.max(0, Math.round((parFor(s.d) - s.time) * TIME_POINTS));
    ev.cleared = true;
    return ev;
  }
  // Landed: the lowest critter still in formation reached the cannon's row.
  const marching = s.critters.filter((k) => k.alive && !k.dive);
  if (marching.length && Math.max(...marching.map((k) => slotAt(s, k).y)) + CRITTER_R >= LAND_Y) ev.over = true;
  return ev;
}

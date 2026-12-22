import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind } from '../../core/variety';
import {
  angleTo,
  BIG,
  dist,
  edgeRock,
  family,
  H,
  type Incoming,
  IRON_PAY,
  layoutsAt,
  makeRock,
  type Mine,
  MOTHER_HP,
  packField,
  POINTS,
  ring,
  ROCK_R,
  type Rock,
  SEEK,
  SHIP_R,
  splitsOf,
  spot,
  stormGap,
  type Trait,
  W,
  wrap,
  wrapD,
} from './field';
import { type Layout, PACK } from './pack';
import { blankEvents, KINDS, type KindId, type Power, type State, type StepEvents, TWISTS, type TwistId } from './state';

export { angleTo, H, layoutsAt, MOTHER_HP, POINTS, ROCK_R, type Rock, SHIP_R, W, wrapD };
export { KINDS, type KindId, type Power, type State, TWISTS, type TwistId };

/** Ships per run: three, two at Master. */
export const livesFor = (d: Difficulty) => byLevel(d, [3, 3, 3, 3, 2]);
/** Clear bonus: per life left, and per second under par. */
export const LIFE_BONUS = 250;
export const TIME_POINTS = 10;
/** Turn rate (rad/s), thrust (units/s²), drag (per second) and top speed of the ship. */
const TURN = 4.4;
const THRUST = 230;
const DRAG = 0.7;
/** Drag under the slick twist: the ship barely slows down. */
const SLICK_DRAG = 0.15;
const MAX_V = 190;
const BULLET_V = 330;
const BULLET_LIFE = 0.5;
/** Bullet life under the short-range twist. */
const SHORT_LIFE = 0.42;
export const BULLET_R = 2.4;
const MAX_BULLETS = 4;
const FIRE_GAP = 0.22;
/** Touch: the ship fires while something is about this close (rad) to its nose and nearly in range. */
const SIGHTS = 0.4;
/**
 * The gun heats up with every shot that hits nothing, cools with time and with every hit. At 1 it jams:
 * no shots for a while, and the combo is over. Spraying in circles jams it, aiming doesn't.
 */
const MISS_HEAT = 0.2;
const HIT_COOL = 0.06;
const COOLING = 0.16;
export const JAM_S = 3.5;
/** Safe time after a respawn; a respawn waits for a clear centre, or forces a shield after a while. */
const safeFor = (d: Difficulty) => byLevel(d, [2.4, 2.2, 2, 1.7, 1.5]);
const RESPAWN_S = 1.1;
const FORCE_S = 3.2;
const CLEAR_R = 70;
/** Touch: a finger farther than this from the ship makes it thrust (gently). */
export const TOUCH_THRUST = 80;
const TOUCH_POWER = 0.65;

/** The saucer hunter: radius, and what it's worth (as much as a big rock and all its pieces). */
export const UFO_R = 11;
export const UFO_POINTS = POINTS[3] + 2 * POINTS[2] + 4 * POINTS[1];
const ufoShotV = (d: Difficulty) => 100 + d * 12;
const UFO_SHOT_LIFE = 3;
export const SHOT_R = 3;
/** Mines: radius, blast radius, and points for setting one off. */
export const MINE_R = 6;
export const MINE_BLAST = 58;
export const MINE_POINTS = 25;
/** Gravity well: pull at 60 units (units/s²), the deadly core's radius. */
const PULL = 45;
export const CORE_R = 12;

/** Seconds between two hits before the combo ends: shorter at the top levels. */
const comboWindow = (d: Difficulty) => byLevel(d, [2.4, 2.2, 2, 1.8, 1.6]);
/** Each combo milestone reached adds this much to every piece's points (×1.25, ×1.5…). */
export const COMBO_PAY = 0.25;
/** Hits in a combo that unlock a power: rapid fire, spread shot, shield, smart bomb, then both guns. */
export const COMBO_TIERS = [5, 10, 16, 24, 34] as const;
const TIER_POWERS: readonly Power[] = ['rapid', 'spread', 'shield', 'bomb', 'frenzy'];
/** Seconds a rapid fire or spread shot lasts. */
export const POWER_S = 8;
/** Smart bomb: breaks every rock this close to the ship. */
export const BOMB_R = 90;

/** Big rocks at the start, their speed, and the par time (seconds) for the time bonus. */
export const bigFor = (d: Difficulty) => byLevel(d, [4, 5, 7, 9, 10]);
const speedFor = (d: Difficulty) => byLevel(d, [26, 34, 43, 52, 56]);
export const parFor = (d: Difficulty) => byLevel(d, [25, 30, 34, 38, 40]);

/** Rocks fly this much faster under the fast twist. */
const FAST = 1.2;

/** The twists that make sense on a field (no second saucer, minefield or well). */
export function twistsFor(kind: KindId, layout: Layout | null): TwistId[] {
  const has = (ch: string) => !!layout?.map.some((row) => row.includes(ch));
  return TWISTS.filter(
    (t) =>
      !(t === 'saucer' && kind === 'hunter') &&
      !(t === 'mines' && (kind === 'minefield' || has('*'))) &&
      !(t === 'well' && (kind === 'well' || kind === 'mother' || has('@') || has('M'))),
  );
}

/**
 * Deal a level: its kind (a hand-made field for `pack`), a twist at Expert and Master, then rocks (and
 * mines, a saucer or a well) around the ship, all from the seed. `opts` pins the twist or the layout.
 */
export function createLevel(
  d: Difficulty,
  rng: Rng,
  kindId?: KindId,
  opts: { twist?: TwistId | null | undefined; layout?: string | undefined } = {},
): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const n = bigFor(d);
  const sp = speedFor(d);
  const fits = layoutsAt(d);
  const pinned = PACK.find((l) => l.id === opts.layout);
  const layout = kind === 'pack' ? (pinned ?? (fits.length ? rng.pick(fits) : PACK[0])) : null;
  const twist = opts.twist !== undefined ? opts.twist : d >= 4 ? rng.pick(twistsFor(kind, layout)) : null;
  let rocks: Rock[];
  let mines: Mine[] = [];
  let well: State['well'] = null;
  let ufoDue = -1;
  const incoming: Incoming[] = [];
  switch (kind) {
    case 'pack':
      ({ rocks, mines, well } = packField(rng, layout ?? PACK[0], sp, rockPoints(d)));
      break;
    case 'swarm':
      // Over twice as many medium rocks, a bit quicker: a little more points, since they make shorter combos.
      rocks = ring(rng, Math.round(n * 2.2), 2, sp * 1.12, 100, 175);
      break;
    case 'hunter':
      // One big rock fewer, and a saucer worth as much that hunts you.
      rocks = ring(rng, n - 1, 3, sp, 120, 170);
      ufoDue = 2.5;
      break;
    case 'iron': {
      // Two iron rocks (two hits a piece, 1.5× points) in place of three plain ones: same points.
      rocks = ring(rng, n - 1, 3, sp, 120, 170);
      for (const k of rng.shuffle(rocks.map((_, i) => i)).slice(0, 2)) Object.assign(rocks[k], { iron: true, hp: 2, max: 2 });
      break;
    }
    case 'minefield': {
      rocks = ring(rng, n, 3, sp, 120, 170);
      const count = byLevel(d, [4, 5, 6, 7, 8]);
      for (let i = 0; i < count; i++) mines.push({ ...spot(rng, 80, 46, mines), ph: rng.next() * Math.PI * 2 });
      break;
    }
    case 'well':
      rocks = ring(rng, n, 3, sp * 0.9, 120, 170);
      well = spot(rng, 115, 0, []);
      break;
    case 'crystal': {
      // Crystal rocks split in three: each one is worth about two plain ones.
      const c = Math.floor(n / 2);
      rocks = [...ring(rng, c, 3, sp * 0.9, 125, 170, { crystal: true }), ...ring(rng, n - 2 * c, 3, sp, 120, 170)];
      break;
    }
    case 'seekers':
      // Two big rocks become four medium seekers that steer at the ship.
      rocks = [...ring(rng, n - 2, 3, sp, 120, 170), ...ring(rng, 4, 2, sp * 0.8, 130, 175, { seek: true })];
      break;
    case 'storm': {
      // Half the rocks at the start, circling as one wall; the rest blow in from the edges one by one.
      const now = Math.ceil(n / 2);
      rocks = ring(rng, now, 3, sp, 120, 170, {}, true);
      for (let i = now; i < n; i++) incoming.push({ t: stormGap(d), rock: edgeRock(rng, sp) });
      break;
    }
    case 'mother': {
      // The mother rock takes many hits, then splits into three big ones.
      const at = rng.next() * Math.PI * 2;
      const r = 150 + rng.next() * 15;
      const x = wrap(W / 2 + Math.sin(at) * r, W);
      const y = wrap(H / 2 - Math.cos(at) * r, H);
      rocks = [makeRock(rng, x, y, 4, at + Math.PI / 2, sp * 0.4), ...ring(rng, n - 3, 3, sp, 120, 170)];
      break;
    }
    default: {
      // From Hard up the belt circles the ship as one wall half the time, and a big rock comes as two medium ones.
      const orbit = d >= 3 && rng.chance(0.5);
      const pairs = d >= 3 ? 1 : 0;
      rocks = [...ring(rng, n - pairs, 3, sp, 120, 170, {}, orbit), ...ring(rng, pairs * 2, 2, sp * 1.1, 100, 175)];
    }
  }
  let speedK = 1;
  if (twist === 'fast') {
    speedK = FAST;
    for (const r of [...rocks, ...incoming.map((i) => i.rock)]) {
      r.vx *= FAST;
      r.vy *= FAST;
    }
  } else if (twist === 'saucer') {
    // The saucer takes the place of one plain big rock.
    const k = rocks.findIndex((r) => r.size === 3 && !r.iron && !r.crystal);
    if (k >= 0) rocks.splice(k, 1);
    else if (kind === 'swarm') rocks.splice(0, 2);
    else {
      // No plain one: a crystal rock turns plain instead (it loses about a big rock's worth).
      const c = rocks.find((r) => r.crystal);
      if (c) c.crystal = false;
    }
    ufoDue = 7;
  } else if (twist === 'mines') {
    for (let i = 0; i < 3; i++) mines.push({ ...spot(rng, 90, 46, mines), ph: rng.next() * Math.PI * 2 });
  } else if (twist === 'well') well = spot(rng, 115, 0, []);
  const lives = livesFor(d);
  return {
    d,
    kind,
    layout,
    twist,
    rocks,
    incoming,
    speedK,
    bulletLife: twist === 'short' ? SHORT_LIFE : BULLET_LIFE,
    drag: twist === 'slick' ? SLICK_DRAG : DRAG,
    window: comboWindow(d),
    bullets: [],
    shots: [],
    ufo: null,
    ufoDue,
    mines,
    well,
    x: W / 2,
    y: H / 2,
    vx: 0,
    vy: 0,
    a: 0,
    alive: true,
    safe: 1.2,
    wait: 0,
    cool: 0,
    heat: 0,
    jam: 0,
    turn: 0,
    thrust: false,
    fire: false,
    pointer: null,
    burning: false,
    combo: 0,
    comboLeft: 0,
    tier: 0,
    rapid: 0,
    spread: 0,
    shield: false,
    lives,
    maxLives: lives,
    score: 0,
    time: 0,
    rng,
  };
}

/** Something to shoot lies roughly ahead of the ship. */
function inSights(s: State): boolean {
  const reach = BULLET_V * s.bulletLife * 1.15;
  const ahead = (q: { x: number; y: number }, r: number) => {
    const dx = wrapD(s.x, q.x, W);
    const dy = wrapD(s.y, q.y, H);
    const d = Math.hypot(dx, dy);
    return d - r < reach && Math.abs(angleTo(s.a, Math.atan2(dx, -dy))) < SIGHTS + Math.asin(Math.min(1, r / Math.max(d, 1)));
  };
  return s.rocks.some((r) => ahead(r, ROCK_R[r.size])) || s.mines.some((m) => ahead(m, MINE_R)) || (!!s.ufo && ahead(s.ufo, UFO_R));
}

/** The ship's controls this step, merging keys and the held finger. */
function controls(s: State, dt: number): { thrust: number; fire: boolean } {
  let thrust = s.thrust ? 1 : 0;
  let fire = s.fire;
  if (s.pointer) {
    // Turn toward the finger (snapping when close), thrust gently if it's far, fire while held.
    const dx = s.pointer.x - s.x;
    const dy = s.pointer.y - s.y;
    const diff = angleTo(s.a, Math.atan2(dx, -dy));
    s.a += Math.abs(diff) <= TURN * dt ? diff : Math.sign(diff) * TURN * dt;
    if (Math.hypot(dx, dy) > TOUCH_THRUST && Math.abs(diff) < 1.2) thrust = Math.max(thrust, TOUCH_POWER);
    fire = inSights(s);
  } else s.a += s.turn * TURN * dt;
  return { thrust, fire };
}

/** Turn a power on. */
export function grant(s: State, p: Power, ev?: StepEvents) {
  if (p === 'rapid' || p === 'frenzy') s.rapid = POWER_S;
  if (p === 'spread' || p === 'frenzy') s.spread = POWER_S;
  if (p === 'shield') s.shield = true;
  if (p === 'bomb') smartBomb(s, ev ?? blankEvents());
}

/** Count `n` hits towards the combo; a milestone grants its power. */
function comboHit(s: State, n: number, ev: StepEvents) {
  s.combo += n;
  s.comboLeft = s.window;
  while (s.tier < COMBO_TIERS.length && s.combo >= COMBO_TIERS[s.tier]) {
    s.tier++;
    const p = TIER_POWERS[s.tier - 1];
    ev.tier = s.tier;
    ev.power = p;
    grant(s, p, ev);
  }
}

function comboBreak(s: State, ev: StepEvents) {
  if (s.combo >= 2) ev.comboEnd = s.combo;
  s.combo = s.tier = 0;
  s.comboLeft = 0;
}

/** A shot hit nothing: the gun heats up, and jams at the top. */
function missed(s: State, ev: StepEvents) {
  s.heat += MISS_HEAT;
  if (s.heat < 1 || s.jam > 0) return;
  s.heat = 0;
  s.jam = JAM_S;
  ev.jammed = true;
  comboBreak(s, ev);
}

/** A shot hit something: the gun cools. */
const cooled = (s: State) => (s.heat = Math.max(0, s.heat - HIT_COOL));

/** Points scored now: the combo's milestones pay extra. */
const pay = (s: State, pts: number) => Math.round(pts * (1 + COMBO_PAY * s.tier));

/** Break rock `i`: smaller ones fly apart (small ones just vanish). Returns false for a dent. */
function breakRock(s: State, i: number, ev: StepEvents, force = false): boolean {
  const r = s.rocks[i];
  if (r.hp > 1 && !force) {
    r.hp--;
    ev.dents.push({ x: r.x, y: r.y });
    return false;
  }
  s.rocks.splice(i, 1);
  const pts = pay(s, Math.round(POINTS[r.size] * (r.iron ? IRON_PAY : 1)));
  s.score += pts;
  ev.hit = true;
  ev.blasts.push({ x: r.x, y: r.y, r: ROCK_R[r.size], what: 'rock', pts, rock: r });
  const kids = splitsOf(r);
  if (!kids) return true;
  const dir = Math.atan2(r.vx, -r.vy);
  const base = speedFor(s.d) * s.speedK * (r.size >= 3 ? 1.3 : 1.7);
  const sp = Math.max(Math.hypot(r.vx, r.vy) * 1.3, base) * (r.crystal ? 1.05 : 1);
  const fan = kids === 3 ? [-1, 0, 1] : [-1, 1];
  const trait: Trait = { iron: r.iron, crystal: r.crystal, seek: r.seek };
  for (const k of fan) {
    const d2 = dir + (kids === 3 ? k * 0.85 + (s.rng.next() - 0.5) * 0.3 : k * (0.45 + s.rng.next() * 0.5));
    s.rocks.push(makeRock(s.rng, r.x, r.y, r.size - 1, d2, sp * (0.9 + s.rng.next() * 0.2), trait));
  }
  return true;
}

/** Damage the saucer; true when it goes down. */
function hitUfo(s: State, ev: StepEvents, dmg = 1): boolean {
  const u = s.ufo;
  if (!u) return false;
  u.hp -= dmg;
  if (u.hp > 0) {
    ev.dents.push({ x: u.x, y: u.y });
    return false;
  }
  s.ufo = null;
  s.shots = [];
  const pts = pay(s, UFO_POINTS);
  s.score += pts;
  ev.hit = true;
  ev.blasts.push({ x: u.x, y: u.y, r: UFO_R * 2, what: 'ufo', pts });
  return true;
}

/** Set off mine `i`: it breaks every rock (one step) in its blast, chains other mines, hurts the saucer. */
function detonate(s: State, i: number, ev: StepEvents): number {
  const m = s.mines[i];
  s.mines.splice(i, 1);
  s.score += MINE_POINTS;
  ev.hit = true;
  ev.blasts.push({ x: m.x, y: m.y, r: MINE_BLAST, what: 'mine', pts: MINE_POINTS });
  let n = 1;
  const caught = s.rocks.filter((r) => dist(r.x, r.y, m.x, m.y) < MINE_BLAST + ROCK_R[r.size] * 0.5);
  for (const r of caught) {
    const j = s.rocks.indexOf(r);
    if (j >= 0 && breakRock(s, j, ev, true)) n++;
  }
  if (s.ufo && dist(s.ufo.x, s.ufo.y, m.x, m.y) < MINE_BLAST + UFO_R && hitUfo(s, ev, 2)) n++;
  for (let j = s.mines.length - 1; j >= 0; j--) {
    if (j < s.mines.length && dist(s.mines[j].x, s.mines[j].y, m.x, m.y) < MINE_BLAST) n += detonate(s, j, ev);
  }
  return n;
}

/** The smart bomb: every rock near the ship breaks a step, the saucer takes a hit, its shots vanish. */
function smartBomb(s: State, ev: StepEvents) {
  const caught = s.rocks.filter((r) => dist(r.x, r.y, s.x, s.y) < BOMB_R + ROCK_R[r.size]);
  for (const r of caught) {
    const j = s.rocks.indexOf(r);
    if (j >= 0) breakRock(s, j, ev, true);
  }
  if (s.ufo && dist(s.ufo.x, s.ufo.y, s.x, s.y) < BOMB_R + UFO_R) hitUfo(s, ev);
  s.shots = [];
  if (s.alive) s.safe = Math.max(s.safe, 1);
}

/** The well's pull on something at (x, y), as an acceleration. */
function pull(s: State, x: number, y: number): [number, number] {
  if (!s.well) return [0, 0];
  const dx = wrapD(x, s.well.x, W);
  const dy = wrapD(y, s.well.y, H);
  const r = Math.hypot(dx, dy) || 1;
  const a = Math.min(400, PULL * (60 / Math.max(r, 20)) ** 2);
  return [(dx / r) * a, (dy / r) * a];
}

const centreClear = (s: State) =>
  s.rocks.every((r) => dist(W / 2, H / 2, r.x, r.y) > CLEAR_R + ROCK_R[r.size]) &&
  (!s.ufo || dist(W / 2, H / 2, s.ufo.x, s.ufo.y) > CLEAR_R);

/** Saucer: shows up from a side edge, drifts across with a wobble, fires at the ship. */
function moveUfo(s: State, dt: number, ev: StepEvents) {
  if (!s.ufo && s.ufoDue >= 0) {
    if (!s.rocks.length) s.ufoDue = 0;
    s.ufoDue -= dt;
    if (s.ufoDue <= 0) {
      const left = s.rng.chance(0.5);
      const lane = s.rng.pick([0.18, 0.3, 0.7, 0.82]) * H;
      const hp = byLevel(s.d, [2, 2, 3, 3, 4]);
      s.ufo = { x: left ? 0 : W, y: lane, y0: lane, vx: (left ? 1 : -1) * (36 + s.d * 8), hp, max: hp, cool: 1.4, t: 0 };
      s.ufoDue = -1;
      ev.ufoIn = true;
    }
  }
  const u = s.ufo;
  if (!u) return;
  u.t += dt;
  u.x = wrap(u.x + u.vx * dt, W);
  u.y = wrap(u.y0 + Math.sin(u.t * 1.7) * 28, H);
  u.cool -= dt;
  if (u.cool <= 0 && s.alive && s.safe <= 0) {
    u.cool = byLevel(s.d, [3.2, 3, 2.7, 2.3, 1.9]);
    const v = ufoShotV(s.d);
    const aim = Math.atan2(wrapD(u.x, s.x, W), -wrapD(u.y, s.y, H)) + (s.rng.next() - 0.5) * 0.35;
    s.shots.push({ x: u.x, y: u.y, vx: Math.sin(aim) * v, vy: -Math.cos(aim) * v, life: UFO_SHOT_LIFE });
    ev.ufoFired = true;
  }
}

/** Storm: the next rock blows in when its timer runs out (sooner when the field is thinning out, so a combo can go on). */
function moveStorm(s: State, dt: number, ev: StepEvents) {
  const next = s.incoming[0];
  if (!next) return;
  if (s.rocks.length <= 5) next.t = Math.min(next.t, 0.8);
  if ((next.t -= dt) > 0) return;
  s.incoming.shift();
  const r = next.rock;
  // Never on top of the ship: come in on the far side instead.
  if (dist(r.x, r.y, s.x, s.y) < 120) r.x = wrap(r.x + W / 2, W);
  if (dist(r.x, r.y, s.x, s.y) < 120) r.y = wrap(r.y + H / 2, H);
  s.rocks.push(r);
  ev.arrived = true;
}

/** Seekers steer at the ship (while it flies), up to a little over the level's rock speed. */
function seek(s: State, r: Rock, dt: number) {
  if (!r.seek || !s.alive) return;
  const dx = wrapD(r.x, s.x, W);
  const dy = wrapD(r.y, s.y, H);
  const n = Math.hypot(dx, dy) || 1;
  r.vx += (dx / n) * SEEK * dt;
  r.vy += (dy / n) * SEEK * dt;
  const cap = speedFor(s.d) * s.speedK * 1.1;
  const v = Math.hypot(r.vx, r.vy);
  if (v > cap) {
    r.vx *= cap / v;
    r.vy *= cap / v;
  }
}

/** Lose the ship (unless the shield soaks it). True when the run is over. */
function crash(s: State, ev: StepEvents): boolean {
  if (s.shield) {
    s.shield = false;
    s.safe = 1;
    ev.shielded = true;
    return false;
  }
  s.alive = false;
  s.wait = 0;
  s.lives--;
  s.rapid = s.spread = 0;
  comboBreak(s, ev);
  ev.died = true;
  ev.blasts.push({ x: s.x, y: s.y, r: 14, what: 'ship', pts: 0 });
  return s.lives <= 0;
}

/** Advance the game by `dt` seconds. */
export function step(s: State, dt: number): StepEvents {
  const ev = blankEvents();
  s.time += dt;
  s.cool -= dt;
  s.heat = Math.max(0, s.heat - COOLING * dt);
  s.jam = Math.max(0, s.jam - dt);
  s.burning = false;
  s.rapid = Math.max(0, s.rapid - dt);
  s.spread = Math.max(0, s.spread - dt);
  if (s.combo && (s.comboLeft -= dt) <= 0) comboBreak(s, ev);

  if (s.alive) {
    const c = controls(s, dt);
    const hx = Math.sin(s.a);
    const hy = -Math.cos(s.a);
    if (c.thrust) {
      s.vx += hx * THRUST * c.thrust * dt;
      s.vy += hy * THRUST * c.thrust * dt;
      s.burning = true;
    }
    const [gx, gy] = pull(s, s.x, s.y);
    s.vx += gx * dt;
    s.vy += gy * dt;
    const k = Math.exp(-s.drag * dt);
    s.vx *= k;
    s.vy *= k;
    const v = Math.hypot(s.vx, s.vy);
    if (v > MAX_V) {
      s.vx *= MAX_V / v;
      s.vy *= MAX_V / v;
    }
    s.x = wrap(s.x + s.vx * dt, W);
    s.y = wrap(s.y + s.vy * dt, H);
    s.safe = Math.max(0, s.safe - dt);
    const fan = s.spread > 0 ? [-0.24, 0, 0.24] : [0];
    const max = MAX_BULLETS * (s.rapid > 0 ? 2 : 1) + (fan.length - 1) * 2;
    if (c.fire && s.cool <= 0 && s.jam <= 0 && s.bullets.length + fan.length <= max) {
      s.cool = s.rapid > 0 ? FIRE_GAP / 2 : FIRE_GAP;
      for (const f of fan) {
        const bx = Math.sin(s.a + f);
        const by = -Math.cos(s.a + f);
        s.bullets.push({
          x: s.x + hx * SHIP_R,
          y: s.y + hy * SHIP_R,
          vx: bx * BULLET_V + s.vx * 0.4,
          vy: by * BULLET_V + s.vy * 0.4,
          life: s.bulletLife,
          side: f !== 0,
        });
      }
    }
  } else if (s.lives > 0) {
    s.wait += dt;
    const forced = s.wait >= FORCE_S;
    if (s.wait >= RESPAWN_S && (forced || centreClear(s))) {
      const safe = safeFor(s.d) + (forced ? 1 : 0);
      Object.assign(s, { alive: true, x: W / 2, y: H / 2, vx: 0, vy: 0, a: 0, safe, wait: 0 });
      ev.respawned = true;
    }
  }

  moveStorm(s, dt, ev);
  const cap = speedFor(s.d) * s.speedK * 3;
  for (const r of s.rocks) {
    seek(s, r, dt);
    if (s.well) {
      const [gx, gy] = pull(s, r.x, r.y);
      r.vx += gx * dt;
      r.vy += gy * dt;
      const v = Math.hypot(r.vx, r.vy);
      if (v > cap) {
        r.vx *= cap / v;
        r.vy *= cap / v;
      }
    }
    r.x = wrap(r.x + r.vx * dt, W);
    r.y = wrap(r.y + r.vy * dt, H);
    r.rot += r.spin * dt;
  }
  moveUfo(s, dt, ev);
  for (const m of s.mines) m.ph += dt;

  // Bullets: in two half-steps so a fast shot never skips a small rock.
  for (let bi = s.bullets.length - 1; bi >= 0; bi--) {
    const b = s.bullets[bi];
    b.life -= dt;
    let gone = b.life <= 0;
    if (gone && !b.side) missed(s, ev);
    if (s.well) {
      const [gx, gy] = pull(s, b.x, b.y);
      b.vx += gx * dt;
      b.vy += gy * dt;
    }
    for (let h = 0; h < 2 && !gone; h++) {
      b.x = wrap(b.x + (b.vx * dt) / 2, W);
      b.y = wrap(b.y + (b.vy * dt) / 2, H);
      const i = s.rocks.findIndex((r) => dist(r.x, r.y, b.x, b.y) < ROCK_R[r.size] * 0.95 + BULLET_R);
      if (i >= 0) {
        breakRock(s, i, ev);
        comboHit(s, 1, ev);
        gone = true;
        cooled(s);
        continue;
      }
      const m = s.mines.findIndex((q) => dist(q.x, q.y, b.x, b.y) < MINE_R + BULLET_R + 1);
      if (m >= 0) {
        comboHit(s, detonate(s, m, ev), ev);
        gone = true;
        cooled(s);
        continue;
      }
      if (s.ufo && dist(s.ufo.x, s.ufo.y, b.x, b.y) < UFO_R + BULLET_R) {
        hitUfo(s, ev);
        comboHit(s, 1, ev);
        gone = true;
        cooled(s);
      }
    }
    if (gone) s.bullets.splice(bi, 1);
  }

  // Saucer shots drift on until they fade (they pass through rocks).
  for (let i = s.shots.length - 1; i >= 0; i--) {
    const b = s.shots[i];
    b.life -= dt;
    b.x = wrap(b.x + b.vx * dt, W);
    b.y = wrap(b.y + b.vy * dt, H);
    if (b.life <= 0) s.shots.splice(i, 1);
  }

  if (s.alive && s.safe <= 0) {
    const i = s.rocks.findIndex((r) => dist(r.x, r.y, s.x, s.y) < ROCK_R[r.size] * 0.85 + SHIP_R * 0.8);
    const m = s.mines.findIndex((q) => dist(q.x, q.y, s.x, s.y) < MINE_R + SHIP_R * 0.8);
    const shot = s.shots.findIndex((b) => dist(b.x, b.y, s.x, s.y) < SHOT_R + SHIP_R * 0.7);
    const ufo = !!s.ufo && dist(s.ufo.x, s.ufo.y, s.x, s.y) < UFO_R + SHIP_R * 0.8;
    const core = !!s.well && dist(s.well.x, s.well.y, s.x, s.y) < CORE_R;
    if (i >= 0 || m >= 0 || shot >= 0 || ufo || core) {
      const over = crash(s, ev);
      // A ramming ship only dents the mother rock.
      if (i >= 0) breakRock(s, i, ev, s.rocks[i].size <= 3);
      if (m >= 0) detonate(s, m, ev);
      if (shot >= 0) s.shots.splice(shot, 1);
      if (ufo) hitUfo(s, ev);
      if (core && s.well && ev.shielded) {
        // The shield flings the ship clear of the core.
        const dx = wrapD(s.well.x, s.x, W);
        const dy = wrapD(s.well.y, s.y, H);
        const r = Math.hypot(dx, dy) || 1;
        s.vx = (dx / r) * MAX_V;
        s.vy = (dy / r) * MAX_V;
      }
      if (over) {
        ev.over = true;
        return ev;
      }
    }
  }

  if (!s.rocks.length && !s.incoming.length && !s.ufo && s.ufoDue < 0) {
    s.score += s.lives * LIFE_BONUS + Math.max(0, Math.round((parFor(s.d) - s.time) * TIME_POINTS));
    ev.cleared = true;
  }
  return ev;
}

/** Rocks (and the saucer) still to shoot, counting storm rocks still to come. */
export const targetsLeft = (s: State) => s.rocks.length + s.incoming.length + (s.ufo || s.ufoDue >= 0 ? 1 : 0);

/** Points still on the field if every rock and the saucer are shot (mines and combo pay not counted). */
export function worth(s: State): number {
  const rocks = [...s.rocks, ...s.incoming.map((i) => i.rock)].reduce((t, r) => t + family(r), 0);
  return rocks + (s.ufo || s.ufoDue >= 0 ? UFO_POINTS : 0);
}

/** Every rock's points if all of them are shot: big 20, two medium 50, four small 100. */
export const rockPoints = (d: Difficulty) => bigFor(d) * BIG;

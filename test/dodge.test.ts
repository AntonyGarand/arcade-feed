import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { byLevel, LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { dodge, variantOf } from '../src/games/dodge';
import { carveWave, LANES, mirror, PACK, packAt, ROW } from '../src/games/dodge/pack';
import {
  armed,
  CHAIN_TIERS,
  createLevel,
  durationFor,
  grant,
  H,
  isRound,
  KINDS,
  LASER_FIRE_S,
  LIFE_BONUS,
  livesFor,
  PLAYER_R,
  rateFor,
  starsOut,
  step,
  TWISTS,
  twistsFor,
  W,
  waveSpeedFor,
  waveWalls,
  type Hazard,
  type KindId,
  type State,
  type TwistId,
} from '../src/games/dodge/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

// ---- An exact solver for hazards that move in straight lines (maze walls, lasers) ----

/** Grid step and frame rate: a diagonal grid step per frame is the keyboard speed (240/s), so straight moves are slower than a player's. */
const G = 5;
const FPS = 34;
/** A safety margin over the real hit radius (`PLAYER_R - 1`). */
const SAFE_R = PLAYER_R + 2;
const NX = Math.floor((W - 2 * PLAYER_R) / G) + 1;
const NY = Math.floor((H - 2 * PLAYER_R) / G) + 1;
const cx = (i: number) => PLAYER_R + i * G;
const cy = (j: number) => PLAYER_R + j * G;

/** Cells a player can't stand on at hazard clock `c`. */
function blocked(hz: readonly Hazard[], c: number): Uint8Array {
  const out = new Uint8Array(NX * NY);
  for (const z of hz) {
    const age = c - z.t;
    if (age < 0) continue;
    if (z.kind === 'laser' && (age < z.life || age > z.life + LASER_FIRE_S)) continue;
    const x = z.x + z.vx * age;
    const y = z.y + z.vy * age;
    if (y > H + 20 || y + z.h < -20 || x > W + 20 || x + z.w < -20) continue;
    const i0 = Math.max(0, Math.floor((x - SAFE_R - PLAYER_R) / G));
    const i1 = Math.min(NX - 1, Math.ceil((x + z.w + SAFE_R - PLAYER_R) / G));
    const j0 = Math.max(0, Math.floor((y - SAFE_R - PLAYER_R) / G));
    const j1 = Math.min(NY - 1, Math.ceil((y + z.h + SAFE_R - PLAYER_R) / G));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = cx(i);
        const py = cy(j);
        const gap = isRound(z.kind)
          ? Math.hypot(x + z.w / 2 - px, y + z.h / 2 - py) - z.w / 2
          : Math.hypot(px - Math.max(x, Math.min(px, x + z.w)), py - Math.max(y, Math.min(py, y + z.h)));
        if (gap < SAFE_R) out[j * NX + i] = 1;
      }
  }
  return out;
}

/**
 * A path from `start` that never touches `hz` from clock `from` to `until` (positions per frame of
 * 1/FPS), or null if there is none. Moves at most one grid step per axis per frame.
 */
function solve(hz: readonly Hazard[], from: number, until: number, start: { x: number; y: number }) {
  const frames = Math.ceil((until - from) * FPS);
  const si = Math.round((Math.min(W - PLAYER_R, Math.max(PLAYER_R, start.x)) - PLAYER_R) / G);
  const sj = Math.round((Math.min(H - PLAYER_R, Math.max(PLAYER_R, start.y)) - PLAYER_R) / G);
  const first = new Uint8Array(NX * NY);
  first[sj * NX + si] = 1;
  // The cells reachable at each frame: a 3×3 spread of the last frame (rows, then columns), minus the hazards.
  const sets = [first];
  const row = new Uint8Array(NX * NY);
  for (let f = 1; f <= frames; f++) {
    const reach = sets[f - 1];
    const bad = blocked(hz, from + f / FPS);
    for (let j = 0; j < NY; j++)
      for (let i = 0, k = j * NX; i < NX; i++, k++) row[k] = reach[k] | (i > 0 ? reach[k - 1] : 0) | (i < NX - 1 ? reach[k + 1] : 0);
    const next = new Uint8Array(NX * NY);
    let any = 0;
    for (let k = 0; k < NX * NY; k++) {
      if (bad[k]) continue;
      const v = row[k] | (k >= NX ? row[k - NX] : 0) | (k < NX * (NY - 1) ? row[k + NX] : 0);
      next[k] = v;
      any |= v;
    }
    if (!any) return null;
    sets.push(next);
  }
  // Walk back from the reachable cell nearest the lower middle (the best place to meet what comes next).
  const last = sets[frames];
  let k = -1;
  let bestD = Infinity;
  for (let c = 0; c < last.length; c++) {
    const dd = last[c] ? Math.hypot(cx(c % NX) - W / 2, cy(Math.floor(c / NX)) - (H - 60)) : Infinity;
    if (dd < bestD) [k, bestD] = [c, dd];
  }
  const path: { x: number; y: number }[] = [];
  for (let f = frames; f >= 0; f--) {
    path.push({ x: cx(k % NX), y: cy(Math.floor(k / NX)) });
    if (!f) break;
    const i = k % NX;
    const j = Math.floor(k / NX);
    let back = -1;
    for (let dj = -1; dj <= 1 && back < 0; dj++)
      for (let di = -1; di <= 1 && back < 0; di++) {
        const ni = i + di;
        const nj = j + dj;
        if (ni >= 0 && nj >= 0 && ni < NX && nj < NY && sets[f - 1][nj * NX + ni]) back = nj * NX + ni;
      }
    k = back;
  }
  return path.reverse();
}

/** Starting spots across the bottom of the field. */
const STARTS = [20, 150, 280].map((x) => ({ x, y: H - 60 }));

/** Whether a maze wave falling at `v` can be crossed without a touch from every starting spot. */
function crossable(rows: readonly string[], v: number) {
  const hz = waveWalls(rows, 0, v, 0);
  const until = (rows.length * ROW + H + ROW) / v;
  return STARTS.every((p) => solve(hz, 0, until, p) != null);
}

// ---- A heuristic autopilot, which follows the solver through maze waves ----

/** Danger of standing at (x, y) over the next half second: how close the hazards pass, nearest soonest. */
function danger(s: State, hz: readonly Hazard[], x: number, y: number): number {
  let sum = 0;
  for (const z of hz) {
    // Skip what can't come near within the half second.
    const far = 34 + Math.hypot(z.vx, z.vy) * 0.6 + z.w + z.h;
    if (Math.abs(z.x + z.w / 2 - x) > far || Math.abs(z.y + z.h / 2 - y) > far) continue;
    for (let k = 0; k <= 8; k++) {
      const t = k * 0.07;
      const dt = t - Math.max(0, z.t - s.clock);
      if (dt < 0) continue;
      if (z.kind === 'laser' && s.clock + t - z.t > z.life + LASER_FIRE_S) continue;
      const zx = z.x + z.vx * dt;
      const zy = z.y + z.vy * dt;
      const gap = isRound(z.kind)
        ? Math.hypot(zx + z.w / 2 - x, zy + z.h / 2 - y) - z.w / 2
        : Math.hypot(x - Math.max(zx, Math.min(x, zx + z.w)), y - Math.max(zy, Math.min(y, zy + z.h)));
      const near = Math.max(0, 34 - gap);
      sum += (near * near) / (1 + k);
    }
  }
  return sum / 100;
}

/** Steer to the safest nearby spot, drawn to pickups and the lower middle; through mazes, follow the solver. */
function autopilot(d: Difficulty, seed: number, kind?: KindId, twist?: TwistId | null) {
  const s = createLevel(d, new Rng(seed), kind, twist);
  let wave = 0;
  let plan: { from: number; path: { x: number; y: number }[] } | null = null;
  for (let t = 0, f = 0; t < 150; t += DT, f++) {
    const w = s.waves[wave];
    if (w && s.clock >= w.t - 0.3) {
      // The walls of this wave and those before it still on screen.
      const v = s.schedule.find((z) => z.kind === 'wall')!.vy;
      const until = w.end + (H + ROW) / v;
      const hz = s.schedule.filter((z) => z.kind === 'wall' && z.t <= w.end + 0.01 && z.t > s.clock - (H + 2 * ROW) / v);
      const path = solve(hz, s.clock, until, { x: s.px, y: s.py });
      plan = path && { from: s.clock, path };
      wave++;
    }
    if (plan) {
      const k = (s.clock + DT - plan.from) * FPS; // where to be after this step
      const a = plan.path[Math.min(plan.path.length - 1, Math.floor(k))];
      const b = plan.path[Math.min(plan.path.length - 1, Math.floor(k) + 1)];
      const u = k - Math.floor(k);
      s.target = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      if (k >= plan.path.length) plan = null;
    } else if (f % 3 === 0) {
      // Think every third frame (a human doesn't react faster either).
      // Head for the gap of the next bar coming down.
      const bars = [...s.live, ...s.schedule.slice(s.next, s.next + 4)].filter((z) => z.kind === 'bar' && z.y < s.py);
      const left = bars.filter((z) => z.x === 0).sort((a, b) => b.y - a.y)[0];
      const right = left && bars.find((z) => z.t === left.t && z.x > 0);
      const gapX = left && right ? (left.w + right.x) / 2 : null;
      // And for the gap of the next sweep sliding in.
      const sweeps = [...s.live, ...s.schedule.slice(s.next, s.next + 4)].filter((z) => z.kind === 'sweep');
      const top = sweeps.filter((z) => z.y === 0).sort((a, b) => Math.abs(a.x - s.px) - Math.abs(b.x - s.px))[0];
      const low = top && sweeps.find((z) => z.t === top.t && z.y > 0);
      const gapY = top && low ? (top.h + low.y) / 2 : null;
      const around = [...s.live, ...s.schedule.slice(s.next, s.next + 8)];
      let best = { x: s.px, y: s.py, v: Infinity };
      for (let a = 0; a < 16; a++)
        for (const r of a ? [6, 12] : [0, 6, 12]) {
          const x = Math.max(10, Math.min(W - 10, s.px + Math.cos((a * Math.PI) / 8) * r));
          const y = Math.max(10, Math.min(H - 10, s.py + Math.sin((a * Math.PI) / 8) * r));
          const star = starsOut(s)[0];
          const pull = star ? Math.hypot(star.x - x, star.y - y) / 400 : 0;
          const v =
            danger(s, around, x, y) * 40 +
            (gapX == null ? 0 : Math.abs(x - gapX) / 30) +
            (gapY == null ? Math.abs(x - W / 2) / 600 + Math.abs(y - H * 0.75) / 600 : Math.abs(y - gapY) / 15) +
            pull;
          if (v < best.v) best = { x, y, v };
        }
      s.target = best;
    }
    const ev = step(s, DT);
    if (ev.won) return { s, win: true };
    if (ev.over) return { s, win: false };
  }
  throw new Error('never ended');
}

const wins = (runs: { win: boolean }[]) => runs.filter((r) => r.win).length;

describe('dodge rules', () => {
  it('deals the same run from the same seed', () => {
    for (const d of LEVELS) {
      const a = createLevel(d, new Rng(3));
      const b = createLevel(d, new Rng(3));
      expect([a.kind, a.twist, a.waves]).toEqual([b.kind, b.twist, b.waves]);
      expect(a.schedule).toEqual(b.schedule);
    }
    expect(createLevel(4, new Rng(3)).schedule).not.toEqual(createLevel(4, new Rng(4)).schedule);
  });

  it('keeps the schedule in time order', () => {
    for (const { id } of KINDS)
      for (const seed of [1, 2, 3]) {
        const s = createLevel(5, new Rng(seed), id);
        for (let i = 1; i < s.schedule.length; i++) expect(s.schedule[i].t).toBeGreaterThanOrEqual(s.schedule[i - 1].t);
      }
  });

  it('gets harder: longer, denser, faster, new hazard kinds, fewer lives', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(durationFor(d)).toBeGreaterThan(durationFor(lo));
      expect(rateFor(d)).toBeGreaterThan(rateFor(lo));
      expect(waveSpeedFor(d)).toBeGreaterThan(waveSpeedFor(lo));
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor(lo));
    }
    const kinds = (d: Difficulty) => new Set(createLevel(d, new Rng(1), 'classic').schedule.map((z) => z.kind));
    expect([...kinds(1)]).toEqual(['block']);
    expect(kinds(2).has('disc')).toBe(true);
    expect(kinds(3).has('bar')).toBe(true);
    // A maze wave mid-run from Medium on.
    expect(createLevel(1, new Rng(1), 'classic').waves).toHaveLength(0);
    expect(createLevel(2, new Rng(1), 'classic').waves).toHaveLength(1);
  });

  it('is survived by an evasive autopilot at every level, with the life bonus', () => {
    // The autopilot is a fair but clumsy player (bars and seekers trip it up): Easy and Medium are
    // nearly always cleared, the top levels only some of the time.
    for (const d of LEVELS) {
      const runs = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => autopilot(d, seed, 'classic', null));
      expect(wins(runs), `level ${d}`).toBeGreaterThanOrEqual(byLevel(d, [7, 7, 4, 3, 2]));
      for (const r of runs.filter((x) => x.win))
        expect(r.s.score).toBeGreaterThanOrEqual(durationFor(d) * 10 + r.s.lives * LIFE_BONUS - 10);
    }
  }, 30_000);

  it('collects pickups', () => {
    const s = createLevel(1, new Rng(2));
    let picked = 0;
    for (let t = 0; t < 10; t += DT) {
      const star = starsOut(s)[0];
      s.target = star ? { x: star.x, y: star.y } : null;
      if (step(s, DT).picked) picked++;
    }
    expect(picked).toBeGreaterThan(0);
    expect(s.pickups).toBe(picked);
  });

  it('loses a life per hit, with a moment of safety, and ends at zero', () => {
    const s = createLevel(5, new Rng(4), 'classic');
    let hurt = 0;
    let over = false;
    for (let t = 0; t < 60 && !over; t += DT) {
      const z = s.live.find((q) => armed(s, q));
      s.target = z ? { x: z.x + z.w / 2, y: z.y + z.h / 2 } : null; // run into the first hazard
      const ev = step(s, DT);
      if (ev.hurt) hurt++;
      over = ev.over;
    }
    expect(over).toBe(true);
    expect(hurt).toBe(livesFor(5));
  });

  it('deals the same kind from the same seed, and different kinds across seeds', () => {
    for (let seed = 0; seed < 10; seed++) expect(createLevel(4, new Rng(seed)).kind).toBe(createLevel(4, new Rng(seed)).kind);
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(5, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    expect(kindsAt(1, KINDS).map((k) => k.id)).toEqual(['classic', 'rain', 'gauntlet']);
    expect(kindsAt(3, KINDS).map((k) => k.id)).not.toContain('snipers');
  });

  it('stacks a twist from Expert on, never below', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(createLevel(3, new Rng(seed)).twist).toBeNull();
      const s = createLevel(5, new Rng(seed));
      expect(s.twist).not.toBeNull();
      expect(twistsFor(s.kind)).toContain(s.twist);
    }
    const seen = new Set<string | null>();
    for (let seed = 0; seed < 60; seed++) seen.add(createLevel(4, new Rng(seed)).twist);
    expect(seen.size).toBe(TWISTS.length);
    expect(twistsFor('gauntlet')).not.toContain('beams');
    expect(twistsFor('seekers')).not.toContain('ambush');
  });

  it('each kind and twist deals its own hazards', () => {
    const shapes = (k: KindId, t: TwistId | null = null) => new Set(createLevel(4, new Rng(2), k, t).schedule.map((z) => z.kind));
    expect(shapes('sweep').has('sweep')).toBe(true);
    expect(shapes('seekers').has('seeker')).toBe(true);
    expect(shapes('bouncers').has('bouncer')).toBe(true);
    expect(shapes('shrapnel').has('bomb')).toBe(true);
    expect(shapes('lasers').has('laser')).toBe(true);
    expect(shapes('turrets').has('pellet')).toBe(true);
    expect(shapes('snipers').has('aimed')).toBe(true);
    expect([...shapes('gauntlet')]).toEqual(['wall']);
    expect([...shapes('rain')].every((k) => k === 'block' || k === 'wall')).toBe(true);
    expect(shapes('classic', 'ambush').has('seeker')).toBe(true);
    expect(shapes('classic', 'beams').has('laser')).toBe(true);
    const count = (t: TwistId | null) => createLevel(4, new Rng(2), 'rain', t).schedule.length;
    expect(count('swarm')).toBeGreaterThan(count(null));
    const speed = (t: TwistId | null) => createLevel(4, new Rng(2), 'rain', t).schedule.find((z) => z.kind === 'block')!.vy;
    expect(speed('swift')).toBeGreaterThan(speed(null));
  });

  it('every kind allowed at a level is survived by the autopilot (the gauntlet: by the solver, below)', () => {
    for (const d of [2, 5] as const)
      for (const { id } of kindsAt(d, KINDS).filter((k) => k.id !== 'gauntlet')) {
        const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed, id, null));
        expect(wins(runs), `${id} level ${d}`).toBeGreaterThanOrEqual(d === 2 ? 4 : 2);
      }
  }, 90_000);

  it('every twist on top of a kind is survived by the autopilot at Master', () => {
    for (const twist of TWISTS) {
      const runs = [1, 2, 3, 4].map((seed) => autopilot(5, seed, 'shrapnel', twist));
      expect(wins(runs), twist).toBeGreaterThanOrEqual(2);
    }
  }, 60_000);

  it('bombs burst into shards, seekers turn towards the player, snipers aim at the player', () => {
    const s = createLevel(3, new Rng(5), 'shrapnel');
    let bursts = 0;
    s.target = { x: 10, y: 10 };
    for (let t = 0; t < 15 && !bursts; t += DT) bursts += step(s, DT).bursts.length;
    expect(bursts).toBeGreaterThan(0);
    expect(s.live.some((z) => z.kind === 'shard')).toBe(true);

    const k = createLevel(3, new Rng(5), 'seekers');
    k.target = { x: 20, y: H - 20 };
    for (let t = 0; t < 12 && !k.live.some((z) => z.kind === 'seeker' && z.y > 40); t += DT) step(k, DT);
    const z = k.live.find((q) => q.kind === 'seeker')!;
    expect(z.vx).toBeLessThan(0); // steering left, towards the player

    const n = createLevel(4, new Rng(5), 'snipers', null);
    n.target = { x: 30, y: H - 30 };
    for (let t = 0; t < 12 && !n.live.some((q) => q.kind === 'aimed'); t += DT) step(n, DT);
    const shot = n.live.find((q) => q.kind === 'aimed')!;
    const aim = Math.atan2(n.py - (shot.y + shot.h / 2), n.px - (shot.x + shot.w / 2));
    expect(Math.abs(Math.atan2(shot.vy, shot.vx) - aim)).toBeLessThan(0.1);
  });

  it('lasers warn first and only hurt once they fire, then go out', () => {
    const s = createLevel(3, new Rng(1), 'lasers', null);
    s.schedule = [];
    s.live = [{ kind: 'laser', id: 900, t: s.clock, x: 0, y: s.py - 5, vx: 0, vy: 0, w: W, h: 10, life: 0.8 }];
    expect(step(s, 0.5).hurt).toBe(false);
    s.invulnerable = 0;
    expect(step(s, 0.4).hurt).toBe(true);
    s.invulnerable = 0;
    step(s, LASER_FIRE_S);
    expect(s.live.some((z) => z.kind === 'laser')).toBe(false);
  });

  it('turret fans always leave a hole the player fits through', () => {
    for (const d of [2, 5] as const)
      for (const seed of [1, 2, 3]) {
        const s = createLevel(d, new Rng(seed), 'turrets', null);
        const pellets = s.schedule.filter((z) => z.kind === 'pellet');
        expect(pellets.length).toBeGreaterThan(0);
        // At the player's height, the widest opening between two pellets of a fan beats the player.
        const fan = pellets.filter((z) => z.t === pellets[0].t);
        const xs = fan.map((z) => z.x + z.w / 2 + (z.vx / z.vy) * (H - 60 - z.y)).sort((a, b) => a - b);
        let widest = 0;
        for (let i = 1; i < xs.length; i++) widest = Math.max(widest, xs[i] - xs[i - 1] - 10);
        expect(widest).toBeGreaterThan(PLAYER_R * 3);
      }
  });

  it('a chain of near misses unlocks a shield, then slow-mo, then a magnet and a blast', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    s.time = s.clock = 5;
    const unlocked: string[] = [];
    const stars = s.stars.length;
    let blastLeft = -1;
    // Hazards parked just out of reach, one at a time: each is a near miss.
    for (let i = 0; i < CHAIN_TIERS[3]; i++) {
      s.live.push({ kind: 'block', id: 1000 + i, t: s.clock, x: s.px + 14, y: s.py - 5, vx: 0, vy: 0, w: 10, h: 10, life: 0 });
      const ev = step(s, DT);
      if (ev.unlocked) unlocked.push(ev.unlocked);
      if (ev.unlocked === 'blast') blastLeft = s.live.length;
      s.live = [];
    }
    expect(unlocked).toEqual(['shield', 'slow', 'magnet', 'blast']);
    expect(s.shield).toBe(true);
    expect(s.grazes).toBe(CHAIN_TIERS[3]);
    expect(blastLeft).toBe(0);
    expect(s.slow).toBeGreaterThan(0);
    expect(s.magnet).toBeGreaterThan(0);
    expect(s.stars.length).toBe(stars + 4); // the magnet's star shower
  });

  it('the shield soaks up a hit, slow-mo slows hazards, a blast clears them for points', () => {
    const s = createLevel(3, new Rng(7), 'classic');
    grant(s, 'shield');
    s.live.push({ kind: 'block', id: 999, t: 0, x: s.px - 5, y: s.py - 5, vx: 0, vy: 100, w: 10, h: 10, life: 0 });
    const ev = step(s, DT);
    expect(ev.shielded).toBe(true);
    expect(ev.hurt).toBe(false);
    expect(s.lives).toBe(livesFor(3));
    expect(s.shield).toBe(false);

    grant(s, 'slow');
    const clock = s.clock;
    step(s, 1);
    expect(s.clock - clock).toBeLessThan(0.5);

    s.live.push({ kind: 'block', id: 998, t: 0, x: 10, y: 10, vx: 0, vy: 0, w: 10, h: 10, life: 0 });
    const score = s.score;
    grant(s, 'blast');
    expect(s.live.length).toBe(0);
    expect(s.score).toBeGreaterThan(score);
  });

  it('a hit breaks the chain', () => {
    const s = createLevel(3, new Rng(7), 'classic');
    s.chain = 4;
    s.tier = 1;
    s.live.push({ kind: 'block', id: 999, t: 0, x: s.px - 5, y: s.py - 5, vx: 0, vy: 0, w: 10, h: 10, life: 0 });
    expect(step(s, DT).hurt).toBe(true);
    expect(s.chain).toBe(0);
  });

  it('names the kind it dealt on the start gate, with the twist at the top levels', () => {
    const m = mountGame(dodge, 3, 5);
    expect(m.variant?.id).toBe(createLevel(3, new Rng(5)).kind);
    m.inst.destroy?.();
    const top = mountGame(dodge, 5, 5);
    const s = createLevel(5, new Rng(5));
    expect(top.variant?.id).toBe(`${s.kind}+${s.twist}`);
    top.inst.destroy?.();
    for (const lang of ['en', 'fr'] as const)
      for (const { id } of KINDS)
        for (const t of [null, ...TWISTS]) {
          _setLocaleForTests(lang);
          const v = variantOf(id, t);
          expect(v.name.length, `${lang} ${id}`).toBeLessThanOrEqual(18);
          expect(v.blurb.length, `${lang} ${id} ${t}: ${v.blurb}`).toBeLessThanOrEqual(60);
        }
    _setLocaleForTests('en');
  });
});

describe('dodge maze waves', () => {
  it('has a pack of hand-made waves, well formed, for every level', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((w) => w.id)).size).toBe(PACK.length);
    for (const w of PACK) {
      expect(w.min).toBeLessThanOrEqual(w.max);
      for (const r of w.rows) expect(r, w.id).toMatch(new RegExp(`^[#.]{${LANES}}$`));
    }
    for (const d of LEVELS) expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(5);
  });

  it('every pack wave can be crossed untouched at the fastest level it is dealt at, both ways round', () => {
    for (const w of PACK) {
      // The swift twist makes waves 10% faster from Expert on.
      const v = waveSpeedFor(w.max) * (w.max >= 4 ? 1.1 : 1);
      expect(crossable(w.rows, v), w.id).toBe(true);
      expect(crossable(mirror(w.rows), v), `${w.id} mirrored`).toBe(true);
    }
  }, 60_000);

  it('carved waves can always be crossed untouched', () => {
    for (const d of LEVELS)
      for (let seed = 0; seed < 4; seed++) {
        const rows = carveWave(new Rng(seed), d);
        expect(crossable(rows, waveSpeedFor(d) * (d >= 4 ? 1.1 : 1)), `level ${d} seed ${seed}\n${rows.join('\n')}`).toBe(true);
      }
  }, 60_000);

  it('a whole gauntlet run can be crossed untouched, waves back to back', () => {
    for (const d of LEVELS)
      for (const twist of d >= 4 ? (['swift', 'swarm'] as const) : [null])
        for (const seed of [1]) {
          const s = createLevel(d, new Rng(seed), 'gauntlet', twist);
          expect(s.waves.length).toBeGreaterThanOrEqual(3);
          expect(solve(s.schedule, 0, s.duration, { x: s.px, y: s.py }), `level ${d} ${twist} seed ${seed}`).not.toBeNull();
        }
  }, 60_000);

  it('deals pack waves and carved ones across seeds', () => {
    const ids = new Set<string>();
    for (let seed = 0; seed < 40; seed++) for (const w of createLevel(5, new Rng(seed), 'gauntlet').waves) ids.add(w.id);
    expect(ids.has('carved')).toBe(true);
    expect([...ids].filter((id) => id !== 'carved').length).toBeGreaterThanOrEqual(8);
  });
});

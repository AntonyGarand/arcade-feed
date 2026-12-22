import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { raid as def } from '../src/games/raid';
import {
  COMBO_TIERS,
  createLevel,
  DIVE_WARN,
  grant,
  LIFE_BONUS,
  livesFor,
  SAFE_S,
  SHIP_R,
  type State,
  step,
} from '../src/games/raid/rules';
import {
  bossHpFor,
  countFor,
  curtainGapFor,
  FAN_STEP,
  H,
  KINDS,
  makeBoss,
  PACK,
  pointsFor,
  rateFor,
  RADIUS,
  RING_MAX,
  scaleFire,
  scriptsFor,
  speedFor,
  W,
  wavesFor,
  type KindId,
} from '../src/games/raid/waves';
import { mountGame } from './support/mount';

const DT = 1 / 60;

interface Threat {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

/**
 * A player that reads the screen: it scores a ring of nearby spots by how close the bullets (and
 * rammers) moving in straight lines would come over the next `look` seconds, prefers the spot under
 * its target, and bombs when every spot gets hit.
 */
function pilot(s: State, look: number, jitter: number) {
  const threats: Threat[] = [];
  for (const b of s.bullets) if (Math.abs(b.x - s.px) < 140 && Math.abs(b.y - s.py) < 170) threats.push({ ...b, r: b.r * 0.8 });
  for (const e of s.enemies)
    if (e.path.k !== 'ground' && Math.abs(e.x - s.px) < 140 && Math.abs(e.y - s.py) < 200)
      threats.push({ x: e.x, y: e.y, vx: e.vx, vy: e.vy, r: e.r * 0.75 });
  const b = s.boss?.alive ? s.boss : null;
  if (b) threats.push({ x: b.x, y: b.y, vx: 0, vy: 0, r: b.spec.w });
  // Target: the boss, or the enemy nearest above (leading its drift).
  let want = W / 2;
  if (b) want = b.x;
  else {
    let best = Infinity;
    for (const e of s.enemies) {
      if (e.y < 0 || e.y > s.py - 30) continue;
      const c = Math.abs(e.x - s.px) + (e.type === 'kamikaze' ? 0 : 20);
      if (c < best) {
        best = c;
        want = e.x + e.vx * ((s.py - e.y) / 560);
      }
    }
  }
  want += jitter;
  let pick = { x: s.px, y: s.py };
  let low = Infinity;
  let lowDanger = Infinity;
  for (const dx of [0, -7, 7, -17, 17, -32, 32, -54, 54])
    for (const dy of [0, -14, 14, -34, 34]) {
      const tx = Math.max(12, Math.min(W - 12, s.px + dx));
      const ty = Math.max(H * 0.34, Math.min(H - 18, s.py + dy));
      const dist = Math.hypot(tx - s.px, ty - s.py);
      let danger = 0;
      for (let t = 0.05; t <= look; t += 0.06) {
        // Already worse than the best spot: no need to look further (these loops are the whole cost of the suite).
        if (danger > low) break;
        const f = dist > 0 ? Math.min(1, (t * 520) / dist) : 0;
        const x = s.px + (tx - s.px) * f;
        const y = s.py + (ty - s.py) * f;
        const w = look - t + 0.15;
        for (const th of threats) {
          const gx = th.x + th.vx * t - x;
          const gy = th.y + th.vy * t - y;
          const near = SHIP_R + th.r + 9;
          if (gx > near || gx < -near || gy > near || gy < -near) continue;
          const gap = Math.sqrt(gx * gx + gy * gy) - SHIP_R - th.r;
          if (gap < 1.5) danger += 120 * w;
          else if (gap < 9) danger += (9 - gap) * 1.2 * w;
        }
      }
      const cost = danger + Math.abs(tx - want) * 0.06 + Math.abs(ty - (H - 70)) * 0.02 + dist * 0.01;
      if (cost < low) {
        low = cost;
        lowDanger = danger;
        pick = { x: tx, y: ty };
      }
    }
  s.target = pick;
  if (lowDanger >= 100 && s.safe <= 0 && s.bombs > 0) s.wantBomb = true;
}

/** Fly a whole raid. `slow`: sees less far ahead, reacts five times less often, aims sloppily. */
function autopilot(d: Difficulty, seed: number, slow = false, kind?: KindId, only?: string) {
  const s = createLevel(d, new Rng(seed), kind, only);
  const noise = new Rng(seed * 7 + 1);
  let jitter = 0;
  let hits = 0;
  for (let t = 0, f = 0; t < 240; t += DT, f++) {
    if (f % 30 === 0) jitter = (noise.next() * 2 - 1) * (slow ? 30 : 6);
    if (f % (slow ? 6 : 3) === 0) pilot(s, slow ? 0.3 : 0.55, jitter);
    const ev = step(s, DT);
    if (ev.hurt) hits++;
    if (ev.cleared) return { s, win: true, hits };
    if (ev.over) return { s, win: false, hits };
  }
  return { s, win: false, hits };
}

/** Every gun a level can fire, scaled. */
const allFires = (d: Difficulty) => [
  ...PACK.flatMap((sc) => sc.spawns.flatMap((e) => (e.fire ? [scaleFire(e.fire, d)] : []))),
  ...KINDS.flatMap((k) => makeBoss(k.id, d).phases.flat()),
];

describe('raid rules', () => {
  it('deals the same raid from the same seed, and different ones across seeds', () => {
    const a = createLevel(4, new Rng(42));
    const b = createLevel(4, new Rng(42));
    expect(a.kind).toBe(b.kind);
    expect(a.waves).toEqual(b.waves);
    expect(a.bossSpec).toEqual(b.bossSpec);
    const ids = (s: State) => s.waves.map((w) => w.id).join();
    expect([1, 2, 3, 4, 5].some((k) => ids(createLevel(4, new Rng(42 + k))) !== ids(a))).toBe(true);
  });

  it('has a hand-made pack of 12+ waves tagged by level, with scripts for every kind at every level it is dealt', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((sc) => sc.id)).size).toBe(PACK.length);
    expect(KINDS.length).toBeGreaterThanOrEqual(6);
    for (const sc of PACK) expect(sc.min).toBeLessThanOrEqual(sc.max);
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const { own, any } = scriptsFor(id, d);
        expect(own.length, `${id} ${d}`).toBeGreaterThan(0);
        expect(any.length, `${id} ${d}`).toBeGreaterThan(0);
        const s = createLevel(d, new Rng(3), id);
        expect(s.waves.length).toBe(wavesFor(d) - (id === 'gunship' ? 1 : 0));
        expect(s.waves.some((w) => w.id === `gen-${id}`)).toBe(true);
      }
  });

  it('gets steeply harder: faster, denser bullets, more waves, a tougher boss', () => {
    for (const d of LEVELS.slice(1)) {
      const p = (d - 1) as Difficulty;
      expect(speedFor(d)).toBeGreaterThan(speedFor(p));
      expect(rateFor(d)).toBeLessThan(rateFor(p));
      expect(countFor(d)).toBeGreaterThan(countFor(p));
      expect(wavesFor(d)).toBeGreaterThanOrEqual(wavesFor(p));
      expect(bossHpFor(d)).toBeGreaterThan(bossHpFor(p));
    }
    // Bullets per second from the whole pack: Master pours out well over three times Easy's.
    const flow = (d: Difficulty) => allFires(d).reduce((t, f) => t + (f.p === 'curtain' ? 12 : f.n) / f.every, 0);
    expect(flow(5)).toBeGreaterThan(flow(1) * 3);
  });

  it('keeps every volley readable: spaced fans and rings, a wide gap in every curtain', () => {
    for (const d of LEVELS) {
      const fires = allFires(d);
      const rings = fires.filter((f) => f.p === 'ring');
      const spirals = fires.filter((f) => f.p === 'spiral');
      const fans = fires.filter((f) => (f.p === 'fan' || f.p === 'aimed') && f.n > 1);
      expect(rings.length * spirals.length * fans.length).toBeGreaterThan(0);
      // Bullets of a ring 70 units out leave room for the ship's core between them.
      expect(Math.max(...rings.map((f) => f.n))).toBeLessThanOrEqual(RING_MAX);
      expect((2 * Math.PI * 70) / RING_MAX).toBeGreaterThan(2 * (SHIP_R + 4) + 4);
      // Bullets along a spiral arm are far enough apart to slip between; fans fan out.
      expect(Math.min(...spirals.map((f) => f.speed * f.every))).toBeGreaterThan(2 * (SHIP_R + 3) + 2);
      expect(Math.min(...fans.map((f) => f.spread / (f.n - 1)))).toBeGreaterThanOrEqual(FAN_STEP - 1e-9);
      const s = createLevel(d, new Rng(d), 'curtain');
      let curtains = 0;
      for (let t = 0; t < 120 && !s.boss; t += DT) {
        s.safe = 1;
        if (!step(s, DT).curtain) continue;
        curtains++;
        const rows = new Map<string, number[]>();
        for (const b of s.bullets) if (b.p === 'curtain') rows.set(b.y.toFixed(2), [...(rows.get(b.y.toFixed(2)) ?? []), b.x]);
        for (const xs of rows.values()) {
          const sorted = [0, ...xs.sort((a, b) => a - b), W];
          const widest = Math.max(...sorted.slice(1).map((x, i) => x - sorted[i]));
          expect(widest, `level ${d}`).toBeGreaterThanOrEqual(curtainGapFor(d));
        }
      }
      expect(curtains, `level ${d}`).toBeGreaterThan(0);
    }
  });

  it('offers the same points in every kind', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const s = createLevel(d, new Rng(11), id);
        const total = s.waves.reduce((t, w) => t + w.spawns.reduce((u, sp) => u + sp.pts, 0), 0) + s.bossSpec.pts;
        expect(total, `${id} ${d}`).toBe(pointsFor(d));
      }
  });

  it('is cleared by a sharp autopilot at every level, a sloppy one on Easy; Master is a real fight', () => {
    const slowHits: number[] = [];
    const slowWins: number[] = [];
    for (const d of LEVELS) {
      const runs = [1, 2, 3].map((k) => autopilot(d, k * 31 + d));
      const wins = runs.filter((r) => r.win);
      expect(wins.length, `level ${d}`).toBeGreaterThanOrEqual(2);
      const [two, three] = def.stars(d);
      const scores = wins.map((r) => r.s.score);
      expect(Math.max(...scores), `level ${d}`).toBeGreaterThanOrEqual(three);
      expect(scores.filter((x) => x >= two).length, `level ${d}`).toBe(wins.length);
    }
    for (const d of [1, 5] as const) {
      const slow = [1, 2, 3].map((k) => autopilot(d, k * 31 + d, true));
      slowWins.push(slow.filter((r) => r.win).length);
      slowHits.push(slow.reduce((t, r) => t + r.hits, 0));
    }
    expect(slowWins[0]).toBe(3);
    expect(slowHits[1]).toBeGreaterThan(slowHits[0]);
  });

  it.each([2, 4, 5] as const)('every kind can be cleared at level %i', (d) => {
    for (const { id } of kindsAt(d, KINDS)) {
      // One clear is proof enough; try a few seeds before giving up.
      const tries = [1, 2, 3].findIndex((k) => autopilot(d, k * 17 + d, false, id).win);
      expect(tries, `${id} level ${d}`).toBeGreaterThanOrEqual(0);
    }
  });

  it('escorts and gunships fire calmer than a swarm at Master, so every kind is about as deadly', () => {
    const gap = (kind: KindId, d: Difficulty) => {
      const fan = createLevel(d, new Rng(1), kind, 'zipper').waves[0].spawns.find((sp) => sp.fire)!;
      return fan.fire!.every;
    };
    for (const kind of ['escort', 'gunship', 'curtain'] as const) {
      expect(gap(kind, 5)).toBeGreaterThan(gap('swarm', 5) * 1.5);
      expect(gap(kind, 3)).toBe(gap('swarm', 3));
    }
  });

  it('shots hit what is drawn; bumping into an enemy takes its smaller core', () => {
    const s = createLevel(2, new Rng(8), 'belt', 'vee');
    for (let t = 0; t < 3 && !s.enemies.length; t += DT) step(s, DT);
    const e = { ...s.enemies[0], hp: 9, path: { k: 'line' as const, vx: 0, vy: 0 }, fire: null, x: s.px + 5 + RADIUS.dart * 1.2, y: 200 };
    Object.assign(s, { enemies: [e], shots: [], rest: 99, wave: 99, cool: 0 });
    for (let t = 0; t < 0.6; t += DT) step(s, DT);
    expect(e.hp).toBeLessThan(9);
    // Drawn wings brushing the ship: no harm.
    Object.assign(e, { x: s.px + SHIP_R + RADIUS.dart * 0.8, y: s.py, hp: 9 });
    expect(step(s, DT).hurt).toBe(false);
  });

  it.each(PACK.map((sc) => sc.id))('pack wave %s can be flown through at the ends of its level range', (id) => {
    const sc = PACK.find((p) => p.id === id)!;
    for (const d of new Set([sc.min, sc.max])) {
      const kind = sc.tags[0] ?? 'gunship';
      const flown = [1, 2].some((k) => {
        // Just the wave: done once the boss shows up, with lives to spare and kills made.
        const s = createLevel(d, new Rng(k * 13 + d), kind, id);
        let hits = 0;
        for (let t = 0, f = 0; t < 40 && !s.boss; t += DT, f++) {
          if (f % 3 === 0) pilot(s, 0.55, 0);
          if (step(s, DT).hurt) hits++;
        }
        return !!s.boss && s.lives > 0 && hits <= 1 && s.kills > 0;
      });
      expect(flown, `${id} level ${d}`).toBe(true);
    }
  });

  it('a hit costs a life, clears nearby bullets and grants a moment of safety; the shield takes one for you', () => {
    const s = createLevel(3, new Rng(5), 'belt');
    s.bullets = [
      { x: s.px, y: s.py, vx: 0, vy: 0, r: 3.5, p: 'aimed' },
      { x: s.px + 30, y: s.py, vx: 0, vy: 0, r: 3.5, p: 'aimed' },
      { x: s.px, y: 20, vx: 0, vy: 0, r: 3.5, p: 'aimed' },
    ];
    const ev = step(s, DT);
    expect(ev.hurt).toBe(true);
    expect(s.lives).toBe(livesFor(3) - 1);
    expect(s.bullets.length).toBe(1);
    expect(s.safe).toBeCloseTo(SAFE_S, 1);
    s.bullets.push({ x: s.px, y: s.py, vx: 0, vy: 0, r: 3.5, p: 'ring' });
    expect(step(s, DT).hurt).toBe(false);
    s.safe = 0;
    grant(s, 'shield');
    s.bullets.push({ x: s.px, y: s.py, vx: 0, vy: 0, r: 3.5, p: 'ring' });
    const ev2 = step(s, DT);
    expect(ev2.blocked).toBe(true);
    expect(s.lives).toBe(livesFor(3) - 1);
    expect(s.shield).toBe(false);
  });

  it('is lost when the ship sits still under fire', () => {
    const s = createLevel(5, new Rng(6), 'gunship');
    let over = false;
    for (let t = 0; t < 200 && !over; t += DT) over = step(s, DT).over;
    expect(over).toBe(true);
    expect(s.lives).toBe(0);
  });

  it('kills in a row unlock a spread shot then a shield; a bomb wipes the bullets and hits everything', () => {
    const s = createLevel(2, new Rng(8), 'swarm', 'hornets');
    for (let t = 0; t < 3 && !s.enemies.length; t += DT) step(s, DT);
    // A column of sitting targets over the ship, then let it fire.
    const e0 = s.enemies[0];
    s.enemies = Array.from({ length: COMBO_TIERS[1] }, (_, i) => ({
      ...e0,
      x: s.px,
      y: s.py - 60 - i * 6,
      hp: 1,
      path: { k: 'line' as const, vx: 0, vy: 0 },
    }));
    s.rest = 99;
    s.wave = 99;
    const powers: string[] = [];
    for (let t = 0; t < 4; t += DT) {
      const ev = step(s, DT);
      if (ev.power) powers.push(ev.power);
    }
    expect(powers).toEqual(['spread', 'shield']);
    expect(s.spread).toBeGreaterThan(0);
    expect(s.shield).toBe(true);
    const b = createLevel(3, new Rng(9), 'belt');
    for (let t = 0; t < 4; t += DT) step(b, DT);
    b.bullets.push({ x: 50, y: 50, vx: 0, vy: 10, r: 3.5, p: 'fan' });
    grant(b, 'bomb');
    const bombs = b.bombs;
    const hp = b.enemies.map((e) => e.hp);
    b.wantBomb = true;
    const ev = step(b, DT);
    expect(ev.bombed).toBe(true);
    expect(b.bombs).toBe(bombs - 1);
    expect(b.bullets.length).toBe(0);
    expect(b.enemies.every((e, i) => e.hp < hp[i]) || ev.kills.length > 0).toBe(true);
  });

  it('kamikazes flash, then dash at where the ship is', () => {
    const s = createLevel(3, new Rng(2), 'swarm', 'hornets');
    s.px = 40;
    let dash: { x: number; y: number } | null = null;
    for (let t = 0; t < 8 && !dash; t += DT) {
      s.safe = 1;
      s.cool = 1;
      dash = step(s, DT).dives[0] ?? null;
    }
    expect(dash).not.toBeNull();
    const k = s.enemies.find((e) => e.type === 'kamikaze' && e.path.k === 'line')!;
    expect(Math.sign(k.vx || (k.path.k === 'line' ? k.path.vx : 0))).toBe(Math.sign(40 - dash!.x));
    expect(DIVE_WARN).toBeGreaterThan(0.3);
  });

  it('brings in the boss after the last wave, and the raid ends when it falls', () => {
    const s = createLevel(1, new Rng(4), 'belt', 'vee');
    let boss = false;
    for (let t = 0; t < 60 && !boss; t += DT) boss = step(s, DT).boss === 'in';
    expect(boss).toBe(true);
    s.boss!.hp = 1;
    s.boss!.y = 100;
    s.px = s.boss!.x;
    s.safe = 9;
    let cleared = false;
    for (let t = 0; t < 3 && !cleared; t += DT) cleared = step(s, DT).cleared;
    expect(cleared).toBe(true);
    expect(s.score).toBeGreaterThanOrEqual(s.bossSpec.pts + s.lives * LIFE_BONUS);
  });

  it('flies from the keyboard and bombs with Space when mounted', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(def, d, 9);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).toMatch(/Wave/);
      m.inst.onKey!(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      m.run(0.5);
      m.inst.onKey!(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
      m.inst.onKey!(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
      m.run(0.3);
      m.inst.onKey!(new KeyboardEvent('keyup', { key: 'ArrowUp' }));
      expect(m.inst.onKey!(new KeyboardEvent('keydown', { key: ' ' }))).toBe(true);
      m.run(4);
      expect(m.outcome).toBe('');
      expect(m.inst.onKey!(new KeyboardEvent('keydown', { key: 'q' }))).toBe(false);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('names the kind it dealt on the gate', () => {
    for (let seed = 1; seed < 30; seed++) {
      const m = mountGame(def, 5, seed);
      expect(m.variant?.id).toBe(createLevel(5, new Rng(seed)).kind);
      expect(m.variant!.name.length).toBeLessThanOrEqual(18);
      expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
      m.inst.destroy?.();
      m.root.remove();
    }
  });
});

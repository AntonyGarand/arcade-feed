import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { lander } from '../src/games/lander';
import { PACK } from '../src/games/lander/pack';
import {
  CHAIN_TIERS,
  createLevel,
  KINDS,
  fuelFor,
  gravityFor,
  groundAt,
  livesFor,
  packAt,
  padsOpen,
  roofAt,
  roughFor,
  step,
  THRUST,
  TWIST_FROM,
  TWISTS,
  twistsFor,
  W,
  windFor,
  windNow,
  type KindId,
  type Pad,
  type State,
  type TwistId,
} from '../src/games/lander/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Highest ground (smallest y) between two x positions, with a margin either side. */
function peak(s: State, from: number, to: number): number {
  let top = Infinity;
  for (let x = Math.min(from, to) - 16; x <= Math.max(from, to) + 16; x += 5) top = Math.min(top, groundAt(s, Math.max(0, Math.min(W, x))));
  return top;
}

/** Lowest cave roof (largest y) between two x positions, with a margin either side. */
function ceiling(s: State, from: number, to: number): number {
  let low = -Infinity;
  for (let x = Math.min(from, to) - 16; x <= Math.max(from, to) + 16; x += 5) low = Math.max(low, roofAt(s, Math.max(0, Math.min(W, x))));
  return low;
}

const best = (p: Pad[]) => p.reduce((a, b) => (b.mult > a.mult ? b : a));
const widest = (p: Pad[]) => p.reduce((a, b) => (b.mult < a.mult ? b : a));

/**
 * Fly with a speed controller: through every ring first, then to a pad. It climbs over the ground in
 * the way (staying under a cave roof), slides over the target, then sinks slowly; the engine is pulsed
 * to give the push it wants.
 */
function fly(s: State, choose: (pads: Pad[]) => Pad = best) {
  const pad = choose(s.pads);
  let duty = 0;
  for (let t = 0; t < 120; t += DT) {
    if (s.phase === 'fly') {
      const ring = s.rings.filter((r) => !r.passed).sort((a, b) => Math.abs(a.x - s.x) - Math.abs(b.x - s.x))[0];
      // A moving pad: aim for where it is, and match its speed once over it.
      const px = ring ? ring.x : (pad.x0 + pad.x1) / 2;
      const pv = !ring && pad.rail ? pad.rail.v : 0;
      const dx = px - s.x;
      const over = ring ? Math.abs(dx) < 10 : Math.abs(dx) < (pad.x1 - pad.x0) / 2 - 9;
      const ahead = s.x + Math.sign(dx) * Math.min(Math.abs(dx), 70);
      let clear = peak(s, s.x, ahead) - 40;
      const roof = ceiling(s, s.x, ahead) + 26;
      if (clear < roof) clear = Math.min(peak(s, s.x, ahead) - 22, roof + 4);
      const h = (ring ? ring.y : pad.y) - (s.y + 11);
      let vxWant = over ? pv + dx * (pv ? 2 : 1.2) : Math.max(-45, Math.min(45, dx * 0.7));
      // Still up in a cave's shaft: drop below the roof ahead before flying on.
      const shaft = s.roof != null && s.y < ceiling(s, s.x, s.x + Math.sign(dx) * 30) + 24;
      if (shaft) vxWant = Math.max(-6, Math.min(6, vxWant));
      // A rock or mine just ahead at this height: hang back until it's gone by.
      const dir = Math.sign(dx);
      if (s.rocks.some((r) => (r.x - s.x) * dir > -5 && (r.x - s.x) * dir < 45 && Math.abs(r.y - s.y) < 30)) vxWant = -dir * 8;
      // One closing in within half a second: back away from it.
      const threat = s.rocks.find((r) => Math.hypot(r.x + r.vx * 0.5 - s.x - s.vx * 0.5, r.y - s.y - s.vy * 0.5) < r.r + 22);
      let vyWant: number;
      if (ring && over) vyWant = Math.max(-30, Math.min(30, (ring.y - s.y) * 1.2));
      else if (!over && s.y > clear) vyWant = -25;
      else if (!over) vyWant = Math.min(20, (clear - s.y) * 0.5);
      else vyWant = Math.max(9, Math.min(50, h * 0.45));
      if (threat) {
        vxWant = threat.x > s.x ? -25 : 25;
        vyWant = threat.y > s.y ? -20 : 25;
      }
      if (shaft) vyWant = 30;
      else if (s.roof && s.y < roofAt(s, s.x) + 22) vyWant = Math.max(vyWant, 15);
      const fx = (vxWant - s.vx) * 1.6 - windNow(s);
      const fy = s.gravity - (vyWant - s.vy) * 1.6;
      const near = !ring && h < 26;
      const angle = Math.atan2(fx, Math.max(fy, 8));
      s.tilt = Math.max(near ? -0.2 : -0.8, Math.min(near ? 0.2 : 0.8, angle));
      const need = fy > 0 ? Math.hypot(fx, fy) / THRUST : 0;
      duty += Math.min(1, need);
      s.thrust = duty >= 1 && Math.abs(s.angle - s.tilt) < 0.35;
      if (s.thrust) duty -= 1;
    }
    const ev = step(s, DT);
    if (ev.landed) return { s, win: true };
    if (ev.over) return { s, win: false };
    if (ev.retry) duty = 0;
  }
  return { s, win: false };
}

const autopilot = (d: Difficulty, seed: number, choose?: (pads: Pad[]) => Pad, kind?: KindId, twist?: TwistId | null) =>
  fly(createLevel(d, new Rng(seed), kind, { twist }), choose);

const wins = (runs: { win: boolean }[]) => runs.filter((r) => r.win).length;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
/** Moving hazards can catch the autopilot (it never dodges): a lower bar for them. */
const hazard = (k: KindId) => k === 'asteroids' || k === 'mines';

describe('lander rules', () => {
  it('deals the same kind, twist, ground, pads and pickups from the same seed', () => {
    for (const d of LEVELS)
      for (const seed of [6, 9, 21]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect([a.kind, a.twist, a.layout?.id]).toEqual([b.kind, b.twist, b.layout?.id]);
        expect(a.pickups).toEqual(b.pickups);
        expect(a.rocks).toEqual(b.rocks);
        expect(a.rings).toEqual(b.rings);
        expect(a.ground).toEqual(b.ground);
        expect(a.roof).toEqual(b.roof);
        expect(a.pads).toEqual(b.pads);
      }
    expect(createLevel(4, new Rng(6)).ground).not.toEqual(createLevel(4, new Rng(7)).ground);
  });

  it('gets harder: stronger gravity, less fuel, rougher ground, wind, fewer pads and lives', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(gravityFor(d)).toBeGreaterThan(gravityFor(lo));
      expect(fuelFor(d)).toBeLessThan(fuelFor(lo));
      expect(roughFor(d)).toBeGreaterThan(roughFor(lo));
      expect(windFor(d)).toBeGreaterThan(windFor(lo));
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor(lo));
    }
    expect(createLevel(1, new Rng(1), 'classic').pads.length).toBeGreaterThan(createLevel(5, new Rng(1), 'classic').pads.length);
    expect(livesFor(5)).toBe(1);
  });

  it('flattens the ground under every pad, in every kind and hand-made site', () => {
    const check = (s: State, id: string) => {
      for (const p of s.pads) for (let x = p.x0; x <= p.x1; x += 3) expect(groundAt(s, x), id).toBe(p.y);
      // A moving pad's whole rail is flat too.
      for (const p of s.pads.filter((q) => q.rail))
        for (let x = p.rail!.lo; x <= p.rail!.hi + p.x1 - p.x0; x += 3) expect(groundAt(s, x), id).toBe(p.y);
      // Any roof leaves room for the ship over every pad.
      for (const p of s.pads) expect(groundAt(s, (p.x0 + p.x1) / 2) - roofAt(s, (p.x0 + p.x1) / 2), id).toBeGreaterThan(60);
    };
    for (const { id } of KINDS) for (const seed of [1, 2, 3, 4]) check(createLevel(5, new Rng(seed), id, { twist: 'tiny' }), id);
    for (const lay of PACK) check(createLevel(lay.max, new Rng(1), 'pack', { layout: lay.id, twist: null }), lay.id);
  });

  it('deals different kinds across seeds, each only from its level on, and a twist from Expert', () => {
    const seen = new Set<string>();
    const twists = new Set<string>();
    for (let seed = 0; seed < 120; seed++) {
      const s = createLevel(5, new Rng(seed));
      seen.add(s.kind);
      if (s.twist) twists.add(s.twist);
      expect(twistsFor(s.kind)).toContain(s.twist);
    }
    expect(seen.size).toBeGreaterThanOrEqual(9);
    expect(twists.size).toBe(TWISTS.length);
    for (let seed = 0; seed < 40; seed++) {
      const s = createLevel(1, new Rng(seed));
      expect(kindsAt(1, KINDS).map((k) => k.id)).toContain(s.kind);
      expect(s.twist).toBeNull();
      expect(createLevel(TWIST_FROM, new Rng(seed)).twist).not.toBeNull();
    }
  });

  it('deals every hand-made site somewhere, only within its levels', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    const seen = new Set<string>();
    for (const d of LEVELS) {
      expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(4);
      for (let seed = 0; seed < 80; seed++) {
        const s = createLevel(d, new Rng(seed), 'pack');
        expect(d).toBeGreaterThanOrEqual(s.layout!.min);
        expect(d).toBeLessThanOrEqual(s.layout!.max);
        seen.add(s.layout!.id);
      }
    }
    expect(seen.size).toBe(PACK.length);
  });

  it('twists each kind: canyon spires, a sliding pad, low gravity, storm, rocks, rings, a roof, crumbling pads, mines', () => {
    const base = createLevel(3, new Rng(3), 'classic');
    expect(Math.min(...createLevel(3, new Rng(3), 'canyon').ground)).toBeLessThan(200);
    const mov = createLevel(3, new Rng(3), 'moving');
    const slider = mov.pads.find((p) => p.rail)!;
    const x0 = slider.x0;
    for (let i = 0; i < 60; i++) step(mov, DT);
    expect(slider.x0).not.toBe(x0);
    expect(createLevel(3, new Rng(3), 'moon').gravity).toBeLessThan(base.gravity);
    const storm = createLevel(3, new Rng(3), 'storm');
    const sides = new Set<number>();
    for (let t = 0; t < 15; t += 0.5) {
      storm.time = t;
      sides.add(Math.sign(windNow(storm)));
    }
    expect(sides.has(1) && sides.has(-1)).toBe(true);
    expect(createLevel(3, new Rng(3), 'asteroids').rocks.length).toBeGreaterThan(0);
    expect(base.rocks).toEqual([]);
    expect(base.roof).toBeNull();
    const rings = createLevel(3, new Rng(3), 'rings');
    expect(rings.rings.length).toBe(2);
    expect(padsOpen(rings)).toBe(false);
    expect(createLevel(3, new Rng(3), 'cave').roof).not.toBeNull();
    expect(createLevel(3, new Rng(3), 'crumble').pads.every((p) => p.life! > 0)).toBe(true);
    const mines = createLevel(4, new Rng(3), 'mines', { twist: null });
    expect(mines.rocks.length).toBeGreaterThan(0);
    const y0 = mines.rocks.map((r) => r.y);
    for (let i = 0; i < 30; i++) step(mines, DT);
    expect(mines.rocks.map((r) => r.y)).not.toEqual(y0);
    // Twists: heavier, thirstier, faster start, smaller pads, extra rocks.
    const at = (twist: TwistId | null) => createLevel(5, new Rng(4), 'classic', { twist });
    expect(at('heavy').gravity).toBeGreaterThan(at(null).gravity);
    expect(at('thirsty').fuelMax).toBeLessThan(at(null).fuelMax);
    expect(Math.abs(at('gusty').wind)).toBeGreaterThan(Math.abs(at(null).wind));
    expect(at('rocky').rocks.length).toBe(2);
    const w = (s: State) => s.pads.reduce((t, p) => t + p.x1 - p.x0, 0);
    expect(w(at('tiny'))).toBeLessThan(w(at(null)));
  });

  it('a pad that crumbled no longer counts, and the pads stay shut until every ring is passed', () => {
    const s = createLevel(3, new Rng(5), 'crumble');
    const p = s.pads[0];
    const land = () => {
      s.x = (p.x0 + p.x1) / 2;
      s.y = p.y - 11.5;
      s.vx = s.vy = s.angle = 0;
      s.phase = 'fly';
      return step(s, DT);
    };
    s.flight = p.life! + 1;
    expect(land().landed).toBe(false);
    const r = createLevel(3, new Rng(5), 'rings');
    const q = r.pads[0];
    r.x = (q.x0 + q.x1) / 2;
    r.y = q.y - 11.5;
    expect(step(r, DT).landed).toBe(false);
  });

  it('every kind can be landed by the autopilot, with and without a twist', () => {
    for (const d of [2, 3, 5] as const)
      for (const { id } of kindsAt(d, KINDS)) {
        const runs = SEEDS.map((seed) => autopilot(d, seed, undefined, id, null));
        expect(wins(runs), `${id} level ${d}`).toBeGreaterThanOrEqual(hazard(id) ? 4 : id === 'pack' ? 5 : 6);
      }
    for (const { id } of kindsAt(5, KINDS))
      for (const twist of twistsFor(id)) {
        const runs = [1, 2, 3, 4].map((seed) => autopilot(5, seed, widest, id, twist));
        expect(wins(runs), `${id} + ${twist}`).toBeGreaterThanOrEqual(hazard(id) || twist === 'rocky' ? 2 : 3);
      }
  });

  it('every hand-made site can be landed by the autopilot across its levels', () => {
    for (const lay of PACK)
      for (const d of [lay.min, lay.max]) {
        const runs = [1, 2, 3, 4].map((seed) => fly(createLevel(d, new Rng(seed), 'pack', { layout: lay.id, twist: null })));
        expect(wins(runs), `${lay.id} level ${d}`).toBeGreaterThanOrEqual(lay.mines || lay.rocks ? 2 : 3);
      }
  });

  it('a quick chain of pickups refills the tank, then gives a shield that takes a crash, then slow motion', () => {
    const s = createLevel(2, new Rng(8), 'classic');
    const rewards: string[] = [];
    let refilled = 0;
    s.fuel = 1;
    // Teleport onto each pickup in turn, quickly.
    s.pickups.forEach((p, i) => {
      if (i >= CHAIN_TIERS[2]) return;
      s.x = p.x;
      s.y = p.y;
      s.vx = s.vy = 0;
      const ev = step(s, DT);
      if (ev.reward) rewards.push(ev.reward);
      if (ev.reward === 'refill') refilled = s.fuel;
    });
    expect(rewards).toEqual(['refill', 'shield', 'slow']);
    expect(refilled).toBeCloseTo(s.fuelMax, 1);

    expect(s.shield).toBe(true);
    expect(s.slow).toBeGreaterThan(0);
    expect(s.bonus).toBeGreaterThan(0);
    // Dive into the ground: the shield bounces the ship back up instead of a crash.
    s.x = 150;
    s.y = groundAt(s, 150) - 12;
    s.vy = 80;
    s.angle = 1;
    let shielded = false;
    for (let i = 0; i < 10 && !shielded; i++) {
      const ev = step(s, DT);
      shielded = ev.shielded;
      expect(ev.crashed).toBe(false);
    }
    expect(shielded).toBe(true);
    expect(s.shield).toBe(false);
    expect(s.lives).toBe(livesFor(2));
  });

  it('a chain breaks when pickups are too far apart in time', () => {
    const s = createLevel(1, new Rng(2), 'classic');
    const [a, b] = s.pickups;
    s.x = a.x;
    s.y = a.y;
    step(s, DT);
    expect(s.chain).toBe(1);
    s.y = 60;
    for (let t = 0; t < 4; t += DT) {
      s.vx = s.vy = 0;
      s.x = 20;
      s.y = 60;
      step(s, DT);
    }
    expect(s.chain).toBe(0);
    s.x = b.x;
    s.y = b.y;
    step(s, DT);
    expect(s.chain).toBe(1);
  });

  it('is landed by an autopilot at every level; only the best pad with a clean run scores three stars', () => {
    for (const d of LEVELS) {
      const runs = SEEDS.map((seed) => autopilot(d, seed, undefined, 'classic', null));
      const easy = [1, 2, 3].map((seed) => autopilot(d, seed, widest, 'classic', null));
      const [two, three] = lander.stars(d);
      expect(wins(runs), `level ${d}`).toBeGreaterThanOrEqual(7);
      expect(runs.filter((r) => r.s.score >= three).length, `level ${d} three stars`).toBeGreaterThanOrEqual(3);
      // The widest pad is safe but pays less: never three stars, and only one where it's a ×1 (unless a
      // chain of pickups refilled the tank on the way).
      expect(easy.every((r) => r.win)).toBe(true);
      expect(easy.filter((r) => r.s.bonus < 30 && r.s.score >= (r.s.pad?.mult === 1 ? two : three))).toEqual([]);
    }
    // Master's ★★★ asks for more than a bare autopilot landing on most seeds: pickups or a softer touch.
    const [, three] = lander.stars(5);
    const runs = SEEDS.map((seed) => autopilot(5, seed, undefined, 'classic', null));
    expect(runs.filter((r) => r.s.score >= three).length).toBeLessThan(SEEDS.length);
  });

  it('crashes when falling without the engine, then retries with a full tank, then ends', () => {
    const s = createLevel(3, new Rng(2), 'classic');
    let crashes = 0;
    let retries = 0;
    let over = false;
    const refills: number[] = [];
    s.fuel = 1;
    for (let t = 0; t < 60 && !over; t += DT) {
      s.thrust = true;
      const ev = step(s, DT);
      if (ev.crashed) crashes++;
      if (ev.retry) {
        retries++;
        refills.push(s.fuel);
        s.fuel = 0;
      }
      over = ev.over;
    }
    expect(over).toBe(true);
    expect(crashes).toBe(livesFor(3));
    expect(retries).toBe(livesFor(3) - 1);
    expect(refills).toEqual(Array.from({ length: livesFor(3) - 1 }, () => fuelFor(3)));
  });
});

describe('lander card', () => {
  const key = (m: ReturnType<typeof mountGame>, type: 'keydown' | 'keyup', k: string) =>
    m.inst.onKey?.(new KeyboardEvent(type, { key: k }));

  it('names every kind, twist and site within the length limits, in both languages', () => {
    for (const loc of ['en', 'fr'] as const) {
      _setLocaleForTests(loc);
      for (let seed = 0; seed < 150; seed++) {
        const m = mountGame(lander, ((seed % 5) + 1) as Difficulty, seed);
        expect(m.variant!.name.length, m.variant!.name).toBeLessThanOrEqual(18);
        expect(m.variant!.blurb!.length, m.variant!.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
    }
    _setLocaleForTests('en');
  });

  for (const d of [1, 5] as const)
    it(`mounts at level ${d}, flies with the keyboard and reports fuel`, () => {
      const m = mountGame(lander, d, 5);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      const s = createLevel(d, new Rng(5));
      expect(m.variant?.id).toBe(s.layout ? `pack-${s.layout.id}` : s.kind);
      const before = m.status;
      expect(before).not.toBe('');
      expect(key(m, 'keydown', 'ArrowUp')).toBe(true);
      expect(key(m, 'keydown', 'ArrowLeft')).toBe(true);
      m.run(0.5);
      key(m, 'keyup', 'ArrowLeft');
      key(m, 'keyup', 'ArrowUp');
      expect(m.status).not.toBe(before);
      expect(m.outcome).toBe('');
      // Hands off: it falls and crashes until the attempts run out.
      m.run(80);
      expect(m.outcome).toBe('lose');
      expect(m.lives?.[0]).toBe(0);
      m.inst.destroy?.();
      m.root.remove();
    });
});

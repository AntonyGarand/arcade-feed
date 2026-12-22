import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { archery } from '../src/games/archery';
import { PACK } from '../src/games/archery/pack';
import {
  aimPath,
  arrowsFor,
  balloonY,
  BOW,
  clockFor,
  createLevel,
  current,
  goalFor,
  GROUND,
  guided,
  KINDS,
  MAX_ANGLE,
  MIN_ANGLE,
  mult,
  previewFor,
  ringScore,
  shoot,
  step,
  STREAK_TIERS,
  targetX,
  targetY,
  TWISTS,
  W,
  wind,
  type KindId,
  type Reward,
  type State,
  type StepEvents,
  type TwistId,
} from '../src/games/archery/rules';
import { variantId, variantText } from '../src/games/archery/text';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Fly the arrow in flight until it comes to rest. */
function fly(s: State, dt = DT): StepEvents {
  for (let t = 0; t < 20; t += dt) {
    const ev = step(s, dt);
    if (ev.landed) return ev;
  }
  throw new Error('arrow never landed');
}

/** How well a shot lands: its points, then closeness to the centre of the current target. */
function rate(s: State, angle: number, power: number, windScale: number): number {
  // A cheap copy: the flight only changes the arrow, the tallies, the balloons and the gust's copy.
  const c: State = {
    ...s,
    winds: s.winds.map((w) => w * windScale),
    gust: s.gust && { ...s.gust, amp: s.gust.amp * windScale },
    balloons: s.balloons.map((b) => ({ ...b })),
    hits: [...s.hits],
    stuck: [],
  };
  c.angle = angle;
  c.power = power;
  const t = c.targets[current(c)];
  shoot(c);
  const ev = fly(c, 1 / 30);
  return ev.points ? ev.points * 100 - Math.abs(ev.y - targetY(c, t)) : -Math.hypot(ev.x - targetX(c, t), ev.y - targetY(c, t));
}

/** Search a grid of aims on copies of the state, then refine around the best one. */
function bestAim(s: State, windScale = 1): [number, number] {
  let best: [number, number] = [s.angle, s.power];
  let top = -Infinity;
  const tryAim = (a: number, p: number) => {
    if (a < MIN_ANGLE || a > MAX_ANGLE || p < 0 || p > 1) return;
    const v = rate(s, a, p, windScale);
    if (v > top) [top, best] = [v, [a, p]];
  };
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) tryAim(MIN_ANGLE + ((MAX_ANGLE - MIN_ANGLE) * i) / 12, j / 8);
  for (const span of [0.04, 0.015, 0.005]) {
    const [a0, p0] = best;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) tryAim(a0 + i * span, p0 + j * span);
  }
  return best;
}

const noise = (r: Rng, sd: number) => (r.next() + r.next() + r.next() - 1.5) * sd * 2;

/**
 * Shoot every arrow: aim from a wind guess that's off by `windErr` (fraction, halved while the streak's
 * wind guide shows it), with aim noise `sd`.
 */
function autopilot(d: Difficulty, seed: number, sd: number, windErr: number, kind?: KindId, layout?: string, twist?: TwistId | null) {
  const s = createLevel(d, new Rng(seed), kind, layout, twist);
  const hand = new Rng(seed * 31 + 7);
  for (;;) {
    // A beat of waiting before each shot, so moving targets aren't always caught at the same spot.
    for (let i = hand.int(0, 30); i > 0; i--) step(s, DT);
    const [a, p] = bestAim(s, 1 + noise(hand, guided(s) ? windErr / 2 : windErr));
    s.angle = a + noise(hand, sd);
    s.power = Math.max(0, Math.min(1, p + noise(hand, sd)));
    shoot(s);
    const ev = fly(s);
    if (ev.cleared || ev.over) return { s, win: ev.cleared };
    while (s.phase !== 'aim') step(s, DT);
  }
}

describe('archery rules', () => {
  it('sets up the same range from the same seed', () => {
    const a = createLevel(4, new Rng(12));
    expect(createLevel(4, new Rng(12))).toEqual(a);
    expect(createLevel(4, new Rng(12)).kind).toBe(a.kind);
    expect(createLevel(4, new Rng(13)).targets).not.toEqual(a.targets);
    for (const d of LEVELS)
      for (let seed = 0; seed < 20; seed++) {
        const x = createLevel(d, new Rng(seed));
        expect(createLevel(d, new Rng(seed))).toEqual(x);
        expect(variantId(createLevel(d, new Rng(seed)))).toBe(variantId(x));
      }
  });

  it('gets harder: more targets, smaller faces, stronger wind, a shorter guide and a higher goal', () => {
    for (const d of LEVELS.slice(1)) {
      expect(goalFor(d)).toBeGreaterThan(goalFor((d - 1) as Difficulty));
      const lo = createLevel((d - 1) as Difficulty, new Rng(2), 'range', undefined, null);
      const hi = createLevel(d, new Rng(2), 'range', undefined, null);
      expect(hi.targets.length).toBeGreaterThanOrEqual(lo.targets.length);
      expect(hi.targets[0].r).toBeLessThan(lo.targets[0].r);
      const strength = (s: State) => s.winds.reduce((a, w) => a + Math.abs(w), 0) / s.winds.length;
      expect(strength(hi)).toBeGreaterThan(strength(lo));
      expect(previewFor(d)).toBeLessThan(previewFor((d - 1) as Difficulty));
    }
    expect(createLevel(5, new Rng(2), 'range').targets.some((t) => t.amp > 0)).toBe(true);
    expect(createLevel(1, new Rng(2), 'range').targets.every((t) => t.amp === 0)).toBe(true);
  });

  it('scores rings from the centre out', () => {
    expect(ringScore(0, 20)).toBe(10);
    expect(ringScore(-5, 20)).toBe(8);
    expect(ringScore(19, 20)).toBe(2);
    expect(ringScore(21, 20)).toBe(0);
  });

  it('shows a guide from the bow and flies the arrow down into the ground', () => {
    const s = createLevel(1, new Rng(3), 'range');
    const path = aimPath(s);
    expect(path.length).toBeGreaterThan(5);
    expect(path[0].x).toBeGreaterThan(BOW.x);
    s.angle = MIN_ANGLE;
    s.power = 0;
    shoot(s);
    const ev = fly(s);
    expect(ev.points).toBe(0);
    expect(ev.y).toBe(GROUND);
    expect(s.shot).toBe(1);
  });

  it('is lost once the goal is out of reach', () => {
    const s = createLevel(2, new Rng(4), 'range');
    let ev: StepEvents | null = null;
    while (!ev?.over) {
      while (s.phase !== 'aim') step(s, DT);
      s.angle = MIN_ANGLE;
      s.power = 0;
      shoot(s);
      ev = fly(s);
      expect(ev.cleared).toBe(false);
    }
    expect(s.shot).toBeLessThan(arrowsFor(2));
    expect(s.phase).toBe('done');
  });

  it('is welcoming at Easy, a real challenge at Master, and three stars need a sharp archer', () => {
    // Out of 8 seeds: wins for a decent archer (at least, at most), wins and ★★★ for a sharp one.
    const decentMin = [7, 7, 6, 2, 0];
    const decentMax = [8, 8, 8, 6, 3];
    const sharpMin = [8, 8, 7, 6, 6];
    const sharp3 = [5, 4, 4, 3, 1];
    for (const d of LEVELS) {
      const seeds = Array.from({ length: 8 }, (_, k) => k * 17 + d + 3);
      const decent = seeds.map((k) => autopilot(d, k, 0.03, 0.5));
      const sharp = seeds.map((k) => autopilot(d, k, 0.01, 0.15));
      const stars = (r: { s: State; win: boolean }) => starsFor(archery, d, r.win, r.s.score);
      const won = decent.filter((r) => r.win).length;
      expect(won, `level ${d}`).toBeGreaterThanOrEqual(decentMin[d - 1]);
      expect(won, `level ${d}`).toBeLessThanOrEqual(decentMax[d - 1]);
      expect(sharp.filter((r) => r.win).length, `level ${d}`).toBeGreaterThanOrEqual(sharpMin[d - 1]);
      expect(sharp.filter((r) => stars(r) === 3).length, `level ${d}`).toBeGreaterThanOrEqual(sharp3[d - 1]);
      expect(d < 3 || sharp.filter((r) => stars(r) === 3).length < 8, `level ${d}`).toBe(true);
      expect(decent.filter((r) => stars(r) === 3).length, `level ${d}`).toBeLessThanOrEqual(2);
      for (const r of decent.filter((x) => x.win)) expect(r.s.score).toBeGreaterThanOrEqual(goalFor(d));
    }
  });

  it('deals different kinds of range across seeds, each only from its level on', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBeGreaterThanOrEqual(4);
    const easy = kindsAt(1, KINDS).map((k) => k.id as string);
    for (let seed = 0; seed < 40; seed++) expect(easy).toContain(createLevel(1, new Rng(seed)).kind);
  });

  it('gives each kind its twist', () => {
    const wall = createLevel(3, new Rng(5), 'wall');
    expect(wall.wall).not.toBeNull();
    for (const t of wall.targets) expect(t.y).toBeLessThanOrEqual(wall.wall!.top);
    const fair = createLevel(3, new Rng(5), 'balloons');
    expect(fair.balloons.length).toBeGreaterThanOrEqual(3);
    const gusty = createLevel(3, new Rng(5), 'gusty');
    expect(new Set(Array.from({ length: 30 }, (_, i) => wind(gusty, i * 0.2))).size).toBeGreaterThan(5);
    expect(createLevel(3, new Rng(5), 'carnival').targets.every((t) => t.amp > 0)).toBe(true);
    expect(createLevel(3, new Rng(5), 'range').targets.some((t) => t.amp === 0)).toBe(true);
    // Rail targets slide sideways, pendulums swing (and rise a little at the ends), the canopy hangs
    // above every target, quick draw runs a shot clock.
    const rail = createLevel(3, new Rng(5), 'sliding');
    for (const t of rail.targets) {
      const xs = Array.from({ length: 40 }, (_, i) => targetX(rail, t, i * 0.1));
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(t.sx);
      expect(Math.max(...xs)).toBeLessThan(W);
    }
    const swing = createLevel(4, new Rng(5), 'pendulum', undefined, null);
    for (const t of swing.targets) {
      expect(t.rope).toBeGreaterThan(0);
      expect(t.y - t.rope).toBeGreaterThan(30);
      const xs = Array.from({ length: 40 }, (_, i) => targetX(swing, t, i * 0.1));
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(20);
      for (let i = 0; i < 40; i++) expect(targetY(swing, t, i * 0.1)).toBeLessThanOrEqual(t.y + 1e-9);
    }
    const canopy = createLevel(3, new Rng(5), 'canopy');
    expect(canopy.roof).not.toBeNull();
    for (const t of canopy.targets) for (let i = 0; i < 40; i++) expect(targetY(canopy, t, i * 0.1) - t.r).toBeGreaterThan(canopy.roof!.y);
    expect(createLevel(3, new Rng(5), 'quickdraw').clock).toBe(clockFor(3));
    expect(createLevel(3, new Rng(5), 'range').clock).toBe(0);
  });

  it('stops a high shot at the canopy', () => {
    const s = createLevel(3, new Rng(6), 'canopy');
    s.angle = 1;
    s.power = 1;
    shoot(s);
    const ev = fly(s);
    expect(ev.blocked).toBe(true);
    expect(ev.y).toBe(s.roof!.y);
    expect(s.streak).toBe(0);
  });

  it('loses the arrow when the shot clock runs out', () => {
    const s = createLevel(4, new Rng(6), 'quickdraw', undefined, null);
    let ev: StepEvents | null = null;
    let t = 0;
    while (!ev?.landed) {
      ev = step(s, DT);
      t += DT;
    }
    expect(ev.timeout).toBe(true);
    expect(t).toBeCloseTo(clockFor(4), 1);
    expect(s.hits).toEqual([0]);
    while (s.phase === 'show') step(s, DT);
    expect(s.left).toBe(s.clock);
  });

  it('stacks a twist on every range from Expert up, never one that repeats the kind', () => {
    const seen = new Set<string>();
    const repeats: string[] = [];
    for (const d of LEVELS)
      for (let seed = 0; seed < 60; seed++) {
        const s = createLevel(d, new Rng(seed));
        expect(s.twist === null).toBe(d < 4);
        if (s.twist) seen.add(s.twist);
        const id = variantId(s);
        if (s.kind === 'quickdraw' && s.twist === 'clock') repeats.push(id);
        if ((s.kind === 'gusty' || s.layout === 'storm') && s.twist === 'gusts') repeats.push(id);
        if ((s.kind === 'carnival' || s.kind === 'pendulum') && s.twist === 'bobbing') repeats.push(id);
      }
    expect(repeats).toEqual([]);
    expect([...seen].sort()).toEqual([...TWISTS].sort());
    expect(createLevel(5, new Rng(1), 'range', undefined, 'heavy').grav).toBeGreaterThan(
      createLevel(5, new Rng(1), 'range', undefined, null).grav,
    );
    const small = createLevel(5, new Rng(1), 'range', undefined, 'small');
    const plain = createLevel(5, new Rng(1), 'range', undefined, null);
    expect(small.targets[0].r).toBeLessThan(plain.targets[0].r);
    expect(createLevel(5, new Rng(1), 'range', undefined, 'clock').clock).toBeGreaterThan(0);
    expect(createLevel(5, new Rng(1), 'range', undefined, 'gusts').gust).not.toBeNull();
    expect(createLevel(5, new Rng(1), 'range', undefined, 'bobbing').targets.every((t) => t.amp > 0)).toBe(true);
  });

  it('every twist on top of a range can still be won', () => {
    for (const twist of TWISTS)
      for (const d of [4, 5] as const)
        for (const k of [1, 2]) {
          const r = autopilot(d, k * 13 + d, 0, 0, 'range', undefined, twist);
          expect(r.s.twist).toBe(twist);
          expect(r.win, `${twist} level ${d} seed ${k}`).toBe(true);
        }
  });

  it('has a pack of hand-made ranges for every level, each on the field and clearable', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const d of LEVELS)
      expect(
        PACK.some((p) => d >= p.min && d <= p.max),
        `level ${d}`,
      ).toBe(true);
    for (const p of PACK) {
      expect(p.min).toBeLessThanOrEqual(p.max);
      for (const t of p.targets) {
        expect(t.x).toBeGreaterThan(BOW.x + 80);
        expect(t.x + (t.slide ?? 0)).toBeLessThan(W);
        expect(t.y).toBeLessThan(GROUND - 30);
        expect(!p.wall || t.x > p.wall.x + 40, `${p.id} behind its wall`).toBe(true);
        expect(!p.roof || t.x < p.roof.x0 || t.x > p.roof.x1 || t.y - 30 > p.roof.y, `${p.id} under its roof`).toBe(true);
      }
      for (let lv = p.min; lv <= p.max; lv++) {
        const d = lv;
        const s = createLevel(lv, new Rng(1), undefined, p.id);
        expect(s.kind).toBe('pack');
        expect(s.layout).toBe(p.id);
        expect(s.targets.length).toBe(p.targets.length);
        expect(createLevel(lv, new Rng(1), undefined, p.id)).toEqual(s);
        // A perfect archer clears it on every seed, a sharp one on most.
        const sharp = [1, 2].map((k) => autopilot(lv, k * 7 + d, 0.01, 0.15, undefined, p.id).win);
        for (const k of [1, 2]) expect(autopilot(lv, k * 7 + d, 0, 0, undefined, p.id).win, `${p.id} level ${d} seed ${k}`).toBe(true);
        expect(sharp.some(Boolean), `${p.id} level ${d}`).toBe(true);
      }
    }
    // Dealt pack ranges only come from their level range.
    for (const d of LEVELS)
      for (let seed = 0; seed < 80; seed++) {
        const s = createLevel(d, new Rng(seed));
        if (!s.layout) continue;
        const p = PACK.find((x) => x.id === s.layout)!;
        expect(d).toBeGreaterThanOrEqual(p.min);
        expect(d).toBeLessThanOrEqual(p.max);
      }
  });

  it('names every kind, hand-made range and twist within the start-gate limits, in both languages', () => {
    const states: State[] = [];
    for (const d of LEVELS) {
      for (const { id } of kindsAt(d, KINDS))
        for (const tw of [null, ...TWISTS]) states.push(createLevel(d, new Rng(1), id, undefined, tw));
      for (const p of PACK.filter((x) => d >= x.min && d <= x.max))
        for (const tw of [null, ...TWISTS]) states.push(createLevel(d, new Rng(1), undefined, p.id, tw));
    }
    for (const s of states) {
      const v = variantText(s);
      for (const i of [0, 1]) {
        expect(v.name[i].length, v.name[i]).toBeLessThanOrEqual(18);
        expect(v.blurb[i].length, v.blurb[i]).toBeLessThanOrEqual(60);
        expect(v.name[i].length).toBeGreaterThan(0);
      }
    }
  });

  it('stops a flat shot at the palisade', () => {
    const s = createLevel(2, new Rng(6), 'wall');
    s.angle = 0;
    s.power = 1;
    shoot(s);
    const ev = fly(s);
    expect(ev.blocked).toBe(true);
    expect(ev.points).toBe(0);
    expect(ev.x).toBeLessThanOrEqual(s.wall!.x + s.wall!.w);
  });

  it('pops a balloon in the way for bonus points, and the arrow flies on', () => {
    const s = createLevel(2, new Rng(7), 'balloons');
    const b = s.balloons[0];
    s.angle = 0.3;
    s.power = 0.8;
    // Find where this shot crosses the balloon's column, then park the balloon there.
    const twin = structuredClone(s);
    twin.balloons = [];
    shoot(twin);
    while (twin.ax < b.x) step(twin, 1 / 600);
    b.rise = 0;
    b.y0 = twin.ay;
    expect(balloonY(b, 3)).toBeCloseTo(twin.ay);
    shoot(s);
    const pops: number[] = [];
    let ev: StepEvents;
    do {
      ev = step(s, DT);
      for (const q of ev.pops) pops.push(q.points);
    } while (!ev.landed);
    expect(pops).toEqual([2]);
    expect(b.popped).toBe(true);
    expect(s.score).toBe(2 + ev.points);
    expect(ev.x).toBeGreaterThan(b.x);
  });

  it('a streak of good shots unlocks the wind guide, double points, then a bonus arrow', () => {
    const s = createLevel(1, new Rng(8), 'range');
    const arrows = s.arrows;
    const plain = aimPath(s).length;
    const unlocked: Reward[] = [];
    /** What the player has after each arrow: guide on, its length, points multiplier. */
    const after: [boolean, boolean, number][] = [];
    let last: StepEvents | null = null;
    while (s.phase !== 'done') {
      const [a, p] = bestAim(s);
      s.angle = a;
      s.power = p;
      shoot(s);
      last = fly(s);
      expect(last.ring).toBeGreaterThanOrEqual(6);
      if (last.unlocked) unlocked.push(last.unlocked);
      after.push([guided(s), aimPath(s).length > plain * 2, mult(s)]);
      while (s.phase === 'show') step(s, DT);
    }
    expect(unlocked).toEqual(['guide', 'double', 'extra']);
    expect(after.slice(0, 3)).toEqual([
      [false, false, 1],
      [true, true, 1],
      [true, true, 2],
    ]);
    expect(s.arrows).toBe(arrows + 1);
    expect(s.hits.length).toBe(arrows + 1);
    expect(last?.cleared).toBe(true);
    // Every arrow after the second milestone scores double.
    for (const h of s.hits.slice(STREAK_TIERS[1])) expect(h).toBeGreaterThanOrEqual(12);
  });

  it('a weak shot breaks the streak and its rewards', () => {
    const s = createLevel(1, new Rng(9), 'range');
    for (let i = 0; i < STREAK_TIERS[1]; i++) {
      const [a, p] = bestAim(s);
      s.angle = a;
      s.power = p;
      shoot(s);
      fly(s);
      while (s.phase === 'show') step(s, DT);
    }
    expect(mult(s)).toBe(2);
    s.angle = MIN_ANGLE;
    s.power = 0;
    shoot(s);
    expect(fly(s).streak).toBe(0);
    expect(guided(s)).toBe(false);
    expect(mult(s)).toBe(1);
  });

  it('every kind allowed at a level can be won: always by a perfect archer, mostly by a sharp one', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        let wins = 0;
        for (const k of [1, 2, 3]) {
          const r = autopilot(d, k * 17 + d, 0, 0, id);
          expect(r.s.kind).toBe(id);
          expect(r.win, `perfect ${id} level ${d} seed ${k}`).toBe(true);
          if (autopilot(d, k * 17 + d, 0.01, 0.15, id).win) wins++;
        }
        expect(wins, `sharp ${id} level ${d}`).toBeGreaterThanOrEqual(d >= 4 ? 1 : 2);
      }
  });
});

describe('archery game', () => {
  const key = (m: ReturnType<typeof mountGame>, k: string, type = 'keydown') => m.inst.onKey?.(new KeyboardEvent(type, { key: k }));

  it('mounts, aims with the arrows and shoots with Space', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(archery, d, 5);
      expect(m.status).toContain(`0/${goalFor(d)}`);
      expect(m.variant?.name).toBeTruthy();
      const base = m.variant!.id.split('+')[0];
      expect([...KINDS.map((k) => k.id as string), ...PACK.map((p) => `pack:${p.id}`)]).toContain(base);
      expect(m.variant!.id.includes('+')).toBe(d >= 4);
      expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
      m.run(2);
      expect(m.outcome).toBe('');
      expect(key(m, 'ArrowUp')).toBe(true);
      m.run(0.3);
      key(m, 'ArrowUp', 'keyup');
      expect(key(m, ' ')).toBe(true);
      m.run(5);
      expect(m.status).toContain(`arrow 2/${arrowsFor(d)}`);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('can be won from the keyboard', () => {
    const m = mountGame(archery, 1, 6);
    const twin = createLevel(1, new Rng(6));
    // Plan each shot on the twin, then dial it in with the keys, one frame at a time.
    while (!m.outcome) {
      const [a, p] = bestAim(twin);
      for (let f = 0; f < 600 && (Math.abs(twin.angle - a) > 0.004 || Math.abs(twin.power - p) > 0.004); f++) {
        const turn = Math.abs(twin.angle - a) > 0.004 ? Math.sign(a - twin.angle) : 0;
        const pull = Math.abs(twin.power - p) > 0.004 ? Math.sign(p - twin.power) : 0;
        for (const [k, on] of [
          ['ArrowUp', turn > 0],
          ['ArrowDown', turn < 0],
          ['ArrowRight', pull > 0],
          ['ArrowLeft', pull < 0],
        ] as const)
          key(m, k, on ? 'keydown' : 'keyup');
        twin.turn = turn;
        twin.pull = pull;
        m.inst.frame?.(1 / 600);
        step(twin, 1 / 600);
      }
      for (const k of ['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft']) key(m, k, 'keyup');
      twin.turn = twin.pull = 0;
      key(m, ' ');
      shoot(twin);
      while (twin.phase !== 'aim' && twin.phase !== 'done') {
        m.inst.frame?.(DT);
        step(twin, DT);
      }
      expect(m.score).toBe(twin.score);
      if (twin.phase === 'done') break;
    }
    expect(m.outcome).toBe('win');
    expect(m.score).toBeGreaterThanOrEqual(goalFor(1));
  });
});

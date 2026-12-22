import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { golf } from '../src/games/golf';
import {
  BALL_R,
  COIN_POINTS,
  gateRect,
  grantBoon,
  KINDS,
  spinnerSeg,
  TWIST_FROM,
  TWISTS,
  type TwistId,
  W,
  type KindId,
  distanceField,
  fieldAt,
  putt,
  scoreOf,
  step,
  STROKE_POINTS,
  TRICK_TIERS,
  type State,
  type StepEvents,
} from '../src/games/golf/rules';
import { coinsFor, createLevel, gapFor, hits, holesAt, limitFor, parFor } from '../src/games/golf/course';
import { kindsAt } from '../src/core/variety';
import { _setLocaleForTests } from '../src/core/i18n';
import { HOLES, PACK_COLS, PACK_ROWS } from '../src/games/golf/pack';
import { KIND_NAMES } from '../src/games/golf/names';
import { mountGame } from './support/mount';

/** Roll the putt out. */
function roll(s: State, dt = 1 / 60): StepEvents {
  for (let t = 0; t < 30; t += dt) {
    const ev = step(s, dt);
    if (ev.stopped || ev.cleared) return ev;
  }
  throw new Error('ball never stopped');
}

/**
 * Try a fan of angles and powers on copies of the state; keep the putt that sinks, or else the one that
 * leaves the ball the shortest walk (around the walls) from the cup.
 */
function bestPutt(s: State, field: Float64Array): [number, number] {
  const rate = (a: number, p: number) => {
    // A putt only changes the ball and the coins: share the rest of the course (a deep copy costs more than the roll).
    const c = { ...s, coins: s.coins.map((x) => ({ ...x })) };
    c.aim = a;
    c.power = p;
    putt(c);
    const before = c.coins.filter((x) => x.taken).length;
    const ev = roll(c, 1 / 30);
    // Coins picked up on the way are worth a little detour.
    const coins = c.coins.filter((x) => x.taken).length - before;
    return (ev.cleared ? -1000 + p : fieldAt(field, c.bx, c.by) + (c.strokes - s.strokes - 1) * 400) - coins * 30;
  };
  const tried: [number, number, number][] = [];
  for (let i = 0; i < 36; i++)
    for (const p of [0.15, 0.32, 0.52, 0.74, 1]) {
      const a = (i / 36) * Math.PI * 2;
      tried.push([rate(a, p), a, p]);
    }
  // Refine around the three best, rating each putt by its worst outcome with the aim a hair off (a chaotic
  // bank shot that only works on an exact line isn't a plan).
  tried.sort((x, y) => x[0] - y[0]);
  const safe: [number, number, number][] = [];
  for (const [, a0, p0] of tried.slice(0, 3))
    for (const da of [-0.06, -0.03, 0, 0.03, 0.06])
      for (const dp of [-0.08, 0, 0.08]) {
        const p = Math.max(0.05, Math.min(1, p0 + dp));
        const a = a0 + da;
        safe.push([Math.max(rate(a - 0.01, p), rate(a, p), rate(a + 0.01, p)), a, p]);
      }
  safe.sort((x, y) => x[0] - y[0]);
  return [safe[0][1], safe[0][2]];
}

const noise = (r: Rng, sd: number) => (r.next() + r.next() + r.next() - 1.5) * sd * 2;

/** Play the hole out with aim and power off by about `sd`. */
function autopilot(d: Difficulty, seed: number, sd: number, kind?: KindId, hole?: string) {
  const s = createLevel(d, new Rng(seed), kind, hole);
  const field = distanceField(s);
  const hand = new Rng(seed * 13 + 5);
  for (;;) {
    const [a, p] = bestPutt(s, field);
    s.aim = a + noise(hand, sd);
    s.power = Math.max(0, Math.min(1, p * (1 + noise(hand, sd * 1.5))));
    putt(s);
    const ev = roll(s);
    if (ev.cleared || ev.over) return { s, win: ev.cleared };
  }
}

const SEEDS = [1, 2, 3, 4];

describe('golf rules', () => {
  it('lays out the same hole from the same seed', () => {
    const a = createLevel(5, new Rng(21));
    expect(createLevel(5, new Rng(21))).toEqual(a);
    expect(createLevel(5, new Rng(22)).walls).not.toEqual(a.walls);
  });

  it('gets harder: more walls and hazards, narrower gaps, a higher par', () => {
    const count = (d: Difficulty) => {
      let n = 0;
      for (let k = 1; k <= 6; k++) {
        const s = createLevel(d, new Rng(k), 'classic');
        n += s.walls.length + s.sand.length + s.water.length * 2;
      }
      return n;
    };
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(count(d)).toBeGreaterThan(count(lo));
      expect(gapFor(d)).toBeLessThan(gapFor(lo));
      expect(parFor(d)).toBeGreaterThanOrEqual(parFor(lo));
    }
    expect(createLevel(5, new Rng(3), 'classic').water.length).toBeGreaterThan(0);
  });

  it('always leaves a way from the tee to the cup', () => {
    for (const d of LEVELS)
      for (let k = 0; k < 12; k++) {
        const s = createLevel(d, new Rng(k * 101 + d));
        expect(fieldAt(distanceField(s), s.tee.x, s.tee.y), `level ${d} seed ${k}`).toBeLessThan(Infinity);
      }
  });

  it('bounces off walls, stops by friction, and costs a stroke in the water', () => {
    const s = createLevel(3, new Rng(4), 'classic');
    s.walls = s.walls.slice(0, 4);
    s.sand = [];
    s.pads = [];
    s.coins = [];
    s.gates = [];
    s.water = [{ x: 100, y: 150, w: 100, h: 40 }];
    s.bx = 150;
    s.by = 300;
    s.aim = Math.PI / 2; // straight down into the bottom wall
    s.power = 1;
    putt(s);
    let bumped = 0;
    let top = 300;
    for (let t = 0; t < 30 && s.rolling; t += 1 / 60) {
      bumped = Math.max(bumped, step(s, 1 / 60).bump);
      if (s.rolling) top = Math.min(top, s.by);
    }
    expect(bumped).toBeGreaterThan(0);
    expect(top).toBeLessThan(200); // came back up the course after the bounce
    expect(s.strokes).toBe(2); // the rebound carried it into the pond
    expect(s.bx).toBe(150);
    expect(s.by).toBe(300);
  });

  it('is lost when the strokes run out', () => {
    const s = createLevel(1, new Rng(5));
    let ev: StepEvents | null = null;
    while (!ev?.over) {
      s.aim = Math.atan2(s.cup.y - s.by, s.cup.x - s.bx) + Math.PI; // away from the cup
      s.power = 0.05;
      expect(putt(s)).toBe(true);
      ev = roll(s);
      expect(ev.cleared).toBe(false);
    }
    expect(s.strokes).toBe(limitFor(1));
    expect(putt(s)).toBe(false);
  });

  it('is holed out at every level by a decent player, and three stars need a sharp one', () => {
    let gold = 0;
    for (const d of LEVELS) {
      const decent = SEEDS.map((k) => autopilot(d, k * 7 + d, 0.035));
      const sharp = SEEDS.map((k) => autopilot(d, k * 7 + d, 0.006));
      const stars = (r: { s: State; win: boolean }) => starsFor(golf, d, r.win, r.s.score);
      // A decent player clears most holes (not always at the top); a sharp one hardly ever fails.
      expect(decent.filter((r) => r.win).length, `level ${d}`).toBeGreaterThanOrEqual(d >= 4 ? 1 : 3);
      expect(sharp.filter((r) => r.win).length, `level ${d}`).toBeGreaterThanOrEqual(3);
      gold += sharp.filter((r) => stars(r) === 3).length;
      for (const r of decent.filter((x) => x.win))
        expect(r.s.score).toBe(STROKE_POINTS * (r.s.limit - r.s.strokes + 1) + COIN_POINTS * r.s.coins.filter((c) => c.taken).length);
    }
    // About half of a sharp player's holes are worth three stars.
    expect(gold).toBeGreaterThanOrEqual(6);
    expect(gold).toBeLessThanOrEqual(16);
  }, 60_000);
});

describe('golf level kinds', () => {
  it('deals the same kind and hole from the same seed, and several kinds across seeds', () => {
    for (const d of LEVELS) {
      const a = createLevel(d, new Rng(77));
      expect(createLevel(d, new Rng(77))).toEqual(a);
      const seen = new Set<string>();
      for (let k = 0; k < 40; k++) seen.add(createLevel(d, new Rng(k)).kind);
      expect(seen.size, `level ${d}`).toBeGreaterThanOrEqual(d === 1 ? 2 : 3);
      for (const id of seen) expect(kindsAt(d, KINDS).map((x) => x.id)).toContain(id);
    }
  });

  it('gives every kind its own features, the same coins, and a way to the cup', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (let k = 0; k < 4; k++) {
          const s = createLevel(d, new Rng(k * 31 + d), id);
          expect(s.kind).toBe(id);
          expect(s.coins.length, `${id} ${d}`).toBe(coinsFor(d));
          expect(fieldAt(distanceField(s), s.tee.x, s.tee.y), `${id} ${d}`).toBeLessThan(Infinity);
          const features = {
            gates: s.gates.length,
            pads: s.pads.length,
            bumpers: s.walls.filter((w) => w.kind === 'disc').length,
            ponds: s.water.length,
            mills: s.spinners.length,
            slopes: s.slopes.length,
            portals: s.portals.length,
          };
          // Hand-built holes mix features freely; generated kinds keep their own.
          const designed = id === 'designed';
          expect(designed || features.gates > 0 === (id === 'gates'), `${id} ${d}`).toBe(true);
          expect(designed || features.mills > 0 === (id === 'windmill'), `${id} ${d}`).toBe(true);
          expect(designed || features.slopes > 0 === (id === 'hills'), `${id} ${d}`).toBe(true);
          expect(designed || features.portals > 0 === (id === 'portals'), `${id} ${d}`).toBe(true);
          expect(designed ? holesAt(d).some((h) => h.id === s.hole) : s.hole === '', `${id} ${d}`).toBe(true);
          expect(features.pads >= 2 || id !== 'speedway', `${id} ${d}`).toBe(true);
          expect(features.bumpers >= 3 || id !== 'pinball', `${id} ${d}`).toBe(true);
          expect(features.ponds >= 2 || id !== 'lakes', `${id} ${d}`).toBe(true);
          expect(features.slopes >= 2 || id !== 'hills', `${id} ${d}`).toBe(true);
          // Island green: the cup is ringed by water (the moat), so the way in is long.
          const moat = features.ponds >= 3 && s.water.some((z) => z.x + z.w <= s.cup.x && z.y <= s.cup.y && z.y + z.h > s.cup.y);
          expect(id !== 'island' || moat, `${id} ${d}`).toBe(true);
        }
  });

  it('stacks a twist on every hole from Expert up, and none below', () => {
    for (const d of LEVELS) {
      const seen = new Set<string | null>();
      for (let k = 0; k < 40; k++) seen.add(createLevel(d, new Rng(k * 3 + 1)).twist);
      expect(seen.has(null), `level ${d}`).toBe(d < TWIST_FROM);
      expect(seen.size, `level ${d}`).toBe(d >= TWIST_FROM ? TWISTS.length : 1);
    }
    const twisted = (t: TwistId) => {
      for (let k = 0; ; k++) {
        const s = createLevel(4, new Rng(k), 'classic');
        if (s.twist === t) return s;
      }
    };
    expect(twisted('tiny').cupR).toBeLessThan(twisted('fog').cupR);
    expect(twisted('fog').fog).toBe(true);
    expect(twisted('fast').friction).toBeLessThan(1);
    const w = twisted('wind').wind;
    expect(Math.hypot(w.x, w.y)).toBeGreaterThan(0);
    expect(twisted('fast').wind).toEqual({ x: 0, y: 0 });
  });

  it('fast greens roll further, and wind or a slope bends a putt but never moves a resting ball', () => {
    const flat = createLevel(1, new Rng(3), 'classic');
    Object.assign(flat, { sand: [], water: [], coins: [], gates: [], pads: [] });
    flat.walls = flat.walls.slice(0, 4);
    const launch = (s: State) => {
      s.bx = 150;
      s.by = 380;
      s.aim = -Math.PI / 2;
      s.power = 0.25;
      putt(s);
      roll(s);
      return s;
    };
    const plain = launch(structuredClone(flat));
    const fast = launch({ ...structuredClone(flat), friction: 0.72 });
    expect(fast.by).toBeLessThan(plain.by - 20);
    const sloped = launch({ ...structuredClone(flat), slopes: [{ x: 10, y: 10, w: 280, h: 380, ax: 58, ay: 0 }] });
    expect(sloped.bx).toBeGreaterThan(plain.bx + 10);
    const windy = launch({ ...structuredClone(flat), wind: { x: -30, y: 0 } });
    expect(windy.bx).toBeLessThan(plain.bx - 5);
    // At rest on the steepest slope with wind behind it: the ball stays put.
    const still = { ...structuredClone(flat), slopes: [{ x: 10, y: 10, w: 280, h: 380, ax: 58, ay: 0 }], wind: { x: 30, y: 0 } };
    still.aim = 0;
    still.power = 0;
    putt(still);
    const ev = roll(still);
    expect(ev.stopped).toBe(true);
  });

  it('a portal sends the ball out of its twin at the same speed, and counts as a trick', () => {
    const s = createLevel(1, new Rng(4), 'classic');
    Object.assign(s, { sand: [], water: [], coins: [], gates: [], pads: [] });
    s.walls = s.walls.slice(0, 4);
    s.portals = [{ a: { x: 150, y: 300 }, b: { x: 60, y: 120 } }];
    s.bx = 150;
    s.by = 360;
    s.aim = -Math.PI / 2;
    s.power = 0.35;
    putt(s);
    const warps: number[] = [];
    let tricks = 0;
    while (s.rolling) {
      const ev = step(s, 1 / 60);
      tricks += ev.tricks;
      if (ev.warps.length) warps.push(s.by);
    }
    expect(warps.length).toBe(1);
    expect(tricks).toBeGreaterThanOrEqual(1);
    // It came out at the far end and kept rolling up from there.
    expect(Math.abs(s.bx - 60)).toBeLessThan(2);
    expect(s.by).toBeLessThan(120);
    // Reachability goes through portals: walling off the tee's half leaves the portal as the only way.
    s.walls.push({ kind: 'rect', x: 0, y: 200, w: W, h: 10 });
    s.cup = { x: 150, y: 60 };
    s.tee = { x: 150, y: 360 };
    expect(fieldAt(distanceField(s), s.tee.x, s.tee.y)).toBeLessThan(Infinity);
    s.portals = [];
    expect(fieldAt(distanceField(s), s.tee.x, s.tee.y)).toBe(Infinity);
  });

  it('a windmill blocks its gap when across, and sweeps a resting ball out of its way', () => {
    const s = createLevel(3, new Rng(6), 'windmill');
    expect(s.spinners.length).toBeGreaterThan(0);
    const p = s.spinners[0];
    // The arm never reaches the band walls beside it, but across the gap it leaves no room for the ball.
    const band = s.walls.filter((w) => w.kind === 'rect' && Math.abs(w.y + w.h / 2 - p.y) < 1);
    expect(band.length).toBeGreaterThan(0);
    for (const w of band) {
      const edge = w.kind === 'rect' ? (w.x + w.w < p.x ? w.x + w.w : w.x) : 0;
      expect(Math.abs(edge - p.x)).toBeGreaterThan(p.arm + 4);
      expect(Math.abs(edge - p.x) - p.arm - 4).toBeLessThan(BALL_R * 2);
    }
    const seg = spinnerSeg(p, s.t);
    s.bx = (seg.x1 + p.x) / 2;
    s.by = (seg.y1 + p.y) / 2 + 1;
    step(s, 0);
    expect(Math.abs(s.by - p.y)).toBeGreaterThan(p.arm);
  });

  it('every kind can be holed out by a sharp player', () => {
    // Hand-built holes have their own test below.
    for (const { id } of KINDS.filter((k) => k.id !== 'designed')) {
      const first = LEVELS.find((d) => kindsAt(d, KINDS).some((k) => k.id === id))!;
      for (const d of [first, 5] as const)
        expect(
          [1, 2, 3].some((k) => autopilot(d, k * 5 + d, 0.006, id).win),
          `${id} level ${d}`,
        ).toBe(true);
    }
  }, 90_000);

  it('a sliding gate never closes its gap, and nudges a resting ball out of its way', () => {
    const s = createLevel(3, new Rng(8), 'gates');
    for (const g of s.gates)
      for (let t = 0; t < 10; t += 0.1) {
        const r = gateRect(g, t);
        expect(r.x).toBeGreaterThanOrEqual(g.lo - 1e-9);
        expect(r.x + r.w).toBeLessThanOrEqual(g.hi + 1e-9);
        expect(g.hi - g.lo - r.w).toBeGreaterThan(30);
      }
    const g = s.gates[0];
    const r = gateRect(g, s.t);
    s.bx = r.x + r.w / 2;
    s.by = g.y + 2;
    step(s, 0);
    expect(Math.abs(s.by - g.y)).toBeGreaterThan(5);
  });

  it('a boost pad speeds up a ball rolling along its arrow', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    s.walls = s.walls.slice(0, 4);
    Object.assign(s, { sand: [], water: [], coins: [], gates: [] });
    s.pads = [{ x: 140, y: 250, w: 28, h: 28, dir: -Math.PI / 2 }];
    const plain = structuredClone({ ...s, pads: [] });
    for (const x of [s, plain]) {
      x.bx = 154;
      x.by = 330;
      x.aim = -Math.PI / 2;
      x.power = 0.3;
      putt(x);
    }
    let boosts = 0;
    for (let i = 0; i < 600 && (s.rolling || plain.rolling); i++) {
      boosts += step(s, 1 / 60).boosts.length;
      step(plain, 1 / 60);
    }
    expect(boosts).toBe(1);
    expect(s.by).toBeLessThan(plain.by - 40);
  });

  it('tricks in one putt unlock the aim guide, then the magnet cup, then a free putt', () => {
    const s = createLevel(1, new Rng(2), 'classic');
    s.walls = s.walls.slice(0, 4);
    Object.assign(s, { sand: [], water: [], pads: [], gates: [] });
    s.bx = 150;
    s.by = 360;
    s.cup = { x: 40, y: 40 };
    // A line of coins straight up the course: each one picked up is a trick.
    s.coins = [330, 300, 270, 240, 210, 180, 150, 120].map((y) => ({ x: 150, y, taken: false }));
    s.aim = -Math.PI / 2;
    s.power = 0.75;
    putt(s);
    const unlocked: string[] = [];
    let tricks = 0;
    while (s.rolling) {
      const ev = step(s, 1 / 60);
      tricks += ev.tricks;
      if (ev.unlocked) unlocked.push(ev.unlocked);
    }
    expect(tricks).toBeGreaterThanOrEqual(TRICK_TIERS[2]);
    expect(unlocked).toEqual(['guide', 'magnet', 'free']);
    expect(s.guide && s.magnet).toBe(true);
    // The free putt doesn't count as a stroke.
    expect(s.free).toBe(1);
    const strokes = s.strokes;
    s.aim = 0;
    s.power = 0.1;
    putt(s);
    expect(s.strokes).toBe(strokes);
    expect(s.free).toBe(0);
    // A new putt starts a new trick count, and a milestone fires only once per hole.
    expect(s.tricks).toBe(0);
    grantBoon(s, 'free');
    expect(s.free).toBe(1);
  });

  it('pays coins on top of the strokes left', () => {
    const s = createLevel(3, new Rng(5), 'classic');
    s.coins[0].taken = true;
    s.strokes = 2;
    expect(scoreOf(s)).toBe(STROKE_POINTS * (limitFor(3) - 1) + COIN_POINTS);
  });
});

describe('golf hazards and goals', () => {
  it('keeps bumpers and rails off the sand and the water, and sand off the water', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (let k = 0; k < 6; k++) {
          const s = createLevel(d, new Rng(k * 17 + d), id);
          const at = `${id} ${d}/${k}`;
          for (const z of [...s.sand, ...s.water])
            expect(
              s.walls.slice(4).some((w) => hits(z, w, 0)),
              at,
            ).toBe(false);
          for (const z of s.sand)
            for (const o of s.water) expect(z.x < o.x + o.w && z.x + z.w > o.x && z.y < o.y + o.h && z.y + z.h > o.y, at).toBe(false);
        }
  });

  it('three stars ask for more at each level: par and a coin, par, par and coins, then a birdie', () => {
    const above = LEVELS.map((d) => golf.stars(d)[1] - STROKE_POINTS * (limitFor(d) - parFor(d) + 1));
    expect(above).toEqual([COIN_POINTS, 0, 2 * COIN_POINTS, 3 * COIN_POINTS, STROKE_POINTS]);
    for (const d of LEVELS) expect(golf.stars(d)[0]).toBeLessThan(golf.stars(d)[1]);
  });
});

describe('golf hand-built holes', () => {
  const LEGEND = new Set('.#TO$s~o/\\^v<>UDLR=XP');

  it('has at least a dozen well-formed holes, and some for every level', () => {
    expect(HOLES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(HOLES.map((h) => h.id)).size).toBe(HOLES.length);
    for (const h of HOLES) {
      expect(h.map.length, h.id).toBe(PACK_ROWS);
      for (const row of h.map) {
        expect(row.length, h.id).toBe(PACK_COLS);
        for (const ch of row) expect(LEGEND.has(ch), `${h.id} '${ch}'`).toBe(true);
      }
      const count = (ch: string) => h.map.join('').split(ch).length - 1;
      expect(count('T'), h.id).toBe(1);
      expect(count('O'), h.id).toBe(1);
      expect(count('$'), h.id).toBe(3);
      expect(count('P') % 2, h.id).toBe(0);
      expect(h.min).toBeLessThanOrEqual(h.max);
      expect(h.par).toBeGreaterThanOrEqual(2);
    }
    for (const d of LEVELS) expect(holesAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
  });

  it('builds every hole the same from the same seed, mirrored half the time, always with a way to the cup', () => {
    for (const h of HOLES)
      for (const d of [h.min, h.max]) {
        const a = createLevel(d, new Rng(9), undefined, h.id);
        expect(createLevel(d, new Rng(9), undefined, h.id)).toEqual(a);
        expect(a.kind).toBe('designed');
        expect(a.hole).toBe(h.id);
        expect(a.coins.length).toBe(coinsFor(d));
        expect(a.limit - a.par).toBe(limitFor(d) - parFor(d));
        const tees = new Set<number>();
        for (let k = 0; k < 12; k++) {
          const s = createLevel(d, new Rng(k), undefined, h.id);
          tees.add(s.tee.x);
          expect(fieldAt(distanceField(s), s.tee.x, s.tee.y), `${h.id} level ${d} seed ${k}`).toBeLessThan(Infinity);
        }
        expect(tees.size, h.id).toBe(2);
      }
  });

  it('every hole can be holed out by a sharp player at both ends of its range, mirrored or not', () => {
    for (const h of HOLES)
      for (const [d, seed] of [
        [h.min, 1],
        [h.max, 2],
      ] as const)
        // Winning is staying within the limit (par plus the level's spare strokes).
        expect(autopilot(d, seed, 0.006, undefined, h.id).win || autopilot(d, seed + 2, 0.006, undefined, h.id).win, `${h.id} ${d}`).toBe(
          true,
        );
  }, 60_000);
});

describe('golf game', () => {
  it('names the kind of hole on the start gate, and the twist from Expert up', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (const d of LEVELS)
        for (let seed = 0; seed < 16; seed++) {
          const m = mountGame(golf, d, seed);
          const s = createLevel(d, new Rng(seed));
          expect(m.variant?.id).toBe(s.kind);
          expect(m.variant?.name.length, m.variant?.name).toBeLessThanOrEqual(18);
          expect((m.variant?.blurb ?? '').length, m.variant?.blurb).toBeLessThanOrEqual(60);
          expect(m.variant?.blurb?.startsWith('+ '), `${d} ${seed}`).toBe(d >= TWIST_FROM);
          const hole = HOLES.find((h) => h.id === s.hole);
          expect(m.variant?.name).toBe(hole ? hole.name() : KIND_NAMES[s.kind]()[0]);
          m.inst.destroy?.();
          m.root.remove();
        }
    }
    _setLocaleForTests('en');
  });

  const key = (m: ReturnType<typeof mountGame>, k: string, type = 'keydown') => m.inst.onKey?.(new KeyboardEvent(type, { key: k }));

  it('mounts, putts with Space and counts the stroke', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(golf, d, 2);
      const limit = createLevel(d, new Rng(2)).limit;
      expect(m.status).toContain(`0/${limit}`);
      m.run(2);
      expect(m.outcome).toBe('');
      expect(key(m, 'ArrowLeft')).toBe(true);
      m.run(0.2);
      key(m, 'ArrowLeft', 'keyup');
      expect(key(m, ' ')).toBe(true);
      m.run(10);
      // One stroke (two if the putt found the water).
      expect(m.status).toMatch(new RegExp(`Strokes [12]/${limit}`));
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('can be holed out from the keyboard', () => {
    const m = mountGame(golf, 2, 9);
    const twin = createLevel(2, new Rng(9));
    const field = distanceField(twin);
    // Plan each putt on the twin, dial it in with the keys, then roll both in lockstep.
    for (let shot = 0; shot < 8 && !twin.done; shot++) {
      const [a, p] = bestPutt(twin, field);
      const target = twin.aim + Math.atan2(Math.sin(a - twin.aim), Math.cos(a - twin.aim));
      for (let f = 0; f < 4000; f++) {
        const turn = Math.abs(twin.aim - target) > 0.002 ? Math.sign(target - twin.aim) : 0;
        const pump = Math.abs(twin.power - p) > 0.002 ? Math.sign(p - twin.power) : 0;
        if (!turn && !pump) break;
        for (const [k, on] of [
          ['ArrowRight', turn > 0],
          ['ArrowLeft', turn < 0],
          ['ArrowUp', pump > 0],
          ['ArrowDown', pump < 0],
        ] as const)
          key(m, k, on ? 'keydown' : 'keyup');
        twin.turn = turn;
        twin.pump = pump;
        m.inst.frame?.(1 / 1000);
        step(twin, 1 / 1000);
      }
      for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) key(m, k, 'keyup');
      twin.turn = twin.pump = 0;
      key(m, ' ');
      putt(twin);
      while (twin.rolling) {
        m.inst.frame?.(1 / 60);
        step(twin, 1 / 60);
      }
    }
    // The result comes once the sink has played out.
    expect(m.outcome).toBe('');
    m.run(1);
    expect(m.outcome).toBe('win');
    expect(m.score).toBe(twin.score);
    expect(m.score).toBeGreaterThan(0);
  });
});

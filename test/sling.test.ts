import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { sling } from '../src/games/sling';
import { createLevel, GATE_X, KINDS, type KindId, packAt, TWISTS } from '../src/games/sling/level';
import { blobCount, isBlob, PACK, pieces, rowsOf } from '../src/games/sling/pack';
import {
  aimPath,
  CHAIN_TIERS,
  fire,
  grant,
  GRAVITY,
  GROUND,
  HELM_POINTS,
  MOON_GRAVITY,
  setAim,
  shotsFor,
  step,
  stoneOf,
  targetsFor,
  type State,
  type StepEvents,
} from '../src/games/sling/rules';
import { mountGame } from './support/mount';

const DT = 1 / 30;

/** Play a level out with the brute-force aim. */
function solve(s: State) {
  while (s.phase !== 'done') {
    const [a, p] = bestShot(s);
    play(s, a, p);
  }
  return s;
}

/**
 * Share of a level's blobs that some first stone can pop, trying shots until it reaches `enough`. A cheap
 * stand-in for clearing it: a fort whose blobs can be got at, with stones to spare, can be cleared (solving
 * every fort takes the brute-force aim over a minute).
 */
function reachable(s: State, enough = 0.5): number {
  const popped = new Set<number>();
  const blobs = s.bodies.filter((b) => b.mat === 'blob').map((b) => b.id);
  for (const p of [0.95, 0.7, 0.5, 0.85, 0.6])
    for (let i = 0; i < 12; i++) {
      const c = structuredClone(s);
      // At different moments, so a moving gate or a drifting blob isn't always in the way.
      for (let t = 0; t < (i % 4) * 0.4; t += DT) step(c, DT);
      play(c, 0.05 + ((i * 5) % 12) * 0.1, p);
      const left = new Set(c.bodies.filter((b) => b.mat === 'blob').map((b) => b.id));
      for (const id of blobs) if (!left.has(id)) popped.add(id);
      if (popped.size >= blobs.length * enough) return popped.size / blobs.length;
    }
  return popped.size / blobs.length;
}

/** Fling a stone and play until the world settles. Returns everything that happened. */
function play(s: State, angle: number, power: number) {
  setAim(s, angle, power);
  expect(fire(s)).toBe(true);
  const all: StepEvents[] = [];
  for (let t = 0; t < 20 && s.phase === 'flight'; t += DT) all.push(step(s, DT));
  expect(s.phase).not.toBe('flight');
  return all;
}

const blocks = (s: State) => s.bodies.filter((b) => b.mat === 'wood' || b.mat === 'stone' || b.mat === 'ice' || b.mat === 'tnt');
const hp = (s: State) => blocks(s).reduce((a, b) => a + b.hp, 0);

/**
 * Brute-force aim: try a grid of angles and pulls on copies of the state, refine around the best few,
 * keep the shot that pops the most blobs (then scores most, then damages most). A greedy player with a
 * perfect eye: it can still lose a Master level, like a skilled player.
 */
function bestShot(s: State): [number, number] {
  const rate = (a: number, p: number): [number, number, number] => {
    const c = structuredClone(s);
    play(c, a, p);
    return [(s.targets - c.targets) * 1000 + c.score - s.score + (hp(s) - hp(c)) * 5, a, p];
  };
  const tried: [number, number, number][] = [];
  const all = s.targets * 1000;
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 6; j++) {
      const r = rate(-0.2 + (i * 1.45) / 12, 0.4 + j * 0.12);
      // A shot that clears the level is good enough.
      if (r[0] >= all) return [r[1], r[2]];
      tried.push(r);
    }
  tried.sort((x, y) => y[0] - x[0]);
  for (const [, a0, p0] of tried.slice(0, 2))
    for (const da of [-0.05, -0.025, 0.025, 0.05]) for (const dp of [-0.05, 0.05]) tried.push(rate(a0 + da, Math.min(1, p0 + dp)));
  tried.sort((x, y) => y[0] - x[0]);
  return [tried[0][1], tried[0][2]];
}

describe('sling rules', () => {
  it('deals the same forts, kind, twist and hand-made fort from the same seed', () => {
    for (const d of LEVELS)
      for (let seed = 40; seed < 52; seed++) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect([a.kind, a.twist, a.pack, a.wind, a.grav]).toEqual([b.kind, b.twist, b.pack, b.wind, b.grav]);
        expect(a.bodies).toEqual(b.bodies);
      }
    expect(createLevel(4, new Rng(43)).bodies).not.toEqual(createLevel(4, new Rng(42)).bodies);
  });

  it('gets harder: more blobs and blocks, a boulder, then stone', () => {
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(5), 'village', null);
      expect(s.targets).toBe(targetsFor(d));
      expect(s.shots).toBe(shotsFor(d));
      expect(s.shots).toBeGreaterThan(s.targets);
      expect(s.shots).toBeLessThanOrEqual(s.targets + 2);
      // The boulder: a rock standing between the sling and the forts.
      expect(
        s.bodies.some((b) => b.mat === 'ground' && b.x < 120 && b.y < GROUND),
        `boulder ${d}`,
      ).toBe(d >= 2);
      expect(s.bodies.some((b) => b.mat === 'stone') && d < 3, `stone ${d}`).toBe(false);
    }
    const avg = (d: Difficulty) => [1, 2, 3, 4].reduce((a, seed) => a + blocks(createLevel(d, new Rng(seed), 'village', null)).length, 0);
    for (const d of LEVELS.slice(1)) expect(avg(d)).toBeGreaterThanOrEqual(avg((d - 1) as Difficulty));
    expect(avg(5)).toBeGreaterThan(avg(1) * 1.5);
    expect([1, 2, 3, 4].some((seed) => createLevel(5, new Rng(seed), 'village', null).bodies.some((b) => b.mat === 'stone'))).toBe(true);
  });

  it('keeps every kind of fort standing still, even when everything is woken', () => {
    // Hovering blobs drift on purpose: only what stands on the ground has to keep still.
    const where = (s: State) => s.bodies.filter((b) => !b.hover).map((b) => [b.x, b.y]);
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [1, 2, 3]) {
          const s = createLevel(d, new Rng(seed), id, null);
          const at = where(s);
          for (let t = 0; t < 3; t += DT) step(s, DT);
          expect(where(s)).toEqual(at);
          for (const b of s.bodies) b.awake = b.inv > 0;
          s.phase = 'flight';
          for (let t = 0; t < 3; t += DT) step(s, DT);
          expect(s.targets, `${id} ${d}/${seed}`).toBe(targetsFor(d));
          expect(s.score).toBe(0);
          const now = where(s);
          const moved = Math.max(...now.map((p, i) => Math.hypot(p[0] - at[i][0], p[1] - at[i][1])));
          expect(moved, `${id} ${d}/${seed}`).toBeLessThan(1.5);
        }
  });

  it('deals different kinds of fort across seeds, only easy ones at level 1', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    for (let seed = 0; seed < 30; seed++) expect(['village', 'frozen', 'sky']).toContain(createLevel(1, new Rng(seed)).kind);
  });

  it('builds each kind its own way', () => {
    const mats = (k: KindId) => new Set(createLevel(4, new Rng(2), k, null).bodies.map((b) => b.mat));
    expect(mats('frozen').has('ice')).toBe(true);
    expect(mats('frozen').has('wood')).toBe(false);
    expect(mats('powder').has('tnt')).toBe(true);
    expect(mats('village').has('tnt')).toBe(false);
    const sky = createLevel(4, new Rng(2), 'sky', null);
    expect(sky.bodies.filter((b) => b.hover).length).toBe(2);
    // A tower: one hut far taller than a village's.
    const top = (k: KindId) =>
      Math.min(
        ...createLevel(4, new Rng(2), k, null)
          .bodies.filter((b) => b.inv > 0 && !b.hover)
          .map((b) => b.y - b.hh),
      );
    expect(top('tower')).toBeLessThan(GROUND - 140);
  });

  it('aims with the keys and fires one stone at a time', () => {
    const s = createLevel(2, new Rng(3));
    const a0 = s.angle;
    s.turn = 1;
    step(s, 0.25);
    expect(s.angle).toBeGreaterThan(a0);
    s.turn = 0;
    expect(fire(s)).toBe(true);
    expect(fire(s)).toBe(false);
    expect(stoneOf(s)?.vx).toBeGreaterThan(0);
    expect(s.used).toBe(1);
  });

  it('lets a stone into the dirt pop nothing, then crumbles it and readies the next', () => {
    const s = createLevel(3, new Rng(8));
    const evs = play(s, -0.5, 0);
    expect(s.targets).toBe(targetsFor(3));
    expect(evs.some((e) => e.ready)).toBe(true);
    expect(evs.flatMap((e) => e.crumbled)).toHaveLength(1);
    expect(s.bodies.some((b) => b.mat === 'shot')).toBe(false);
    expect(s.phase).toBe('aim');
  });

  it('pops a blob that is dropped, breaks wood and cracks stone first', () => {
    const s = createLevel(1, new Rng(1), 'village', null);
    const blob = s.bodies.find((b) => b.mat === 'blob')!;
    // Dropped from high up, in the open.
    blob.x = 110;
    blob.y = GROUND - 80;
    blob.awake = true;
    s.phase = 'flight';
    const evs: StepEvents[] = [];
    for (let t = 0; t < 1.5; t += DT) evs.push(step(s, DT));
    expect(evs.flatMap((e) => e.popped).length).toBeGreaterThanOrEqual(1);
    expect(s.targets).toBeLessThan(targetsFor(1));

    const w = createLevel(5, new Rng(2), 'village', null);
    const wood = w.bodies.find((b) => b.mat === 'wood')!;
    const stone = w.bodies.find((b) => b.mat === 'stone')!;
    for (const b of [wood, stone]) {
      b.awake = true;
      b.vy = 420; // slammed into what is below
    }
    w.phase = 'flight';
    const hits: StepEvents[] = [];
    for (let i = 0; i < 3; i++) hits.push(step(w, 1 / 120));
    expect(hits.some((e) => e.broken.some((h) => h.mat === 'wood'))).toBe(true);
    expect(hits.some((e) => e.cracked.some((h) => h.mat === 'stone'))).toBe(true);
  });

  it('can clear Easy, Hard and Master by aiming well, and three stars take a clean run', () => {
    for (const d of [1, 3, 5] as const) {
      let best = 0;
      // The top levels still beat the brute-force aim now and then: try a few seeds.
      for (let seed = 1; seed <= 4 && best < (d === 5 ? 2 : 3); seed++) {
        const s = solve(createLevel(d, new Rng(seed)));
        expect(s.used).toBeLessThanOrEqual(s.shots);
        best = Math.max(best, starsFor(sling, d, s.targets === 0, s.score));
      }
      // Three stars are within reach of a clean run.
      expect(best, `level ${d}`).toBeGreaterThanOrEqual(d === 5 ? 2 : 3);
    }
  });

  it('has no blob out of reach: first stones alone get at a good share of them, in every kind and hand-made fort', () => {
    for (const { id } of KINDS) {
      // A rock gate shields its fort until it's opened up.
      expect(reachable(createLevel(5, new Rng(3), id, null)), id).toBeGreaterThanOrEqual(id === 'gate' ? 0.3 : 0.5);
    }
    for (const f of PACK) expect(reachable(createLevel(f.max, new Rng(7), 'village', f.id)), f.id).toBeGreaterThanOrEqual(0.3);
  });

  it('smooths the way up: one blob more a level, and always stones to spare', () => {
    for (const d of LEVELS.slice(1)) {
      const p = (d - 1) as Difficulty;
      expect(targetsFor(d) - targetsFor(p)).toBe(1);
      expect(shotsFor(d)).toBeGreaterThan(shotsFor(p));
      expect(shotsFor(d) - targetsFor(d)).toBeGreaterThanOrEqual(d >= 4 ? 2 : 1);
    }
    // The aim guide keeps showing at least half of what it shows at Easy.
    expect(aimPath(createLevel(5, new Rng(1), 'village', null)).length).toBeGreaterThanOrEqual(
      aimPath(createLevel(1, new Rng(1), 'village', null)).length * 0.5,
    );
  });

  it('sets off dynamite with a hard knock: it pops the blobs and blows up the dynamite near it', () => {
    const s = createLevel(3, new Rng(4), 'powder');
    const tnt = s.bodies.filter((b) => b.mat === 'tnt');
    expect(tnt.length).toBeGreaterThan(0);
    const near = s.bodies.filter((b) => b.mat === 'blob' && Math.hypot(b.x - tnt[0].x, b.y - tnt[0].y) < 25);
    tnt[0].awake = true;
    tnt[0].vy = 420;
    s.phase = 'flight';
    const evs: StepEvents[] = [];
    for (let i = 0; i < 4; i++) evs.push(step(s, 1 / 120));
    expect(evs.flatMap((e) => e.blasts).length).toBeGreaterThanOrEqual(1);
    for (const b of near) expect(s.bodies).not.toContain(b);
    expect(s.score).toBeGreaterThan(0);
  });

  it('keeps sky grumps hovering, and pops one at a touch', () => {
    const s = createLevel(3, new Rng(5), 'sky');
    const fly = s.bodies.find((b) => b.hover)!;
    const at = [fly.x, fly.y];
    step(s, 0.5);
    expect(Math.hypot(fly.x - at[0], fly.y - at[1])).toBeGreaterThan(0.5);
    setAim(s, 0, 0);
    fire(s);
    const stone = stoneOf(s)!;
    Object.assign(stone, { x: fly.x - 22, y: fly.y, vx: 320, vy: 0 });
    const popped = [];
    for (let i = 0; i < 20; i++) popped.push(...step(s, 1 / 120).popped);
    expect(popped.length).toBe(1);
    expect(s.targets).toBe(targetsFor(3) - 1);
  });

  it('a big smash with one stone unlocks an explosive stone, then a stone more', () => {
    const s = createLevel(4, new Rng(3), 'frozen', null);
    const shots = s.shots;
    setAim(s, -0.5, 0);
    fire(s);
    // Slam every ice block into what is below it: they all shatter on this one shot.
    for (const b of s.bodies)
      if (b.mat === 'ice') {
        b.awake = true;
        b.vy = 420;
      }
    const rewards: string[] = [];
    for (let t = 0; t < 20 && s.phase === 'flight'; t += DT) rewards.push(...step(s, DT).rewards.map((r) => r.reward));
    expect(s.chain).toBeGreaterThanOrEqual(CHAIN_TIERS[1]);
    expect(rewards.slice(0, 2)).toEqual(['boom', 'stone']);
    expect(s.shots).toBe(shots + 1);
    expect(s.boomNext).toBe(true);
  });

  it('an explosive stone goes off at its first touch, and each stone starts a new chain', () => {
    const s = createLevel(2, new Rng(3), 'village');
    grant(s, 'boom');
    s.chain = 3;
    setAim(s, -0.5, 0);
    fire(s);
    expect(s.chain).toBe(0);
    expect(s.boomNext).toBe(false);
    expect(stoneOf(s)?.boom).toBe(true);
    const evs = flyOut(s);
    expect(evs.some((e) => e.blasts.length)).toBe(true);
  });

  it('a triple stone splits in three at the top of its arc', () => {
    const s = createLevel(2, new Rng(3), 'village');
    grant(s, 'split');
    setAim(s, 0.8, 0.6);
    fire(s);
    let split = false;
    for (let t = 0; t < 2 && !split; t += DT) split = !!step(s, DT).split;
    expect(split).toBe(true);
    expect(s.bodies.filter((b) => b.mat === 'shot').length).toBe(3);
  });

  it('loses when the stones run out with blobs left', () => {
    const s = createLevel(1, new Rng(4), 'village');
    let over = false;
    for (let i = 0; i < s.shots; i++) over = play(s, -0.5, 0).some((e) => e.over);
    expect(over).toBe(true);
    expect(s.phase).toBe('done');
    expect(s.targets).toBe(targetsFor(1));
    expect(fire(s)).toBe(false);
  });
});

describe('sling kinds, twists and hand-made forts', () => {
  it('stacks a twist on the kind only at Expert and Master, never the kind itself again', () => {
    const seen = new Set<string>();
    for (const d of LEVELS)
      for (let seed = 0; seed < 40; seed++) {
        const s = createLevel(d, new Rng(seed));
        expect(s.twist !== null, `${d}/${seed}`).toBe(d >= 4);
        seen.add(`${s.twist}`);
        expect([`${s.kind}+${s.twist}`]).not.toContain('windy+wind');
        expect([`${s.kind}+${s.twist}`]).not.toContain('armored+helmets');
      }
    expect(seen).toEqual(new Set(['null', ...TWISTS]));
  });

  it('draws every hand-made fort as solid blocks and one-row blobs that fit its levels', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((f) => f.id)).size).toBe(PACK.length);
    for (const f of PACK) {
      const rows = rowsOf(f);
      expect(rows[0].length, f.id).toBeLessThanOrEqual(20);
      for (const p of pieces(f)) {
        // A run is exactly its bounding box: one block.
        for (let y = p.y; y < p.y + p.h; y++) expect(rows[y].slice(p.x, p.x + p.w), `${f.id} ${p.ch}`).toBe(p.ch.repeat(p.w));
      }
      // Blobs are one row high and two or three wide.
      const odd = pieces(f).filter((p) => isBlob(p.ch) && (p.h !== 1 || p.w < 2 || p.w > 3));
      expect(odd, f.id).toEqual([]);
      const { need, spare } = blobCount(f);
      for (const d of LEVELS.filter((l) => l >= f.min && l <= f.max)) {
        expect(need, f.id).toBeLessThanOrEqual(targetsFor(d));
        expect(need + spare, f.id).toBeGreaterThanOrEqual(targetsFor(d));
        expect(packAt(d)).toContain(f);
      }
    }
    for (const d of LEVELS) expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
  });

  it('deals hand-made forts alongside generated ones, with the level blob count', () => {
    for (const d of LEVELS) {
      const packs = new Set<string | null>();
      for (let seed = 0; seed < 40; seed++) {
        const s = createLevel(d, new Rng(seed));
        packs.add(s.pack);
        expect(s.targets).toBe(targetsFor(d));
        // Everything stands inside the field.
        const right = Math.max(...s.bodies.filter((b) => b.mat !== 'ground' || b.y < GROUND).map((b) => b.x + b.hw));
        expect(right, `${d}/${seed}`).toBeLessThanOrEqual(300);
      }
      expect(packs.has(null)).toBe(true);
      expect(packs.size, `level ${d}`).toBeGreaterThan(2);
    }
  });

  it('keeps every hand-made fort standing still at every level it is dealt', () => {
    const where = (s: State) => s.bodies.filter((b) => !b.hover).map((b) => [b.x, b.y]);
    for (const f of PACK)
      for (const d of LEVELS.filter((l) => l >= f.min && l <= f.max)) {
        const s = createLevel(d, new Rng(1), 'village', f.id);
        expect(s.pack).toBe(f.id);
        const at = where(s);
        for (const b of s.bodies) b.awake = b.inv > 0;
        s.phase = 'flight';
        for (let t = 0; t < 3; t += DT) step(s, DT);
        expect(s.targets, `${f.id} ${d}`).toBe(targetsFor(d));
        const now = where(s);
        const moved = Math.max(...now.map((p, i) => Math.hypot(p[0] - at[i][0], p[1] - at[i][1])));
        expect(moved, `${f.id} ${d}`).toBeLessThan(1.5);
      }
  });

  it('turns a frozen hand-made fort to ice', () => {
    const s = createLevel(3, new Rng(1), 'frozen', 'keep');
    const mats = new Set(s.bodies.map((b) => b.mat));
    expect(mats.has('ice')).toBe(true);
    expect(mats.has('wood')).toBe(false);
  });

  it('a helmet takes the first pop, then the blob pops', () => {
    const s = createLevel(3, new Rng(2), 'armored', null);
    const helmed = s.bodies.filter((b) => b.helm);
    expect(helmed.length).toBe(Math.ceil(targetsFor(3) / 2));
    const b = helmed[0];
    // Dropped from high up, in the open, twice.
    const drop = () => {
      s.phase = 'flight';
      Object.assign(b, { x: 110, y: GROUND - 90, vx: 0, vy: 0, awake: true, idle: 0 });
      const evs: StepEvents[] = [];
      for (let t = 0; t < 1.5 && s.phase === 'flight'; t += DT) evs.push(step(s, DT));
      return evs;
    };
    const first = drop();
    expect(b.helm).toBe(false);
    expect(s.bodies).toContain(b);
    expect(first.flatMap((e) => e.cracked).some((h) => h.points === HELM_POINTS)).toBe(true);
    expect(s.targets).toBe(targetsFor(3));
    drop();
    expect(s.bodies).not.toContain(b);
    expect(s.targets).toBe(targetsFor(3) - 1);
  });

  it('wind bends the stone and its guide; the moon lets it fly higher', () => {
    const calm = createLevel(3, new Rng(4), 'village', null);
    const windy = createLevel(3, new Rng(4), 'windy', null);
    const moon = createLevel(3, new Rng(4), 'moon', null);
    expect(calm.wind).toBe(0);
    expect(Math.abs(windy.wind)).toBeGreaterThan(15);
    expect([calm.grav, moon.grav]).toEqual([GRAVITY, MOON_GRAVITY]);
    const guide = (s: State) => aimPath(s).at(-1)!;
    expect(Math.sign(guide(windy).x - guide(calm).x)).toBe(Math.sign(windy.wind));
    const flight = (s: State) => {
      setAim(s, 1, 0.6);
      fire(s);
      const st = stoneOf(s)!;
      let top = st.y;
      // Up to near the top of the arc, well clear of the forts.
      for (let i = 0; i < 40; i++) {
        step(s, 1 / 120);
        top = Math.min(top, st.y);
      }
      return [st.x, top];
    };
    const [cx, ctop] = flight(calm);
    const [wx] = flight(windy);
    const [mx, mtop] = flight(moon);
    expect(Math.sign(wx - cx)).toBe(Math.sign(windy.wind));
    expect(mtop).toBeLessThan(ctop);
    expect(mx).toBeCloseTo(cx, 5);
  });

  it('hides the aim guide under the blind twist', () => {
    for (let seed = 0; seed < 40; seed++) {
      const s = createLevel(5, new Rng(seed));
      expect(aimPath(s).length === 0, `${seed}`).toBe(s.twist === 'blind');
    }
  });

  it('slides a rock gate up and down that turns stones back', () => {
    const s = createLevel(4, new Rng(1), 'gate', null);
    const gate = s.bodies.find((b) => b.hover && b.mat === 'ground')!;
    expect(gate.x).toBe(GATE_X);
    const y0 = gate.y;
    step(s, 0.6);
    expect(Math.abs(gate.y - y0)).toBeGreaterThan(5);
    setAim(s, 0, 1);
    fire(s);
    const st = stoneOf(s)!;
    Object.assign(st, { x: GATE_X - 30, y: gate.y, vx: 380, vy: 0 });
    for (let i = 0; i < 20; i++) step(s, 1 / 120);
    expect(st.x).toBeLessThan(GATE_X);
    expect(st.vx).toBeLessThan(0);
    expect(s.bodies).toContain(gate);
  });
});

/** Play out the stone already in flight. */
function flyOut(s: State) {
  const all: StepEvents[] = [];
  for (let t = 0; t < 20 && s.phase === 'flight'; t += DT) all.push(step(s, DT));
  return all;
}

describe('sling game', () => {
  it('names the kind of fort (and its twist) it dealt on the start gate, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (const d of LEVELS)
        for (let seed = 0; seed < 30; seed++) {
          const m = mountGame(sling, d, seed);
          expect(m.variant?.id).toBeTruthy();
          expect(m.variant!.name.length).toBeLessThanOrEqual(18);
          expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
          expect(m.variant!.blurb!.includes(' + ')).toBe(d >= 4);
          m.inst.destroy?.();
          m.root.remove();
        }
    }
    _setLocaleForTests('en');
  });

  it('waits at every level until a stone is flung, then fires on Space', () => {
    for (const d of LEVELS) {
      const m = mountGame(sling, d, 9);
      m.run(3);
      expect(m.outcome).toBe('');
      expect(m.status).toContain(`${targetsFor(d)} grumps left`);
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: ' ' }));
      expect(m.status).toContain(`${shotsFor(d) - 1} stones`);
      m.run(10);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('has star goals above the blobs alone', () => {
    for (const d of LEVELS) {
      const [two, three] = sling.stars(d);
      expect(three).toBeGreaterThan(two);
      expect(two).toBeGreaterThan(targetsFor(d) * 100);
    }
  });
});

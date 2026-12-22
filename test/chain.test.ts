import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { _setLocaleForTests } from '../src/core/i18n';
import { chain } from '../src/games/chain';
import { PACK } from '../src/games/chain/pack';
import {
  aimAt,
  COIN_POINTS,
  coloursFor,
  countFor,
  createLevel,
  D,
  grant,
  groupAt,
  H,
  insert,
  KINDS,
  land,
  pointAt,
  present,
  progress,
  R,
  SHOOTER,
  shoot,
  speedFor,
  STONE,
  STREAK_TIERS,
  step,
  swapNext,
  trace,
  turnsFor,
  W,
  type Events,
  type KindId,
  type Pop,
  type State,
  type TwistId,
  CHAMELEON_S,
  packAt,
  TWIST_FROM,
  TWISTS,
  twistsFor,
  visible,
} from '../src/games/chain/rules';
import { mountGame, type Mounted } from './support/mount';

const DT = 1 / 60;
const noEvents = (): Events => ({
  landed: null,
  missed: null,
  pops: [],
  coins: [],
  tier: 0,
  unlocked: null,
  won: false,
  lost: false,
  bonus: 0,
});

/** Size of the run a marble of colour `k` would make where a shot at `aim` lands, nudged towards the head. */
function rate(s: State, aim: number, k: number): number {
  const t = trace(s, aim);
  if (t.hit < 0) return 0;
  const copy = s.chain.map((m) => ({ ...m }));
  const i = insert({ ...s, chain: copy }, t.hit, t.after, k);
  const [lo, hi] = groupAt(copy, i);
  // Prefer pops near the hole: they pull the whole front back.
  return (hi - lo + 1) * 10 + s.chain[t.hit].p / s.track.length;
}

interface Shot {
  frame: number;
  aim: number;
  swap: boolean;
}

/**
 * Plays through the pure rules: waits `think` seconds between shots, then aims straight at the marble
 * where the loaded (or, with `swaps`, the next) colour makes the biggest run; with nothing worth a pair,
 * it shoots into empty space to be dealt another colour.
 */
function autopilot(d: Difficulty, seed: number, think = 0.45, swaps = true, kind?: KindId, twist?: TwistId | null, layout?: string) {
  return pilot(createLevel(d, new Rng(seed), kind, layout ? { twist, layout } : { twist }), think, swaps);
}

/**
 * `wobble`: a human-like hand, off by up to this many radians on each shot (from its own seeded rng,
 * so the run stays deterministic).
 */
function pilot(s: State, think = 0.45, swaps = true, wobble = 0) {
  const hand = new Rng(7);
  const shots: Shot[] = [];
  let wait = 1;
  let top = 0;
  for (let n = 0; n < 600 * 60; n++) {
    wait -= DT;
    if (!s.shot && wait <= 0) {
      let best = -1;
      let pick = { aim: 0, swap: false };
      for (const swap of swaps ? [false, true] : [false]) {
        const k = swap ? s.next : s.cur;
        for (const m of s.chain) {
          if (!visible(s, m)) continue;
          const at = pointAt(s.track, m.p);
          const aim = Math.atan2(at.y - SHOOTER.y, at.x - SHOOTER.x);
          const v = rate(s, aim, k) - (swap ? 0.5 : 0);
          if (v > best) [best, pick] = [v, { aim, swap }];
        }
      }
      if (best < 20)
        for (let a = 0; a < 64; a++) {
          const aim = (a / 64) * Math.PI * 2;
          if (trace(s, aim).hit < 0) {
            pick = { aim, swap: false };
            break;
          }
        }
      shots.push({ frame: n, ...pick });
      if (pick.swap) swapNext(s);
      s.aim = pick.aim + (hand.next() * 2 - 1) * wobble;
      shoot(s);
      wait = think;
    }
    const ev = step(s, DT);
    top = Math.max(top, s.tier);
    if (ev.won || ev.lost) return { s, win: ev.won, shots, seconds: n * DT, top };
  }
  throw new Error('never ended');
}

/** A level-5 state with its chain replaced by `kinds`, touching, starting at track distance `from`. */
function rigged(kinds: number[], from = 300): State {
  const s = createLevel(5, new Rng(3), 'classic');
  s.chain = kinds.map((k, i) => ({ k, p: from + i * D, id: 100 + i }));
  return s;
}

describe('chain rules', () => {
  it('deals the same track and chain from the same seed', () => {
    const a = createLevel(3, new Rng(9));
    const b = createLevel(3, new Rng(9));
    expect(a.track.pts).toEqual(b.track.pts);
    expect(a.chain).toEqual(b.chain);
    expect([a.cur, a.next]).toEqual([b.cur, b.next]);
    const c = createLevel(3, new Rng(10));
    expect(c.track.pts).not.toEqual(a.track.pts);
    expect(c.chain.map((m) => m.k)).not.toEqual(a.chain.map((m) => m.k));
    expect(autopilot(2, 5).shots).toEqual(autopilot(2, 5).shots);
  });

  it('gets harder: a longer chain in more colours, pushed faster along a shorter track', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(countFor(d)).toBeGreaterThan(countFor(lo));
      expect(coloursFor(d)).toBeGreaterThanOrEqual(coloursFor(lo));
      expect(speedFor(d)).toBeGreaterThan(speedFor(lo));
      expect(turnsFor(d)).toBeLessThan(turnsFor(lo));
      expect(createLevel(d, new Rng(1), 'classic').track.length).toBeLessThan(createLevel(lo, new Rng(1), 'classic').track.length);
    }
    expect(coloursFor(5)).toBeGreaterThan(coloursFor(1));
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(d), 'classic', { twist: null });
      expect(s.chain.length).toBe(countFor(d));
      expect(present(s.chain).every((k) => k >= 0 && k < coloursFor(d))).toBe(true);
      // The shooter only deals colours that are in the chain.
      expect(present(s.chain)).toContain(s.cur);
      expect(present(s.chain)).toContain(s.next);
      // No run of 4 at the start.
      for (let i = 0; i < s.chain.length; i++) expect(groupAt(s.chain, i)[1] - groupAt(s.chain, i)[0]).toBeLessThan(3);
    }
  });

  it('keeps every track inside the field, its loops apart and clear of the shooter (spirals and hand-made)', () => {
    const tracks = [
      ...LEVELS.flatMap((d) => [1, 2, 3].map((seed) => ({ d, seed, kind: 'classic' as KindId, layout: '' }))),
      ...[3, 5].map((d) => ({ d, seed: 4, kind: 'outward' as KindId, layout: '' })),
      ...PACK.map((p) => ({ d: p.min, seed: 1, kind: 'pack' as KindId, layout: p.id })),
    ];
    for (const { d, seed, kind, layout } of tracks) {
      const { pts, length } = createLevel(d as Difficulty, new Rng(seed), kind, layout ? { layout } : {}).track;
      expect(length).toBeGreaterThan(800);
      const n = pts.length / 2;
      let edge = Infinity;
      let core = Infinity;
      let loops = Infinity;
      for (let i = 0; i < n; i++) {
        const x = pts[i * 2];
        const y = pts[i * 2 + 1];
        edge = Math.min(edge, x, W - x, y, H - y);
        core = Math.min(core, Math.hypot(x - SHOOTER.x, y - SHOOTER.y));
        // Points far apart along the track are far apart on screen: marbles of two loops never overlap.
        for (let j = i + 60; j < n; j += 3) loops = Math.min(loops, Math.hypot(pts[j * 2] - x, pts[j * 2 + 1] - y));
      }
      expect(edge, `${kind} ${layout} ${d}/${seed}`).toBeGreaterThanOrEqual(R);
      expect(core, `${kind} ${layout} ${d}/${seed}`).toBeGreaterThan(2 * R + 10);
      expect(loops, `${kind} ${layout} ${d}/${seed}`).toBeGreaterThan(2 * R + 4);
    }
  });

  it('rolls in fast, then slowly, and nothing ends in the first seconds', () => {
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(7), 'classic', { twist: null });
      for (let t = 0; t < 3; t += DT) {
        const ev = step(s, DT);
        expect(ev.lost || ev.won).toBe(false);
      }
      expect(progress(s)).toBeGreaterThan(0.2);
      expect(progress(s)).toBeLessThan(0.5);
      expect(s.speed).toBe(speedFor(d));
    }
  });

  it('inserts a shot where it hits and pops 3 of a kind', () => {
    const s = rigged([3, 0, 1, 1, 4]);
    // Next to the pair of 1s: they pop, and the front slides back.
    const ev = noEvents();
    land(s, 2, false, 1, 0, 0, ev);
    expect(ev.pops.length).toBe(1);
    expect(ev.pops[0].marbles.length).toBe(3);
    expect(s.chain.map((m) => m.k)).toEqual([3, 0, 4]);
    expect(s.score).toBe(30);
    // A marble that makes no run just pushes the front forward.
    const t = rigged([3, 0, 1, 4]);
    const head = t.chain[3].p;
    land(t, 1, true, 2, 0, 0, noEvents());
    expect(t.chain.map((m) => m.k)).toEqual([3, 0, 2, 1, 4]);
    expect(t.chain[4].p).toBe(head + D);
  });

  it('closes the gap and chains reactions when the ends match, multiplying the points', () => {
    const s = rigged([3, 0, 0, 1, 1, 2, 2, 1, 0, 4]);
    const pops: Pop[] = [];
    const ev = noEvents();
    land(s, 5, false, 2, 0, 0, ev);
    pops.push(...ev.pops);
    for (let t = 0; t < 3; t += DT) pops.push(...step(s, DT).pops);
    expect(pops.map((p) => p.combo)).toEqual([1, 2, 3]);
    expect(pops.map((p) => p.gain)).toEqual([30, 60, 90]);
    expect(s.chain.map((m) => m.k)).toEqual([3, 4]);
    expect(s.chain[1].p - s.chain[0].p).toBeLessThanOrEqual(D + 0.5);
    // Three pops in a row: the streak reached its first milestone, slow-mo.
    expect(s.tier).toBe(1);
    // Ends that don't match just close up.
    const u = rigged([3, 0, 1, 1, 2]);
    land(u, 3, true, 1, 0, 0, noEvents());
    for (let t = 0; t < 2; t += DT) step(u, DT);
    expect(u.chain.map((m) => m.k)).toEqual([3, 0, 2]);
    expect(u.combo).toBe(1);
  });

  it('flies the shot to the marble it aims at, and lets it miss', () => {
    const s = createLevel(1, new Rng(4));
    for (let t = 0; t < 3; t += DT) step(s, DT);
    const target = s.chain.findLast((m) => m.p >= 0)!;
    const at = pointAt(s.track, target.p);
    aimAt(s, at.x, at.y);
    const before = s.chain.length;
    expect(trace(s, s.aim).hit).toBeGreaterThanOrEqual(0);
    expect(shoot(s)).toBe(true);
    expect(shoot(s)).toBe(false); // one shot at a time
    let ev = noEvents();
    for (let n = 0; n < 60 && !ev.landed; n++) ev = step(s, DT);
    expect(ev.landed).not.toBeNull();
    expect(s.chain.length).toBe(before + 1 - ev.pops.reduce((a, p) => a + p.marbles.length, 0));
    // Straight at a gap in the spiral: out of the field.
    const free = Array.from({ length: 64 }, (_, a) => (a / 64) * Math.PI * 2).find((a) => trace(s, a).hit < 0)!;
    s.aim = free;
    shoot(s);
    ev = noEvents();
    for (let n = 0; n < 60 && !ev.missed; n++) ev = step(s, DT);
    expect(ev.missed).not.toBeNull();
    expect(s.shot).toBeNull();
  });

  it('is lost when the head rolls into the hole', () => {
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(d));
      let ev = noEvents();
      let t = 0;
      for (; t < 300 && !ev.lost; t += DT) ev = step(s, DT);
      expect(ev.lost, `level ${d}`).toBe(true);
      // Even Master's quick push gives a few seconds before an untouched chain arrives.
      expect(t).toBeGreaterThan(12);
      expect(s.chain.at(-1)!.p).toBeGreaterThanOrEqual(s.track.length);
      // Over: nothing moves any more.
      expect(step(s, DT).lost).toBe(false);
    }
  });

  it('is cleared by the autopilot at every level, with stars for a fast clean run', () => {
    for (const d of LEVELS) {
      const seeds = [1, 2, 3, 4, 5, 6].map((k) => k * 13 + d);
      const fast = seeds.map((seed) => autopilot(d, seed));
      const slow = seeds.map((seed) => autopilot(d, seed, 1.2));
      // Master is meant to beat a slow hand some of the time; quick play still clears it.
      const runs = d === 5 ? fast : [...fast, ...slow];
      for (const r of runs) {
        expect(r.win, `level ${d}`).toBe(true);
        expect(r.s.popped).toBeGreaterThanOrEqual(countFor(d));
      }
      expect(slow.filter((r) => r.win).length, `slow hand at level ${d}`).toBeGreaterThanOrEqual(d === 5 ? 2 : 6);
      const stars = fast.map((r) => starsFor(chain, d, true, r.s.score));
      const slowStars = slow.map((r) => starsFor(chain, d, true, r.s.score));
      expect(stars.filter((n) => n >= 2).length, `level ${d}`).toBeGreaterThanOrEqual(4);
      expect(
        stars.some((n) => n === 3),
        `level ${d}`,
      ).toBe(true);
      expect(slowStars.filter((n) => n === 3).length, `level ${d}`).toBeLessThanOrEqual(stars.filter((n) => n === 3).length);
    }
  });
});

describe('chain kinds', () => {
  it('deals the same kind from the same seed, and several kinds across seeds', () => {
    for (const seed of [1, 2, 3]) {
      const a = createLevel(4, new Rng(seed));
      const b = createLevel(4, new Rng(seed));
      expect(a.kind).toBe(b.kind);
      expect(a.chain).toEqual(b.chain);
      expect(a.coins).toEqual(b.coins);
    }
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) seen.add(createLevel(3, new Rng(seed)).kind);
    expect(seen.size).toBeGreaterThanOrEqual(4);
    for (let seed = 0; seed < 40; seed++) expect(kindsAt(1, KINDS).map((k) => k.id)).toContain(createLevel(1, new Rng(seed)).kind);
  });

  it('gives each kind its twist, and the autopilot clears every kind', () => {
    for (const d of [1, 3, 5] as const)
      for (const { id } of kindsAt(d, KINDS)) {
        const s = createLevel(d, new Rng(8), id, { twist: null });
        expect(s.chain.length, `${id} ${d}`).toBe(countFor(d));
        expect(s.tunnels.length > 0, `${id} tunnels`).toBe(id === 'tunnel');
        expect(s.chain.filter((m) => m.ice).length >= 3, `${id} ice`).toBe(id === 'frozen');
        expect(
          s.chain.some((m) => m.cham != null),
          `${id} chameleons`,
        ).toBe(id === 'chameleon');
        expect(s.layout != null, `${id} layout`).toBe(id === 'pack');
        const stones = s.chain.filter((m) => m.k === STONE).length;
        const bombs = s.chain.filter((m) => m.bomb).length;
        expect(stones >= 3, `${id} stones`).toBe(id === 'stones');
        expect(stones > 0, `${id} stones`).toBe(id === 'stones');
        expect(bombs >= 3, `${id} bombs`).toBe(id === 'powder');
        expect(s.coins.length >= 3, `${id} coins`).toBe(id === 'gold');
        expect(s.coins.length > 0, `${id} coins`).toBe(id === 'gold');
        for (const seed of [2, 7]) {
          const r = autopilot(d, seed, 0.45, true, id, null);
          expect(r.win, `${id} level ${d} seed ${seed}`).toBe(true);
        }
      }
  });

  it('deals a twist from Expert (each kind skips the ones that clash), and every hand-made track in its levels', () => {
    const twists = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const s = createLevel(5, new Rng(seed));
      expect(twistsFor(s.kind)).toContain(s.twist);
      twists.add(s.twist!);
      expect(createLevel(3, new Rng(seed)).twist).toBeNull();
      expect(createLevel(TWIST_FROM, new Rng(seed)).twist).not.toBeNull();
    }
    expect(twists.size).toBe(TWISTS.length);
    expect(createLevel(5, new Rng(1), 'classic', { twist: 'long' }).chain.length).toBe(countFor(5) + 8);
    expect(createLevel(5, new Rng(1), 'classic', { twist: 'quick' }).pace).toBeGreaterThan(speedFor(5));
    expect(createLevel(5, new Rng(1), 'classic', { twist: 'tunnel' }).tunnels.length).toBe(1);
    expect(createLevel(5, new Rng(1), 'classic', { twist: 'surging' }).surge).toBe(true);
    expect(createLevel(5, new Rng(1), 'classic', { twist: 'stony' }).chain.some((m) => m.k === STONE)).toBe(true);
    expect(createLevel(5, new Rng(1), 'classic', { twist: 'icy' }).chain.some((m) => m.ice)).toBe(true);
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const d of LEVELS) {
      expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
      for (const p of PACK) expect(packAt(d).includes(p)).toBe(d >= p.min && d <= p.max);
      for (let seed = 0; seed < 8; seed++) expect(packAt(d)).toContain(createLevel(d, new Rng(seed), 'pack').layout);
    }
  });

  it('every hand-made track is cleared by the autopilot at both ends of its levels', () => {
    for (const p of PACK)
      for (const d of [p.min, p.max]) {
        const r = autopilot(d, 5, 0.45, true, 'pack', null, p.id);
        expect(r.win, `${p.id} level ${d}`).toBe(true);
        expect(r.s.track.length, p.id).toBeGreaterThan(800);
      }
  });

  it('every kind with every twist it takes is cleared at Master', () => {
    for (const { id } of kindsAt(5, KINDS))
      for (const twist of twistsFor(id)) expect(autopilot(5, 7, 0.45, true, id, twist).win, `${id} + ${twist}`).toBe(true);
  });

  it('tunnels hide the chain from shots; frozen marbles never match until cracked; chameleons change colour', () => {
    const s = createLevel(3, new Rng(2), 'tunnel', { twist: null });
    s.chain = s.chain.map((m, i) => ({ ...m, p: 30 + i * D }));
    const [a, b] = s.tunnels[0];
    const hidden = s.chain.find((m) => m.p > a && m.p < b)!;
    expect(visible(s, hidden)).toBe(false);
    const at = pointAt(s.track, hidden.p);
    expect(trace(s, Math.atan2(at.y - SHOOTER.y, at.x - SHOOTER.x)).hit).not.toBe(s.chain.indexOf(hidden));

    // A pair next to a frozen marble of their colour: the ice keeps it out of the run.
    const f = rigged([3, 1, 1, 0, 4]);
    f.chain[3].k = 1;
    f.chain[3].ice = true;
    expect(groupAt(f.chain, 1)).toEqual([1, 2]);
    // A shot that hits it cracks the ice (and lands next to it): now 1, 1, 1, 1 pops.
    const ev = noEvents();
    land(f, 3, true, 1, 0, 0, ev);
    expect(ev.pops.length).toBe(1);
    expect(f.chain.map((m) => m.k)).toEqual([3, 4]);
    // A pop next to a frozen marble thaws it.
    const g = rigged([2, 2, 3, 0, 4]);
    g.chain[2].ice = true;
    land(g, 1, true, 2, 0, 0, noEvents());
    expect(g.chain.map((m) => m.k)).toEqual([3, 0, 4]);
    expect(g.chain[0].ice).toBeUndefined();

    const c = createLevel(4, new Rng(2), 'chameleon', { twist: null });
    const cham = c.chain.find((m) => m.cham != null)!;
    const before = cham.k;
    for (let t = 0; t < CHAMELEON_S + 0.1; t += DT) step(c, DT);
    expect(cham.k).not.toBe(before);
  });

  it('a surging chain speeds up and slows down', () => {
    const s = createLevel(3, new Rng(5), 'surge');
    const speeds: number[] = [];
    for (let t = 0; t < 12; t += DT) {
      step(s, DT);
      if (t > 4) speeds.push(s.speed);
    }
    expect(Math.max(...speeds)).toBeGreaterThan(speedFor(3) * 1.5);
    expect(Math.min(...speeds)).toBeLessThan(speedFor(3) * 0.5);
  });

  it('stones never match, crumble next to a pop, and go once only stones are left', () => {
    const s = rigged([2, STONE, 1, 1, STONE, STONE, 3]);
    const ev = noEvents();
    land(s, 2, false, 1, 0, 0, ev);
    expect(s.chain.map((m) => m.k)).toEqual([2, STONE, 3]);
    expect(ev.pops[0].marbles.length).toBe(5);
    const t = rigged([STONE, STONE, STONE]);
    expect(groupAt(t.chain, 1)).toEqual([1, 1]);
    const end = step(t, DT);
    expect(end.won).toBe(true);
    expect(t.chain).toEqual([]);
  });

  it('a bomb that pops blows up its neighbours, setting off other bombs', () => {
    const s = rigged([0, 4, 3, 2, 1, 1, 3, 4, 2, 0, 4]);
    s.chain[4].bomb = true;
    s.chain[6].bomb = true;
    const ev = noEvents();
    land(s, 4, false, 1, 0, 0, ev);
    // The shot lands before the bomb (now 5): its blast takes 3..7, setting off the bomb now at 7, which takes 5..9.
    expect(s.chain.map((m) => m.k)).toEqual([0, 4, 3, 0, 4]);
    expect(ev.pops[0].blasts.length).toBe(2);
  });

  it('a shot through a gold coin collects it and slows the chain', () => {
    const s = createLevel(2, new Rng(4), 'gold');
    s.chain = [];
    s.chain.push({ k: 0, p: -500, id: 999 });
    const coin = s.coins[0];
    s.aim = Math.atan2(coin.y - SHOOTER.y, coin.x - SHOOTER.x);
    const score = s.score;
    shoot(s);
    let got = 0;
    for (let n = 0; n < 60; n++) got += step(s, DT).coins.length;
    expect(got).toBeGreaterThanOrEqual(1);
    expect(s.score).toBe(score + got * COIN_POINTS);
    expect(s.slow).toBeGreaterThan(0);
  });

  it('a streak of pops unlocks slow-mo, then a bomb marble; a dud shot ends it; a push-back rolls the chain back', () => {
    const kinds: number[] = [];
    for (let i = 0; i < 12; i++) kinds.push(i % 4, i % 4);
    const s = rigged(kinds, 400);
    const got: string[] = [];
    const pops: number[] = [];
    // Complete each pair from the head end, one shot each.
    for (let pair = 11; pair >= 0 && !got.includes('bomb'); pair--) {
      const ev = noEvents();
      land(s, pair * 2, false, pair % 4, 0, 0, ev);
      pops.push(ev.pops.length);
      if (ev.unlocked) got.push(ev.unlocked);
    }
    expect(pops.every((n) => n === 1)).toBe(true);
    expect(got).toEqual(['slow', 'bomb']);
    expect(s.slow).toBeGreaterThan(0);
    expect(s.streak).toBe(STREAK_TIERS[1]);
    expect(s.power).toBe('bomb');
    // Fire it: it blows up 3 marbles on each side of where it lands.
    const before = s.chain.length;
    const bomb = noEvents();
    land(s, 4, false, 0, 0, 0, bomb, 'bomb');
    expect(s.chain.length).toBe(before + 1 - 7);
    expect(bomb.pops[0].blasts.length).toBe(1);
    // A shot that pops nothing ends the streak.
    land(s, 0, false, (s.chain[0].k + 1) % 4, 0, 0, noEvents());
    expect(s.streak).toBe(0);
    expect(s.tier).toBe(0);
    // A push-back rolls the chain towards the mouth.
    grant(s, 'back');
    const head = s.chain.at(-1)!.p;
    for (let t = 0; t < 1; t += DT) step(s, DT);
    expect(s.chain.at(-1)!.p).toBeLessThan(head - 30);
  });

  it('a wild marble takes the colour that makes a run', () => {
    const s = rigged([3, 0, 0, 1, 2]);
    const ev = noEvents();
    land(s, 2, true, 2, 0, 0, ev, 'wild');
    expect(ev.pops[0].marbles.length).toBe(3);
    expect(s.chain.map((m) => m.k)).toEqual([3, 1, 2]);
  });
});

describe('chain game', () => {
  const key = (m: Mounted, k: string, type = 'keydown') => m.inst.onKey?.(new KeyboardEvent(type, { key: k }));

  it('names the kind of level on the start gate', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const m = mountGame(chain, 3, seed);
      const s = createLevel(3, new Rng(seed));
      expect(m.variant?.id).toBe(s.layout ? `pack-${s.layout.id}` : s.kind);
      expect(m.variant!.name.length).toBeLessThanOrEqual(18);
      expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
      seen.add(m.variant!.id);
      m.inst.destroy?.();
      m.root.remove();
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('keeps every kind, twist and track name within the length limits, in both languages', () => {
    for (const loc of ['en', 'fr'] as const) {
      _setLocaleForTests(loc);
      for (let seed = 0; seed < 80; seed++) {
        const m = mountGame(chain, ((seed % 5) + 1) as Difficulty, seed);
        expect(m.variant!.name.length, m.variant!.name).toBeLessThanOrEqual(18);
        expect(m.variant!.blurb!.length, m.variant!.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
    }
    _setLocaleForTests('en');
  });

  it('mounts at every level and keeps rolling without input', () => {
    for (const d of LEVELS) {
      const m = mountGame(chain, d, 4);
      expect(m.status).toContain(String(createLevel(d, new Rng(4)).chain.length));
      m.run(4);
      expect(m.outcome).toBe('');
      expect(m.score).toBe(0);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('is lost by doing nothing', () => {
    const m = mountGame(chain, 3, 4);
    m.run(200);
    expect(m.outcome).toBe('lose');
    m.inst.destroy?.();
    m.root.remove();
  });

  it('aims, swaps and shoots from the keyboard', () => {
    const m = mountGame(chain, 1, 4);
    m.run(2);
    key(m, 'x');
    // Sweep the aim round while firing: some shots join the chain.
    key(m, 'ArrowRight');
    const counts = new Set<number>();
    for (let n = 0; n < 20; n++) {
      key(m, ' ');
      m.run(0.25);
      counts.add(Number(/\d+/.exec(m.status)![0]));
    }
    key(m, 'ArrowRight', 'keyup');
    expect(counts.size).toBeGreaterThan(1);
    m.inst.destroy?.();
    m.root.remove();
  });

  it('plays the autopilot’s shots by tapping, to a win', () => {
    for (const d of [1, 5] as const) {
      const { s, shots } = autopilot(d, 3);
      const m = mountGame(chain, d, 3);
      const canvas = m.root.querySelector('canvas')!;
      // The test DOM has no layout: client coordinates map to world units through a 1×1 box.
      const tap = (x: number, y: number) => {
        for (const type of ['pointerdown', 'pointerup'])
          canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x / W, clientY: y / H, bubbles: true }));
      };
      let k = 0;
      for (let n = 0; !m.outcome && n < 600 * 60; n++) {
        const shot = shots[k];
        if (shot?.frame === n) {
          if (shot.swap) key(m, 'x');
          tap(SHOOTER.x + Math.cos(shot.aim) * 120, SHOOTER.y + Math.sin(shot.aim) * 120);
          k++;
        }
        m.inst.frame?.(DT);
      }
      expect(m.outcome).toBe('win');
      expect(m.score).toBe(s.score);
      m.inst.destroy?.();
      m.root.remove();
    }
  });
});

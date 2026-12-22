import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { _setLocaleForTests } from '../src/core/i18n';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { whack as game, variantOf } from '../src/games/whack';
import { PACK, parseField } from '../src/games/whack/pack';
import {
  bop,
  createLevel,
  decoyFor,
  durationFor,
  GOLD_POINTS,
  isSpiky,
  isUp,
  KINDS,
  livesFor,
  ORDER_BONUS,
  packAt,
  PAIR_BONUS,
  sizeFor,
  SLOW_RATE,
  step,
  STREAK_TIERS,
  TWISTS,
  TWIN_S,
  twistsFor,
  upFor,
  waitingFor,
  whiffFor,
  type Deal,
  type KindId,
  type State,
} from '../src/games/whack/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Player models: seconds to react to a pop-up, and seconds between two taps (one mallet, one hole at a time). */
const FAST = { react: 0.3, gap: 0.22 };
const GOOD = { react: 0.36, gap: 0.28 };
const STEADY = { react: 0.45, gap: 0.36 };

/**
 * A human-like player: taps one hole at a time, only once a critter has been up `react` seconds,
 * never a spiky one (nor a turncoat about to turn), count-offs in order, thieves first, then whatever
 * ducks soonest. `tap` swings at a hole (the rules, or the game's keys).
 */
function play(s: State, who: { react: number; gap: number }, tap = (h: number) => bop(s, h).out as string, tick = () => step(s, DT)) {
  let next = 0;
  let out = '';
  const powers: string[] = [];
  while (!s.done) {
    const ev = tick();
    if (ev.over || ev.lost) out = 'lose';
    if (s.done || s.time < next) continue;
    const ok = s.pops.filter((p) => isUp(p, s.time) && s.time >= p.t + who.react && !isSpiky(p, s.time + 0.08) && !waitingFor(s, p).length);
    if (!ok.length) continue;
    ok.sort((a, b) => Number(b.kind === 'thief') - Number(a.kind === 'thief') || a.t + a.dur - (b.t + b.dur));
    const tier = s.tier;
    const r = tap(ok[0].hole);
    if (s.tier > tier) powers.push(['slow', 'frenzy', 'golden', 'frenzy', 'golden'][tier]);
    if (r === 'win' || r === 'lose') out = r;
    next = s.time + who.gap;
  }
  return { s, out, powers };
}

const run = (d: Difficulty, seed: number, who: { react: number; gap: number }, deal: KindId | Deal = {}) =>
  play(createLevel(d, new Rng(seed), deal), who);

const SEEDS = [1, 2, 3, 4, 5, 6];

describe('whack rules', () => {
  it('deals the same level from the same seed, and others from another', () => {
    for (const d of LEVELS) {
      const a = createLevel(d, new Rng(3));
      const b = createLevel(d, new Rng(3));
      expect([b.kind, b.twist, b.layout, b.holes, b.target]).toEqual([a.kind, a.twist, a.layout, a.holes, a.target]);
      expect(b.pops).toEqual(a.pops);
    }
    expect(createLevel(4, new Rng(3)).pops).not.toEqual(createLevel(4, new Rng(4)).pops);
  });

  it('deals different kinds of round across seeds, gated by level', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 120; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBe(kindsAt(4, KINDS).length);
    for (let seed = 0; seed < 40; seed++) {
      expect(['classic', 'goldrush']).toContain(createLevel(1, new Rng(seed)).kind);
      expect(['countoff']).not.toContain(createLevel(3, new Rng(seed)).kind);
      expect(['waves', 'turncoats', 'thieves']).not.toContain(createLevel(2, new Rng(seed)).kind);
    }
  });

  it('stacks a twist on the kind at Expert and Master only, never one that repeats the kind', () => {
    for (let seed = 0; seed < 40; seed++) {
      expect(createLevel(3, new Rng(seed)).twist).toBeNull();
      const s = createLevel(5, new Rng(seed));
      expect(twistsFor(s.kind, 5)).toContain(s.twist);
    }
    expect(twistsFor('thieves', 5)).not.toContain('thief');
    expect(twistsFor('turncoats', 4)).not.toContain('turn');
    expect(twistsFor('spiky', 4)).not.toContain('spikes');
    const twists = new Set<string>();
    for (let seed = 0; seed < 80; seed++) twists.add(String(createLevel(5, new Rng(seed)).twist));
    expect(twists.size).toBe(TWISTS.length);
    // Each twist does what it says.
    const of = (twist: (typeof TWISTS)[number] | null) => createLevel(5, new Rng(9), { kind: 'classic', twist, layout: 'grid' });
    expect(of('thief').pops.filter((p) => p.kind === 'thief').length).toBeGreaterThan(
      of(null).pops.filter((p) => p.kind === 'thief').length,
    );
    expect(of('turn').pops.some((p) => p.turn >= 0)).toBe(true);
    expect(of('spikes').pops.filter((p) => p.kind === 'decoy').length).toBeGreaterThan(
      of(null).pops.filter((p) => p.kind === 'decoy').length,
    );
    expect(of('heavy').jam).toBeGreaterThan(of(null).jam);
    const avg = (s: State) => s.pops.reduce((t, p) => t + p.dur, 0) / s.pops.length;
    expect(avg(of('swift'))).toBeLessThan(avg(of(null)));
  });

  it('has a pack of hand-made fields, each dealt only within its levels', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((f) => f.id)).size).toBe(PACK.length);
    for (const f of PACK) {
      const { cols, rows, weight } = parseField(f.rows);
      expect(cols, f.id).toBeLessThanOrEqual(5);
      expect(rows, f.id).toBeLessThanOrEqual(4);
      expect(
        f.rows.every((r) => r.length === cols && /^[o*.]+$/.test(r)),
        f.id,
      ).toBe(true);
      expect(weight.filter(Boolean).length, f.id).toBeGreaterThanOrEqual(5);
      expect(f.min).toBeLessThanOrEqual(f.max);
    }
    const dealt = new Set<string>();
    for (const d of LEVELS)
      for (let seed = 0; seed < 80; seed++) {
        const s = createLevel(d, new Rng(seed));
        dealt.add(s.layout);
        expect(['grid', 'carved', ...packAt(d).map((f) => f.id)]).toContain(s.layout);
      }
    for (const f of PACK) expect(dealt).toContain(f.id);
  });

  it('carves mirrored fields from Hard up, with busy holes', () => {
    const carved = [...Array(60).keys()].map((seed) => createLevel(5, new Rng(seed), {})).filter((s) => s.layout === 'carved');
    expect(carved.length).toBeGreaterThan(3);
    for (const s of carved) {
      for (let h = 0; h < s.weight.length; h++)
        expect(s.weight[h]).toBe(s.weight[Math.floor(h / s.cols) * s.cols + (s.cols - 1 - (h % s.cols))]);
      expect(s.holes.length).toBeGreaterThanOrEqual(10);
    }
    for (let seed = 0; seed < 30; seed++) expect(createLevel(2, new Rng(seed), {}).layout).not.toBe('carved');
  });

  it('mixes in the critters each kind is about', () => {
    const level = (kind: KindId) => createLevel(4, new Rng(2), { kind, twist: null, layout: 'grid' }).pops;
    const count = (kind: KindId, what: string) => level(kind).filter((p) => p.kind === what).length;
    expect(count('goldrush', 'gold')).toBeGreaterThan(count('classic', 'gold') * 2);
    expect(count('spiky', 'decoy')).toBeGreaterThan(count('classic', 'decoy') * 1.5);
    expect(count('helmets', 'helmet')).toBeGreaterThan(5);
    expect(count('hoppers', 'hopper')).toBeGreaterThan(5);
    expect(count('thieves', 'thief')).toBeGreaterThan(4);
    expect(level('turncoats').filter((p) => p.turn >= 0).length).toBeGreaterThan(5);
    expect(count('classic', 'helmet') + count('classic', 'hopper')).toBeGreaterThan(0);
    expect(createLevel(1, new Rng(2), 'classic').pops.every((p) => p.kind === 'normal' || p.kind === 'gold')).toBe(true);
    // Twins come in pairs popping together; count-offs in threes numbered 1, 2, 3.
    const twins = level('twins').filter((p) => p.group >= 0);
    expect(twins.length).toBeGreaterThan(8);
    for (const p of twins) expect(twins.filter((q) => q.group === p.group && q.t === p.t).length).toBe(2);
    const count3 = level('countoff').filter((p) => p.group >= 0);
    expect(count3.length).toBeGreaterThan(8);
    for (const p of count3.filter((q) => q.num === 1))
      expect(count3.filter((q) => q.group === p.group).map((q) => q.num)).toEqual([1, 2, 3]);
    // Waves: critters come out in bunches, a few within a split second of each other.
    const w = level('waves');
    expect(w.filter((p, i) => i > 0 && p.t - w[i - 1].t < 0.25).length).toBeGreaterThan(10);
  });

  it('gets harder: more holes, quicker critters, more decoys, fewer hearts, more hits to land', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(sizeFor(d)).toBeGreaterThanOrEqual(sizeFor(lo));
      expect(upFor(d)).toBeLessThan(upFor(lo));
      expect(decoyFor(d)).toBeGreaterThanOrEqual(decoyFor(lo));
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor(lo));
      expect(whiffFor(d)).toBeGreaterThanOrEqual(whiffFor(lo));
      const deal = { kind: 'classic', twist: null, layout: 'grid' } as const;
      expect(createLevel(d, new Rng(1), deal).target).toBeGreaterThan(createLevel(lo, new Rng(1), deal).target);
    }
    expect(createLevel(1, new Rng(2)).pops.some((p) => p.kind === 'decoy')).toBe(false);
    expect(createLevel(5, new Rng(2), 'classic').pops.filter((p) => p.kind === 'decoy').length).toBeGreaterThan(8);
  });

  it('never pops two critters in the same hole at once, only in holes, and deals enough to win', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const twist of [null, ...twistsFor(id, d)])
          for (const seed of [1, 2]) {
            const s = createLevel(d, new Rng(seed), { kind: id, twist });
            const clash = s.pops.some((a) => s.pops.some((b) => a !== b && a.hole === b.hole && a.t < b.t + b.dur && b.t < a.t + a.dur));
            expect(clash, `${id}+${twist} ${d}/${seed}`).toBe(false);
            expect(s.pops.every((p) => s.weight[p.hole] > 0)).toBe(true);
            expect(s.pops.filter((p) => p.kind !== 'decoy' && p.last).length).toBeGreaterThan(s.target);
            expect(s.pops.at(-1)!.t).toBeLessThan(durationFor(d));
          }
  });

  it('jams the mallet after a whiff and costs a heart for a decoy', () => {
    const s = createLevel(5, new Rng(6), { kind: 'classic', twist: null });
    while (!s.pops.some((p) => isUp(p, s.time))) step(s, DT);
    const empty = s.holes.find((h) => !s.pops.some((p) => p.hole === h && isUp(p, s.time)))!;
    expect(bop(s, empty).out).toBe('whiff');
    const up = s.pops.find((p) => isUp(p, s.time))!;
    expect(bop(s, up.hole).out).toBe(''); // jammed
    for (let t = 0; t < whiffFor(5) + DT; t += DT) step(s, DT);
    const decoy = s.pops.find((p) => p.kind === 'decoy')!;
    s.time = decoy.t + 0.05;
    expect(bop(s, decoy.hole).out).toBe('decoy');
    expect(s.lives).toBe(livesFor(5) - 1);
  });

  it('is cleared at every level by a good player, while ★★★ takes a fast, clean run', () => {
    for (const d of LEVELS) {
      const [two, three] = game.stars(d);
      const fast = SEEDS.map((seed) => run(d, seed, FAST));
      const good = SEEDS.map((seed) => run(d, seed, GOOD));
      const steady = SEEDS.map((seed) => run(d, seed, STEADY));
      expect(
        fast.every((r) => r.out === 'win'),
        `fast ${d}`,
      ).toBe(true);
      expect(fast.filter((r) => r.s.score >= three).length, `fast 3★ ${d}`).toBeGreaterThanOrEqual(1);
      expect(good.filter((r) => r.out === 'win').length, `good ${d}`).toBeGreaterThanOrEqual(d === 5 ? 4 : 6);
      expect(good.filter((r) => r.s.score >= two).length, `good 2★ ${d}`).toBeGreaterThanOrEqual(3);
      // From Hard up, a steady player never makes ★★★; up to Hard, they still clear nearly every run.
      expect(steady.filter((r) => r.s.score >= three).length, `steady 3★ ${d}`).toBeLessThanOrEqual(d >= 3 ? 0 : 6);
      expect(steady.filter((r) => r.out === 'win').length, `steady ${d}`).toBeGreaterThanOrEqual(d <= 3 ? 5 : 0);
    }
    // Master is a real challenge: a steady player loses more often than not.
    const steady = [...Array(12).keys()].map((seed) => run(5, seed + 1, STEADY));
    expect(steady.filter((r) => r.out === 'win').length).toBeLessThan(8);
  });

  it('can win every kind of round at every level', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const wins = [1, 2, 3, 4].filter((seed) => run(d, seed, GOOD, { kind: id }).out === 'win').length;
        expect(wins, `${id} ${d}`).toBeGreaterThanOrEqual(d === 5 ? 3 : 4);
        expect(run(d, 1, FAST, { kind: id }).out, `${id} fast ${d}`).toBe('win');
      }
  });

  it('pays every kind of round about the same, so the star goals mean the same thing', () => {
    const median = (d: Difficulty, kind: KindId) =>
      Array.from({ length: 11 }, (_, k) => run(d, (k + 1) * 7919, FAST, kind).s.score).sort((a, b) => a - b)[5];
    for (const d of [3, 4, 5] as const) {
      const classic = median(d, 'classic');
      for (const { id } of kindsAt(d, KINDS)) {
        const k = median(d, id) / classic;
        expect(k, `${id} level ${d}`).toBeGreaterThan(0.8);
        expect(k, `${id} level ${d}`).toBeLessThan(1.2);
      }
    }
  });

  it('can win every kind with every twist at Master', () => {
    for (const { id } of kindsAt(5, KINDS))
      for (const twist of twistsFor(id, 5)) {
        const wins = [1, 2, 3].filter((seed) => run(5, seed, FAST, { kind: id, twist }).out === 'win').length;
        expect(wins, `${id}+${twist}`).toBeGreaterThanOrEqual(2);
      }
  });

  it('can win every hand-made field, at both ends of its range, in every kind', () => {
    for (const f of PACK) {
      for (const { id } of kindsAt(f.max, KINDS)) {
        const wins = [1, 2].filter((seed) => run(f.max, seed, GOOD, { kind: id, layout: f.id }).out === 'win').length;
        expect(wins, `${f.id} ${id} ${f.max}`).toBeGreaterThanOrEqual(1);
      }
      // At the bottom of its range, even a steady player clears it (Master excepted: a good one).
      for (const { id } of kindsAt(f.min, KINDS))
        expect(run(f.min, 1, f.min === 5 ? GOOD : STEADY, { kind: id, layout: f.id }).out, `${f.id} ${id} ${f.min}`).toBe('win');
    }
  });

  it('a helmeted critter takes two hits, and pays more', () => {
    const s = createLevel(3, new Rng(1), 'helmets');
    const p = s.pops.find((q) => q.kind === 'helmet')!;
    s.time = p.t + 0.05;
    expect(bop(s, p.hole).out).toBe('clank');
    expect(isUp(p, s.time)).toBe(true);
    expect(s.hits).toBe(0);
    const r = bop(s, p.hole);
    expect(r.out).toBe('hit');
    expect(r.points).toBeGreaterThan(20);
    expect(s.hits).toBe(1);
  });

  it('a hopper jumps holes without breaking the streak, and is gone once caught', () => {
    const s = createLevel(3, new Rng(1), 'hoppers');
    const first = s.pops.find((q) => q.kind === 'hopper' && !q.last)!;
    const hops = s.pops.filter((q) => q.chain === first.chain);
    expect(hops.length).toBeGreaterThan(1);
    expect(new Set(hops.map((q) => q.hole)).size).toBeGreaterThan(1);
    s.time = first.t + first.dur - 0.01;
    s.streak = 3;
    const ev = step(s, 0.02);
    expect(ev.hopped).toBe(true);
    expect(s.streak).toBe(3);
    const next = hops[1];
    s.time = next.t + 0.05;
    expect(bop(s, next.hole).out).toBe('hit');
    expect(hops.filter((q) => q !== next && q.t > s.time).every((q) => q.gone)).toBe(true);
    expect(s.pops.some((q) => q.chain === first.chain && isUp(q, s.time))).toBe(false);
  });

  it('a turncoat is safe to hit early, costs a heart once it turns, and slips away harmlessly', () => {
    const s = createLevel(4, new Rng(1), { kind: 'turncoats', twist: null });
    const [a, b] = s.pops.filter((q) => q.turn >= 0);
    expect(a.turn).toBeGreaterThan(0.3);
    expect(a.turn).toBeLessThan(a.dur);
    s.time = a.t + a.turn - 0.05;
    expect(bop(s, a.hole).out).toBe('hit');
    s.time = b.t + b.turn + 0.02;
    expect(isSpiky(b, s.time)).toBe(true);
    expect(bop(s, b.hole).out).toBe('decoy');
    expect(s.lives).toBe(livesFor(4) - 1);
    const c = s.pops.find((q) => q.turn >= 0 && q.hit < 0 && q.t > s.time)!;
    s.time = c.t + c.dur - 0.01;
    s.streak = 4;
    expect(step(s, 0.02).missed).toBe(false);
    expect(s.streak).toBe(4);
  });

  it('a thief that gets away steals a heart, and the last one ends the run', () => {
    const s = createLevel(5, new Rng(4), { kind: 'thieves', twist: null });
    const thieves = s.pops.filter((q) => q.kind === 'thief');
    expect(thieves.length).toBeGreaterThan(3);
    const caught = thieves[0];
    s.time = caught.t + 0.05;
    expect(bop(s, caught.hole).points).toBeGreaterThan(20);
    let stolen = 0;
    while (!s.done) stolen += step(s, DT).stolen.length;
    expect(stolen).toBe(livesFor(5));
    expect(s.lives).toBe(0);
  });

  it('twins: whack one and the other ducks soon; whack both for a bonus', () => {
    const s = createLevel(3, new Rng(2), { kind: 'twins' });
    const groups = [...new Set(s.pops.filter((p) => p.group >= 0).map((p) => p.group))];
    const [a, b] = s.pops.filter((p) => p.group === groups[0]);
    s.time = a.t + 0.1;
    expect(bop(s, a.hole).set).toBe(false);
    expect(b.t + b.dur).toBeLessThanOrEqual(s.time + TWIN_S + 1e-9);
    s.time += 0.25;
    const r = bop(s, b.hole);
    expect(r.set).toBe(true);
    expect(r.points).toBeGreaterThanOrEqual(PAIR_BONUS + 10);
    const [c, e] = s.pops.filter((p) => p.group === groups[1]);
    s.time = c.t + 0.1;
    bop(s, c.hole);
    s.time += 0.6;
    expect(isUp(e, s.time)).toBe(false);
  });

  it('a count-off must go 1, 2, 3: out of turn jams the mallet, in order pays a bonus', () => {
    const s = createLevel(4, new Rng(3), { kind: 'countoff', twist: null });
    const first = s.pops.find((p) => p.num === 1)!;
    const [one, two, three] = [1, 2, 3].map((n) => s.pops.find((p) => p.group === first.group && p.num === n)!);
    s.time = three.t + 0.05;
    expect(bop(s, two.hole).out).toBe('wrong');
    expect(s.whiff).toBeGreaterThan(0);
    s.whiff = 0;
    expect(bop(s, one.hole).out).toBe('hit');
    expect(bop(s, two.hole).out).toBe('hit');
    const r = bop(s, three.hole);
    expect(r.set).toBe(true);
    expect(r.points).toBeGreaterThanOrEqual(ORDER_BONUS + 10);
    // If number one slips away, number two is next.
    const g = s.pops.find((p) => p.num === 1 && p.group !== first.group)!;
    const g2 = s.pops.find((p) => p.group === g.group && p.num === 2)!;
    s.time = g.t + g.dur + 0.01;
    expect(waitingFor(s, g2)).toEqual([]);
  });

  it('a streak unlocks slow motion, then a frenzy (taming decoys and turncoats), then a golden mallet', () => {
    const s = createLevel(5, new Rng(3), { kind: 'spiky', twist: 'turn' });
    const tiers: [number, string][] = [];
    const seen = { slowed: 0, tamed: false, spawned: 0, goldPoints: 0 };
    // Hit every hittable critter the moment it pops, skipping the time in between.
    for (const p of s.pops) {
      if (p.kind === 'decoy' || p.hit >= 0 || p.gone || s.done || tiers.length >= 3) continue;
      s.time = Math.max(s.time, p.t + 0.01);
      if (!isUp(p, s.time) || isSpiky(p, s.time)) continue;
      let r = bop(s, p.hole);
      if (r.out === 'clank') r = bop(s, p.hole);
      if (r.tier) tiers.push([s.streak, r.power!]);
      if (r.power === 'slow') {
        const t0 = s.time;
        step(s, 0.1);
        seen.slowed = s.time - t0;
        s.slow = 0;
      } else if (r.power === 'frenzy') {
        // Decoys about to pop are tamed, and bonus critters spring up.
        seen.tamed = s.pops.some((q) => q.bonus && q.t > s.time && q.kind === 'normal');
        seen.spawned = step(s, DT).spawned.length;
        s.frenzy = 0;
      } else if (r.power === 'golden') {
        const q = s.pops.find((x) => x.kind === 'normal' && x.t > s.time && !x.bonus && x.turn < 0)!;
        s.time = q.t + 0.01;
        seen.goldPoints = bop(s, q.hole).points;
      }
    }
    expect(tiers).toEqual([
      [STREAK_TIERS[0], 'slow'],
      [STREAK_TIERS[1], 'frenzy'],
      [STREAK_TIERS[2], 'golden'],
    ]);
    expect(seen.slowed).toBeCloseTo(0.1 * SLOW_RATE);
    expect(seen.tamed).toBe(true);
    expect(seen.spawned).toBeGreaterThan(0);
    expect(seen.goldPoints).toBeGreaterThanOrEqual(GOLD_POINTS);
  });

  it('a good player reaches the combo powers in a normal run', () => {
    for (const d of LEVELS) {
      const full = SEEDS.filter((seed) => run(d, seed, FAST, { kind: 'classic' }).powers.slice(0, 3).join() === 'slow,frenzy,golden');
      expect(full.length, `level ${d}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('is lost when time runs out, or by hitting decoys', () => {
    const s0 = createLevel(3, new Rng(2), 'classic');
    expect(play(s0, { react: 0.6, gap: 1.6 }).out).toBe('lose');
    expect(s0.time).toBeGreaterThanOrEqual(s0.duration);
    const s = createLevel(5, new Rng(8), 'classic');
    let out = '';
    for (const p of s.pops.filter((q) => q.kind === 'decoy')) {
      s.time = p.t + 0.05;
      out = bop(s, p.hole).out;
      if (s.done) break;
    }
    expect(out).toBe('lose');
    expect(s.lives).toBe(0);
  });
});

describe('whack game', () => {
  it('mounts and reports score, hearts and progress', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(game, d, 4);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).toMatch(/0\/\d+/);
      m.run(3);
      expect(m.outcome).toBe('');
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: ' ' }));
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('is won by pressing each critter’s key', () => {
    for (const d of [1, 3, 5] as const)
      for (const seed of [5, 6]) {
        const m = mountGame(game, d, seed);
        const s = createLevel(d, new Rng(seed)); // the same level, to see what pops up
        const keyOf = (h: number) =>
          s.cols === 3 && s.rows === 3 ? '789456123'[h] : ['12345', 'qwert', 'asdfg', 'zxcvb'][Math.floor(h / s.cols)][h % s.cols];
        const r = play(
          s,
          FAST,
          (h) => {
            m.inst.onKey?.(new KeyboardEvent('keydown', { key: keyOf(h) }));
            return bop(s, h).out;
          },
          () => {
            m.inst.frame?.(DT);
            return step(s, DT);
          },
        );
        expect(r.out, `${d}/${seed} ${s.kind}`).toBe('win');
        expect(m.outcome).toBe('win');
        expect(m.score).toBe(s.score);
        m.inst.destroy?.();
        m.root.remove();
      }
  });

  it('names the kind of round (and its twist) on the start gate, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (let seed = 1; seed <= 30; seed++) {
        const m = mountGame(game, 4, seed);
        const s = createLevel(4, new Rng(seed));
        expect(m.variant?.id).toBe(s.twist ? `${s.kind}+${s.twist}` : s.kind);
        m.inst.destroy?.();
        m.root.remove();
      }
      for (const { id } of KINDS)
        for (const twist of [null, ...twistsFor(id, 5)]) {
          const v = variantOf(createLevel(5, new Rng(1), { kind: id, twist, layout: 'grid' }));
          expect(v.name.length, `${lang} ${id}`).toBeLessThanOrEqual(18);
          expect(v.blurb.length, `${lang} ${id}+${twist}: ${v.blurb}`).toBeLessThanOrEqual(60);
        }
      for (const f of PACK) {
        expect(f.name().length, `${lang} ${f.id}`).toBeLessThanOrEqual(18);
        expect(variantOf(createLevel(f.min, new Rng(1), { kind: 'classic', layout: f.id })).name).toBe(f.name());
      }
    }
    _setLocaleForTests('en');
  });

  it('is lost when nothing gets hit', () => {
    const m = mountGame(game, 2, 1);
    m.run(durationFor(2) + 1);
    expect(m.outcome).toBe('lose');
    m.inst.destroy?.();
    m.root.remove();
  });
});

import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { echo } from '../src/games/echo';
import { variantOf } from '../src/games/echo/names';
import { stepsOf, TUNES } from '../src/games/echo/pack';
import {
  across,
  beatFor,
  beatOf,
  bonusFor,
  COMBO_TIERS,
  createLevel,
  firstShown,
  ghost,
  has,
  idleFor,
  KINDS,
  lenOf,
  lit,
  livesFor,
  maxScore,
  padsFor,
  padsOf,
  playback,
  press,
  roundsFor,
  runSeconds,
  seqOf,
  step,
  TAP_POINTS,
  totalFor,
  tuneFits,
  TWIST_MIN,
  twistsFor,
  wanted,
  type KindId,
  type PressResult,
  type State,
  type TwistId,
} from '../src/games/echo/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Run frames until it's the player's turn (or the run ends); returns the pads seen lit, in order. */
function watch(s: State, frame: (dt: number) => void = (dt) => step(s, dt)): number[] {
  const seen: number[] = [];
  let last = -1;
  for (let i = 0; i < 6000 && s.phase !== 'input' && s.phase !== 'done'; i++) {
    frame(DT);
    const k = lit(s);
    if (k >= 0 && k !== last) seen.push(k);
    last = k;
  }
  return seen;
}

/**
 * The taps that answer what was seen, as a player with a perfect memory would: a blind round only
 * plays the new step (the rest is remembered in `mem`), then backwards or across the ring if asked.
 */
function answer(s: State, seen: number[], mem: number[]): number[] {
  const full = seen.length < lenOf(s) ? [...mem.slice(0, lenOf(s) - seen.length), ...seen] : seen;
  mem.splice(0, mem.length, ...full);
  const order = has(s, 'reverse') ? full.slice().reverse() : full;
  return s.kind === 'opposite' ? order.map((k) => across(s, k)) : order;
}

/**
 * Repeat what was played back (seen, not read from the state), slipping on the first tap of a round
 * with chance `slip` (on a different pad).
 */
function autopilot(d: Difficulty, seed: number, slip: number, kind?: KindId, twist?: TwistId | null, tune?: string) {
  const s = createLevel(d, new Rng(seed), kind, twist, tune);
  const rng = new Rng(seed + 99);
  const mem: number[] = [];
  let out: PressResult = '';
  while (out !== 'win' && out !== 'lose') {
    const taps = answer(s, watch(s), mem);
    if (s.phase === 'done') break;
    const wrong = rng.chance(slip);
    for (const [i, k] of taps.entries()) {
      step(s, 0.4); // think, tap
      out = press(s, wrong && i === 0 ? (k + 1) % s.n : k);
      if (out === 'shield') out = press(s, k); // the shield took it: tap the right one
      if (out !== 'ok') break;
    }
  }
  return { s, out };
}

describe('echo rules', () => {
  it('deals the same level from the same seed, and another from another', () => {
    for (const d of LEVELS) {
      const a = createLevel(d, new Rng(7));
      const b = createLevel(d, new Rng(7));
      expect([a.kind, a.twist, a.tune]).toEqual([b.kind, b.twist, b.tune]);
      expect(a.fakes).toEqual(b.fakes);
      expect(a.swaps).toEqual(b.swaps);
      expect(a.seqs).toEqual(b.seqs);
    }
    expect(createLevel(3, new Rng(7)).seqs).not.toEqual(createLevel(3, new Rng(8)).seqs);
  });

  it('never plays the same pad three times in a row and uses only the pads on the ring', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 30; seed++) {
        const { seqs, n } = createLevel(d, new Rng(seed));
        for (const seq of seqs) {
          expect(seq.length).toBe(totalFor(d));
          expect(seq.every((k, i) => k >= 0 && k < n && !(i >= 2 && seq[i - 1] === k && seq[i - 2] === k))).toBe(true);
        }
      }
  });

  it('gets harder: more pads, more rounds, faster playback, a shorter wait', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(padsFor(d)).toBeGreaterThanOrEqual(padsFor(lo));
      expect(roundsFor(d)).toBeGreaterThan(roundsFor(lo));
      expect(totalFor(d)).toBeGreaterThan(totalFor(lo));
      expect(beatFor(d)).toBeLessThan(beatFor(lo));
      expect(idleFor(d)).toBeLessThan(idleFor(lo));
      expect(maxScore(d)).toBeGreaterThan(maxScore(lo));
    }
    expect(padsFor(5)).toBe(8);
    expect(totalFor(5)).toBeGreaterThanOrEqual(12);
    for (const d of LEVELS) {
      expect(runSeconds(d)).toBeGreaterThan(20);
      expect(runSeconds(d)).toBeLessThan(75);
    }
  });

  it('plays the round back in frames, growing by one each round', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    const first = watch(s);
    expect(first.length).toBe(lenOf(s));
    for (let i = 0; i < lenOf(s) - 1; i++) expect(press(s, seqOf(s)[i])).toBe('ok');
    expect(press(s, seqOf(s)[lenOf(s) - 1])).toBe('round');
    expect(watch(s).length).toBe(lenOf(s));
    expect(lenOf(s)).toBe(first.length + 1);
  });

  it('is cleared by a perfect memory at every level with the top score', () => {
    for (const d of LEVELS) {
      const [two, three] = echo.stars(d);
      for (let seed = 1; seed <= 4; seed++) {
        const r = autopilot(d, seed, 0);
        expect(r.out, `${d}/${seed}`).toBe('win');
        expect(r.s.score).toBe(maxScore(d));
        expect(r.s.score).toBeGreaterThanOrEqual(three);
      }
      // One slip still clears with two stars; more cost the third.
      const one = createLevel(d, new Rng(1), 'classic', null);
      watch(one);
      press(one, (seqOf(one)[0] + 1) % one.n);
      let out: PressResult = '';
      while (out !== 'win') {
        watch(one);
        for (let i = 0; i < lenOf(one) && out !== 'win'; i++) out = press(one, seqOf(one)[i]);
      }
      expect(one.score).toBeGreaterThanOrEqual(two);
      expect(one.score).toBeLessThan(three);
    }
  });

  it('mostly clears with the odd slip', () => {
    for (const d of LEVELS) {
      const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed, 0.15));
      expect(runs.filter((r) => r.out === 'win').length, `level ${d}`).toBeGreaterThanOrEqual(4);
    }
  });

  it('costs a heart for a wrong pad or a long wait, and replays the round', () => {
    const s = createLevel(1, new Rng(4), 'classic');
    watch(s);
    expect(press(s, (seqOf(s)[0] + 1) % s.n)).toBe('slip');
    expect(s.lives).toBe(livesFor(1) - 1);
    expect(s.phase).toBe('bad');
    expect(watch(s)).toEqual(seqOf(s).slice(0, lenOf(s)));
    let timeout: PressResult = '';
    for (let t = 0; t < idleFor(1) + 0.1 && !timeout; t += DT) timeout = step(s, DT).timeout;
    expect(timeout).toBe('slip');
    watch(s);
    expect(press(s, (seqOf(s)[0] + 1) % s.n)).toBe('lose');
    expect(s.phase).toBe('done');
  });
});

describe('echo level kinds', () => {
  it('deals different kinds across seeds, gated by level', () => {
    for (const d of LEVELS) {
      const seen = new Set<string>();
      for (let seed = 0; seed < 150; seed++) seen.add(createLevel(d, new Rng(seed)).kind);
      expect(seen.size, `level ${d}`).toBe(kindsAt(d, KINDS).length);
    }
    for (let seed = 0; seed < 30; seed++) expect(['classic', 'rush', 'wide']).toContain(createLevel(1, new Rng(seed)).kind);
  });

  it('clears every kind allowed at every level with a perfect memory, for the same top score', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [1, 2, 3]) {
          const r = autopilot(d, seed, 0, id);
          expect(r.out, `${id} ${d}/${seed}`).toBe('win');
          expect(r.s.score, `${id} ${d}/${seed}`).toBe(maxScore(d));
          expect(r.s.score).toBeGreaterThanOrEqual(echo.stars(d)[1]);
        }
  });

  it('mostly clears every kind with the odd slip', () => {
    for (const d of [2, 4, 5] as const)
      for (const { id } of kindsAt(d, KINDS)) {
        const wins = [1, 2, 3, 4, 5, 6].filter((seed) => autopilot(d, seed, 0.15, id).out === 'win').length;
        expect(wins, `${id} level ${d}`).toBeGreaterThanOrEqual(4);
      }
  });

  it('makes each kind play differently', () => {
    // Big ring: more pads. Rush: the playback quickens round after round.
    expect(createLevel(2, new Rng(1), 'wide').n).toBe(padsFor(2) + 2);
    const rush = createLevel(3, new Rng(1), 'rush');
    const first = beatOf(rush);
    rush.round = 4;
    expect(beatOf(rush)).toBeLessThan(first * 0.8);
    // Backwards: the last step comes first.
    const rev = createLevel(3, new Rng(2), 'reverse');
    watch(rev);
    expect(press(rev, seqOf(rev)[lenOf(rev) - 1])).toBe('ok');
    // Shuffle: after a round, pads trade places (still one pad per slot).
    const sw = createLevel(4, new Rng(3), 'swap', null);
    watch(sw);
    for (let i = 0; i < lenOf(sw); i++) press(sw, seqOf(sw)[i]);
    expect(sw.slot).not.toEqual([...Array(sw.n).keys()]);
    expect([...sw.slot].sort((a, b) => a - b)).toEqual([...Array(sw.n).keys()]);
    // Tricksters: decoy flashes play from round 2, but aren't part of what you repeat.
    const tr = createLevel(5, new Rng(4), 'tricks', null);
    tr.round = 3;
    expect(playback(tr).filter((b) => b.fake).length).toBeGreaterThan(0);
    tr.phase = 'show';
    let ghosts = 0;
    const real: number[] = [];
    let last = -1;
    for (let i = 0; i < 2000 && tr.phase === 'show'; i++) {
      step(tr, DT);
      if (ghost(tr) >= 0) ghosts++;
      const k = lit(tr);
      if (k >= 0 && k !== last) real.push(k);
      last = k;
    }
    expect(ghosts).toBeGreaterThan(0);
    expect(real).toEqual(seqOf(tr).slice(0, lenOf(tr)));
  });

  it('a new tune deals a different sequence every round', () => {
    const s = createLevel(3, new Rng(5), 'fresh');
    expect(new Set(s.seqs.map((q) => q.join(''))).size).toBe(s.rounds);
    expect(s.tune).toBeNull();
    watch(s);
    for (let i = 0; i < lenOf(s); i++) press(s, seqOf(s)[i]);
    watch(s);
    expect(s.round).toBe(2);
    expect(seqOf(s)).toEqual(s.seqs[1]);
  });

  it('a last-note level plays only the new step, and the whole round again after a slip', () => {
    const s = createLevel(3, new Rng(6), 'blind', null);
    expect(watch(s).length).toBe(lenOf(s));
    for (let i = 0; i < lenOf(s); i++) press(s, seqOf(s)[i]);
    expect(firstShown(s)).toBe(0); // still on round 1 until the cheer ends
    const seen = watch(s);
    expect(s.round).toBe(2);
    expect(seen).toEqual([seqOf(s)[lenOf(s) - 1]]);
    expect(press(s, (seqOf(s)[0] + 1) % s.n)).toBe('slip');
    expect(watch(s)).toEqual(seqOf(s).slice(0, lenOf(s)));
  });

  it('an opposite level wants the pad across the ring, even after pads trade places', () => {
    const s = createLevel(4, new Rng(7), 'opposite', 'swap');
    expect(s.n % 2).toBe(0);
    watch(s);
    const k = seqOf(s)[0];
    expect(wanted(s)).toBe(across(s, k));
    expect(wanted(s)).not.toBe(k);
    expect(Math.abs(s.slot[wanted(s)] - s.slot[k])).toBe(s.n / 2);
    expect(press(s, k)).toBe('slip');
    s.slot = rotate(s.slot);
    expect(Math.abs(s.slot[across(s, k)] - s.slot[k])).toBe(s.n / 2);
  });

  it('pays each golden step once', () => {
    const s = createLevel(2, new Rng(5), 'classic');
    expect(s.gold.length).toBeGreaterThan(0);
    s.round = s.rounds; // the whole sequence in one go
    s.phase = 'input';
    let gold = 0;
    for (let i = 0; i < lenOf(s); i++) {
      const before = s.score;
      press(s, seqOf(s)[i]);
      if (i < lenOf(s) - 1 && s.score - before > TAP_POINTS * 2) gold++;
    }
    expect(gold).toBe(s.gold.filter((i) => i < lenOf(s) - 1).length);
    expect(s.goldGot.every(Boolean)).toBe(true);
  });
});

/** Pads moved one slot round the ring. */
const rotate = (slot: number[]) => slot.map((x) => (x + 1) % slot.length);

describe('echo twists', () => {
  it('stacks a twist other than the kind at the top levels, none below', () => {
    for (let seed = 0; seed < 40; seed++) {
      expect(createLevel(3, new Rng(seed)).twist).toBeNull();
      for (const d of [4, 5] as const) {
        const s = createLevel(d, new Rng(seed));
        expect(s.twist).not.toBeNull();
        expect(s.twist).not.toBe(s.kind);
      }
    }
    expect(TWIST_MIN).toBe(4);
  });

  it('clears every kind with every twist at Expert and Master with a perfect memory', () => {
    for (const d of [4, 5] as const)
      for (const { id } of kindsAt(d, KINDS))
        for (const twist of twistsFor(id))
          for (const seed of [1, 2]) {
            const r = autopilot(d, seed, 0, id, twist);
            expect(r.out, `${id}+${twist} ${d}/${seed}`).toBe('win');
            expect(r.s.score, `${id}+${twist} ${d}/${seed}`).toBe(maxScore(d));
          }
  });

  it('each twist plays by its rule', () => {
    const rev = createLevel(4, new Rng(1), 'classic', 'reverse');
    watch(rev);
    expect(wanted(rev)).toBe(seqOf(rev)[lenOf(rev) - 1]);
    const rush = createLevel(4, new Rng(1), 'classic', 'rush');
    const b0 = beatOf(rush);
    rush.round = 5;
    expect(beatOf(rush)).toBeLessThan(b0);
    expect(
      createLevel(4, new Rng(1), 'blind', 'tricks')
        .fakes.slice(1)
        .every((f) => f.length > 0),
    ).toBe(true);
    expect(createLevel(4, new Rng(1), 'fresh', 'swap').swaps[0].length).toBeGreaterThan(0);
  });
});

describe('echo tunes', () => {
  it('has a dozen hand-made tunes, each fitting its levels and never tripling a pad', () => {
    expect(TUNES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(TUNES.map((t) => t.id)).size).toBe(TUNES.length);
    for (const t of TUNES) {
      const steps = stepsOf(t);
      expect(
        steps.every((k, i) => k >= 0 && k < t.pads && !(i >= 2 && steps[i - 1] === k && steps[i - 2] === k)),
        t.id,
      ).toBe(true);
      // Some kind at each tagged level deals a ring of this size.
      for (let d = t.min; d <= t.max; d++) {
        const ring = kindsAt(d, KINDS).some(({ id }) => padsOf(d, id) === t.pads);
        expect(ring, `${t.id} ${d}`).toBe(true);
        expect(tuneFits(t, d, t.pads), `${t.id} ${d}`).toBe(true);
      }
    }
  });

  it('every tune is cleared at each of its levels, turned and mirrored', () => {
    for (const t of TUNES)
      for (let d = t.min; d <= t.max; d++) {
        const kind = kindsAt(d, KINDS).find(({ id }) => id !== 'fresh' && padsOf(d, id) === t.pads)!.id;
        for (const seed of [1, 2, 3]) {
          const r = autopilot(d, seed, 0, kind, undefined, t.id);
          expect(r.s.tune).toBe(t.id);
          expect(r.out, `${t.id} ${d}/${seed}`).toBe('win');
          expect(r.s.score).toBe(maxScore(d));
          // The tune keeps its shape: each step is the same turn (or mirror turn) of the written one.
          const steps = stepsOf(t);
          const seq = r.s.seqs[0];
          const turn = (seq[0] - steps[0] + t.pads) % t.pads;
          const mirror = (seq[0] + steps[0]) % t.pads;
          const same = seq.every((k, i) => k === (steps[i] + turn) % t.pads);
          const flip = seq.every((k, i) => k === (mirror - steps[i] + t.pads) % t.pads);
          expect(same || flip, `${t.id} ${d}/${seed}`).toBe(true);
        }
      }
  });

  it('deals tunes alongside random sequences', () => {
    const tunes = new Set<string | null>();
    for (let seed = 0; seed < 120; seed++) tunes.add(createLevel(5, new Rng(seed)).tune);
    expect(tunes.has(null)).toBe(true);
    expect(tunes.size).toBeGreaterThanOrEqual(4);
  });
});

/** Play perfectly, but for a wrong tap on tap `at(len)` of each round in `mask` (two in a row beat the shield). */
function slipping(d: Difficulty, mask: number, at: (len: number) => number, twice: boolean) {
  const s = createLevel(d, new Rng(5), 'classic', null);
  const done = new Set<number>();
  while (s.phase !== 'done') {
    if (s.phase !== 'input') {
      step(s, 0.25);
      continue;
    }
    if ((mask >> (s.round - 1)) & 1 && !done.has(s.round) && s.pos === at(lenOf(s))) {
      done.add(s.round);
      if (press(s, (wanted(s) + 1) % s.n) === 'shield' && twice) press(s, (wanted(s) + 1) % s.n);
    } else press(s, wanted(s));
  }
  return s.score;
}

describe('echo scoring', () => {
  it('no pattern of slips ever beats the perfect run', () => {
    for (const d of LEVELS) {
      const max = maxScore(d);
      expect(echo.stars(d)[1]).toBe(max);
      for (const at of [() => 0, (n: number) => n >> 1, (n: number) => n - 1])
        for (const twice of [false, true]) {
          let best = 0;
          for (let mask = 1; mask < 1 << roundsFor(d); mask++) best = Math.max(best, slipping(d, mask, at, twice));
          // A tap the shield takes costs nothing; a heart lost always does.
          expect(best, `level ${d}`).toBeLessThanOrEqual(twice ? max - 1 : max);
        }
    }
  });
});

describe('echo combos', () => {
  /** Tap the next step right until the combo reaches `n` (stepping playbacks as needed); returns what unlocked. */
  function tapUntil(s: State, n: number) {
    const fired: string[] = [];
    for (let i = 0; i < 20000 && s.combo < n && s.phase !== 'done'; i++) {
      if (s.phase !== 'input') step(s, DT);
      else {
        press(s, wanted(s));
        if (s.unlocked) fired.push(s.unlocked);
      }
    }
    return fired;
  }

  it('fires each milestone once, in order, on a long clean run', () => {
    const s = createLevel(5, new Rng(1), 'classic', null);
    expect(tapUntil(s, 99)).toEqual(['shield', 'bonus', 'hint', 'slow', 'heart']);
    expect(s.phase).toBe('done');
  });

  it('a shield forgives one wrong tap: no heart lost, same step, combo kept', () => {
    const s = createLevel(3, new Rng(2), 'classic');
    tapUntil(s, COMBO_TIERS[0]);
    expect(s.shield).toBe(true);
    while (s.phase !== 'input') step(s, DT);
    const pos = s.pos;
    expect(press(s, (wanted(s) + 1) % s.n)).toBe('shield');
    expect(s.lives).toBe(livesFor(3));
    expect(s.pos).toBe(pos);
    expect(s.combo).toBe(COMBO_TIERS[0]);
    expect(s.shield).toBe(false);
    expect(press(s, (wanted(s) + 1) % s.n)).toBe('slip');
    expect(s.lives).toBe(livesFor(3) - 1);
  });

  it('pays its bonus once, shows hints and slows the replay while they last', () => {
    const s = createLevel(4, new Rng(3), 'classic', null);
    tapUntil(s, COMBO_TIERS[1] - 1);
    while (s.phase !== 'input') step(s, DT);
    const before = s.score;
    press(s, wanted(s));
    expect(s.unlocked).toBe('bonus');
    expect(s.score - before).toBeGreaterThanOrEqual(bonusFor(4) + TAP_POINTS);
    tapUntil(s, COMBO_TIERS[2]);
    expect(s.hint).toBeGreaterThan(0);
    const plain = beatOf(s);
    tapUntil(s, COMBO_TIERS[3]);
    expect(s.slow).toBeGreaterThan(0);
    expect(beatOf(s)).toBeGreaterThan(plain);
  });

  it('a wrong tap breaks the combo', () => {
    const s = createLevel(2, new Rng(4), 'classic');
    tapUntil(s, 3);
    while (s.phase !== 'input') step(s, DT);
    press(s, (wanted(s) + 1) % s.n);
    expect(s.combo).toBe(0);
  });
});

describe('echo game', () => {
  it('mounts, names its kind and twist, plays back and reports score, hearts and status', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(echo, d, 2);
      const s = createLevel(d, new Rng(2));
      expect(m.variant?.id).toBe(s.twist ? `${s.kind}+${s.twist}` : s.kind);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).toContain(`1/${roundsFor(d)}`);
      m.run(3);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('names every kind and twist within the gate’s limits, in both languages', () => {
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      for (const { id } of KINDS)
        for (const twist of [null, ...twistsFor(id)]) {
          const v = variantOf(id, twist);
          expect(v.name.length, v.name).toBeLessThanOrEqual(18);
          expect(v.blurb!.length, v.blurb).toBeLessThanOrEqual(60);
        }
    }
    _setLocaleForTests('en');
  });

  it('is won with the number keys, repeating what lit up', () => {
    for (const d of [1, 3, 5] as const)
      for (const seed of [6, 7]) {
        const m = mountGame(echo, d, seed);
        const s = createLevel(d, new Rng(seed)); // the same level, stepped alongside to see the lights
        const mem: number[] = [];
        const key = (k: number) => {
          m.inst.onKey?.(new KeyboardEvent('keydown', { key: String(k + 1) }));
          m.inst.onKey?.(new KeyboardEvent('keyup', { key: String(k + 1) }));
          press(s, k);
        };
        while (!m.outcome) {
          const seen = watch(s, (dt) => {
            step(s, dt);
            m.inst.frame?.(dt);
          });
          for (const k of answer(s, seen, mem)) key(k);
        }
        expect(m.outcome, `${s.kind} ${d}/${seed}`).toBe('win');
        expect(m.score).toBe(maxScore(d));
        m.inst.destroy?.();
        m.root.remove();
      }
  });

  it('is lost by tapping the wrong pads', () => {
    const m = mountGame(echo, 5, 3);
    const s = createLevel(5, new Rng(3));
    while (!m.outcome) {
      watch(s, (dt) => {
        step(s, dt);
        m.inst.frame?.(dt);
      });
      const wrong = (wanted(s) + 1) % s.n;
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: String(wrong + 1) }));
      press(s, wrong);
    }
    expect(m.outcome).toBe('lose');
    expect(m.lives).toEqual([0, livesFor(5)]);
  });
});

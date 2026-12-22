import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { beat } from '../src/games/beat';
import { hasChord, hasHold, parsePhrase, PHRASES } from '../src/games/beat/pack';
import {
  accuracy,
  bpmFor,
  chordMax,
  COMBO_TIERS,
  createLevel,
  goodFor,
  jackGap,
  KINDS,
  lanesFor,
  minGap,
  passFor,
  posOf,
  press,
  release,
  scaleFor,
  scoreOf,
  step,
  travel,
  type KindId,
  type Note,
  type State,
} from '../src/games/beat/rules';
import { mountGame } from './support/mount';

const DT = 1 / 120;

interface Pilot {
  /** Seconds late on a press (on every one, or on a share of them). */
  late?: number;
  lateShare?: number;
  /** Skip a note now and then (0–1). */
  skip?: number;
  /** Let go of holds this early (seconds). */
  early?: number;
}

/** Play the chart from the rules: press each note on time (or late), hold long notes, skip some. */
function autopilot(d: Difficulty, seed: number, kind?: KindId, o: Pilot = {}) {
  const s = createLevel(d, new Rng(seed), kind);
  const r = new Rng(seed * 31 + 7);
  const skipped = new Set(s.notes.filter(() => r.chance(o.skip ?? 0)));
  const late = new Map(s.notes.map((n) => [n, r.chance(o.lateShare ?? 1) ? (o.late ?? 0) : 0]));
  while (!s.over && s.t < s.end + 5) {
    for (const n of s.notes) {
      if (n.st === 0 && !skipped.has(n) && s.t >= n.t + late.get(n)!) press(s, posOf(s, n.lane));
      if (n.st === 1 && s.t >= n.end - (o.early ?? 0) - DT) release(s, posOf(s, n.lane));
    }
    step(s, DT);
  }
  return s;
}

const stars = (s: State) => starsFor(beat, s.d, s.over === 'win', scoreOf(s));

describe('beat pack', () => {
  it('has a dozen hand-written phrases with valid steps, a few at every level', () => {
    expect(PHRASES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PHRASES.map((p) => p.id)).size).toBe(PHRASES.length);
    for (const p of PHRASES) {
      const { grid, width, notes } = parsePhrase(p);
      expect([8, 16], p.id).toContain(grid);
      for (const tok of p.steps.split(' ')) expect(tok, p.id).toMatch(/^(\.|[0-4]{1,3}(_\d+)?)$/);
      expect(width, p.id).toBeLessThanOrEqual(lanesFor(p.min));
      for (const n of notes) expect(n.step + n.hold, p.id).toBeLessThanOrEqual(grid);
    }
    for (const d of LEVELS) expect(PHRASES.filter((p) => d >= p.min && d <= p.max).length).toBeGreaterThanOrEqual(6);
    expect(PHRASES.filter(hasHold).length).toBeGreaterThanOrEqual(3);
    expect(PHRASES.filter(hasChord).length).toBeGreaterThanOrEqual(3);
  });
});

describe('beat rules', () => {
  it('deals the same chart from the same seed', () => {
    const a = createLevel(4, new Rng(9));
    const b = createLevel(4, new Rng(9));
    expect(a.kind).toBe(b.kind);
    expect(a.notes).toEqual(b.notes);
    expect(a.swaps).toEqual(b.swaps);
  });

  it('gets harder: more lanes, faster tempo, tighter windows, a higher bar to pass', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(lanesFor(d)).toBeGreaterThanOrEqual(lanesFor(lo));
      expect(bpmFor(d)).toBeGreaterThan(bpmFor(lo));
      expect(goodFor(d)).toBeLessThan(goodFor(lo));
      expect(passFor(d)).toBeGreaterThan(passFor(lo));
    }
    const density = (d: Difficulty) => {
      const s = createLevel(d, new Rng(3), 'groove');
      return s.notes.length / s.end;
    };
    expect(density(5)).toBeGreaterThan(density(1) * 1.5);
  });

  it('keeps every chart playable: chord size, jacks, gaps, holds', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [1, 2, 3, 4]) {
          const s = createLevel(d, new Rng(seed), id);
          const where = `${id} level ${d} seed ${seed}`;
          expect(s.notes.length, where).toBeGreaterThan(s.bars * 2);
          const times = [...new Set(s.notes.map((n) => n.t))];
          for (const t of times) expect(s.notes.filter((n) => n.t === t).length, where).toBeLessThanOrEqual(chordMax(d, id));
          for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1], where).toBeGreaterThanOrEqual(minGap(d) - 1e-6);
          for (let lane = 0; lane < s.lanes; lane++) {
            const inLane = s.notes.filter((n) => n.lane === lane);
            for (let i = 1; i < inLane.length; i++)
              expect(inLane[i].t - (inLane[i - 1].end || inLane[i - 1].t), where).toBeGreaterThanOrEqual(jackGap(d) - 1e-6);
          }
          // On Easy and Medium nothing starts while a long note is held.
          const busy = s.notes.filter((h) => h.end && s.notes.some((n) => n !== h && n.t >= h.t && n.t < h.end));
          expect(d <= 2 ? busy.length : 0, where).toBe(0);
          expect(
            s.notes.every((n) => n.t >= 4 * s.beat - 1e-6 && (n.end || n.t) < s.end),
            where,
          ).toBe(true);
        }
  });

  it('an on-time player clears every kind at every level with a perfect score', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [1, 2]) {
          const s = autopilot(d, seed * 5 + d, id);
          expect(s.over, `${id} level ${d}`).toBe('win');
          expect(s.miss, `${id} level ${d}`).toBe(0);
          expect(scoreOf(s)).toBe(scaleFor(d));
          expect(stars(s)).toBe(3);
        }
  });

  it('a decent but loose player clears Easy and Medium; a sloppy one fails Master', () => {
    for (const d of [1, 2] as const)
      for (const seed of [1, 2, 3]) expect(autopilot(d, seed, undefined, { late: 0.08, skip: 0.1 }).over, `level ${d}`).toBe('win');
    for (const seed of [1, 2, 3]) expect(autopilot(5, seed, undefined, { late: 0.06, skip: 0.15 }).over).toBe('lose');
  });

  it('three stars on Master take an excellent run: a few slips or loose timing fall short', () => {
    for (const seed of [1, 2, 3, 4]) {
      const loose = autopilot(5, seed, undefined, { late: 0.07, lateShare: 0.4 });
      expect(loose.over).toBe('win');
      expect(stars(loose), `seed ${seed} loose`).toBeLessThan(3);
      const slips = autopilot(5, seed, undefined, { skip: 0.04 });
      expect(stars(slips), `seed ${seed} slips`).toBeLessThan(3);
    }
  });

  it('every kind shows its twist', () => {
    const k = (id: KindId, d: Difficulty = 4) => createLevel(d, new Rng(6), id);
    expect(k('holds', 1).notes.some((n) => n.end > 0)).toBe(true);
    expect(k('chords', 2).notes.some((n, _i, all) => all.some((o) => o !== n && o.t === n.t))).toBe(true);
    expect(k('groove', 1).notes.every((n, _i, all) => all.every((o) => o === n || o.t !== n.t))).toBe(true);
    expect(k('tempo').speeds.length).toBeGreaterThan(2);
    expect(k('swap').swaps.length).toBeGreaterThan(1);
    expect(k('hidden').notes.filter((n) => n.hidden).length).toBeGreaterThan(5);
    // Swing: off-beat eighths land two thirds into the beat.
    const sw = k('swing', 2);
    const frac = sw.notes.map((n) => Number(((n.t / sw.beat) % 1).toFixed(3)));
    expect(frac.some((f) => Math.abs(f - 0.667) < 0.01)).toBe(true);
    expect(frac.some((f) => Math.abs(f - 0.5) < 0.01)).toBe(false);
  });

  it('a lane swap trades two lanes’ positions; the keys follow the positions', () => {
    const s = createLevel(4, new Rng(2), 'swap');
    const w = s.swaps[0];
    const before = [...s.order];
    // Nobody plays: keep the run alive until the swap.
    s.life = Infinity;
    while (s.t < w.t) step(s, DT);
    expect(s.order[w.a]).toBe(before[w.b]);
    expect(s.order[w.b]).toBe(before[w.a]);
  });

  it('tempo shifts change how fast the notes travel, not when they play', () => {
    const s = createLevel(4, new Rng(3), 'tempo');
    const [, a, b] = s.speeds;
    const v1 = (travel(s, a.t + 0.5) - travel(s, a.t)) / 0.5;
    const v2 = (travel(s, b.t + 0.5) - travel(s, b.t)) / 0.5;
    expect(v1 / v2).toBeCloseTo(a.m / b.m, 5);
  });

  it('judges timing: perfect, good, then a miss when the note goes by', () => {
    const s = createLevel(3, new Rng(4), 'groove');
    const [n1, n2] = s.notes;
    while (s.t < n1.t) step(s, DT);
    expect(press(s, posOf(s, n1.lane))?.judge).toBe('perfect');
    while (s.t < n2.t + goodFor(3) * 0.8) step(s, DT);
    expect(press(s, posOf(s, n2.lane))?.judge).toBe('good');
    const n3 = s.notes[2];
    const life = s.life;
    while (n3.st === 0) step(s, DT);
    expect(n3.judge).toBe('miss');
    expect(s.combo).toBe(0);
    expect(s.life).toBeLessThan(life);
  });

  it('judges a press by when it came, not by the last frame', () => {
    // At 20 frames a second a press can come up to 50 ms after the clock last moved.
    for (const late of [0, 0.049]) {
      const s = createLevel(5, new Rng(4), 'groove');
      const n = s.notes[0];
      while (s.t < n.t - 0.06) step(s, DT);
      const hit = press(s, posOf(s, n.lane), late)!;
      expect(hit.off).toBeCloseTo(s.t + late - n.t, 6);
      expect(hit.judge).toBe(late ? 'perfect' : 'good');
    }
  });

  it('letting go of a long note early misses its tail', () => {
    const s = createLevel(1, new Rng(5), 'holds');
    const h = s.notes.find((n) => n.end)!;
    while (s.t < h.t) step(s, DT);
    expect(press(s, posOf(s, h.lane))?.judge).toBe('perfect');
    step(s, (h.end - h.t) / 3);
    expect(release(s, posOf(s, h.lane))?.judge).toBe('miss');
  });

  it('a tap on an empty lane breaks the combo and costs life at every level', () => {
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(6), 'groove');
      const [n1, n2] = s.notes;
      while (s.t < n1.t) step(s, DT);
      press(s, posOf(s, n1.lane));
      expect(s.combo).toBe(1);
      while (s.t < (n1.t + n2.t) / 2) step(s, DT);
      const life = s.life;
      expect(press(s, posOf(s, (n2.lane + 1) % s.lanes))).toBeNull();
      expect(s.combo).toBe(0);
      expect(s.life).toBeLessThan(life);
    }
  });

  it('mashing every lane loses, at every level and pace', () => {
    for (const d of LEVELS)
      for (const every of [0.06, 0.12, 0.2, 0.28])
        for (const seed of [1, 2, 3]) {
          const s = createLevel(d, new Rng(seed));
          let next = 0;
          while (!s.over && s.t < s.end + 5) {
            if (s.t >= next) {
              next = s.t + every;
              for (let p = 0; p < s.lanes; p++) press(s, p);
            }
            step(s, DT);
          }
          expect(s.over, `level ${d} every ${every} s, seed ${seed}`).toBe('lose');
        }
  });

  it('combo milestones unlock points ×2, a shield that takes a miss, a fever and a heal', () => {
    const s = createLevel(5, new Rng(7), 'groove');
    const powers: string[] = [];
    // Once the shield is up, let the next tap go by: the shield takes the miss.
    let skip = null as Note | null;
    const before = { combo: -1, life: -1 };
    const after = { combo: -1, life: -1, shield: true };
    while (!s.over && s.t < s.end + 2) {
      for (const n of s.notes)
        if (n.st === 0 && s.t >= n.t) {
          if (s.shield && !skip && !n.end) {
            skip = n;
            Object.assign(before, { combo: s.combo, life: s.life });
          }
          if (n === skip) continue;
          press(s, posOf(s, n.lane));
          if (s.unlocked) {
            powers.push(s.unlocked);
            s.unlocked = '';
          }
        }
      step(s, DT);
      if (skip?.judge === 'miss' && after.combo < 0) Object.assign(after, { combo: s.combo, life: s.life, shield: s.shield });
    }
    expect(skip?.judge).toBe('miss');
    expect(after.combo).toBeGreaterThanOrEqual(before.combo);
    expect(after.life).toBeGreaterThanOrEqual(before.life);
    expect(after.shield).toBe(false);
    expect(powers).toEqual(['double', 'shield', 'fever', 'heal']);
    expect(COMBO_TIERS.length).toBe(4);
    expect(accuracy(s)).toBeGreaterThan(0.9);
  });
});

describe('beat game', () => {
  it('mounts, names the kind, counts in and plays a few seconds', () => {
    for (const d of LEVELS) {
      const m = mountGame(beat, d, 4);
      expect(m.variant?.id).toBe(createLevel(d, new Rng(4)).kind);
      expect(m.status).not.toBe('');
      m.run(3);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('ends in a loss when nobody plays', () => {
    const m = mountGame(beat, 3, 2);
    m.run(120);
    expect(m.outcome).toBe('lose');
    m.inst.destroy?.();
    m.root.remove();
  });

  it('plays a level through the keyboard', () => {
    const m = mountGame(beat, 1, 8);
    const s = createLevel(1, new Rng(8));
    const keys = ['d', 'f', 'j', 'k', 'l'];
    // Replay the same chart on the mounted game: press each note's key on its frame.
    let t = 0;
    const held = new Set<string>();
    for (let i = 0; i < 60 * 60 && !m.outcome; i++) {
      for (const n of s.notes) {
        if (n.t > t && n.t <= t + 1 / 60) {
          const key = keys[posOf(s, n.lane)];
          m.inst.onKey?.(new KeyboardEvent('keydown', { key }));
          if (n.end) held.add(`${key}@${n.end}`);
          else m.inst.onKey?.(new KeyboardEvent('keyup', { key }));
        }
      }
      for (const h of held) {
        const [key, end] = h.split('@');
        if (Number(end) <= t + 1 / 60) {
          m.inst.onKey?.(new KeyboardEvent('keyup', { key }));
          held.delete(h);
        }
      }
      m.inst.frame?.(1 / 60);
      t += 1 / 60;
    }
    expect(m.outcome).toBe('win');
    expect(m.score).toBeGreaterThan(beat.stars(1)[0]);
    m.inst.destroy?.();
    m.root.remove();
  });
});

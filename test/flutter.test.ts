import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { flutter } from '../src/games/flutter';
import {
  caveAt,
  COMBO_TIERS,
  createLevel,
  flap,
  GATE_POINTS,
  grant,
  LIFE_BONUS,
  nextColumn,
  step,
  type State,
} from '../src/games/flutter/rules';
import {
  BIRD_R,
  COL_W,
  FLYER_R,
  FX,
  gapFor,
  gatesFor,
  GROUND,
  KINDS,
  livesFor,
  openings,
  pickupsFor,
  speedFor,
  swingFor,
  TRAIL,
  TWISTS,
  type KindId,
  type TwistId,
} from '../src/games/flutter/course';
import { CHUNKS, chunksAt, parseChunk } from '../src/games/flutter/pack';
import { _setLocaleForTests } from '../src/core/i18n';
import { variantOf } from '../src/games/flutter/names';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/**
 * The plain policy: flap whenever the flyer sinks below a line (a flap peaks ~40 above it), set in the
 * next gap: near its star or the next coin with `greedy`, and around a bird in the way.
 */
function band(s: State, greedy: boolean) {
  const c = nextColumn(s);
  if (!c) return;
  // A sliding gate: aim where it will be once the flyer gets there.
  const gy = c.amp ? c.gy0 + c.amp * Math.sin((s.flight + Math.max(0, c.x - s.dist - FX) / s.speed) * 1.5 + c.phase) : c.gy;
  const next = greedy ? s.pickups.find((p) => !p.taken && p.x - s.dist > FX - 4 && p.x <= c.x + COL_W) : undefined;
  // A forked gate: the opening nearer the flyer (or its star); a breathing one: count on it at its narrowest.
  const holes = openings(c).map(([m]) => m - c.gy + gy);
  const after = s.cols[s.cols.indexOf(c) + 1];
  const want = next && !next.coin && next.col >= 0 ? next.y - c.gy + gy : after ? (s.y + after.gy0) / 2 : s.y;
  const hy = holes.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  const h = c.pulse ? c.gap * 0.75 : c.gap;
  const top = hy - h / 2;
  const bottom = hy + h / 2;
  let line = Math.max(top + 54, Math.min(bottom - 14, hy + 20));
  if (next) line = Math.max(top + 54, Math.min(bottom - 14, next.coin ? next.y + 22 : next.y - c.gy + gy + 20));
  const bird = s.birds.find((b) => !b.gone && b.x - s.dist - FX > -BIRD_R - FLYER_R && b.x - s.dist - FX < 90);
  if (bird && bird.y0 > hy) line = Math.min(line, bird.y0 - bird.amp - BIRD_R - FLYER_R - 4);
  else if (bird) line = Math.max(line, bird.y0 + bird.amp + BIRD_R + FLYER_R + 44);
  // Inside (or just before) the gate, stay within its opening whatever the bird says.
  if (c.x - s.dist - FX < 24) line = Math.max(top + 44, Math.min(bottom - 14, line));
  const w = caveAt(s, s.dist + FX + 30);
  if (w) line = Math.max(w[0] + 50, Math.min(w[1] - 14, line));
  // In a draft a flap carries further (or less far) than the ~40 the line allows for.
  const at = s.dist + FX;
  const g = 900 + s.drafts.reduce((f, d) => f + (at >= d.x0 + FLYER_R && at <= d.x1 ? d.force : 0), 0);
  line += 270 ** 2 / (2 * g) - 40;
  if (c.x - s.dist - FX < 24) line = Math.min(line, bottom - 14);
  if (s.y + s.vy * DT > line) flap(s);
}

/** Fly the band policy, aimed at the pickups (greedy) or at the middle of each gap. */
function autopilot(d: Difficulty, seed: number, greedy = true, kind: KindId = 'meadow', twist?: TwistId | null) {
  const s = createLevel(d, new Rng(seed), kind, twist);
  flap(s);
  for (let t = 0; t < 200; t += DT) {
    band(s, greedy);
    const ev = step(s, DT);
    if (ev.won) return { s, win: true };
    if (ev.over) return { s, win: false };
  }
  throw new Error('never ended');
}

describe('flutter rules', () => {
  it('deals the same kind and columns from the same seed', () => {
    const a = createLevel(3, new Rng(9));
    const b = createLevel(3, new Rng(9));
    expect(a.kind).toBe(b.kind);
    expect(a.cols).toEqual(b.cols);
    expect(a.pickups).toEqual(b.pickups);
    expect(a.birds).toEqual(b.birds);
    expect(createLevel(3, new Rng(9)).cols).not.toEqual(createLevel(3, new Rng(10)).cols);
  });

  it('deals different kinds across seeds, each allowed at its level', () => {
    for (const d of LEVELS) {
      const seen = new Set<string>();
      for (let seed = 0; seed < 80; seed++) seen.add(createLevel(d, new Rng(seed)).kind);
      expect([...seen].sort()).toEqual(
        kindsAt(d, KINDS)
          .map((k) => k.id)
          .sort(),
      );
    }
  });

  it('gets harder: more gates, tighter gaps, faster, wilder swings, fewer lives', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(gatesFor(d)).toBeGreaterThan(gatesFor(lo));
      expect(gapFor(d)).toBeLessThan(gapFor(lo));
      expect(speedFor(d)).toBeGreaterThan(speedFor(lo));
      expect(swingFor(d)).toBeGreaterThan(swingFor(lo));
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor(lo));
    }
    // Expert keeps a spare heart: one slip in thirty gates isn't the end.
    expect(livesFor(4)).toBe(2);
    expect(livesFor(5)).toBe(1);
  });

  it('a flap climbs the same at any frame rate', () => {
    const climb = (fps: number) => {
      const s = createLevel(1, new Rng(2), 'meadow');
      flap(s);
      const y0 = s.y;
      let top = y0;
      for (let t = 0; t < 0.5; t += 1 / fps) {
        step(s, 1 / fps);
        top = Math.min(top, s.y);
      }
      return y0 - top;
    };
    const at60 = climb(60);
    expect(at60).toBeGreaterThan(30);
    for (const fps of [20, 30, 144]) expect(Math.abs(climb(fps) - at60), `${fps} fps`).toBeLessThan(0.8);
  });

  it('hovers until the first flap', () => {
    const s = createLevel(1, new Rng(1));
    for (let i = 0; i < 300; i++) step(s, DT);
    expect(s.dist).toBe(0);
    expect(s.lives).toBe(livesFor(1));
  });

  it('is cleared by a flapping autopilot at every level', () => {
    for (const d of LEVELS) {
      const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed));
      const wins = runs.filter((r) => r.win);
      // Master (one heart, 36 gates, a twist) is a real challenge: even this autopilot loses some runs.
      expect(wins.length, `level ${d}`).toBeGreaterThanOrEqual(d === 5 ? 4 : 5);
      const [two, three] = flutter.stars(d);
      for (const r of wins) {
        expect(r.s.score).toBeGreaterThanOrEqual(gatesFor(d) * GATE_POINTS + LIFE_BONUS);
        expect(r.s.score, `level ${d} two stars`).toBeGreaterThanOrEqual(two);
      }
      // A clean, greedy run reaches three stars on most seeds.
      expect(wins.filter((r) => r.s.score >= three).length, `level ${d} three stars`).toBeGreaterThanOrEqual(d === 5 ? 2 : 3);
      // Ignoring the stars rarely earns three (the combo magnet can still reel some in).
      const lazy = [1, 2, 3, 4, 5, 6].filter((seed) => autopilot(d, seed, false).s.score >= three);
      expect(lazy.length, `level ${d} lazy three stars`).toBeLessThanOrEqual(2);
    }
  });

  it('deals every kind allowed at a level with the same pickup value, and each can be cleared', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const s0 = createLevel(d, new Rng(7), id);
        expect(s0.cols.length).toBe(gatesFor(d));
        const value = s0.pickups.reduce((v, p) => v + (p.coin ? 1 / TRAIL : 1), 0);
        expect(value, `${id} ${d}`).toBeCloseTo(pickupsFor(d));
        const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed, true, id));
        const wins = runs.filter((r) => r.win);
        expect(wins.length, `${id} level ${d}`).toBeGreaterThanOrEqual(d === 5 ? 3 : 4);
        const [two, three] = flutter.stars(d);
        for (const r of wins) expect(r.s.score, `${id} level ${d} two stars`).toBeGreaterThanOrEqual(two);
        // Ignoring the pickups stays below three stars on average in every kind.
        const lazy = [1, 2, 3].reduce((t, seed) => t + autopilot(d, seed, false, id).s.score, 0) / 3;
        expect(lazy, `${id} level ${d}`).toBeLessThan(three);
      }
  });

  it('kinds bring their own pieces: moving gates, cave walls, drafts, coins, birds', () => {
    const slide = createLevel(3, new Rng(2), 'sliding');
    expect(slide.cols.slice(1).every((c) => c.amp > 0)).toBe(true);
    flap(slide);
    const gy = slide.cols[3].gy;
    for (let i = 0; i < 30; i++) step(slide, DT);
    expect(slide.cols[3].gy).not.toBe(gy);

    const cave = createLevel(3, new Rng(2), 'cave');
    expect(cave.cols[0].gap).toBeGreaterThan(cave.cols[cave.cols.length - 1].gap);
    const between = cave.cols[1].x + COL_W + 20;
    const w = caveAt(cave, between)!;
    expect(w[0]).toBeLessThan(w[1]);
    expect(caveAt(createLevel(3, new Rng(2), 'meadow'), between)).toBeNull();

    expect(createLevel(3, new Rng(2), 'windy').drafts.length).toBeGreaterThan(0);
    expect(createLevel(3, new Rng(2), 'trails').pickups.every((p) => p.coin)).toBe(true);
    expect(createLevel(3, new Rng(2), 'flock').birds.length).toBeGreaterThan(0);
  });

  it('deals the same twist and hand-made sequences from the same seed; twists only at Expert and Master', () => {
    for (const d of LEVELS)
      for (let seed = 0; seed < 30; seed++) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect([a.kind, a.twist, a.chunks]).toEqual([b.kind, b.twist, b.chunks]);
        expect(a.cols).toEqual(b.cols);
        expect(a.rushes).toEqual(b.rushes);
        expect(a.twist === null).toBe(d < 4);
        expect(a.chunks.length).toBeGreaterThan(0);
      }
    const seen = new Set<string>();
    for (let seed = 0; seed < 120; seed++) seen.add(String(createLevel(5, new Rng(seed)).twist));
    expect([...seen].sort()).toEqual([...TWISTS].sort());
  });

  it('every hand-made sequence reads, and is dealt and cleared at the levels it is tagged for', () => {
    expect(CHUNKS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(CHUNKS.map((c) => c.id)).size).toBe(CHUNKS.length);
    for (const d of LEVELS) expect(chunksAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
    for (const c of CHUNKS) {
      const gates = parseChunk(c);
      expect(gates.length, c.id).toBeGreaterThanOrEqual(3);
      for (const g of gates) expect(Math.abs(g.move), c.id).toBeLessThanOrEqual(1);
      // Find seeds that splice this chunk in at its top level, and fly them.
      const seeds = [...Array(400).keys()]
        .filter((seed) => createLevel(c.max, new Rng(seed), 'meadow', null).chunks.includes(c.id))
        .slice(0, 3);
      expect(seeds.length, c.id).toBeGreaterThan(0);
      const wins = seeds.filter((seed) => autopilot(c.max, seed, false, 'meadow', null).win);
      expect(wins.length, `${c.id} at ${c.max}`).toBeGreaterThanOrEqual(Math.min(2, seeds.length));
    }
  }, 60_000);

  it('every twist can be cleared at Master', () => {
    for (const twist of TWISTS) {
      const wins = [1, 2, 3, 4].filter((seed) => autopilot(5, seed, false, twist === 'forks' ? 'meadow' : 'forks', twist).win);
      expect(wins.length, twist).toBeGreaterThanOrEqual(2);
    }
  }, 60_000);

  it('forked gates have two openings; breathing gates open and close; rushes speed up the scroll', () => {
    const f = createLevel(3, new Rng(2), 'forks', null);
    const fork = f.cols.find((c) => c.fork)!;
    expect(openings(fork)).toHaveLength(2);
    const [[a, h], [b]] = openings(fork);
    // The divider between them is solid: wider than the flyer.
    expect(b - a - h).toBeGreaterThan(2 * FLYER_R);

    const p = createLevel(3, new Rng(2), 'pulse', null);
    const gate = p.cols.find((c) => c.pulse)!;
    flap(p);
    const sizes = new Set<number>();
    for (let i = 0; i < 120; i++) {
      p.vy = -100;
      step(p, DT);
      sizes.add(Math.round(gate.h));
    }
    expect(Math.min(...sizes)).toBeLessThan(gate.gap * 0.85);
    expect(Math.max(...sizes)).toBeGreaterThan(gate.gap * 0.95);

    const r = createLevel(3, new Rng(2), 'rush', null);
    expect(r.rushes.length).toBeGreaterThan(0);
    const plain = createLevel(3, new Rng(2), 'rush', null);
    flap(r);
    flap(plain);
    r.dist = plain.dist = r.rushes[0].x0 - FX + 1;
    step(r, DT);
    plain.rushes = [];
    step(plain, DT);
    expect(r.dist).toBeGreaterThan(plain.dist);
  });

  it('a bird costs a heart and scatters', () => {
    const s = createLevel(3, new Rng(5), 'flock');
    flap(s);
    const b = s.birds[0];
    s.dist = b.x - FX;
    s.y = b.y;
    s.vy = 0;
    s.cols = [];
    s.pickups = [];
    const ev = step(s, DT);
    expect(ev.hurt).toBe(true);
    expect(ev.bird).not.toBeNull();
    expect(b.gone).toBe(true);
    expect(s.lives).toBe(livesFor(3) - 1);
  });

  it('a clean streak unlocks a shield, then a magnet, then slow motion', () => {
    const s = createLevel(4, new Rng(3), 'meadow', null);
    flap(s);
    const unlocked: string[] = [];
    for (let t = 0; t < 200 && unlocked.length < 3; t += DT) {
      band(s, true);
      const ev = step(s, DT);
      if (ev.unlocked) unlocked.push(ev.unlocked);
      if (ev.won || ev.over) break;
    }
    expect(unlocked).toEqual(['shield', 'magnet', 'slow']);
    expect(s.combo).toBeGreaterThanOrEqual(COMBO_TIERS[2]);
  });

  it('the shield takes a crash instead of a heart, and keeps the combo', () => {
    const s = createLevel(2, new Rng(4));
    flap(s);
    grant(s, 'shield');
    s.combo = 7;
    s.y = GROUND;
    s.vy = 0;
    const ev = step(s, DT);
    expect(ev.shielded).toBe(true);
    expect(ev.hurt).toBe(false);
    expect(s.shield).toBe(false);
    expect(s.lives).toBe(livesFor(2));
    expect(s.combo).toBe(7);
  });

  it('slow motion slows the scroll; the magnet reels pickups in', () => {
    const a = createLevel(3, new Rng(8), 'meadow');
    const b = createLevel(3, new Rng(8), 'meadow');
    flap(a);
    flap(b);
    grant(b, 'slow');
    step(a, DT);
    step(b, DT);
    expect(b.dist).toBeLessThan(a.dist);

    const s = createLevel(3, new Rng(8), 'trails');
    flap(s);
    grant(s, 'magnet');
    const p = s.pickups[0];
    s.dist = p.x - FX - 40;
    s.y = p.y + 30;
    s.cols = [];
    s.drafts = [];
    let got = false;
    for (let i = 0; i < 30 && !got; i++) {
      s.vy = 0;
      got = step(s, DT).coins > 0;
    }
    expect(got).toBe(true);
  });

  it('loses a life per crash, respawns in the gap, and ends at zero', () => {
    const s = createLevel(2, new Rng(4), 'meadow');
    flap(s);
    let hurt = 0;
    let over = false;
    const respawns: number[] = [];
    const gaps: number[] = [];
    for (let t = 0; t < 60 && !over; t += DT) {
      const ev = step(s, DT); // never flap again: drop to the ground
      if (ev.hurt) hurt++;
      if (ev.hurt && !ev.over) {
        respawns.push(s.y);
        gaps.push(nextColumn(s)!.gy);
      }
      over = ev.over;
    }
    expect(over).toBe(true);
    expect(respawns).toEqual(gaps);
    expect(hurt).toBe(livesFor(2));
  });
});

describe('flutter card', () => {
  const press = (m: ReturnType<typeof mountGame>, type: 'keydown' | 'keyup') => m.inst.onKey?.(new KeyboardEvent(type, { key: ' ' }));

  it('names every kind with every twist short enough for the gate, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (const { id } of KINDS)
        for (const twist of [null, ...TWISTS]) {
          const v = variantOf(createLevel(4, new Rng(1), id, twist));
          expect(v.name.length, v.name).toBeLessThanOrEqual(18);
          expect(v.blurb!.length, v.blurb).toBeLessThanOrEqual(60);
        }
    }
    _setLocaleForTests('en');
  });

  it('names the kind of level on the gate', () => {
    for (let seed = 1; seed < 6; seed++) {
      const m = mountGame(flutter, 3, seed);
      expect(m.variant?.id).toBe(createLevel(3, new Rng(seed)).kind);
      expect(m.variant!.name.length).toBeLessThanOrEqual(18);
      expect((m.variant!.blurb ?? '').length).toBeLessThanOrEqual(60);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  for (const d of [1, 5] as const)
    it(`mounts at level ${d}, flies with Space and reports progress`, () => {
      const m = mountGame(flutter, d, 3);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).not.toBe('');
      m.run(2);
      expect(m.outcome).toBe('');
      const before = m.status;
      // A flap every 0.6 s holds the height (the first column is still a little way off).
      for (let i = 0; i < 2; i++) {
        expect(press(m, 'keydown')).toBe(true);
        press(m, 'keyup');
        m.run(0.6);
      }
      expect(m.outcome).toBe('');
      expect(m.status).not.toBe(before);
      // Stop flapping: the flyer drops and the lives run out.
      m.run(30);
      expect(m.outcome).toBe('lose');
      m.inst.destroy?.();
      m.root.remove();
    });
});

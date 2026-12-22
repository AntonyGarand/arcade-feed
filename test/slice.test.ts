import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { type Difficulty, LEVELS } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { slice } from '../src/games/slice';
import { variantOf } from '../src/games/slice/names';
import { PACK } from '../src/games/slice/pack';
import {
  blunt,
  createLevel,
  crosses,
  drag,
  fruitsFor,
  GIANT_HP,
  grant,
  H,
  harmful,
  KINDS,
  type KindId,
  LIFE_BONUS,
  livesFor,
  patternsAt,
  type Piece,
  press,
  release,
  required,
  SLOW_S,
  type State,
  STREAK_TIERS,
  STROKE_MAX,
  step,
  toughFor,
  TWISTS,
  type TwistId,
  twistsFor,
  W,
} from '../src/games/slice/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Step until `pred` holds (lives topped up so misses don't end the run). */
function until(s: State, pred: () => boolean) {
  for (let i = 0; i < 6000 && !pred(); i++) {
    s.lives = s.maxLives;
    step(s, DT);
  }
  expect(pred()).toBe(true);
}

/** A quick swipe through `p` at an angle that keeps clear of every bomb and poison fruit, or false if there is none. */
function swipeThrough(s: State, p: Piece): boolean {
  const len = p.r + 6;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 12;
    const ax = p.x - Math.cos(a) * len;
    const ay = p.y - Math.sin(a) * len;
    const bx = p.x + Math.cos(a) * len;
    const by = p.y + Math.sin(a) * len;
    if (s.live.some((b) => harmful(b.kind) && b.hp > 0 && crosses(ax, ay, bx, by, b.x, b.y, b.r + 8))) continue;
    press(s, ax, ay);
    drag(s, bx, by);
    release(s);
    return true;
  }
  return false;
}

interface Opts {
  kind?: KindId;
  twist?: TwistId | null;
  pattern?: string;
}

/** Slice every fruit near the top of its arc (or before it drops out), never a bomb. */
function autopilot(d: Difficulty, seed: number, o: Opts = {}) {
  const s = createLevel(d, new Rng(seed), o.kind, { twist: o.twist, pattern: o.pattern });
  let end: 'won' | 'over' | '' = '';
  let booms = 0;
  const unlocked: string[] = [];
  for (let t = 0; t < 300 && !end; t += DT) {
    // Most urgent first: fruit that must be sliced, then the lowest ones.
    const targets = s.live
      .filter((p) => !harmful(p.kind) && p.hp > 0 && p.y < H - p.r && (p.vy > -80 || p.y > H - 3 * p.r))
      .filter((p) => p.hitAt < 0 || s.time - p.hitAt > 0.2)
      .sort((a, b) => Number(required(b.kind)) - Number(required(a.kind)) || b.y - a.y);
    for (const p of targets) if (swipeThrough(s, p)) break;
    const ev = step(s, DT);
    booms += ev.booms.length;
    if (ev.unlocked) unlocked.push(ev.unlocked);
    if (ev.won) end = 'won';
    else if (ev.over) end = 'over';
  }
  return { s, end, booms, unlocked };
}

/** Like the autopilot, but waits for fruit to bunch up near their apex and strings them in one stroke. */
function comboPilot(d: Difficulty, seed: number, o: Opts = {}) {
  const s = createLevel(d, new Rng(seed), o.kind, { twist: o.twist, pattern: o.pattern });
  let end: 'won' | 'over' | '' = '';
  for (let t = 0; t < 300 && !end; t += DT) {
    const ready = s.live.filter((p) => !harmful(p.kind) && p.hp > 0 && p.y < H - p.r && (p.hitAt < 0 || s.time - p.hitAt > 0.2));
    const near = ready.filter((p) => p.vy > -60);
    const late = ready.some((p) => p.vy > 150 || p.y > H - 3 * p.r);
    const coming = s.schedule.slice(s.next).some((z) => z.t - s.time < 0.4 && !harmful(z.kind));
    if (near.length && (near.length === ready.length || late) && !coming) {
      const pts = near.sort((a, b) => a.x - b.x);
      const safe = pts.every((p, i) => {
        if (!i) return true;
        const q = pts[i - 1];
        return !s.live.some((b) => harmful(b.kind) && crosses(q.x, q.y, p.x, p.y, b.x, b.y, b.r + 8));
      });
      if (pts.length > 1 && safe) {
        press(s, pts[0].x - 1, pts[0].y);
        for (const p of pts) drag(s, p.x, p.y);
        release(s);
      } else for (const p of pts) swipeThrough(s, p);
    } else if (late) for (const p of ready.filter((q) => q.vy > 150 || q.y > H - 3 * q.r)) swipeThrough(s, p);
    const ev = step(s, DT);
    if (ev.won) end = 'won';
    else if (ev.over) end = 'over';
  }
  return { s, end };
}

/** A clear: every fruit sliced, no bomb touched, every point and heart counted. Returns `label` when it isn't one. */
function clean(r: ReturnType<typeof autopilot>, d: Difficulty, label: string): string {
  const ok = r.end === 'won' && r.booms === 0 && r.s.sliced === fruitsFor(d) && r.s.score >= fruitsFor(d) * 10 + r.s.lives * LIFE_BONUS;
  return ok ? '' : label;
}
/** Labels of the runs that weren't clean clears. */
const unclean = (labels: string[]) => labels.filter(Boolean);

describe('slice rules', () => {
  it('deals the same throws from the same seed', () => {
    const a = createLevel(3, new Rng(42));
    const b = createLevel(3, new Rng(42));
    expect([a.kind, a.twist, a.pattern?.id, a.wind]).toEqual([b.kind, b.twist, b.pattern?.id, b.wind]);
    expect(a.schedule).toEqual(b.schedule);
    expect(createLevel(3, new Rng(43)).schedule).not.toEqual(a.schedule);
    const t = createLevel(3, new Rng(42), 'toss');
    expect(t.schedule.filter((z) => required(z.kind)).length).toBe(fruitsFor(3));
    expect(t.schedule.filter((z) => z.kind === 'tough').length).toBe(toughFor(3));
  });

  it('gets harder: more and smaller fruit, faster arcs, more bombs, fewer hearts at Master', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = createLevel((d - 1) as Difficulty, new Rng(1), 'toss', { twist: null });
      const hi = createLevel(d, new Rng(1), 'toss', { twist: null });
      expect(hi.total).toBeGreaterThan(lo.total);
      expect(hi.r).toBeLessThan(lo.r);
      expect(hi.g).toBeGreaterThan(lo.g);
      // Bombs, averaged over a few seeds.
      const bombs = (dd: Difficulty) =>
        [...Array(24).keys()].reduce(
          (n, seed) => n + createLevel(dd, new Rng(seed), 'toss', { twist: null }).schedule.filter((z) => z.kind === 'bomb').length,
          0,
        );
      expect(bombs(d)).toBeGreaterThan(bombs((d - 1) as Difficulty));
    }
    expect(livesFor(5)).toBe(2);
    for (let seed = 0; seed < 10; seed++) expect(createLevel(1, new Rng(seed)).schedule.some((z) => z.kind === 'bomb')).toBe(false);
  });

  it('keeps every throw inside the field, in every kind and pattern', () => {
    const check = (s: State, label: string) => {
      for (const z of s.schedule) {
        // Where it leaves past the bottom edge.
        const fall = H + s.r - z.y0;
        const t = (-z.vy + Math.sqrt(z.vy * z.vy + 2 * s.g * fall)) / s.g;
        const land = z.x + z.vx * t;
        expect(land, label).toBeGreaterThan(0);
        expect(land, label).toBeLessThan(W);
      }
    };
    for (const d of LEVELS) {
      for (const { id } of kindsAt(d, KINDS)) check(createLevel(d, new Rng(9), id), `${id} ${d}`);
      for (const p of patternsAt(d)) check(createLevel(d, new Rng(9), 'pack', { pattern: p.id }), `${p.id} ${d}`);
    }
  });

  it('slices a fruit with a fast swipe, but not with a slow drag', () => {
    const s = createLevel(1, new Rng(3), 'toss');
    until(s, () => s.live.length > 0);
    const p = s.live[0];
    // Slow: a few units per frame.
    press(s, p.x - 2, p.y);
    drag(s, p.x + 1, p.y);
    expect(step(s, DT).cuts.length).toBe(0);
    release(s);
    for (let i = 0; i < 12; i++) step(s, DT);
    press(s, p.x - 40, p.y);
    drag(s, p.x + 40, p.y);
    const ev = step(s, DT);
    expect(ev.cuts.length).toBe(1);
    expect(s.sliced).toBe(1);
    expect(s.score).toBeGreaterThan(0);
  });

  it('a stroke that never lifts goes blunt, so scribbling back and forth clears nothing', () => {
    let won = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = createLevel(1, new Rng(seed * 7919));
      let x = 5;
      let dir = 1;
      let row = 0;
      press(s, x, H * 0.45);
      let ev = step(s, DT);
      for (let t = 0; t < 120 && !ev.won && !ev.over; t += DT) {
        x += dir * 1500 * DT;
        if (x < 5 || x > W - 5) {
          x = Math.max(5, Math.min(W - 5, x));
          dir = -dir;
          row++;
        }
        drag(s, x, H * (0.45 + ((row % 3) - 1) * 0.12));
        ev = step(s, DT);
      }
      if (ev.won) won++;
    }
    expect(won).toBe(0);
    // Lifting sharpens it again.
    const s = createLevel(1, new Rng(3), 'toss');
    press(s, 0, 0);
    for (let d = 0; d < STROKE_MAX + W; d += W) drag(s, (d / W) % 2 ? 0 : W, 0);
    expect(blunt(s)).toBe(true);
    release(s);
    press(s, 0, 0);
    expect(blunt(s)).toBe(false);
  });

  it('pays a combo for several fruit in one stroke', () => {
    const s = createLevel(5, new Rng(4), 'toss', { twist: null });
    until(s, () => s.live.filter((p) => p.kind === 'fruit').length >= 2);
    const [a, b] = s.live.filter((p) => p.kind === 'fruit');
    press(s, a.x, a.y);
    drag(s, b.x, b.y);
    const ev = step(s, DT);
    expect(ev.cuts.map((c) => c.chain)).toEqual([1, 2]);
    expect(ev.cuts[1].points).toBeGreaterThan(ev.cuts[0].points);
  });

  it('needs two cuts for a tough fruit, three with the rind twist', () => {
    for (const twist of [null, 'rind'] as const) {
      const s = createLevel(4, new Rng(5), 'toss', { twist });
      until(s, () => s.live.some((p) => p.kind === 'tough'));
      const p = s.live.find((q) => q.kind === 'tough')!;
      let cuts = 0;
      for (let k = 0; k < 4 && p.hp > 0; k++) {
        press(s, p.x - p.r, p.y);
        drag(s, p.x + p.r, p.y);
        step(s, DT);
        release(s);
        cuts++;
        for (let i = 0; i < 10; i++) step(s, DT);
      }
      expect(cuts).toBe(twist ? 3 : 2);
    }
  });

  it('costs a heart for a bomb below Expert, and ends the run from Expert up', () => {
    for (const d of [3, 4, 5] as const) {
      const s = createLevel(d, new Rng(2), 'bombs', { twist: null });
      until(s, () => s.live.some((p) => p.kind === 'bomb'));
      const b = s.live.find((p) => p.kind === 'bomb')!;
      press(s, b.x - 40, b.y);
      drag(s, b.x + 40, b.y);
      const ev = step(s, DT);
      expect(ev.booms).toEqual([b]);
      expect(s.lives).toBe(d >= 4 ? 0 : livesFor(d) - 1);
      expect(ev.over).toBe(d >= 4);
    }
  });

  it('poison fruit cost a heart but never end the run', () => {
    const poisoned = [1, 2, 3, 4, 5, 6].filter((seed) => createLevel(5, new Rng(seed), 'poison').schedule.some((z) => z.kind === 'poison'));
    expect(poisoned.length).toBeGreaterThanOrEqual(5);
    const s = createLevel(5, new Rng(poisoned[0]), 'poison', { twist: null });
    until(s, () => s.live.some((p) => p.kind === 'poison'));
    const p = s.live.find((q) => q.kind === 'poison')!;
    press(s, p.x - 40, p.y);
    drag(s, p.x + 40, p.y);
    const ev = step(s, DT);
    expect(ev.booms).toEqual([p]);
    expect(ev.over).toBe(false);
    expect(s.lives).toBe(livesFor(5) - 1);
  });

  it('a splitter bursts into two seeds that must be sliced too', () => {
    const s = createLevel(3, new Rng(2), 'splitter');
    until(s, () => s.live.some((p) => p.kind === 'splitter'));
    const p = s.live.find((q) => q.kind === 'splitter')!;
    press(s, p.x - 40, p.y);
    drag(s, p.x + 40, p.y);
    expect(step(s, DT).split).toBe(true);
    const seeds = s.live.filter((q) => q.kind === 'seed');
    expect(seeds).toHaveLength(2);
    expect(seeds.every((q) => required(q.kind) && q.vy < 0)).toBe(true);
    let missed = 0;
    for (let i = 0; i < 300 && s.live.some((q) => q.kind === 'seed'); i++)
      missed += step(s, DT).missed.filter((q) => q.kind === 'seed').length;
    expect(missed).toBe(2);
  });

  it('a giant melon takes many cuts', () => {
    const s = createLevel(3, new Rng(2), 'giant');
    until(s, () => s.live.some((p) => p.kind === 'giant'));
    const p = s.live.find((q) => q.kind === 'giant')!;
    expect(p.hp).toBe(GIANT_HP);
    expect(p.r).toBeGreaterThan(s.r * 1.5);
    for (let k = 0; k < GIANT_HP && p.hp > 0; k++) {
      press(s, p.x - p.r - 5, p.y);
      drag(s, p.x + p.r + 5, p.y);
      step(s, DT);
      release(s);
      for (let i = 0; i < 10; i++) step(s, DT);
    }
    expect(p.hp).toBe(0);
  });

  it('the wind pushes fruit sideways but the walls keep it in', () => {
    const s = createLevel(3, new Rng(2), 'windy');
    expect(s.wind?.amp).toBeGreaterThan(0);
    let lo = W;
    let hi = 0;
    for (let i = 0; i < 1200 && !s.done; i++) {
      s.lives = s.maxLives;
      step(s, DT);
      for (const p of s.live) {
        lo = Math.min(lo, p.x);
        hi = Math.max(hi, p.x);
      }
    }
    expect(lo).toBeGreaterThan(-30);
    expect(hi).toBeLessThan(W + 30);
  });

  it('deals every kind and twist across seeds, gated by level', () => {
    const seen = new Set<string>();
    const twists = new Set<string>();
    for (let seed = 0; seed < 150; seed++) {
      const s = createLevel(5, new Rng(seed));
      seen.add(s.kind);
      twists.add(String(s.twist));
    }
    expect(seen.size).toBe(KINDS.length);
    expect([...twists].sort()).toEqual([...TWISTS].sort());
    for (let seed = 0; seed < 40; seed++) {
      const s = createLevel(1, new Rng(seed));
      expect(['toss', 'pack', 'rain', 'festival']).toContain(s.kind);
      expect(s.twist).toBeNull();
    }
    expect(twistsFor('bombs')).not.toContain('bombs');
  });

  it('can be cleared at every level by slicing each fruit and dodging bombs', () => {
    const runs: string[] = [];
    for (const d of LEVELS) for (const seed of [1, 2, 3, 7, 11, 23]) runs.push(clean(autopilot(d, seed), d, `level ${d} seed ${seed}`));
    expect(unclean(runs)).toEqual([]);
  });

  it('can clear every kind at every level, with a streak that unlocks its rewards', () => {
    const runs: string[] = [];
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [3, 17]) {
          const r = autopilot(d, seed, { kind: id, twist: null });
          runs.push(clean(r, d, `${id} level ${d} seed ${seed}`));
          expect(r.unlocked.slice(0, 2), `${id} level ${d}`).toEqual(['slow', 'frenzy']);
        }
    expect(unclean(runs)).toEqual([]);
  });

  it('can clear every twist at Expert and Master', () => {
    const runs: string[] = [];
    for (const d of [4, 5] as const)
      for (const t of TWISTS)
        for (const seed of [3, 17]) runs.push(clean(autopilot(d, seed, { kind: 'toss', twist: t }), d, `${t} ${d} ${seed}`));
    expect(unclean(runs)).toEqual([]);
  });

  it('has at least twelve hand-made patterns, well formed, each cleared at every level it suits', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(patternsAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
    for (const p of PACK) {
      expect(p.name().length).toBeLessThanOrEqual(18);
      for (const w of p.waves) expect(w, p.id).toMatch(/^[|x:v<>] [.ftbgi]{10}$/);
      for (let d = p.min; d <= p.max; d++) {
        const s = createLevel(d, new Rng(4), 'pack', { pattern: p.id, twist: null });
        expect(s.pattern?.id).toBe(p.id);
        expect(s.schedule.filter((z) => required(z.kind)).length, `${p.id} ${d}`).toBe(fruitsFor(d));
        expect(s.schedule.filter((z) => z.kind === 'tough').length, `${p.id} ${d}`).toBe(toughFor(d));
        expect(s.schedule.some((z) => z.kind === 'bomb') && d === 1).toBe(false);
        const runs = [1, 2].map((seed) =>
          clean(autopilot(d, seed, { kind: 'pack', pattern: p.id, twist: null }), d, `${p.id} ${d} ${seed}`),
        );
        expect(unclean(runs)).toEqual([]);
      }
    }
  });

  it('keeps every kind about as long as a classic toss', () => {
    for (const d of LEVELS) {
      const end = (id: KindId) => createLevel(d, new Rng(5), id, { twist: null }).schedule.at(-1)!.t;
      for (const { id } of kindsAt(d, KINDS)) {
        expect(end(id), `${id} ${d}`).toBeGreaterThan(end('toss') * 0.6);
        expect(end(id), `${id} ${d}`).toBeLessThan(end('toss') * 1.6);
      }
    }
  });

  it('fires streak milestones: slow motion, then a frenzy of bonus fruit', () => {
    const s = createLevel(2, new Rng(1), 'toss');
    s.streak = STREAK_TIERS[0] - 1;
    until(s, () => s.live.some((p) => required(p.kind)));
    const p = s.live.find((q) => required(q.kind))!;
    press(s, p.x - 40, p.y);
    drag(s, p.x + 40, p.y);
    const ev = step(s, DT);
    expect(ev.tier).toBe(1);
    expect(ev.unlocked).toBe('slow');
    expect(s.slow).toBeGreaterThan(SLOW_S - 0.1);
    // Slow motion: the world runs slower than the clock.
    const t0 = s.time;
    step(s, 0.1);
    expect(s.time - t0).toBeLessThan(0.06);
    const before = s.live.length;
    grant(s, 'frenzy', 2);
    expect(s.live.filter((q) => q.kind === 'bonus').length).toBe(5);
    expect(s.live.length).toBe(before + 5);
  });

  it('a shield defuses the next bomb instead of costing a heart', () => {
    const s = createLevel(3, new Rng(2), 'bombs');
    grant(s, 'shield');
    until(s, () => s.live.some((p) => p.kind === 'bomb'));
    const b = s.live.find((p) => p.kind === 'bomb')!;
    press(s, b.x - 40, b.y);
    drag(s, b.x + 40, b.y);
    const ev = step(s, DT);
    expect(ev.defused).toEqual([b]);
    expect(ev.booms).toEqual([]);
    expect(s.lives).toBe(livesFor(3));
    expect(s.shield).toBe(0);
  });

  it('slows time when a frost fruit is sliced, and lets specials go without a penalty', () => {
    const s = createLevel(3, new Rng(4), 'festival');
    expect(s.schedule.filter((z) => z.kind === 'gold').length).toBe(3);
    expect(s.schedule.filter((z) => z.kind === 'frost').length).toBe(2);
    until(s, () => s.live.some((p) => p.kind === 'frost'));
    const f = s.live.find((p) => p.kind === 'frost')!;
    press(s, f.x - 40, f.y);
    drag(s, f.x + 40, f.y);
    step(s, DT);
    expect(s.slow).toBeGreaterThan(SLOW_S - 0.1);
    const g = createLevel(3, new Rng(4), 'festival');
    let missed = 0;
    for (let t = 0; t < 200 && !g.done; t += DT) {
      g.lives = g.maxLives;
      missed += step(g, DT).missed.filter((p) => !required(p.kind)).length;
    }
    expect(missed).toBe(0);
  });

  it('is lost by letting the fruit fall, but never in the first 3 s', () => {
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(8));
      for (let t = 0; t < 3.1; t += DT) step(s, DT);
      expect(s.lives, `level ${d}`).toBe(livesFor(d));
      let over = false;
      for (let t = 0; t < 120 && !over; t += DT) over = step(s, DT).over;
      expect(over).toBe(true);
      expect(s.lives).toBe(0);
    }
  });

  it('keeps the keyboard blade inside the field', () => {
    const s = createLevel(1, new Rng(6));
    s.kx = 1;
    for (let i = 0; i < 120; i++) step(s, DT);
    expect(s.bx).toBe(W);
  });

  it('names the kind, the pattern and the twist, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (const { id } of KINDS)
        for (const twist of [null, ...TWISTS])
          for (const pattern of id === 'pack' ? PACK : [null]) {
            const v = variantOf({ kind: id, pattern, twist });
            expect(v.name.length, `${lang} ${v.id}`).toBeLessThanOrEqual(18);
            expect((v.blurb ?? '').length, `${lang} ${v.id} ${v.blurb}`).toBeLessThanOrEqual(60);
          }
    }
    _setLocaleForTests('en');
  });
});

describe('slice game', () => {
  it('reports lives and status, then plays 3 s without ending', () => {
    for (const d of LEVELS) {
      const m = mountGame(slice, d, 5);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).not.toBe('');
      expect(m.variant?.name).toBeTruthy();
      m.run(3);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('gives two stars for a clean clear, and three only for one with long combos', () => {
    for (const d of LEVELS) {
      const [two, three] = slice.stars(d);
      for (const { id } of kindsAt(d, KINDS)) {
        if (id === 'pack') continue;
        const plain = autopilot(d, 1, { kind: id, twist: null }).s.score;
        expect(plain, `${id} ${d}`).toBeGreaterThanOrEqual(two);
        const best = Math.max(...[1, 2, 3, 4, 5, 6].map((seed) => comboPilot(d, seed, { kind: id, twist: null }).s.score));
        expect(best, `${id} level ${d}`).toBeGreaterThanOrEqual(three);
      }
      // A clean clear of single cuts rarely reaches three stars.
      const plains = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed, { kind: 'toss', twist: null }).s.score);
      expect(plains.filter((x) => x >= three).length, `level ${d}`).toBeLessThanOrEqual(2);
    }
  });
});

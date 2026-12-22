import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { fallingBlocks } from '../src/games/falling-blocks';
import { PACK, packAt } from '../src/games/falling-blocks/pack';
import {
  BOMB,
  BOMB_PIECE,
  COLS,
  createLevel,
  digBonusFor,
  digClockFor,
  dropDistance,
  fits,
  FOG_DEPTH,
  GARBAGE,
  garbageFor,
  goalFor,
  grant,
  gravityFor,
  hardDrop,
  KINDS,
  move,
  PENTAS,
  progress,
  riseFor,
  rotate,
  ROWS,
  rubbleLeft,
  shapeCells,
  shown,
  siegeFor,
  siegeTick,
  step,
  TWISTS,
  twistsFor,
  type KindId,
  type LevelOptions,
  type State,
  type TwistId,
} from '../src/games/falling-blocks/rules';
import { mountGame } from './support/mount';

const isRubble = (v: number) => v === GARBAGE || v === BOMB;

/**
 * Board quality after a placement: fewer holes, lower and flatter is better, cleared lines best. On
 * dig levels the rows of rubble left weigh most, so the autopilot digs instead of stacking on top.
 */
function evaluate(grid: Int8Array, lines: number, dig: boolean): number {
  let holes = 0;
  let agg = 0;
  let bump = 0;
  let prev = -1;
  for (let c = 0; c < COLS; c++) {
    let h = 0;
    let seen = false;
    for (let r = 0; r < ROWS; r++) {
      const f = grid[r * COLS + c] >= 0;
      if (f && !seen) {
        seen = true;
        h = ROWS - r;
      } else if (!f && seen) holes++;
    }
    agg += h;
    if (prev >= 0) bump += Math.abs(h - prev);
    prev = h;
  }
  if (!dig) return lines * 0.76 - agg * 0.51 - holes * 0.36 - bump * 0.18;
  let rubble = 0;
  for (let r = 0; r < ROWS; r++) if (grid.subarray(r * COLS, r * COLS + COLS).some(isRubble)) rubble++;
  return -rubble * 5 - holes - agg * 0.3 - bump * 0.18;
}

/** Drop shape `k` turned `rot` at column `x` into `grid`: the grid after the clear, or null if it can't go there. */
function place(grid: Int8Array, k: number, rot: number, x: number): { g: Int8Array; lines: number } | null {
  const cells = shapeCells(k, rot);
  const ok = (y: number) =>
    cells.every(([cx, cy]) => {
      const X = x + cx;
      const Y = y + cy;
      return X >= 0 && X < COLS && Y < ROWS && (Y < 0 || grid[Y * COLS + X] < 0);
    });
  if (!ok(0)) return null;
  let y = 0;
  while (ok(y + 1)) y++;
  const g = grid.slice();
  const gone = new Set<number>();
  if (k === BOMB_PIECE) for (let r = y; r < Math.min(ROWS, y + 3); r++) gone.add(r);
  else {
    for (const [cx, cy] of cells) {
      if (y + cy < 0) return null;
      g[(y + cy) * COLS + x + cx] = 0;
    }
    for (let r = 0; r < ROWS; r++) if (g.subarray(r * COLS, r * COLS + COLS).every((v) => v >= 0)) gone.add(r);
  }
  if (!gone.size) return { g, lines: 0 };
  const out = new Int8Array(COLS * ROWS).fill(-1);
  let w = ROWS - 1;
  for (let r = ROWS - 1; r >= 0; r--)
    if (!gone.has(r)) {
      out.set(g.subarray(r * COLS, r * COLS + COLS), w * COLS);
      w--;
    }
  return { g: out, lines: gone.size };
}

/** Place the current piece at the best rotation and column (straight drop), returns the hard-drop events. */
function placeBest(s: State) {
  const grid = Int8Array.from(s.grid);
  let best = { rot: 0, x: s.piece.x, v: -Infinity };
  for (let rot = 0; rot < 4; rot++)
    for (let x = -2; x < COLS; x++) {
      if (!fits(s, { ...s.piece, rot, x })) continue;
      const m = place(grid, s.piece.k, rot, x);
      if (!m) continue;
      const v = evaluate(m.g, m.lines, s.dig);
      if (v > best.v) best = { rot, x, v };
    }
  s.piece = { ...s.piece, rot: best.rot, x: best.x };
  return hardDrop(s);
}

/** Play a level by placements only (a second of siege clock per piece; the dig clock is left out). */
function autopilot(d: Difficulty, seed: number, kind?: KindId, opts?: LevelOptions) {
  const s = createLevel(d, new Rng(seed), kind, opts);
  const rewards: string[] = [];
  for (let i = 0; i < 900; i++) {
    if (siegeTick(s, 1).over) return { s, win: false, rewards };
    const ev = placeBest(s);
    if (ev.reward) rewards.push(ev.reward);
    if (ev.won) return { s, win: true, rewards };
    if (ev.over) return { s, win: false, rewards };
  }
  return { s, win: false, rewards };
}

const wins = (n: number, play: (seed: number) => { win: boolean }) =>
  Array.from({ length: n }, (_, i) => play(i + 1)).filter((r) => r.win).length;

describe('falling blocks rules', () => {
  it('deals the same kind, twist, garbage and pieces from the same seed', () => {
    for (const d of LEVELS)
      for (const seed of [21, 22, 23]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect([a.kind, a.twist, a.layout?.id]).toEqual([b.kind, b.twist, b.layout?.id]);
        expect(a.grid).toEqual(b.grid);
        expect(a.piece).toEqual(b.piece);
        expect(a.queue).toEqual(b.queue);
      }
  });

  it('gets harder: more garbage, more lines to clear, faster fall, stars further away', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(garbageFor(d)).toBeGreaterThan(garbageFor(lo));
      expect(goalFor(d)).toBeGreaterThan(goalFor(lo));
      expect(gravityFor(d)).toBeLessThan(gravityFor(lo));
      expect(fallingBlocks.stars(d)[1]).toBeGreaterThan(fallingBlocks.stars(lo)[1]);
    }
    const s = createLevel(4, new Rng(2), 'classic', { twist: null });
    const rows = new Set(s.grid.flatMap((v, i) => (isRubble(v) ? [Math.floor(i / COLS)] : [])));
    expect(rows.size).toBe(garbageFor(4));
    // No garbage row starts out full.
    for (const r of rows) expect(s.grid.slice(r * COLS, r * COLS + COLS).some((v) => v < 0)).toBe(true);
  });

  it('moves, turns against the wall and falls with gravity', () => {
    const s = createLevel(1, new Rng(5), 'classic');
    while (move(s, -1));
    expect(s.piece.x + Math.min(...shapeCells(s.piece.k, s.piece.rot).map(([x]) => x))).toBe(0);
    expect(rotate(s, 1)).toBe(true);
    expect(fits(s, s.piece)).toBe(true);
    const y = s.piece.y;
    step(s, gravityFor(1) + 0.01);
    expect(s.piece.y).toBe(y + 1);
  });

  it('locks a grounded piece after the lock delay', () => {
    const s = createLevel(1, new Rng(6), 'classic');
    s.piece.y += dropDistance(s);
    const k = s.piece;
    let locked = false;
    for (let t = 0; t < 1 && !locked; t += 1 / 60) locked = step(s, 1 / 60).locked;
    expect(locked).toBe(true);
    expect(s.piece).not.toEqual(k);
  });

  it('is cleared by a placement autopilot at every level', () => {
    for (const d of LEVELS) {
      const won = wins(4, (seed) => autopilot(d, seed * 7 + d));
      expect(won, `level ${d}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('deals every kind somewhere, only allowed kinds at a level, and a twist only at Expert and Master', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(5, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    for (const d of LEVELS)
      for (let seed = 0; seed < 30; seed++) {
        const s = createLevel(d, new Rng(seed));
        expect(kindsAt(d, KINDS).map((k) => k.id)).toContain(s.kind);
        expect(d < 4 ? s.twist === null : twistsFor(s.kind).includes(s.twist!), `${d} ${seed}`).toBe(true);
      }
    const twists = new Set<TwistId | null>();
    for (let seed = 0; seed < 60; seed++) twists.add(createLevel(5, new Rng(seed)).twist);
    expect(twists.size).toBe(TWISTS.length);
  });

  it('every kind can be cleared by the autopilot at every level it is dealt', () => {
    for (const d of [2, 3, 5] as const)
      for (const { id } of kindsAt(d, KINDS)) {
        const won = wins(4, (seed) => autopilot(d, seed * 5 + d, id, { twist: null }));
        expect(won, `${id} level ${d}`).toBeGreaterThanOrEqual(2);
      }
  });

  it('every twist can be cleared on top of a kind at Master', () => {
    for (const twist of TWISTS) {
      const won = wins(4, (seed) => autopilot(5, seed * 3, 'classic', { twist }));
      expect(won, twist).toBeGreaterThanOrEqual(2);
    }
  });

  it('every hand-made board is fair and can be dug out', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(4);
    for (const p of PACK) {
      expect(p.min).toBeLessThanOrEqual(p.max);
      expect(p.rows.length).toBeLessThanOrEqual(12);
      for (const row of p.rows) {
        expect(row).toMatch(/^[#*.]{10}$/);
        expect(row, p.id).toContain('.');
      }
      const s = createLevel(p.max, new Rng(1), 'pack', { layout: p.id });
      expect(s.layout?.id).toBe(p.id);
      expect(s.goal).toBe(p.rows.length);
      expect(rubbleLeft(s)).toBe(p.rows.length);
      const won = wins(4, (seed) => autopilot(p.max, seed, 'pack', { layout: p.id, twist: null }));
      expect(won, p.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('wins a dig level when the last rubble goes, with a bonus for the time left', () => {
    const s = createLevel(3, new Rng(4), 'pack', { layout: 'slope', twist: null });
    expect(s.dig).toBe(true);
    expect(s.clock).toBe(digClockFor(3, 7));
    s.grid.fill(-1);
    // One row of rubble left with a gap at column 0, an upright bar dropped in it.
    for (let c = 1; c < COLS; c++) s.grid[(ROWS - 1) * COLS + c] = GARBAGE;
    s.piece = { k: 0, rot: 1, x: -2, y: 0 };
    const score = s.score;
    const ev = hardDrop(s);
    expect(ev.won).toBe(true);
    expect(ev.bonus).toBeGreaterThan(0);
    expect(progress(s)).toBe(s.goal);
    expect(s.score).toBe(score + ev.bonus + ev.pts);
  });

  it('dig stars follow the clock: quick digs take three, last-second ones one, and stacking pays nothing', () => {
    for (const d of LEVELS) {
      const end = (left: number) => {
        const s = createLevel(d, new Rng(4), 'dig', { twist: null });
        // The rubble pays its rows one by one; the last one falls with `left` of the clock to go.
        s.score = (s.goal - 1) * 100;
        s.grid.fill(-1);
        for (let c = 1; c < COLS; c++) s.grid[(ROWS - 1) * COLS + c] = GARBAGE;
        s.piece = { k: 0, rot: 1, x: -2, y: 0 };
        s.clock = s.clock0 * left;
        const ev = hardDrop(s);
        expect(ev.bonus).toBeLessThanOrEqual(digBonusFor(d));
        return starsFor(fallingBlocks, d, ev.won, s.score);
      };
      expect([end(0.01), end(0.95)], `level ${d}`).toEqual([1, 3]);
      const s = createLevel(d, new Rng(4), 'dig', { twist: null });
      hardDrop(s);
      expect(s.score, `level ${d}`).toBe(0);
    }
    // Hand-made boards at Easy and Medium leave about twenty seconds a row.
    for (const d of [1, 2] as const) expect(digClockFor(d, 6)).toBeGreaterThanOrEqual(140);
  });

  it('loses a dig level when the clock runs out', () => {
    const s = createLevel(2, new Rng(4), 'dig');
    let over = false;
    for (let t = 0; t < s.goal * 20 + 40 && !over; t += 0.5) {
      s.piece.y = 0;
      over = step(s, 0.5).over;
    }
    expect(over).toBe(true);
    expect(rubbleLeft(s)).toBeGreaterThan(0);
  });

  it('lines a well up in one column, three rows at a time', () => {
    const s = createLevel(3, new Rng(4), 'well');
    const holes = (r: number) => [...Array(COLS).keys()].filter((c) => s.grid[r * COLS + c] < 0);
    expect(holes(ROWS - 1)).toHaveLength(1);
    expect(holes(ROWS - 1)).toEqual(holes(ROWS - 2));
    expect(holes(ROWS - 1)).toEqual(holes(ROWS - 3));
  });

  it('snakes a dig level’s holes down a winding channel', () => {
    const s = createLevel(2, new Rng(9), 'dig');
    const first = (r: number) => [...Array(COLS).keys()].find((c) => s.grid[r * COLS + c] < 0)!;
    for (let r = ROWS - s.goal + 1; r < ROWS; r++) expect(Math.abs(first(r) - first(r - 1))).toBeLessThanOrEqual(COLS);
    // A row more than the other kinds' rubble (three more at Easy, where two rows were gone in a blink).
    expect(rubbleLeft(s)).toBe(garbageFor(2) + 1);
  });

  it('a bomb in a cleared row blows up the rows next to it', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    s.grid.fill(-1);
    // Two rows of rubble with a gap at column 0, a bomb in the upper one; a ragged row above them.
    for (const r of [ROWS - 2, ROWS - 1]) for (let c = 1; c < COLS; c++) s.grid[r * COLS + c] = GARBAGE;
    s.grid[(ROWS - 2) * COLS + 5] = BOMB;
    for (let c = 5; c < COLS; c++) s.grid[(ROWS - 3) * COLS + c] = GARBAGE;
    // An upright bar dropped in column 0 fills both gaps.
    s.piece = { k: 0, rot: 1, x: -2, y: 0 };
    const ev = hardDrop(s);
    expect(ev.cleared).toEqual([ROWS - 2, ROWS - 1]);
    expect(ev.blasted).toEqual([ROWS - 3]);
    expect(ev.booms).toEqual([{ x: 5, y: ROWS - 2 }]);
    expect(s.lines).toBe(3);
  });

  it('a bomb piece blows away the rows where it lands', () => {
    const s = createLevel(3, new Rng(5), 'classic');
    grant(s, 'bomb');
    // The bomb is next in line, after the current piece.
    expect(s.queue[0]).toBe(BOMB_PIECE);
    hardDrop(s);
    expect(s.piece.k).toBe(BOMB_PIECE);
    const lines = s.lines;
    const ev = hardDrop(s);
    expect(ev.booms).toHaveLength(1);
    expect(ev.blasted.length).toBeGreaterThanOrEqual(1);
    expect(s.lines).toBe(lines + ev.cleared.length + ev.blasted.length);
  });

  it('rising rubble pushes a row up every few pieces', () => {
    const s = createLevel(3, new Rng(6), 'rising');
    let rose = 0;
    for (let i = 0; i < riseFor(3); i++) if (hardDrop(s).rose) rose++;
    expect(rose).toBe(1);
    expect(s.grid.some(isRubble)).toBe(true);
  });

  it('a siege pushes rubble up on a clock, and lines buy time back', () => {
    const s = createLevel(4, new Rng(6), 'siege', { twist: null });
    expect(s.siegeLeft).toBe(siegeFor(4));
    const rows = rubbleLeft(s);
    expect(siegeTick(s, siegeFor(4) - 0.1).rose).toBe(false);
    expect(siegeTick(s, 0.2).rose).toBe(true);
    expect(rubbleLeft(s)).toBe(rows + 1);
    const left = s.siegeLeft;
    for (let i = 0; i < 40 && s.lines === 0; i++) placeBest(s);
    expect(s.siegeLeft).toBeGreaterThan(left);
  });

  it('speeds up with every line in a speed-up level', () => {
    const s = createLevel(3, new Rng(7), 'speed');
    const g0 = s.gravity;
    expect(g0).toBeGreaterThan(gravityFor(3));
    for (let i = 0; i < 40 && s.lines < 2; i++) placeBest(s);
    expect(s.gravity).toBeLessThan(g0);
  });

  it('heavy levels deal five-cell blocks, three a bag', () => {
    const s = createLevel(3, new Rng(7), 'heavy');
    const seen: number[] = [s.piece.k];
    for (let i = 0; i < 9; i++) {
      s.grid.fill(-1);
      hardDrop(s);
      seen.push(s.piece.k);
    }
    expect(seen.filter((k) => (PENTAS as readonly number[]).includes(k))).toHaveLength(3);
    for (const k of PENTAS) for (let rot = 0; rot < 4; rot++) expect(shapeCells(k, rot)).toHaveLength(5);
  });

  it('fog hides all but the top of each column', () => {
    const s = createLevel(4, new Rng(7), 'fog', { twist: null });
    expect(s.fog).toBe(true);
    const top = (c: number) => [...Array(ROWS).keys()].find((r) => s.grid[r * COLS + c] >= 0) ?? ROWS;
    for (let c = 0; c < COLS; c++) {
      expect(top(c) === ROWS || shown(s, top(c) * COLS + c)).toBe(true);
      expect(shown(s, (ROWS - 1) * COLS + c)).toBe(ROWS - 1 < top(c) + FOG_DEPTH);
    }
    expect(shown(createLevel(4, new Rng(7), 'classic', { twist: null }), (ROWS - 1) * COLS)).toBe(true);
  });

  it('twists change the level: deeper rubble, faster fall, hidden preview', () => {
    const plain = createLevel(4, new Rng(3), 'classic', { twist: null });
    expect(rubbleLeft(createLevel(4, new Rng(3), 'classic', { twist: 'deep' }))).toBe(rubbleLeft(plain) + 2);
    expect(createLevel(4, new Rng(3), 'classic', { twist: 'fast' }).gravity).toBeLessThan(plain.gravity);
    expect(createLevel(4, new Rng(3), 'classic', { twist: 'blind' }).blind).toBe(true);
    expect(createLevel(4, new Rng(3), 'classic', { twist: 'heavy' }).heavy).toBe(true);
    expect(twistsFor('fog')).not.toContain('fog');
    expect(twistsFor('pack')).not.toContain('deep');
  });

  it('clears in a row slow the fall, then bring bomb pieces', () => {
    const rewards: string[] = [];
    for (let seed = 1; seed < 40 && !rewards.includes('bomb'); seed++)
      rewards.push(...autopilot(5, seed, 'classic', { twist: null }).rewards);
    expect(rewards).toContain('slow');
    expect(rewards).toContain('bomb');
    const s = createLevel(2, new Rng(8), 'classic');
    grant(s, 'slow');
    s.piece.y = 0;
    const y = s.piece.y;
    step(s, gravityFor(2) * 1.5);
    expect(s.piece.y).toBe(y);
    step(s, gravityFor(2) * 0.6);
    expect(s.piece.y).toBe(y + 1);
  });

  it('tops out when pieces pile up in the middle', () => {
    const s = createLevel(5, new Rng(8), 'classic');
    let over = false;
    for (let i = 0; i < 200 && !over; i++) over = hardDrop(s).over;
    expect(over).toBe(true);
    expect(s.lines).toBeLessThan(goalFor(5));
  });
});

describe('falling blocks game', () => {
  it('mounts, names the kind of level and plays a few seconds', () => {
    for (const d of LEVELS) {
      const m = mountGame(fallingBlocks, d, 4);
      expect(m.variant?.id.split(':')[0]).toBe(createLevel(d, new Rng(4)).kind);
      expect(m.status).not.toBe('');
      m.run(3);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('keeps every level name and blurb short in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (const d of [1, 3, 5] as const)
        for (let seed = 0; seed < 40; seed++) {
          const m = mountGame(fallingBlocks, d, seed);
          expect(m.variant!.name.length, m.variant!.name).toBeLessThanOrEqual(18);
          expect(m.variant!.blurb!.length, m.variant!.blurb).toBeLessThanOrEqual(60);
          m.inst.destroy?.();
          m.root.remove();
        }
    }
    _setLocaleForTests('en');
  });
});

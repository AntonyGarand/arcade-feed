import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { bubbles } from '../src/games/bubbles';
import { PACK } from '../src/games/bubbles/pack';
import {
  aimAt,
  anchored,
  BOMB,
  ceilingY,
  cellY,
  COLS,
  coloursFor,
  createLevel,
  everyFor,
  H,
  KINDS,
  land,
  LAUNCH,
  LINE_Y,
  MAX_AIM,
  POP_POINTS,
  present,
  RAINBOW,
  R,
  RH,
  rowsFor,
  shoot,
  STAR,
  step,
  STONE,
  STREAK_TIERS,
  swapNext,
  trace,
  TWISTS,
  type KindId,
  type Landing,
  type State,
  type TwistId,
  W,
  WASTED,
} from '../src/games/bubbles/rules';
import { mountGame, type Mounted } from './support/mount';

const fan = (n: number) => Array.from({ length: n }, (_, k) => ((2 * k) / (n - 1) - 1) * MAX_AIM);
const FINE = fan(61);
const COARSE = fan(13);

/** Score a shot on a copy of the board: pops and falls first, else a spot next to its colour, high up. */
function rate(s: State, aim: number): number {
  const c: State = { ...s, grid: [...s.grid], ice: [...s.ice], shift: [...s.shift], rng: new Rng(1) };
  const t = trace(c, aim);
  const ev = land(c, t.cell);
  if (ev.won) return 1e6;
  if (ev.lost) return -1e6;
  if (ev.popped.length || ev.booms.length)
    return 100 + ev.popped.length * 10 + (ev.dropped.length + ev.blasted.length) * 14 + ev.freed * 60;
  if (t.cell === WASTED) return -50;
  const same = [
    t.cell - 1,
    t.cell + 1,
    t.cell - COLS,
    t.cell - COLS - 1,
    t.cell - COLS + 1,
    t.cell + COLS - 1,
    t.cell + COLS,
    t.cell + COLS + 1,
  ];
  return same.filter((j) => j >= 0 && c.grid[j] === ev.colour).length * 3 - Math.floor(t.cell / COLS) * 0.5;
}

/**
 * Plays shot after shot through the pure rules: `aims` is the angles tried, `swaps` lets it use the next
 * bubble; `kind`, `twist` and `layout` force the level dealt.
 */
function autopilot(d: Difficulty, seed: number, aims = FINE, swaps = true, kind?: KindId, twist?: TwistId | null, layout?: string) {
  const s = createLevel(d, new Rng(seed), kind, twist, layout);
  const shots: { aim: number; swap: boolean }[] = [];
  for (let n = 0; n < 300; n++) {
    let best = -Infinity;
    let pick = { aim: 0, swap: false };
    for (const swap of swaps ? [false, true] : [false]) {
      if (swap) swapNext(s);
      for (const aim of aims) {
        const v = rate(s, aim);
        if (v > best) [best, pick] = [v, { aim, swap }];
      }
      if (swap) swapNext(s);
    }
    shots.push(pick);
    if (pick.swap) swapNext(s);
    s.aim = pick.aim;
    shoot(s);
    let ev: Landing | null = null;
    while (!ev) ev = step(s, 1 / 60);
    if (ev.won || ev.lost) return { s, win: ev.won, shots };
  }
  throw new Error('never ended');
}

describe('bubbles rules', () => {
  it('deals the same board, kind, twist and shots from the same seed', () => {
    const deal = (d: Difficulty, seed: number) => {
      const s = createLevel(d, new Rng(seed));
      return { kind: s.kind, twist: s.twist, layout: s.layout, grid: s.grid, ice: s.ice, shift: s.shift, every: s.every, cur: s.cur };
    };
    for (const d of LEVELS) for (let seed = 0; seed < 20; seed++) expect(deal(d, seed), `level ${d} seed ${seed}`).toEqual(deal(d, seed));
    expect(createLevel(3, new Rng(9)).grid).not.toEqual(createLevel(3, new Rng(10)).grid);
    expect(autopilot(2, 5).shots).toEqual(autopilot(2, 5).shots);
    expect(autopilot(5, 5).shots).toEqual(autopilot(5, 5).shots);
  });

  it('gets harder: more rows and colours, a ceiling that drops sooner', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(rowsFor(d)).toBeGreaterThan(rowsFor(lo));
      expect(coloursFor(d)).toBeGreaterThanOrEqual(coloursFor(lo));
      expect(everyFor(d)).toBeLessThanOrEqual(everyFor(lo));
    }
    expect(everyFor(5)).toBeLessThan(everyFor(1));
    for (const d of LEVELS.slice(1)) {
      const [two, three] = bubbles.stars(d);
      const [two0, three0] = bubbles.stars((d - 1) as Difficulty);
      expect(two, `level ${d}`).toBeGreaterThan(two0);
      expect(three, `level ${d}`).toBeGreaterThan(three0);
    }
    const s = createLevel(5, new Rng(1), 'classic');
    expect(present(s.grid)).toEqual([0, 1, 2, 3, 4, 5].slice(0, coloursFor(5)));
    expect(s.grid.filter((k) => k >= 0).length).toBeGreaterThan(createLevel(1, new Rng(1), 'classic').grid.filter((k) => k >= 0).length);
    // Shots only come in colours still on the board.
    expect(present(s.grid)).toContain(s.cur);
    expect(present(s.grid)).toContain(s.next);
  });

  it('aims within the cone and bounces off the side walls', () => {
    const s = createLevel(1, new Rng(2));
    aimAt(s, LAUNCH.x - 500, LAUNCH.y);
    expect(s.aim).toBe(-MAX_AIM);
    aimAt(s, LAUNCH.x, 0);
    expect(s.aim).toBe(0);
    expect(trace(s, 0).pts.length).toBe(2); // straight up: no bounce
    const t = trace(s, 0.9);
    expect(t.pts.length).toBeGreaterThan(2);
    expect(t.pts[1].x).toBe(W - R); // the first bounce is on the right wall
    expect(t.cell).toBeGreaterThanOrEqual(0);
  });

  it('pops 3 of a kind and drops what hangs from them', () => {
    const s = createLevel(1, new Rng(3), 'classic');
    s.grid.fill(-1);
    s.ice.fill(false);
    // Row 0: two 0s at columns 4 and 5; row 1 (shifted right) hangs a 1 from them, and row 2 a 2.
    s.grid[4] = 0;
    s.grid[5] = 0;
    s.grid[COLS + 4] = 1;
    s.grid[2 * COLS + 4] = 2;
    s.grid[0] = 2; // something else stays, so the board isn't cleared
    s.cur = 0;
    // Land a 0 next to the pair, at row 0 column 6.
    const ev = land(s, 6);
    expect(ev.popped.sort((a, b) => a - b)).toEqual([4, 5, 6]);
    expect(ev.dropped.sort((a, b) => a - b)).toEqual([COLS + 4, 2 * COLS + 4]);
    expect(s.grid.filter((k) => k >= 0)).toEqual([2]);
    expect(s.score).toBeGreaterThan(0);
    // Only colours left on the board are loaded.
    expect(s.cur).toBe(2);
    expect(s.next).toBe(2);
  });

  it('lowers the ceiling every few shots, and is lost when a bubble crosses the line', () => {
    const s = createLevel(1, new Rng(4), 'classic');
    let ev: Landing | null = null;
    // Always shoot straight up: the pile grows down the middle until it crosses the line.
    for (let n = 0; n < 200 && !ev?.lost && !ev?.won; n++) {
      ev = land(s, trace(s, 0).cell);
      expect(ev.lowered).toBe((n + 1) % everyFor(1) === 0);
    }
    expect(ev?.lost).toBe(true);
    expect(s.drops).toBeGreaterThan(0);
    expect(s.grid.some((k, i) => k >= 0 && cellY(s, i) + R > LINE_Y)).toBe(true);
  });

  it('is cleared by a sharp autopilot at every level, less often at the top, with stars to match', () => {
    const seeds = Array.from({ length: 10 }, (_, k) => k * 7 + 3);
    const sharpWins: number[] = [];
    const sloppyWins: number[] = [];
    for (const d of LEVELS) {
      const runs = seeds.map((k) => autopilot(d, k + d));
      const sloppy = seeds.map((k) => autopilot(d, k + d, COARSE, false));
      const won = runs.filter((r) => r.win);
      sharpWins.push(won.length);
      sloppyWins.push(sloppy.filter((r) => r.win).length);
      const stars = won.map((r) => starsFor(bubbles, d, true, r.s.score));
      // Two stars for a good share of sharp clears; three only for some.
      expect(stars.filter((n) => n >= 2).length, `level ${d}`).toBeGreaterThanOrEqual(won.length * 0.4);
      expect(stars.filter((n) => n === 3).length, `level ${d}`).toBeLessThan(won.length);
      // Coarse aim without swaps never earns more three-star runs.
      const loose = sloppy.filter((r) => r.win).map((r) => starsFor(bubbles, d, true, r.s.score));
      expect(loose.filter((n) => n === 3).length, `level ${d}`).toBeLessThanOrEqual(stars.filter((n) => n === 3).length);
    }
    // Easy is welcoming to anyone; Master is a real challenge: sharp play clears it often but not always.
    expect(sharpWins[0]).toBe(10);
    expect(sloppyWins[0]).toBe(10);
    expect(sharpWins[2]).toBeGreaterThanOrEqual(9);
    expect(sharpWins[4]).toBeGreaterThanOrEqual(5);
    expect(sharpWins[4]).toBeLessThan(10);
    expect(sloppyWins[4]).toBeLessThan(sharpWins[4]);
  });
});

describe('bubbles level kinds and pieces', () => {
  /** An empty level-3 board with one spare bubble in the corner, so landings never clear it. */
  const blank = () => {
    const s = createLevel(3, new Rng(1), 'classic');
    s.grid.fill(-1);
    s.ice.fill(false);
    s.grid[9] = 4;
    return s;
  };

  it('deals different kinds across seeds, each only from its level', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(5, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    for (let seed = 0; seed < 30; seed++) expect(['classic', 'chandelier', 'pack']).toContain(createLevel(1, new Rng(seed)).kind);
    for (const d of LEVELS)
      for (let seed = 0; seed < 30; seed++) {
        const s = createLevel(d, new Rng(seed));
        expect(kindsAt(d, KINDS).map((k) => k.id)).toContain(s.kind);
        expect(s.kind !== 'pack' || PACK.find((l) => l.id === s.layout)!.min <= d, `${d} ${seed}`).toBe(true);
      }
  });

  it('stacks a twist on the kind at Expert and Master only, and names both on the gate', () => {
    for (let seed = 0; seed < 30; seed++) {
      expect(createLevel(3, new Rng(seed)).twist).toBeNull();
      expect(TWISTS).toContain(createLevel(4, new Rng(seed)).twist);
    }
    const seen = new Set(Array.from({ length: 40 }, (_, seed) => createLevel(5, new Rng(seed)).twist));
    expect(seen.size).toBe(TWISTS.length);
    for (let seed = 0; seed < 12; seed++) {
      const m = mountGame(bubbles, 5, seed);
      const s = createLevel(5, new Rng(seed));
      expect(m.variant?.id).toContain(`+${s.twist}`);
      expect(m.variant?.name.length).toBeLessThanOrEqual(18);
      expect(m.variant?.blurb?.length).toBeLessThanOrEqual(60);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('deals each kind with its pieces, and a sharp autopilot clears every kind', () => {
    for (const kind of KINDS)
      for (const d of new Set<Difficulty>(['min' in kind ? kind.min : 1, 5])) {
        const id = kind.id;
        const s = createLevel(d, new Rng(5), id, null);
        const got = {
          stones: s.grid.some((x) => x === STONE),
          ice: s.ice.filter(Boolean).length > 10,
          mines: s.grid.filter((x) => x === BOMB).length >= 5,
          stems: s.grid.slice(0, COLS).filter((x) => x >= 0).length === 3,
          stars: s.grid.includes(STAR),
          chameleons: s.shift.some(Boolean),
        };
        // Hand-made boards bring their own pieces.
        const want =
          id === 'pack'
            ? got
            : {
                stones: id === 'quarry',
                ice: id === 'glacier',
                mines: id === 'minefield',
                stems: id === 'chandelier',
                stars: id === 'rescue',
                chameleons: id === 'chameleon',
              };
        expect(got, `${id} level ${d}`).toEqual(want);
        expect(s.reserve > 0, id).toBe(id === 'reinforce');
        // The top row is plain bubbles, so the board always hangs from something that pops.
        for (let c = 0; c < COLS; c++) expect(s.grid[c] < STONE, id).toBe(true);
        const wins = [1, 2, 3, 4].filter((k) => autopilot(d, k * 11 + d, FINE, true, id, null).win).length;
        expect(wins, `${id} level ${d}`).toBeGreaterThanOrEqual(2);
      }
  });

  it('can clear every twist at Expert and Master', () => {
    for (const d of [4, 5] as const)
      for (const twist of TWISTS) {
        const wins = [1, 2, 3, 4].filter((k) => autopilot(d, k * 13 + d, FINE, true, 'classic', twist).win).length;
        expect(wins, `${twist} level ${d}`).toBeGreaterThanOrEqual(2);
      }
  });

  it('has a pack of well-formed hand-made boards, each cleared at its lowest and highest level', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((l) => l.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(PACK.filter((l) => d >= l.min && d <= l.max).length, `level ${d}`).toBeGreaterThanOrEqual(3);
    for (const l of PACK) {
      expect(l.name().length, l.id).toBeLessThanOrEqual(18);
      expect(l.min, l.id).toBeLessThanOrEqual(l.max);
      l.rows.forEach((row, r) => {
        expect(row.length, `${l.id} row ${r}`).toBe(r % 2 ? COLS - 1 : COLS);
        expect(row, `${l.id} row ${r}`).toMatch(/^[a-fA-F?%#*$.]+$/);
      });
      expect(l.rows[0], l.id).toMatch(/^[a-f.]+$/);
      for (const d of [l.min, l.max]) {
        // Mirrored or not, every piece hangs from the top row, with room for a few drops.
        for (let seed = 0; seed < 4; seed++) {
          const s = createLevel(d, new Rng(seed), 'pack', null, l.id);
          expect(s.layout).toBe(l.id);
          const hang = anchored(s.grid);
          expect(
            s.grid.every((k, i) => k < 0 || hang.has(i)),
            `${l.id} hangs`,
          ).toBe(true);
          expect(
            s.grid.every((k, i) => k < 0 || cellY(s, i) + R < LINE_Y - 2 * RH),
            `${l.id} room`,
          ).toBe(true);
          expect(s.rescue, l.id).toBe(l.rows.join('').includes('$'));
        }
        const wins = [1, 2, 3].filter((k) => autopilot(d, k * 17 + d, FINE, true, 'pack', null, l.id).win).length;
        expect(wins, `${l.id} level ${d}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('a rescue board is won once every star is freed, whatever bubbles are left', () => {
    const s = createLevel(3, new Rng(1), 'rescue', null);
    s.grid.fill(-1);
    s.ice.fill(false);
    s.shift.fill(false);
    s.grid[3] = 1;
    s.grid[4] = 1;
    s.grid[COLS + 3] = STAR; // hangs from 3 and 4
    s.grid[8] = 2;
    s.grid[9] = 2;
    s.cur = 1;
    const ev = land(s, 5);
    expect(ev.freed).toBe(1);
    expect(ev.won).toBe(true);
    expect(s.grid.every((k) => k < 0)).toBe(true);
  });

  it('chameleon bubbles move on to the next colour after every shot', () => {
    const s = blank();
    s.grid[0] = 0;
    s.grid[1] = 2;
    s.shift[1] = true;
    s.cur = 4;
    land(s, COLS + 5);
    expect(s.grid[1]).toBe(4); // colours on the board: 0, 2, 4
    s.cur = 4;
    land(s, COLS + 7);
    expect(s.grid[1]).toBe(0);
    expect(s.shift[1]).toBe(true);
  });

  it('a reinforce board pushes two new rows in from the top instead of lowering the ceiling', () => {
    const s = createLevel(4, new Rng(3), 'reinforce', null);
    const drops = s.drops;
    let ev: Landing | null = null;
    let top: number[] = [];
    for (let n = 0; n < s.every && !ev?.pushed; n++) {
      top = s.grid.slice(0, COLS);
      ev = land(s, trace(s, -MAX_AIM).cell);
    }
    expect(ev!.pushed).toBe(true);
    // The old top row moved down two rows, under the new ones.
    expect(s.grid.slice(2 * COLS, 3 * COLS)).toEqual(top);
    expect(s.drops).toBe(drops);
    expect(s.reserve).toBe(1);
    expect(s.grid.slice(0, 2 * COLS).filter((k) => k >= 0).length).toBe(2 * COLS - 1);
  });

  it('no bounce: a shot that touches a wall is lost, without ending the run', () => {
    const s = createLevel(4, new Rng(2), 'classic', 'nobounce');
    const t = trace(s, MAX_AIM);
    expect(t.cell).toBe(WASTED);
    expect(t.pts.at(-1)!.x).toBe(W - R);
    const cells = s.grid.filter((k) => k >= 0).length;
    const ev = land(s, t.cell);
    expect(ev.lost).toBe(false);
    expect(ev.streak).toBe(0);
    expect(s.grid.filter((k) => k >= 0).length).toBe(cells);
    expect(s.every).toBe(everyFor(4) + 2);
    expect(createLevel(4, new Rng(2), 'classic', 'heavy').every).toBe(everyFor(4) - 1);
  });

  it('rush: once the first shot is away, the launcher fires by itself when the clock runs out', () => {
    const s = createLevel(5, new Rng(2), 'classic', 'hurry');
    for (let t = 0; t < 10; t += 0.1) step(s, 0.1);
    expect(s.shots).toBe(0); // waits for the first shot
    shoot(s);
    while (!step(s, 1 / 60));
    let t = 0;
    while (!s.shot && t < 10) {
      step(s, 1 / 60);
      t += 1 / 60;
    }
    expect(s.shot).not.toBeNull();
    expect(t).toBeCloseTo(s.hurry, 1);
  });

  it('stones never pop, but fall when cut loose', () => {
    const s = blank();
    s.grid[3] = 1;
    s.grid[4] = 1;
    s.grid[COLS + 3] = STONE; // hangs from 3 and 4
    s.grid[7] = 4;
    s.grid[COLS + 6] = STONE; // hangs from 6 and 7
    s.cur = 1;
    const ev = land(s, 5);
    expect(ev.popped.sort((a, b) => a - b)).toEqual([3, 4, 5]);
    expect(ev.dropped).toEqual([COLS + 3]);
    expect(ev.droppedColours).toEqual([STONE]);
    expect(s.grid[COLS + 6]).toBe(STONE);
  });

  it('a bomb next to a popped group blows up its neighbours, stones included', () => {
    const s = blank();
    s.grid[3] = 2;
    s.grid[4] = 2;
    s.grid[6] = BOMB;
    s.grid[COLS + 6] = STONE;
    s.cur = 2;
    const ev = land(s, 5);
    expect(ev.popped.sort((a, b) => a - b)).toEqual([3, 4, 5]);
    expect(ev.booms).toEqual([6]);
    expect(ev.blasted).toContain(COLS + 6);
    expect(s.grid[6]).toBe(-1);
    expect(s.grid[COLS + 6]).toBe(-1);
  });

  it('frozen bubbles don’t match until a bubble lands next to them', () => {
    const s = blank();
    s.grid[3] = 1;
    s.grid[4] = 1;
    s.ice[4] = true;
    s.cur = 1;
    const ev = land(s, 5);
    expect(ev.popped).toEqual([]);
    expect(ev.melted).toEqual([4]);
    expect(s.ice[4]).toBe(false);
    s.cur = 1;
    expect(land(s, 2).popped.sort((a, b) => a - b)).toEqual([2, 3, 4, 5]);
  });

  /** Land `n` popping shots in a row, each on a fresh pair (special shots are used as loaded). */
  function streak(s: State, n: number): Landing[] {
    const out: Landing[] = [];
    for (let k = 0; k < n; k++) {
      s.grid.fill(-1);
      s.grid[9] = 4;
      s.grid[1] = 1;
      s.grid[2] = 1;
      if (s.cur < STONE) s.cur = 1;
      out.push(land(s, 3));
    }
    return out;
  }

  it('popping shots in a row reach milestones: a bomb shot, a ceiling lift, then a rainbow shot', () => {
    const s = blank();
    s.drops = 2;
    s.untilDrop = 99;
    const first = streak(s, STREAK_TIERS[0]).at(-1)!;
    expect(first.streak).toBe(STREAK_TIERS[0]);
    expect(first.tier).toBe(1);
    expect(first.reward).toBe('bomb');
    expect(s.cur).toBe(BOMB);
    // The bomb shot blows up where it lands, and keeps the streak going.
    s.grid[1] = 1;
    s.grid[2] = 1;
    const boom = land(s, 3);
    expect(boom.booms).toEqual([3]);
    expect(boom.blasted.sort((a, b) => a - b)).toEqual([1, 2]);
    expect(boom.streak).toBe(STREAK_TIERS[0] + 1);
    const top = ceilingY(s);
    const lift = streak(s, STREAK_TIERS[1] - STREAK_TIERS[0] - 1).at(-1)!;
    expect(lift.reward).toBe('lift');
    expect(s.drops).toBe(1);
    expect(ceilingY(s)).toBeLessThan(top);
    const rainbow = streak(s, STREAK_TIERS[2] - STREAK_TIERS[1]).at(-1)!;
    expect(rainbow.reward).toBe('rainbow');
    expect(s.cur).toBe(RAINBOW);
    // A rainbow shot takes the colour of the group it touches, so it pops a pair of anything.
    s.grid.fill(-1);
    s.grid[9] = 4;
    s.grid[1] = 3;
    s.grid[2] = 3;
    const rb = land(s, 3);
    expect(rb.colour).toBe(3);
    expect(rb.popped.length).toBe(3);
  });

  it('points grow with the streak, and a shot that pops nothing ends it', () => {
    const s = blank();
    s.untilDrop = 99;
    const evs = streak(s, STREAK_TIERS[1]);
    expect(evs[0].gain).toBe(3 * POP_POINTS);
    expect(evs.at(-1)!.gain).toBe(3 * POP_POINTS * 2);
    expect(s.tier).toBe(2);
    const before = s.score;
    s.cur = 4;
    const miss = land(s, COLS + 5);
    expect(miss.streak).toBe(0);
    expect(s.tier).toBe(0);
    expect(s.score).toBe(before);
  });
});

describe('bubbles game', () => {
  const key = (m: Mounted, k: string, type = 'keydown') => m.inst.onKey?.(new KeyboardEvent(type, { key: k }));

  it('mounts at level 1 and 5, names its kind, and waits for the first shot', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(bubbles, d, 4);
      const s = createLevel(d, new Rng(4));
      expect(m.variant?.id).toContain(s.kind === 'pack' ? `pack-${s.layout}` : s.kind);
      expect(m.variant?.name.length).toBeLessThanOrEqual(18);
      expect(m.variant?.blurb?.length).toBeLessThanOrEqual(60);
      expect(m.status).toContain(String(s.every));
      m.run(5);
      expect(m.outcome).toBe('');
      expect(m.score).toBe(0);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('aims and shoots from the keyboard', () => {
    const m = mountGame(bubbles, 1, 4);
    key(m, 'ArrowLeft');
    m.run(0.3);
    key(m, 'ArrowLeft', 'keyup');
    key(m, ' ');
    m.run(1.5);
    expect(m.status).toContain(String(everyFor(1) - 1));
    m.inst.destroy?.();
    m.root.remove();
  });

  it('plays the autopilot’s shots by tapping, to a win', () => {
    for (const d of [1, 5] as const) {
      const seed = [1, 2, 3, 4].find((k) => autopilot(d, k).win)!;
      const { s, shots } = autopilot(d, seed);
      const m = mountGame(bubbles, d, seed);
      const canvas = m.root.querySelector('canvas')!;
      // The test DOM has no layout: client coordinates map to world units through a 1×1 box.
      const tap = (x: number, y: number) => {
        for (const type of ['pointerdown', 'pointerup'])
          canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x / W, clientY: y / H, bubbles: true }));
      };
      for (const shot of shots) {
        if (shot.swap) key(m, 'ArrowDown');
        tap(LAUNCH.x + Math.sin(shot.aim) * 200, LAUNCH.y - Math.cos(shot.aim) * 200);
        m.run(3);
      }
      expect(m.score).toBe(s.score);
      m.run(1);
      expect(m.outcome).toBe('win');
      m.inst.destroy?.();
      m.root.remove();
    }
  });
});

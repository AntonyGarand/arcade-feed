import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { gemfall } from '../src/games/gemfall';
import { BOARDS, boardsFor } from '../src/games/gemfall/pack';
import {
  BOMB,
  CASCADE_WILD,
  coloursFor,
  createLevel,
  cycle,
  dropDistance,
  findRuns,
  fits,
  goalFor,
  grant,
  gravityFor,
  hardDrop,
  KINDS,
  move,
  resolve,
  riseFor,
  ROWS,
  settle,
  spawnX,
  step,
  STICK,
  WIDE,
  WILD,
  type Board,
  type KindId,
  type State,
} from '../src/games/gemfall/rules';
import { mountGame } from './support/mount';

const copy = (b: Board): Board => ({ cols: b.cols, cells: [...b.cells], lock: [...b.lock] });
const height = (b: Board, x: number) => {
  for (let y = 0; y < ROWS; y++) if (b.cells[y * b.cols + x] >= 0) return ROWS - y;
  return 0;
};

/** Board quality after a drop: clears and cascades pay, height (most of all near the spawn) costs, same colours side by side help. */
function evaluate(s: State, b: Board, removed: number, cracked: number, waves: number): number {
  let v = removed * 10 + cracked * 6 + waves * 6;
  let top = 0;
  for (let x = 0; x < b.cols; x++) {
    const h = height(b, x);
    top = Math.max(top, h);
    v -= h * 0.6;
    if (x === spawnX(b)) v -= Math.max(0, h - 6) * 8;
  }
  v -= Math.max(0, top - 8) ** 2 * 3;
  // Near misses: two of a colour in a line with room to grow.
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    if (c < 0 || c >= s.colours) continue;
    const x = i % b.cols;
    for (const [dx, dy] of [
      [1, 0],
      [0, -1],
      [1, -1],
      [-1, -1],
    ]) {
      const nx = x + dx;
      const ny = Math.floor(i / b.cols) + dy;
      if (nx >= 0 && nx < b.cols && ny >= 0 && b.cells[ny * b.cols + nx] === c) v += 1.5;
    }
  }
  return v;
}

/** Try every column and gem order the stick can reach, drop it where the board looks best. */
function placeBest(s: State) {
  const from = s.stick.x;
  let best = { x: from, turns: 0, v: -Infinity };
  for (let x = 0; x < s.b.cols; x++) {
    let ok = true;
    for (let c = Math.min(from, x); c <= Math.max(from, x) && ok; c++) ok = fits(s, c, s.stick.y);
    if (!ok) continue;
    for (let turns = 0; turns < STICK; turns++) {
      const b = copy(s.b);
      const gems = [...s.stick.gems];
      for (let t = 0; t < turns; t++) gems.unshift(gems.pop()!);
      let y = s.stick.y;
      while (fits({ ...s, b }, x, y + 1)) y++;
      let over = false;
      gems.forEach((v, k) => {
        const gy = y - (STICK - 1 - k);
        if (gy < 0) over = true;
        else b.cells[gy * b.cols + x] = v;
      });
      const r = resolve(b, s.colours);
      const cracked = r.waves.reduce((n, w) => n + w.cracked.length, 0);
      const v = (over ? -1e6 : 0) + evaluate(s, b, r.removed, cracked, r.waves.length);
      if (v > best.v) best = { x, turns, v };
    }
  }
  for (let t = 0; t < best.turns; t++) cycle(s);
  while (s.stick.x < best.x && move(s, 1));
  while (s.stick.x > best.x && move(s, -1));
  return hardDrop(s);
}

function autopilot(d: Difficulty, seed: number, kind?: KindId) {
  const s = createLevel(d, new Rng(seed), kind);
  const rewards: string[] = [];
  for (let i = 0; i < 600; i++) {
    const ev = placeBest(s);
    rewards.push(...ev.rewards);
    if (ev.won || ev.over) return { s, win: ev.won, sticks: i + 1, rewards };
  }
  throw new Error('never ended');
}

describe('gem fall pack', () => {
  it('has a dozen hand-made boards, every level gets a few', () => {
    expect(BOARDS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(BOARDS.map((b) => b.id)).size).toBe(BOARDS.length);
    for (const d of LEVELS) expect(boardsFor(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
  });

  it('boards fit the well, use the level’s colours, float nothing and hold no ready-made line', () => {
    for (const pb of BOARDS) {
      expect(pb.rows.length, pb.id).toBeLessThanOrEqual(ROWS - 5);
      const b: Board = { cols: WIDE, cells: Array(WIDE * ROWS).fill(-1), lock: Array(WIDE * ROWS).fill(0) };
      const top = ROWS - pb.rows.length;
      pb.rows.forEach((line, r) => {
        expect(line, pb.id).toMatch(/^[a-fA-F.*]{6}$/);
        for (let x = 0; x < WIDE; x++) {
          const ch = line[x];
          if (ch === '.') continue;
          const v = ch === '*' ? WILD : ch.toLowerCase().charCodeAt(0) - 97;
          b.cells[(top + r) * WIDE + x] = v;
        }
      });
      expect(Math.max(...b.cells.filter((v) => v !== WILD)), `${pb.id} colours`).toBeLessThan(coloursFor(pb.min));
      expect(findRuns(b, 6).size, `${pb.id} lines`).toBe(0);
      const before = [...b.cells];
      settle(b);
      expect(b.cells, `${pb.id} floating`).toEqual(before);
    }
  });
});

describe('gem fall rules', () => {
  it('deals the same board and sticks from the same seed', () => {
    const a = createLevel(3, new Rng(21));
    const b = createLevel(3, new Rng(21));
    expect(a.kind).toBe(b.kind);
    expect(a.b).toEqual(b.b);
    expect(a.stick).toEqual(b.stick);
    expect(a.queue).toEqual(b.queue);
  });

  it('gets harder: more gems to clear, more colours, faster fall, more rubble', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(goalFor(d)).toBeGreaterThan(goalFor(lo));
      expect(coloursFor(d)).toBeGreaterThanOrEqual(coloursFor(lo));
      expect(gravityFor(d)).toBeLessThan(gravityFor(lo));
    }
    const count = (s: State) => s.b.cells.filter((v) => v >= 0).length;
    expect(count(createLevel(5, new Rng(3), 'scatter'))).toBeGreaterThan(count(createLevel(1, new Rng(3), 'scatter')));
  });

  it('starts every kind with no line ready-made and nothing floating', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [1, 2, 3]) {
          const s = createLevel(d, new Rng(seed), id);
          expect(findRuns(s.b, s.colours).size, `${id} ${d}`).toBe(0);
          const before = [...s.b.cells];
          settle(s.b);
          expect(s.b.cells).toEqual(before);
          expect(
            s.stick.gems.every((v) => v === s.stick.gems[0]),
            'no three of a kind in a stick',
          ).toBe(false);
        }
  });

  it('clears rows, columns and diagonals, with wild gems standing in for any colour', () => {
    const b: Board = { cols: 6, cells: Array(6 * ROWS).fill(-1), lock: Array(6 * ROWS).fill(0) };
    const put = (x: number, y: number, v: number) => (b.cells[(ROWS - 1 - y) * 6 + x] = v);
    // A diagonal 0, with a wild in the middle: (0,0) (1,1) (2,2).
    put(0, 0, 0);
    put(1, 0, 1);
    put(1, 1, WILD);
    put(2, 0, 2);
    put(2, 1, 3);
    put(2, 2, 0);
    const r = resolve(b, 4);
    expect(r.waves[0].gone.map((g) => g.i).sort((a, c) => a - c)).toEqual(
      [(ROWS - 3) * 6 + 2, (ROWS - 2) * 6 + 1, (ROWS - 1) * 6].sort((a, c) => a - c),
    );
    expect(r.removed).toBe(3);
  });

  it('cascades: gems above a clear fall and clear again for double points', () => {
    // Column 2 clears (three 0s); the 2 on top falls in line with the 2s beside it and clears too.
    const c: Board = { cols: 6, cells: Array(6 * ROWS).fill(-1), lock: Array(6 * ROWS).fill(0) };
    const at = (x: number, y: number, v: number) => (c.cells[(ROWS - 1 - y) * 6 + x] = v);
    at(0, 0, 2);
    at(1, 0, 2);
    at(2, 0, 0);
    at(2, 1, 0);
    at(2, 2, 0);
    at(2, 3, 2);
    const r2 = resolve(c, 4);
    expect(r2.waves.length).toBe(2);
    expect(r2.points).toBe(3 * 10 + 3 * 10 * 2);
  });

  it('locked gems crack on a first clear and go on the second', () => {
    const b: Board = { cols: 6, cells: Array(6 * ROWS).fill(-1), lock: Array(6 * ROWS).fill(0) };
    const i = (x: number, y: number) => (ROWS - 1 - y) * 6 + x;
    for (const x of [0, 1, 2]) b.cells[i(x, 0)] = 0;
    b.lock[i(1, 0)] = 1;
    const r = resolve(b, 4);
    expect(r.waves[0].cracked).toEqual([i(1, 0)]);
    expect(r.removed).toBe(2);
    expect(b.cells[i(1, 0)]).toBe(0);
    expect(b.lock[i(1, 0)]).toBe(0);
  });

  it('a bomb gem blasts the 3×3 where it lands', () => {
    const s = createLevel(2, new Rng(4), 'scatter');
    const filled = s.b.cells.filter((v) => v >= 0).length;
    s.stick.gems = [1, BOMB, 2];
    const ev = hardDrop(s);
    expect(ev.res!.booms).toHaveLength(1);
    expect(ev.res!.blasted.length).toBeGreaterThanOrEqual(2);
    expect(s.b.cells.filter((v) => v >= 0).length).toBeLessThan(filled + 3);
  });

  it('moves, cycles, falls with gravity and locks', () => {
    const s = createLevel(1, new Rng(5), 'scatter');
    const g = [...s.stick.gems];
    cycle(s);
    expect(s.stick.gems).toEqual([g[2], g[0], g[1]]);
    cycle(s, -1);
    expect(s.stick.gems).toEqual(g);
    while (move(s, -1));
    expect(s.stick.x).toBe(0);
    const y = s.stick.y;
    step(s, gravityFor(1) + 0.01);
    expect(s.stick.y).toBe(y + 1);
    s.stick.y += dropDistance(s);
    let locked = false;
    for (let t = 0; t < 1 && !locked; t += 1 / 60) locked = step(s, 1 / 60).locked;
    expect(locked).toBe(true);
  });

  it('is cleared by an autopilot at every level', () => {
    for (const d of LEVELS)
      for (const seed of [1, 2, 3]) {
        const r = autopilot(d, seed * 7 + d);
        expect(r.win, `level ${d} seed ${seed} (${r.s.kind})`).toBe(true);
      }
  });

  it('every kind can be cleared by the autopilot at every level it is dealt', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const wins = [1, 2, 3, 4].filter((seed) => autopilot(d, seed * 5 + d, id).win).length;
        expect(wins, `${id} level ${d}`).toBeGreaterThanOrEqual(3);
      }
  });

  it('deals the same kind from the same seed, and every kind across seeds', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(5, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    const easy = kindsAt(1, KINDS).map((k) => k.id);
    for (let seed = 0; seed < 20; seed++) expect(easy).toContain(createLevel(1, new Rng(seed)).kind);
  });

  it('rising garbage pushes a row up every few sticks', () => {
    const s = createLevel(3, new Rng(6), 'rising');
    let rose = 0;
    for (let i = 0; i < riseFor(3); i++) if (placeBest(s).rose) rose++;
    expect(rose).toBe(1);
  });

  it('combos slow time, then bring a bomb and a rainbow stick; deep cascades bring a wild gem', () => {
    const rewards = new Set<string>();
    for (let seed = 1; seed < 30; seed++) for (const r of autopilot(4, seed).rewards) rewards.add(r);
    expect(rewards).toContain('slow');
    expect(rewards).toContain('bomb');
    expect(rewards).toContain('wild');
    const s = createLevel(2, new Rng(8), 'scatter');
    grant(s, 'rainbow');
    expect(s.queue[0]).toEqual([WILD, WILD, WILD]);
    grant(s, 'slow');
    const y = s.stick.y;
    step(s, gravityFor(2) * 1.5);
    expect(s.stick.y).toBe(y);
    expect(CASCADE_WILD).toBeGreaterThan(1);
  });

  it('overflows when sticks pile up in the middle', () => {
    const s = createLevel(5, new Rng(8), 'scatter');
    let over = false;
    for (let i = 0; i < 200 && !over; i++) {
      // Never cycle: stack the spawn column.
      over = hardDrop(s).over || hardDrop(s).over;
    }
    expect(over).toBe(true);
  });
});

describe('gem fall game', () => {
  it('mounts, names the kind of level and plays a few seconds', () => {
    for (const d of LEVELS) {
      const m = mountGame(gemfall, d, 4);
      expect(m.variant?.id).toBe(createLevel(d, new Rng(4)).kind);
      expect(m.status).not.toBe('');
      m.run(3);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('three stars at Master take more than the autopilot’s usual score', () => {
    const [, three] = gemfall.stars(5);
    const scores = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(5, seed * 11).s.score).sort((a, b) => a - b);
    expect(scores[2]).toBeLessThan(three);
  });
});

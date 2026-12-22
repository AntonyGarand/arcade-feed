import { afterEach, describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt, type Kind } from '../src/core/variety';
import { variantFor } from '../src/games/bricks/names';
import { PACK, packAt } from '../src/games/bricks/pack';
import {
  brickCount,
  createLevel,
  DANGER_Y,
  grant,
  KINDS,
  launch,
  left,
  LIFE_BONUS,
  LIVES,
  livesFor,
  PADDLE_Y,
  solid,
  step,
  TWISTS,
  W,
  type KindId,
  type LevelOptions,
  type State,
} from '../src/games/bricks/rules';

const DT = 1 / 60;

afterEach(() => _setLocaleForTests('en'));

/** Play with a paddle that tracks the ball (offset a little, so bounces vary). Returns the end state. */
function autopilot(d: Difficulty, seed: number, seconds = 900, opts?: LevelOptions) {
  const s = createLevel(d, new Rng(seed), opts);
  let end: 'cleared' | 'over' | '' = '';
  for (let t = 0; t < seconds && !end; t += DT) {
    // Follow the lowest ball on its way down.
    const ball = s.balls.reduce((a, b) => (b.vy > 0 && (a.vy <= 0 || b.y > a.y) ? b : a));
    s.target = ball.x + Math.sin(t * 3) * s.pw * 0.3;
    const ev = step(s, DT);
    if (ev.cleared) end = 'cleared';
    else if (ev.over) end = 'over';
  }
  return { s, end };
}

/** Cleared by the autopilot on one of a few seeds (Master is meant to be lost now and then). */
function clearable(d: Difficulty, opts: LevelOptions, seeds = 4) {
  for (let seed = 0; seed < seeds; seed++) if (autopilot(d, 40 + seed, 900, opts).end === 'cleared') return true;
  return false;
}

/** The parts of a dealt wall that must repeat from the same seed. */
const snapshot = (s: State) => ({
  kind: s.kind,
  layout: s.layout,
  twist: s.twist,
  aim: s.aim,
  bricks: s.bricks.map((b) => [b.x, b.y, b.hp, b.c, b.trait, b.cool]),
});

describe('bricks rules', () => {
  it('deals the same wall from the same seed, at every level', () => {
    for (const d of LEVELS)
      for (const seed of [1, 42, 977]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect(snapshot(a), `${d} ${seed}`).toEqual(snapshot(b));
      }
    expect(left(createLevel(3, new Rng(42), { kind: 'wall' }))).toBe(brickCount(3));
  });

  it('gets harder: more rows, a narrower paddle and a faster ball', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = createLevel((d - 1) as Difficulty, new Rng(1), { kind: 'wall', twist: null });
      const hi = createLevel(d, new Rng(1), { kind: 'wall', twist: null });
      expect(brickCount(d)).toBeGreaterThan(brickCount((d - 1) as Difficulty));
      expect(hi.pw).toBeLessThan(lo.pw);
      expect(hi.speed).toBeGreaterThan(lo.speed);
      expect(hi.window).toBeLessThanOrEqual(lo.window);
    }
  });

  it('stacks a twist from Expert up, never below', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      for (const d of [1, 2, 3] as const) expect(createLevel(d, new Rng(seed)).twist).toBeNull();
      const s = createLevel(5, new Rng(seed));
      expect(s.twist).not.toBeNull();
      seen.add(s.twist!);
    }
    expect(seen.size).toBe(TWISTS.length);
  });

  it('waits for the first input: a level left alone never plays itself', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 10; seed++) {
        const s = createLevel(d, new Rng(seed));
        for (let i = 0; i < 600; i++) step(s, DT);
        expect([s.held, s.t, s.score, s.lives], `${d}/${seed}`).toEqual([true, 0, 0, livesFor(d)]);
      }
    // Moving the paddle starts the run; the ball then leaves by itself.
    for (const move of [(s: State) => (s.dir = 1), (s: State) => (s.target = 40)]) {
      const s = createLevel(1, new Rng(1));
      move(s);
      for (let i = 0; i < 300 && s.held; i++) step(s, DT);
      expect(s.held).toBe(false);
      expect(s.t).toBeGreaterThan(0);
    }
  });

  it('rests the ball on the paddle, then launches it upwards', () => {
    const s = createLevel(1, new Rng(3));
    step(s, DT);
    expect(s.held).toBe(true);
    launch(s);
    expect(s.held).toBe(false);
    expect(s.balls[0].vy).toBeLessThan(0);
  });

  it('can be cleared by a paddle that follows the ball, with the life bonus', () => {
    for (const d of LEVELS) {
      const { s, end } = autopilot(d, 11 + d, 900, { kind: 'wall' });
      expect(end, `level ${d}`).toBe('cleared');
      expect(left(s)).toBe(0);
      expect(s.score).toBeGreaterThanOrEqual(brickCount(d) * 10 + s.lives * LIFE_BONUS);
    }
  });

  it('ends the run when the last life drops', () => {
    const s = createLevel(1, new Rng(5));
    s.target = 0; // paddle parked in the corner
    let over = false;
    let lost = 0;
    for (let t = 0; t < 120 && !over; t += DT) {
      s.target = s.held ? W / 2 : s.balls[0].x < W / 2 ? W : 0; // always away from the ball
      const ev = step(s, DT);
      if (ev.lostLife) lost++;
      over = ev.over;
    }
    expect(over).toBe(true);
    expect(lost).toBe(LIVES);
    expect(livesFor(1)).toBe(LIVES);
    expect(s.balls[0].y).toBeGreaterThan(PADDLE_Y);
  });

  it('deals every generated kind with about the same bricks to clear (tough ones make up for room)', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        if (id === 'pack') continue;
        for (const seed of [9, 10, 11]) {
          const s = createLevel(d, new Rng(seed), { kind: id, twist: null });
          const hits = s.bricks.reduce((n, b) => n + (b.trait === 'steel' ? 0 : b.hp), 0);
          expect(left(s), `${id} ${d}`).toBeGreaterThanOrEqual(brickCount(d) * 0.9);
          expect(left(s), `${id} ${d}`).toBeLessThanOrEqual(brickCount(d));
          expect(hits, `${id} ${d}`).toBeGreaterThanOrEqual(brickCount(d));
        }
      }
  });

  it('lets the autopilot clear every kind at both ends of the levels that deal it', () => {
    for (const k of KINDS as readonly Kind[])
      for (const d of [k.min ?? 1, k.max ?? 5]) expect(clearable(d, { kind: k.id as KindId, twist: null }), `${k.id} ${d}`).toBe(true);
  });

  it('lets the autopilot clear Master with each twist', () => {
    for (const twist of TWISTS) expect(clearable(5, { kind: 'wall', twist }), twist).toBe(true);
  });

  it('deals different kinds across seeds', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBeGreaterThanOrEqual(8);
  });

  it('a long streak unlocks a wide paddle, then multiball', () => {
    const s = createLevel(2, new Rng(4), { kind: 'wall' });
    launch(s);
    const tiers: string[] = [];
    for (let t = 0; t < 300 && tiers.length < 2 && left(s); t += DT) {
      s.target = s.balls[0].x + Math.sin(t * 3) * s.pw * 0.3;
      const ev = step(s, DT);
      if (ev.unlocked) tiers.push(ev.unlocked);
    }
    expect(tiers.slice(0, 2)).toEqual(['wide', 'multi']);
  });

  it('only loses a life once every ball has fallen', () => {
    const s = createLevel(1, new Rng(6), { kind: 'wall' });
    launch(s);
    grant(s, 'multi');
    expect(s.balls.length).toBe(3);
    s.target = 0;
    s.balls[0].y = PADDLE_Y + 40;
    s.balls[0].vy = 300;
    let lostBall = false;
    for (let i = 0; i < 10; i++) lostBall ||= step(s, DT).lostBall;
    expect(lostBall).toBe(true);
    expect(s.lives).toBe(LIVES);
    expect(s.balls.length).toBe(2);
  });

  it('lets the ball pass through a phantom brick while it is a ghost', () => {
    const s = createLevel(3, new Rng(2), { kind: 'phantom' });
    launch(s);
    const b = s.bricks[0];
    // Find a moment when this brick is a ghost.
    while (solid(s, b)) s.t += 0.1;
    s.t -= DT;
    const ball = s.balls[0];
    Object.assign(ball, { x: b.x + b.w / 2, y: b.y + b.h + 4, vx: 0, vy: -200 });
    step(s, DT);
    expect(s.bricks).toContain(b);
    expect(b.hp).toBe(createLevel(3, new Rng(2), { kind: 'phantom' }).bricks[0].hp);
    expect(ball.vy).toBeLessThan(0);
  });

  it('grows a broken brick back next to a standing one, but not alone', () => {
    const s = createLevel(3, new Rng(2), { kind: 'regrow' });
    launch(s);
    s.balls[0] = { x: W / 2, y: PADDLE_Y - 30, vx: 0, vy: -1 };
    const n = left(s);
    // Break one brick in the middle of the wall: it comes back.
    const mid = s.bricks.find((b) => b.row === 1 && b.col === 3)!;
    Object.assign(mid, { hp: 1, trait: 'plain' });
    const ball = { x: mid.x + mid.w / 2, y: mid.y + mid.h + 5, vx: 0, vy: -100 };
    s.balls.push(ball);
    step(s, DT);
    expect(left(s)).toBe(n - 1);
    s.balls = [{ x: W / 2, y: PADDLE_Y - 30, vx: 0, vy: -1 }];
    let regrew = false;
    for (let t = 0; t < 12 && !regrew; t += DT) {
      s.balls[0].y = PADDLE_Y - 30;
      regrew = step(s, DT).regrew;
    }
    expect(regrew).toBe(true);
    expect(left(s)).toBe(n);
    // A brick with no neighbours left never comes back.
    s.bricks = s.bricks.filter((b) => b === s.bricks[0]);
    s.sprouts = [];
    const lone = s.bricks[0];
    Object.assign(lone, { hp: 1, trait: 'plain' });
    s.balls = [{ x: lone.x + lone.w / 2, y: lone.y + lone.h + 5, vx: 0, vy: -100 }];
    expect(step(s, DT).cleared).toBe(true);
  });

  it('costs a life when the creeping wall reaches the line, and pushes it back up', () => {
    const s = createLevel(3, new Rng(2), { kind: 'creep' });
    launch(s);
    s.drop = DANGER_Y - Math.max(...s.bricks.map((b) => b.y0 + b.h)) - 1;
    s.creepIn = 0;
    const ev = step(s, DT);
    expect(ev.overrun).toBe(true);
    expect(ev.lostLife).toBe(true);
    expect(s.lives).toBe(livesFor(3) - 1);
    expect(Math.max(...s.bricks.map((b) => b.y + b.h))).toBeLessThan(DANGER_Y - 40);
  });

  it('freezes the paddle when a turret bolt hits it', () => {
    const s = createLevel(4, new Rng(2), { kind: 'turrets', twist: null });
    expect(s.bricks.filter((b) => b.trait === 'turret').length).toBeGreaterThanOrEqual(2);
    launch(s);
    s.balls[0] = { x: 20, y: 30, vx: 0, vy: 1 };
    let stunned = false;
    for (let t = 0; t < 8 && !stunned; t += DT) {
      s.target = s.bolts[0]?.x ?? s.px;
      s.balls[0].y = 30;
      stunned = step(s, DT).stunned;
    }
    expect(stunned).toBe(true);
    const px = s.px;
    s.target = px + 80;
    step(s, DT);
    expect(s.px).toBe(px);
  });

  it('has at least 12 well-formed hand-made walls with unique ids', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const p of PACK) {
      expect(p.rows.length, p.id).toBeLessThanOrEqual(9);
      expect(p.min, p.id).toBeLessThanOrEqual(p.max);
      for (const r of p.rows) expect(r, p.id).toMatch(/^[.#TSBGU]{7}$/);
    }
  });

  it('deals at least three hand-made walls at every level, each about the level’s size', () => {
    for (const d of LEVELS) {
      expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
      for (const p of packAt(d)) {
        const s = createLevel(d, new Rng(3), { kind: 'pack', layout: p.id, twist: null });
        const hits = s.bricks.reduce((n, b) => n + (b.trait === 'steel' ? 0 : b.hp), 0);
        expect(left(s), `${p.id} ${d}`).toBeGreaterThanOrEqual(brickCount(d) * 0.6);
        expect(left(s), `${p.id} ${d}`).toBeLessThanOrEqual(brickCount(d) * 1.3);
        expect(hits, `${p.id} ${d}`).toBeGreaterThanOrEqual(brickCount(d));
      }
    }
  });

  it('lets the autopilot clear every hand-made wall at both ends of its range', () => {
    for (const p of PACK)
      for (const d of [p.min, p.max]) expect(clearable(d, { kind: 'pack', layout: p.id, twist: null }), `${p.id} ${d}`).toBe(true);
  });

  for (const locale of ['en', 'fr'] as const)
    it(`keeps every kind, wall and twist name short (${locale})`, () => {
      _setLocaleForTests(locale);
      for (const k of KINDS)
        for (const layout of k.id === 'pack' ? PACK.map((p) => p.id) : [null])
          for (const twist of [null, ...TWISTS]) {
            const v = variantFor(k.id, layout, twist);
            expect(v.name.length, `${k.id} ${layout}`).toBeGreaterThan(0);
            expect(v.name.length, `${k.id} ${layout}`).toBeLessThanOrEqual(18);
            expect(v.blurb!.length, `${k.id} ${layout} ${twist}`).toBeGreaterThan(0);
            expect(v.blurb!.length, `${k.id} ${layout} ${twist}`).toBeLessThanOrEqual(60);
          }
    });
});

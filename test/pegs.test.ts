import { afterEach, describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { pegs } from '../src/games/pegs';
import { variantOf } from '../src/games/pegs/names';
import { PACK, PACK_COLS, PACK_ROWS, packPieces } from '../src/games/pegs/pack';
import {
  aimAt,
  aimPath,
  armourFor,
  BALL_BONUS,
  ballsFor,
  BUCKET_Y,
  createLevel,
  ghost,
  HURRY_S,
  KINDS,
  LAUNCH,
  MAX_AIM,
  packAt,
  shoot,
  SHOT_TIERS,
  step,
  targetsFor,
  targetsLeft,
  TWISTS,
  type Deal,
  type KindId,
  type State,
  type StepEvents,
} from '../src/games/pegs/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

afterEach(() => _setLocaleForTests('en'));

/** Fly the current shot to its end. */
function fly(s: State): StepEvents {
  for (let t = 0; t < 60; t += DT) {
    const ev = step(s, DT);
    if (ev.ended) return ev;
  }
  throw new Error('shot never ended');
}

/** Something on the field moves, so the moment of the shot matters. */
const moving = (s: State) => s.pegs.some((p) => p.orbit || p.slide || p.blink !== undefined);

/**
 * Try a fan of angles (and, on a moving field, a few waits) on copies of the state and take the one
 * that clears the most targets.
 */
function bestShot(s: State, fan = 20): { aim: number; wait: number } {
  let best = { aim: 0, wait: 0 };
  let most = -1;
  for (const wait of moving(s) ? [0, 1, 2] : [0])
    for (let k = -fan; k <= fan; k++) {
      const a = (k / fan) * MAX_AIM;
      const c = structuredClone(s);
      for (let t = 0; t < wait; t += DT) step(c, DT);
      c.aim = a;
      shoot(c);
      const ev = fly(c);
      const v = (targetsLeft(s) - targetsLeft(c)) * 10 + (ev.caught ? 5 : 0) + c.score / 1000;
      if (v > most) [most, best] = [v, { aim: a, wait }];
    }
  return best;
}
const bestAim = (s: State) => bestShot(s).aim;

function autopilot(d: Difficulty, seed: number, kind?: KindId, deal?: Deal) {
  const s = createLevel(d, new Rng(seed), kind, deal);
  for (;;) {
    const { aim, wait } = bestShot(s, moving(s) ? 9 : 14);
    for (let t = 0; t < wait; t += DT) step(s, DT);
    s.aim = aim;
    shoot(s);
    const ev = fly(s);
    if (ev.cleared) return { s, win: true };
    if (ev.over) return { s, win: false };
  }
}

/** The autopilot clears at least one of a few seeds. */
const clearable = (d: Difficulty, kind: KindId, deal?: Deal) => [11, 12, 13, 14].some((seed) => autopilot(d, seed, kind, deal).win);

describe('pegs rules', () => {
  it('deals the same field from the same seed, at every level', () => {
    for (const d of LEVELS)
      for (const seed of [5, 6, 7]) {
        expect(createLevel(d, new Rng(seed)), `${d} ${seed}`).toEqual(createLevel(d, new Rng(seed)));
        const a = mountGame(pegs, d, seed);
        const b = mountGame(pegs, d, seed);
        expect(a.variant).toEqual(b.variant);
        a.inst.destroy?.();
        b.inst.destroy?.();
      }
    expect(createLevel(2, new Rng(5)).pegs).not.toEqual(createLevel(2, new Rng(6)).pegs);
  });

  it('gets harder: more targets, fewer balls, a smaller and faster bucket, more armour', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = createLevel((d - 1) as Difficulty, new Rng(1), 'scatter', { twist: null });
      const hi = createLevel(d, new Rng(1), 'scatter', { twist: null });
      expect(hi.pegs.filter((p) => p.target).length).toBeGreaterThan(lo.pegs.filter((p) => p.target).length);
      expect(hi.balls).toBeLessThanOrEqual(lo.balls);
      expect(hi.bucketW).toBeLessThan(lo.bucketW);
      expect(Math.abs(hi.bucketV)).toBeGreaterThan(Math.abs(lo.bucketV));
      expect(hi.pegs.filter((p) => p.hp > 1).length).toBe(armourFor(d));
    }
    expect(createLevel(1, new Rng(1)).pegs.filter((p) => p.target).length).toBe(targetsFor(1));
  });

  it('stacks a twist from Expert up, never below', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      expect(createLevel(3, new Rng(seed)).twist).toBeNull();
      const t = createLevel(5, new Rng(seed)).twist;
      expect(t).not.toBeNull();
      seen.add(t!);
    }
    expect(seen.size).toBe(TWISTS.length);
  });

  it('aims within the cone and draws a short guide from the launcher', () => {
    const s = createLevel(1, new Rng(2));
    aimAt(s, LAUNCH.x - 500, LAUNCH.y); // far to the side, level with the launcher
    expect(s.aim).toBe(-MAX_AIM);
    aimAt(s, LAUNCH.x, LAUNCH.y + 100);
    expect(s.aim).toBe(0);
    const path = aimPath(s);
    expect(path.length).toBeGreaterThan(2);
    expect(path.at(-1)!.y).toBeGreaterThan(LAUNCH.y);
  });

  it('removes hit pegs only once the ball leaves play', () => {
    const s = createLevel(1, new Rng(3));
    s.aim = bestAim(s);
    shoot(s);
    let lit = 0;
    for (let t = 0; t < 30 && s.flying; t += DT) {
      step(s, DT);
      if (s.flying) lit = Math.max(lit, s.pegs.filter((p) => p.lit && !p.gone).length);
    }
    expect(lit).toBeGreaterThan(0);
    expect(s.pegs.filter((p) => p.lit && !p.gone).length).toBe(0);
  });

  it('gives the ball back when it lands in the bucket', () => {
    const s = createLevel(1, new Rng(4));
    s.pegs = [];
    s.bucketV = 0;
    s.bucketX = LAUNCH.x;
    s.aim = 0; // straight down into the parked bucket
    shoot(s);
    const ev = fly(s);
    expect(ev.caught).toBe(true);
    expect(s.balls).toBe(ballsFor(1));
    expect(s.by).toBeLessThan(BUCKET_Y + 10);
  });

  it('is cleared by an autopilot at every level, with the ball bonus', () => {
    for (const d of LEVELS) {
      const runs = [1, 2, 3, 4].map((k) => autopilot(d, k * 13 + d));
      const wins = runs.filter((r) => r.win).length;
      expect(wins, `level ${d}`).toBeGreaterThanOrEqual(d <= 2 ? 3 : 2);
      for (const r of runs.filter((x) => x.win)) expect(r.s.score).toBeGreaterThanOrEqual(r.s.balls * BALL_BONUS);
    }
  });

  it('is lost when every ball misses', () => {
    const s = createLevel(5, new Rng(6), 'scatter', { twist: null });
    let ev: StepEvents | null = null;
    while (!ev?.over) {
      s.aim = MAX_AIM; // hug the wall and drop out
      s.bucketX = 20;
      s.bucketV = 0;
      shoot(s);
      ev = fly(s);
      expect(ev.cleared).toBe(false);
    }
    expect(s.balls).toBe(0);
    expect(targetsLeft(s)).toBeGreaterThan(0);
  });

  it('deals different kinds across seeds, each named on the start gate', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBeGreaterThanOrEqual(8);
    const m = mountGame(pegs, 4, 3);
    expect(m.variant).toEqual(variantOf(createLevel(4, new Rng(3))));
    m.inst.destroy?.();
  });

  for (const locale of ['en', 'fr'] as const)
    it(`keeps every kind, field and twist name short (${locale})`, () => {
      _setLocaleForTests(locale);
      const levels = [
        ...KINDS.filter((k) => k.id !== 'pack').map((k) => ({ kind: k.id, field: '' })),
        ...PACK.map((f) => ({ kind: 'pack' as const, field: f.id })),
      ];
      for (const l of levels)
        for (const twist of [null, ...TWISTS])
          for (const wind of [-1, 1]) {
            const v = variantOf({ ...l, twist, wind });
            expect(v.name.length, v.id).toBeLessThanOrEqual(18);
            expect(v.blurb.length, v.id).toBeGreaterThan(0);
            expect(v.blurb.length, `${v.id} ${v.blurb}`).toBeLessThanOrEqual(60);
          }
    });

  it('deals every kind with the same targets, and the generated ones with the same pegs', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const s = createLevel(d, new Rng(7), id);
        expect(s.kind).toBe(id);
        expect(s.pegs.filter((p) => p.target).length, `${id} ${d}`).toBe(targetsFor(d));
        const want = id === 'pack' ? s.pegs.length : createLevel(d, new Rng(7), 'scatter').pegs.length;
        expect(s.pegs.length, `${id} ${d}`).toBe(want);
      }
  });

  it('lets the autopilot clear every kind at both ends of its levels', () => {
    for (const d of [2, 3, 5] as const)
      // At the level a kind first shows up, and at the top.
      for (const k of kindsAt(d, KINDS).filter((o) => d === 5 || d === ('min' in o ? o.min : 1)))
        expect(clearable(d, k.id, { twist: null }), `${k.id} level ${d}`).toBe(true);
  });

  it('lets the autopilot clear Master with each twist', () => {
    for (const twist of TWISTS) expect(clearable(5, 'scatter', { twist }), twist).toBe(true);
  });

  it('gives each kind its twist: bumpers, spinning wheels, bombs, armour', () => {
    expect(createLevel(3, new Rng(1), 'rings').bumpers.length).toBe(3);
    const w = createLevel(3, new Rng(1), 'wheels');
    const spinner = w.pegs.find((p) => p.orbit)!;
    const at = { x: spinner.x, y: spinner.y };
    step(w, 0.5);
    expect(Math.hypot(spinner.x - at.x, spinner.y - at.y)).toBeGreaterThan(5);
    const bombs = (k: KindId) => createLevel(3, new Rng(1), k).pegs.filter((p) => p.trait === 'bomb').length;
    expect(bombs('mines')).toBeGreaterThan(bombs('scatter'));
    const f = createLevel(3, new Rng(1), 'fortress');
    expect(f.pegs.filter((p) => p.hp > 1).length).toBe(Math.ceil(targetsFor(3) / 2));
    expect(f.pegs.filter((p) => p.target).every((p) => p.y >= 230)).toBe(true);
  });

  it('slides the rows of a drifting field the opposite ways', () => {
    const s = createLevel(3, new Rng(1), 'drift');
    const x0 = s.pegs.map((p) => p.x);
    step(s, 0.4);
    const moved = s.pegs.map((p, i) => p.x - x0[i]);
    expect(moved.some((m) => m > 2)).toBe(true);
    expect(moved.some((m) => m < -2)).toBe(true);
    for (const p of s.pegs) expect(p.x).toBeGreaterThan(0);
  });

  it('warps the ball from one portal to its twin', () => {
    const s = createLevel(3, new Rng(1), 'portals');
    expect(s.portals.length).toBe(2);
    const [a, b] = s.portals;
    s.pegs = [];
    s.flying = true;
    s.bx = a.x;
    s.by = a.y - 8;
    s.vx = 0;
    s.vy = 120;
    let warped = -1;
    for (let t = 0; t < 0.5 && warped < 0; t += DT) warped = step(s, DT).warped;
    expect(warped).toBe(0);
    expect(Math.hypot(s.bx - b.x, s.by - b.y)).toBeLessThan(10);
  });

  it('lets the ball pass through a blinking peg in its ghost phase', () => {
    const s = createLevel(4, new Rng(1), 'blink', { twist: null });
    expect(s.pegs.filter((p) => p.target).every((p) => p.blink !== undefined)).toBe(true);
    const p = { x: LAUNCH.x, y: 160, target: true, trait: 'plain' as const, hp: 1, orbit: null, blink: 0, lit: false, gone: false };
    const { blink: _, ...still } = p;
    s.pegs = [p, { ...still, x: 20, y: 380 }];
    s.bucketX = 280;
    s.bucketV = 0;
    // Find a moment when the peg is a ghost and fire straight through it.
    while (!ghost(s, p)) step(s, DT);
    s.aim = 0;
    shoot(s);
    for (let t = 0; t < 0.4; t += DT) step(s, DT);
    expect(p.lit).toBe(false);
    expect(s.by).toBeGreaterThan(p.y);
    // Once solid again, it is hit.
    fly(s);
    while (ghost(s, p)) step(s, DT);
    s.aim = 0;
    shoot(s);
    fly(s);
    expect(p.gone).toBe(true);
  });

  it('moves the orange pegs between shots on a restless field', () => {
    const s = createLevel(3, new Rng(2), 'restless', { twist: null });
    const before = s.pegs.map((p) => p.target);
    s.aim = MAX_AIM; // a miss down the wall
    s.bucketX = 20;
    s.bucketV = 0;
    shoot(s);
    const ev = fly(s);
    expect(ev.shifted).toBeGreaterThan(0);
    expect(s.pegs.map((p) => p.target)).not.toEqual(before);
    expect(s.pegs.filter((p) => p.target).length).toBe(targetsFor(3));
    const again = createLevel(3, new Rng(2), 'restless', { twist: null });
    again.aim = MAX_AIM;
    again.bucketX = 20;
    again.bucketV = 0;
    shoot(again);
    fly(again);
    expect(again.pegs.map((p) => p.target)).toEqual(s.pegs.map((p) => p.target));
  });

  it('fires by itself when the aim clock runs out (hurry)', () => {
    const s = createLevel(5, new Rng(1), 'scatter', { twist: 'hurry' });
    expect(s.hurry).toBe(HURRY_S);
    let auto = false;
    for (let t = 0; t < HURRY_S + 0.2 && !auto; t += DT) auto = step(s, DT).autoShot;
    expect(auto).toBe(true);
    expect(s.flying).toBe(true);
    fly(s);
    expect(s.aimLeft).toBe(HURRY_S);
  });

  it('pushes the ball sideways in the wind, and drops it faster when heavy', () => {
    const calm = createLevel(4, new Rng(1), 'scatter', { twist: null });
    const windy = createLevel(4, new Rng(1), 'scatter', { twist: 'wind' });
    const heavy = createLevel(4, new Rng(1), 'scatter', { twist: 'heavy' });
    const tight = createLevel(4, new Rng(1), 'scatter', { twist: 'tight' });
    expect(Math.abs(windy.wind)).toBeGreaterThan(0);
    expect(heavy.gravity).toBeGreaterThan(calm.gravity);
    expect(tight.bucketW).toBeLessThan(calm.bucketW);
    const end = (s: State) => aimPath(s, 0.25).at(-1)!;
    for (const s of [calm, windy, heavy]) s.pegs = [];
    expect(Math.sign(end(windy).x - end(calm).x)).toBe(Math.sign(windy.wind));
    expect(end(heavy).y).toBeGreaterThan(end(calm).y);
    const armour = createLevel(4, new Rng(1), 'scatter', { twist: 'armour' });
    expect(armour.pegs.filter((p) => p.hp > 1).length).toBe(armourFor(4) + 3);
  });

  it('cracks armour on the first hit and lights it on the second', () => {
    const s = createLevel(1, new Rng(4));
    s.pegs = [{ x: LAUNCH.x + 6, y: 160, target: true, trait: 'plain', hp: 2, orbit: null, lit: false, gone: false }];
    s.bucketX = 20;
    s.bucketV = 0;
    s.aim = 0;
    shoot(s);
    fly(s);
    expect(s.pegs[0].gone).toBe(false);
    expect(s.pegs[0].hp).toBe(1);
    shoot(s);
    const ev = fly(s);
    expect(s.pegs[0].gone).toBe(true);
    expect(ev.cleared).toBe(true);
  });

  it('kicks the ball off a bumper', () => {
    const s = createLevel(1, new Rng(4));
    s.pegs = [];
    s.bumpers = [{ x: LAUNCH.x, y: 200 }];
    s.aim = 0;
    shoot(s);
    let bumped = false;
    for (let t = 0; t < 2 && !bumped; t += DT) bumped = step(s, DT).bumps.length > 0;
    expect(bumped).toBe(true);
    expect(s.vy).toBeLessThan(-200);
    expect(s.vx).not.toBe(0);
  });

  it('a big combo shot widens the bucket, then sets off a blast and gives a free ball', () => {
    const s = createLevel(3, new Rng(2), 'mines');
    for (const p of s.pegs) if (!p.target) p.trait = 'bomb';
    s.aim = bestAim(s);
    shoot(s);
    const unlocked: string[] = [];
    let wide = 0;
    let free = 0;
    for (let t = 0; t < 30 && s.flying; t += DT) {
      const ev = step(s, DT);
      for (const u of ev.unlocks) unlocked.push(u.power);
      free += ev.free;
      if (s.flying) wide = Math.max(wide, s.bucketW);
    }
    expect(s.hits).toBeGreaterThanOrEqual(SHOT_TIERS[2]);
    expect(unlocked.slice(0, 3)).toEqual(['bucket', 'blast', 'ball']);
    expect(wide).toBeGreaterThan(s.bucketW0);
    expect(s.bucketW).toBe(s.bucketW0);
    expect(free).toBeGreaterThanOrEqual(1);
  });

  it('gives a ball back for a gold peg', () => {
    const s = createLevel(1, new Rng(4));
    s.pegs = [
      { x: LAUNCH.x, y: 160, target: false, trait: 'gold', hp: 1, orbit: null, lit: false, gone: false },
      { x: 20, y: 300, target: true, trait: 'plain', hp: 1, orbit: null, lit: false, gone: false },
    ];
    s.balls = 5;
    s.bucketX = 280;
    s.bucketV = 0;
    s.aim = 0;
    shoot(s);
    const ev = fly(s);
    expect(ev.lost).toBe(true);
    expect(s.balls).toBe(5); // one lost, one given back
  });
});

describe('pegs hand-made fields', () => {
  it('has at least 12 well-formed fields, with unique ids', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((f) => f.id)).size).toBe(PACK.length);
    for (const f of PACK) {
      expect(f.rows.length, f.id).toBe(PACK_ROWS);
      expect(f.min, f.id).toBeLessThanOrEqual(f.max);
      for (const row of f.rows) {
        expect(row.length, `${f.id} ${row}`).toBe(f.sym ? 15 : PACK_COLS);
        expect(row, f.id).toMatch(/^[.oX#*+B]+$/);
        // Mirrored halves meet at the centre column: it can't touch its neighbour.
        expect(!f.sym || row[13] === '.' || row[14] === '.', `${f.id} ${row}`).toBe(true);
      }
    }
  });

  it('never lets two pieces of a field overlap', () => {
    for (const f of PACK)
      for (const flip of [false, true]) {
        const ps = packPieces(f, flip);
        for (let i = 0; i < ps.length; i++)
          for (let j = i + 1; j < ps.length; j++)
            expect(Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y), `${f.id} ${i} ${j}`).toBeGreaterThanOrEqual(20);
      }
  });

  it('deals at least three fields at every level, each with the level’s targets', () => {
    for (const d of LEVELS) {
      expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
      for (const f of packAt(d)) {
        const s = createLevel(d, new Rng(3), 'pack', { field: f.id });
        expect(s.field).toBe(f.id);
        expect(s.pegs.filter((p) => p.target).length, `${f.id} ${d}`).toBe(targetsFor(d));
      }
    }
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed++) seen.add(createLevel(3, new Rng(seed), 'pack').field);
    expect(seen.size).toBe(packAt(3).length);
  });

  it('lets the autopilot clear every field at the top of its range', () => {
    for (const f of PACK) expect(clearable(f.max, 'pack', { field: f.id, twist: null }), f.id).toBe(true);
  });
});

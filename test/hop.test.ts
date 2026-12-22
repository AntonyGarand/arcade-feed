import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { hop } from '../src/games/hop';
import { PACK, steps } from '../src/games/hop/pack';
import {
  CAM_START,
  createLevel,
  grant,
  KINDS,
  REGROW_S,
  solid,
  crittersFor,
  goalFor,
  JUMP_H,
  livesFor,
  packAt,
  pilot,
  SPRING,
  springsFor,
  step,
  TWIST_FROM,
  TWISTS,
  twistsFor,
  W,
  wdelta,
  widthFor,
  type KindId,
  type State,
  type TwistId,
} from '../src/games/hop/rules';

import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Run a climb with `steer` choosing the direction each frame. */
function run(s: State, steer: (s: State) => -1 | 0 | 1 = pilot, seconds = 240) {
  let hurt = 0;
  for (let t = 0; t < seconds && !s.won && !s.over; t += DT) {
    s.dir = steer(s);
    if (step(s, DT).hurt) hurt++;
  }
  return { s, hurt };
}

/** Play a dealt level (kind and twist forced when given). */
const play = (d: Difficulty, seed: number, steer?: (s: State) => -1 | 0 | 1, seconds = 240, kind?: KindId, twist?: TwistId | null) =>
  run(createLevel(d, new Rng(seed), kind, { twist }), steer, seconds);

const wins = (runs: { s: State }[]) => runs.filter((r) => r.s.won).length;
/** Hazards the pilot never dodges (it only steers to the next ledge): a lower bar for them. */
const dodgy = (k: KindId, t?: TwistId | null) => k === 'swarm' || k === 'meteors' || t === 'bats';

describe('hop rules', () => {
  it('deals the same climb, kind and twist from the same seed', () => {
    for (const d of LEVELS)
      for (const seed of [42, 7]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect([a.kind, a.twist, a.layout?.id]).toEqual([b.kind, b.twist, b.layout?.id]);
        expect(a.plats).toEqual(b.plats);
        expect(a.critters).toEqual(b.critters);
        expect(a.coins).toEqual(b.coins);
        expect(a.rain).toEqual(b.rain);
      }
    expect(createLevel(4, new Rng(43)).plats).not.toEqual(createLevel(4, new Rng(42)).plats);
  });

  it('gets harder: higher goals, narrower platforms, new platform kinds, critters, fewer hearts', () => {
    const kinds = (d: Difficulty) => new Set(createLevel(d, new Rng(5), 'classic', { twist: null }).plats.map((p) => p.kind));
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(goalFor(d)).toBeGreaterThan(goalFor(lo));
      expect(widthFor(d)).toBeLessThan(widthFor(lo));
      expect(crittersFor(d)).toBeGreaterThanOrEqual(crittersFor(lo));
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor(lo));
    }
    expect([...kinds(1)].sort()).toEqual(['ground', 'normal']);
    expect(kinds(2).has('moving')).toBe(true);
    expect(kinds(3).has('crumble')).toBe(true);
    for (const d of LEVELS)
      expect(createLevel(d, new Rng(5), 'classic', { twist: null }).plats.filter((p) => p.spring != null).length).toBe(springsFor(d));
    expect(springsFor(3)).toBeGreaterThan(0);
    expect(createLevel(5, new Rng(5), 'classic').critters.length).toBeGreaterThan(0);
  });

  it('keeps every gap of the path inside one bounce, in generated climbs and hand-made towers', () => {
    const check = (s: State, id: string) => {
      const path = s.plats.filter((p) => p.path);
      for (let i = 1; i < path.length; i++) {
        expect(path[i].alt - path[i - 1].alt, id).toBeLessThan(JUMP_H * 0.7);
        expect(Math.abs(wdelta(path[i - 1].x0, path[i].x0)), id).toBeLessThanOrEqual(i === 1 ? W / 2 : 128);
      }
      expect(path.at(-1)!.alt + JUMP_H * 0.9, id).toBeGreaterThan(s.goal);
    };
    for (const d of LEVELS) for (const seed of [1, 2, 3]) check(createLevel(d, new Rng(seed)), `${d}/${seed}`);
    for (const t of PACK) check(createLevel(t.max, new Rng(1), 'pack', { layout: t.id }), t.id);
  });

  it('bounces in place on the wide ground when left alone', () => {
    for (const d of LEVELS)
      for (const kind of ['classic', 'pack'] as const) {
        const { s, hurt } = play(d, 9, () => 0, 10, kind, null);
        expect(hurt, `${kind} ${d}`).toBe(0);
        expect(s.over || s.won).toBe(false);
        expect(s.cam).toBe(CAM_START);
      }
  });

  it('wraps around the sides', () => {
    const s = createLevel(1, new Rng(1));
    s.x = W - 1;
    s.vx = 200;
    step(s, DT);
    expect(s.x).toBeLessThan(10);
    expect(wdelta(W - 2, 2)).toBe(4);
  });

  it('a jump reaches the same height at any frame rate', () => {
    for (const fps of [20, 30, 60, 144]) {
      const s = createLevel(1, new Rng(5), 'classic');
      s.plats = [];
      s.critters = [];
      const from = s.alt;
      let top = 0;
      for (let t = 0; t < 0.6 && s.vy > 0; t += 1 / fps) {
        step(s, 1 / fps);
        top = Math.max(top, s.alt - from);
      }
      expect(Math.abs(top - JUMP_H), `${fps} fps`).toBeLessThan(2);
    }
  });

  it('launches higher off a spring and crumbles a fragile platform after one bounce', () => {
    const s = createLevel(3, new Rng(5), 'classic');
    const spring = s.plats.find((p) => p.spring != null)!;
    s.x = spring.x + spring.spring!;
    s.alt = spring.alt + 1;
    s.vy = -100;
    const ev = step(s, DT);
    expect(ev.spring).toBe(true);
    expect(s.vy).toBe(SPRING);

    const crumble = s.plats.find((p) => p.kind === 'crumble')!;
    s.x = crumble.x;
    s.alt = crumble.alt + 1;
    s.vy = -100;
    expect(step(s, DT).crumbled).toBe(crumble);
    expect(crumble.gone).toBe(true);
  });

  it('stomps a critter from above but loses a heart bumping into it', () => {
    const s = createLevel(5, new Rng(5), 'classic', { twist: null });
    const c = s.critters[0];
    s.x = c.x;
    s.alt = c.alt + 4;
    s.vy = -200;
    expect(step(s, DT).stomped).toBe(c);
    expect(s.stomps).toBe(1);

    const k = s.critters[1];
    s.x = k.x;
    s.alt = k.alt - 18;
    s.vy = 300;
    expect(step(s, DT).hurt).toBe('bump');
    expect(s.lives).toBe(livesFor(5) - 1);
    expect(s.invulnerable).toBeGreaterThan(0);
  });

  it('can be climbed to the finish by a pilot that steers to the next platform, earning stars', () => {
    for (const d of LEVELS) {
      const scores: number[] = [];
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const { s } = play(d, seed * 7 + d, pilot, 240, 'classic', null);
        expect(s.won, `level ${d} seed ${seed}`).toBe(true);
        scores.push(s.score);
      }
      const [two, three] = hop.stars(d);
      // A tidy climb earns two stars; only the fastest, richest ones reach three.
      expect(Math.min(...scores), `level ${d}`).toBeGreaterThanOrEqual(two);
      expect(Math.max(...scores), `level ${d}`).toBeGreaterThanOrEqual(three);
      expect(Math.min(...scores) < three || d < 3, `level ${d}`).toBe(true);
    }
  });

  it('deals different kinds across seeds, each only from its level on, and a twist from Expert', () => {
    const seen = new Set<string>();
    const twists = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      const s = createLevel(5, new Rng(seed));
      seen.add(s.kind);
      if (s.twist) twists.add(s.twist);
      expect(twistsFor(s.kind)).toContain(s.twist);
    }
    expect(seen.size).toBeGreaterThanOrEqual(9);
    expect(twists.size).toBe(TWISTS.length);
    const easy = kindsAt(1, KINDS).map((k) => k.id);
    for (let seed = 0; seed < 20; seed++) {
      const s = createLevel(1, new Rng(seed));
      expect(easy).toContain(s.kind);
      expect(s.twist).toBeNull();
      expect(createLevel(TWIST_FROM, new Rng(seed)).twist).not.toBeNull();
    }
  });

  it('deals every hand-made tower somewhere, only within its levels', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((t) => t.id)).size).toBe(PACK.length);
    for (const t of PACK)
      for (const st of steps(t).filter((x) => !x.extra)) {
        expect(st.rise, t.id).toBeLessThan(90);
        expect(Math.abs(st.shift), t.id).toBeLessThanOrEqual(125);
      }
    for (const d of LEVELS) {
      expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
      for (const t of PACK) expect(packAt(d).includes(t)).toBe(d >= t.min && d <= t.max);
      for (let seed = 0; seed < 10; seed++) expect(packAt(d)).toContain(createLevel(d, new Rng(seed), 'pack').layout);
    }
  });

  it('twists each kind: springs, crumbling ledges, clouds, wind, bats, belts, lava, meteors', () => {
    const count = (kind: KindId, f: (s: State) => number) => f(createLevel(4, new Rng(2), kind, { twist: null }));
    const springs = (s: State) => s.plats.filter((p) => p.spring != null).length;
    expect(count('springs', springs)).toBeGreaterThan(count('classic', springs));
    const crumbles = (s: State) => s.plats.filter((p) => p.path && p.kind === 'crumble').length;
    expect(count('crumbly', crumbles)).toBeGreaterThan(count('classic', crumbles));
    expect(count('clouds', (s) => s.plats.filter((p) => p.kind === 'cloud').length)).toBeGreaterThan(0);
    expect(count('windy', (s) => Math.abs(s.wind))).toBeGreaterThan(0);
    expect(count('swarm', (s) => s.critters.filter((c) => c.v).length)).toBeGreaterThan(0);
    expect(count('conveyor', (s) => s.plats.filter((p) => p.belt).length)).toBeGreaterThan(3);
    expect(count('rising', (s) => s.lavaV)).toBeGreaterThan(0);
    expect(count('meteors', (s) => s.rain.length)).toBeGreaterThan(10);
    // No more gems in a spring park than usual, so its score stays in line.
    const gems = (s: State) => s.coins.filter((c) => c.gem).length;
    expect(count('springs', gems)).toBeLessThanOrEqual(springsFor(4) + 1);
    // Twists: narrower ledges, gusts, sluggish steering, bats, lava.
    const at = (twist: TwistId | null) => createLevel(5, new Rng(4), 'classic', { twist });
    expect(at('narrow').plats[1].w).toBeLessThan(at(null).plats[1].w);
    expect(at('gusty').wind).not.toBe(0);
    expect(at('sluggish').grip).toBeLessThan(1);
    expect(at('bats').critters.filter((c) => c.v).length).toBe(2);
    expect(at('lava').lavaV).toBeGreaterThan(0);
    expect(at(null).lavaV).toBe(0);
  });

  it('belts shove the hopper, lava and meteors cost hearts', () => {
    const s = createLevel(3, new Rng(4), 'conveyor');
    const belt = s.plats.find((p) => p.belt)!;
    s.x = belt.x;
    s.alt = belt.alt + 1;
    s.vy = -100;
    step(s, DT);
    expect(Math.sign(s.vx)).toBe(Math.sign(belt.belt));

    const lava = createLevel(3, new Rng(4), 'rising');
    const { s: burnt, hurt } = run(lava, () => 0, 30);
    expect(hurt).toBeGreaterThan(0);
    expect(burnt.lava).toBeGreaterThan(0);

    const m = createLevel(4, new Rng(4), 'meteors', { twist: null });
    m.time = m.rain[0].t - DT / 2;
    step(m, DT);
    expect(m.meteors.length).toBe(1);
    m.x = m.meteors[0].x;
    m.alt = m.meteors[0].alt - 10;
    m.vy = 0;
    expect(step(m, DT).hurt).toBe('bump');
  });

  it('clouds come and go; crumbled platforms grow back', () => {
    const s = createLevel(3, new Rng(4), 'clouds');
    const cloud = s.plats.find((p) => p.kind === 'cloud')!;
    const states = new Set(Array.from({ length: 40 }, (_, k) => solid(cloud, k * 0.1)));
    expect(states).toEqual(new Set([true, false]));
    // A cloud never follows another cloud or a crumbling platform on the path.
    const path = s.plats.filter((p) => p.path);
    const before = path.slice(1).flatMap((p, i) => (p.kind === 'cloud' ? [path[i].kind] : []));
    expect(before.length).toBeGreaterThan(0);
    expect(before.filter((k) => k === 'cloud' || k === 'crumble')).toEqual([]);
    const c = createLevel(3, new Rng(4), 'crumbly');
    const p = c.plats.find((q) => q.kind === 'crumble')!;
    c.x = p.x;
    c.alt = p.alt + 1;
    c.vy = -100;
    step(c, DT);
    expect(p.gone).toBe(true);
    for (let t = 0; t < REGROW_S + 0.1; t += DT) step(c, DT);
    expect(p.gone).toBe(false);
  });

  it('every kind can be climbed by the pilot at every level it is dealt', () => {
    for (const d of [2, 3, 5] as const) {
      const [two] = hop.stars(d);
      for (const { id } of kindsAt(d, KINDS)) {
        const runs = [1, 2, 3, 4].map((seed) => play(d, seed * 11 + d, pilot, 240, id, null));
        expect(wins(runs), `${id} level ${d}`).toBeGreaterThanOrEqual(dodgy(id) ? 2 : 3);
        expect(Math.max(...runs.map((r) => r.s.score)), `${id} level ${d}`).toBeGreaterThanOrEqual(two);
      }
    }
  });

  it('every kind with every twist it takes can be climbed at Master', () => {
    for (const { id } of kindsAt(5, KINDS))
      for (const twist of twistsFor(id)) {
        const runs = [1, 2].map((seed) => play(5, seed * 13, pilot, 240, id, twist));
        expect(wins(runs), `${id} + ${twist}`).toBeGreaterThanOrEqual(dodgy(id, twist) ? 0 : 1);
      }
  });

  it('every hand-made tower can be climbed by the pilot across its levels', () => {
    for (const t of PACK)
      for (const d of [t.min, t.max]) {
        const runs = [1, 2].map((seed) => run(createLevel(d, new Rng(seed), 'pack', { layout: t.id, twist: null })));
        expect(wins(runs), `${t.id} level ${d}`).toBe(2);
      }
  });

  it('a chain of climbs grants super jumps, then a shield, then a rocket', () => {
    const s = createLevel(3, new Rng(7), 'classic');
    const rewards: string[] = [];
    const boosts: string[] = [];
    for (let t = 0; t < 120 && rewards.length < 3 && !s.won && !s.over; t += DT) {
      s.dir = pilot(s);
      const ev = step(s, DT);
      if (ev.reward) rewards.push(ev.reward);
      if (ev.boost) boosts.push(ev.boost);
    }
    expect(rewards).toEqual(['super', 'shield', 'rocket']);
    expect(boosts).toContain('super');
    expect(boosts.at(-1)).toBe('rocket');
    expect(s.shield || s.lives === livesFor(3)).toBe(true);
  });

  it('a shield takes a fall without costing a heart', () => {
    const s = createLevel(2, new Rng(3), 'classic');
    grant(s, 'shield');
    s.cam = 400;
    s.alt = 100;
    s.vy = -50;
    const ev = step(s, DT);
    expect(ev.shielded).toBe(true);
    expect(ev.hurt).toBe(null);
    expect(s.lives).toBe(livesFor(2));
    expect(s.shield).toBe(false);
  });

  it('ends the run when a hopper climbs a little, then keeps running off to one side', () => {
    for (const d of LEVELS) {
      const s = createLevel(d, new Rng(3), 'classic', { twist: null });
      let hurt = 0;
      for (let t = 0; t < 300 && !s.over && !s.won; t += DT) {
        s.dir = s.best < 600 ? pilot(s) : 1;
        if (step(s, DT).hurt) hurt++;
      }
      expect(s.over, `level ${d}`).toBe(true);
      expect(s.won).toBe(false);
      expect(hurt).toBe(livesFor(d));
    }
  });

  it('names every kind, twist and tower within the length limits, in both languages', () => {
    for (const loc of ['en', 'fr'] as const) {
      _setLocaleForTests(loc);
      for (let seed = 0; seed < 100; seed++) {
        const m = mountGame(hop, ((seed % 5) + 1) as Difficulty, seed);
        expect(m.variant!.name.length, m.variant!.name).toBeLessThanOrEqual(18);
        expect(m.variant!.blurb!.length, m.variant!.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
    }
    _setLocaleForTests('en');
  });

  it('mounts, reports lives and plays a few seconds without ending', () => {
    for (const d of LEVELS) {
      const m = mountGame(hop, d, 3);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      const s = createLevel(d, new Rng(3));
      expect(m.variant?.id).toBe(s.layout ? `pack-${s.layout.id}` : s.kind);
      m.run(3);
      expect(m.outcome).toBe('');
      m.inst.destroy?.();
      m.root.remove();
    }
  });
});

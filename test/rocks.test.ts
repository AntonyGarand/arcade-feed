import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { rocks as def, variantOf } from '../src/games/rocks';
import { PACK } from '../src/games/rocks/pack';
import {
  angleTo,
  bigFor,
  BOMB_R,
  COMBO_TIERS,
  CORE_R,
  createLevel,
  grant,
  H,
  JAM_S,
  KINDS,
  type KindId,
  layoutsAt,
  LIFE_BONUS,
  livesFor,
  MINE_BLAST,
  MOTHER_HP,
  parFor,
  type Power,
  ROCK_R,
  rockPoints,
  type State,
  step,
  targetsLeft,
  TOUCH_THRUST,
  TWISTS,
  type TwistId,
  twistsFor,
  UFO_R,
  W,
  worth,
  wrapD,
} from '../src/games/rocks/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/**
 * Steer like a player holding a finger down: point at the nearest rock's lead position (close to the
 * ship, so it doesn't thrust), or far away from a rock that gets too close (so it thrusts clear).
 */
function pilot(s: State) {
  if (!s.alive) {
    s.pointer = null;
    return;
  }
  // Keep clear of a gravity well's core.
  if (s.well) {
    const dx = wrapD(s.x, s.well.x, W);
    const dy = wrapD(s.y, s.well.y, H);
    const n = Math.hypot(dx, dy) || 1;
    if (n < 55) {
      s.pointer = { x: s.x - (dx / n) * 200, y: s.y - (dy / n) * 200 };
      return;
    }
  }
  let best = null as null | { dx: number; dy: number; d: number; r: number; vx: number; vy: number };
  const targets = [
    ...s.rocks.map((r) => ({ x: r.x, y: r.y, r: ROCK_R[r.size], vx: r.vx, vy: r.vy })),
    ...s.mines.map((m) => ({ x: m.x, y: m.y, r: 6, vx: 0, vy: 0 })),
    ...(s.ufo ? [{ x: s.ufo.x, y: s.ufo.y, r: UFO_R, vx: s.ufo.vx, vy: 0 }] : []),
  ];
  for (const r of targets) {
    const dx = wrapD(s.x, r.x, W);
    const dy = wrapD(s.y, r.y, H);
    const d = Math.hypot(dx, dy) - r.r;
    if (!best || d < best.d) best = { dx, dy, d, r: r.r, vx: r.vx, vy: r.vy };
  }
  if (!best) {
    s.pointer = null;
    return;
  }
  const closing = best.dx * (best.vx - s.vx) + best.dy * (best.vy - s.vy) < 0;
  if (best.d < 22 && closing && s.safe <= 0) {
    const n = Math.hypot(best.dx, best.dy) || 1;
    s.pointer = { x: s.x - (best.dx / n) * 200, y: s.y - (best.dy / n) * 200 };
    return;
  }
  // Lead: where the rock will be when a shot gets there.
  const t = Math.hypot(best.dx, best.dy) / 330;
  const lx = best.dx + (best.vx - s.vx * 0.6) * t;
  const ly = best.dy + (best.vy - s.vy * 0.6) * t;
  const n = Math.hypot(lx, ly) || 1;
  const reach = TOUCH_THRUST * (best.d > s.bulletLife * 330 * 0.75 ? 1.5 : 0.5);
  s.pointer = { x: s.x + (lx / n) * reach, y: s.y + (ly / n) * reach };
}

interface Opts {
  kind?: KindId;
  twist?: TwistId | null;
  layout?: string;
  react?: number;
}

/** `react` > 0 plays like a person: the finger only moves every `react` seconds, and lands a bit off. */
function autopilot(d: Difficulty, seed: number, o: Opts = {}) {
  const s = createLevel(d, new Rng(seed), o.kind, { twist: o.twist, layout: o.layout });
  const react = o.react ?? 0;
  const start = worth(s);
  const jitter = new Rng(seed * 7);
  let next = 0;
  for (let t = 0; t < 240; t += DT) {
    if (t >= next) {
      pilot(s);
      next = t + react;
      if (react && s.pointer) {
        const k = (jitter.next() - 0.5) * 50;
        s.pointer = { x: s.pointer.x + k, y: s.pointer.y - k };
      }
    }
    const ev = step(s, DT);
    if (ev.cleared) return { s, win: true, start };
    if (ev.over) return { s, win: false, start };
  }
  return { s, win: false, start };
}

/** At least `need` clears among the first `tries` runs (stops as soon as it has them). */
function clears(need: number, tries: number, run: (k: number) => boolean): boolean {
  let won = 0;
  for (let k = 1; k <= tries && won < need; k++) if (run(k)) won++;
  return won >= need;
}

/** Clears needed out of six autopilot runs: Master may beat even the bot now and then. */
const NEED = (d: Difficulty) => (d === 5 ? 2 : 4);

/** The ship sits still: nothing may hit it before it can react. */
function idleSurvives(s: State, seconds = 1.6) {
  for (let t = 0; t < seconds; t += DT) if (step(s, DT).died) return false;
  return true;
}

describe('rocks rules', () => {
  it('deals the same field from the same seed', () => {
    const a = createLevel(2, new Rng(42), 'belt');
    expect(a.rocks).toEqual(createLevel(2, new Rng(42), 'belt').rocks);
    expect(a.rocks).not.toEqual(createLevel(2, new Rng(43), 'belt').rocks);
    expect(a.rocks.length).toBe(bigFor(2));
    // Nothing starts on top of the ship.
    for (const r of a.rocks) expect(Math.hypot(r.x - W / 2, r.y - H / 2)).toBeGreaterThan(100);
  });

  it('gets harder: more and faster rocks, a shorter combo window, fewer ships at Master', () => {
    const speed = (s: State) => Math.max(...s.rocks.map((r) => Math.hypot(r.vx, r.vy)));
    for (const d of LEVELS.slice(1)) {
      const lo = createLevel((d - 1) as Difficulty, new Rng(1), 'swarm', { twist: null });
      const hi = createLevel(d, new Rng(1), 'swarm', { twist: null });
      expect(hi.rocks.length).toBeGreaterThan(lo.rocks.length);
      expect(speed(hi)).toBeGreaterThan(speed(lo));
      expect(hi.window).toBeLessThan(lo.window);
      expect(livesFor(d)).toBeLessThanOrEqual(livesFor((d - 1) as Difficulty));
    }
    expect(livesFor(5)).toBe(2);
  });

  it('turns, thrusts with inertia, wraps and shoots', () => {
    const s = createLevel(1, new Rng(2), 'belt');
    s.rocks = [];
    s.turn = 1;
    step(s, 0.1);
    expect(s.a).toBeGreaterThan(0);
    s.turn = 0;
    s.thrust = true;
    for (let i = 0; i < 30; i++) step(s, DT);
    s.thrust = false;
    const v = Math.hypot(s.vx, s.vy);
    expect(v).toBeGreaterThan(50);
    step(s, DT);
    expect(Math.hypot(s.vx, s.vy)).toBeGreaterThan(v * 0.9); // still drifting
    for (let i = 0; i < 200; i++) step(s, DT);
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.x).toBeLessThan(W);
    s.fire = true;
    step(s, DT);
    expect(s.bullets.length).toBe(1);
  });

  it('splits a big rock into two medium ones, then small ones', () => {
    const s = createLevel(1, new Rng(3), 'belt');
    s.rocks = [s.rocks[0]];
    Object.assign(s.rocks[0], { x: W / 2, y: H / 2 - 60, vx: 0, vy: 0, spin: 0 });
    s.fire = true;
    for (let i = 0; i < 20 && s.rocks.length === 1; i++) step(s, DT);
    expect(s.rocks.map((r) => r.size)).toEqual([2, 2]);
    expect(s.score).toBe(20);
  });

  it('respawns in the centre with a safe time, and loses on the last life', () => {
    for (const d of [1, 5] as const) {
      const s = createLevel(d, new Rng(4), 'belt', { twist: null });
      let deaths = 0;
      let over = false;
      const spawns: { safe: number; x: number; y: number }[] = [];
      for (let t = 0; t < 120 && !over; t += DT) {
        // Park on the nearest rock.
        const r = s.rocks[0];
        if (s.alive && s.safe <= 0) Object.assign(s, { x: r.x, y: r.y });
        const ev = step(s, DT);
        if (ev.died) deaths++;
        if (ev.respawned) spawns.push({ safe: s.safe, x: s.x, y: s.y });
        over = ev.over;
      }
      expect(over).toBe(true);
      expect(deaths).toBe(livesFor(d));
      expect(spawns.length).toBe(livesFor(d) - 1);
      for (const p of spawns) {
        expect(p.safe).toBeGreaterThan(1);
        expect([p.x, p.y]).toEqual([W / 2, H / 2]);
      }
    }
  });

  it('shots that hit nothing heat the gun until it jams and ends the combo; hits cool it', () => {
    const s = createLevel(3, new Rng(1), 'belt');
    s.rocks[0].size = 1;
    s.rocks = [s.rocks[0]];
    // Parked where no shot goes.
    Object.assign(s.rocks[0], { x: s.x - 120, y: s.y, vx: 0, vy: 0 });
    Object.assign(s, { fire: true, combo: 3, comboLeft: 99 });
    let jammed = 0;
    for (let t = 0; t < 4 && !jammed; t += DT) if (step(s, DT).jammed) jammed = t;
    expect(jammed).toBeGreaterThan(1);
    expect(s.combo).toBe(0);
    s.bullets = [];
    for (let t = 0; t < JAM_S - 0.1; t += DT) step(s, DT);
    expect(s.bullets.length).toBe(0);
    for (let t = 0; t < 0.3; t += DT) step(s, DT);
    expect(s.bullets.length).toBeGreaterThan(0);
    // A hit cools it.
    Object.assign(s, { heat: 0.5, bullets: [] });
    Object.assign(s.rocks[0], { x: s.x, y: s.y - 40 });
    for (let t = 0; t < 0.4 && s.rocks.length; t += DT) step(s, DT);
    expect(s.heat).toBeLessThan(0.45);
  });

  it('spinning on the spot with fire held loses from Hard up, never earns three stars easily below, and aiming does far better', () => {
    const spin = (d: Difficulty, seed: number) => {
      const s = createLevel(d, new Rng(seed));
      Object.assign(s, { turn: 1, fire: true });
      for (let t = 0; t < 90; t += DT) {
        const ev = step(s, DT);
        if (ev.cleared) return { win: true, score: s.score };
        if (ev.over) break;
      }
      return { win: false, score: 0 };
    };
    const seeds = Array.from({ length: 16 }, (_, k) => (k + 1) * 7919);
    for (const d of [1, 3, 4, 5] as const) {
      const spun = seeds.map((k) => spin(d, k));
      const aimed = seeds.map((k) => autopilot(d, k, { react: 0.25 }));
      const won = spun.filter((r) => r.win).length;
      expect(won, `level ${d}`).toBeLessThanOrEqual(d >= 3 ? 7 : 13);
      expect(spun.filter((r) => r.win && r.score >= def.stars(d)[1]).length, `level ${d} ★★★`).toBeLessThanOrEqual(d <= 2 ? 1 : 4);
      expect(aimed.filter((r) => r.win).length, `level ${d} aimed`).toBeGreaterThanOrEqual(won + (d === 5 ? 2 : 4));
    }
  });

  it('is cleared by a touch autopilot at every level, with the star goals in reach but not a given', () => {
    for (const d of LEVELS) {
      const runs = Array.from({ length: 12 }, (_, k) => autopilot(d, (k + 1) * 17 + d));
      const slow = [1, 2, 3, 4, 5, 6].map((k) => autopilot(d, k * 17 + d, { react: 0.35 }));
      // A slower, less precise player still clears most runs below Master.
      expect(slow.filter((r) => r.win).length, `level ${d} slow`).toBeGreaterThanOrEqual(d === 5 ? 1 : 3);
      const wins = runs.filter((r) => r.win);
      expect(wins.length, `level ${d}`).toBeGreaterThanOrEqual(NEED(d) * 2);
      for (const r of wins) expect(r.s.score).toBeGreaterThanOrEqual(r.start + r.s.lives * LIFE_BONUS);
      const [two, three] = def.stars(d);
      const scores = wins.map((r) => r.s.score);
      // The best runs reach three stars, an average one at least two; two never comes for free.
      expect(Math.max(...scores), `level ${d}`).toBeGreaterThanOrEqual(three);
      expect(scores.filter((x) => x >= two).length, `level ${d}`).toBeGreaterThanOrEqual(wins.length / 2);
      expect(two, `level ${d}`).toBeGreaterThan(rockPoints(d) * 1.2);
    }
  });

  it('three stars take more than a perfect bot gets every time at the top levels', () => {
    for (const d of [4, 5] as const) {
      const wins = Array.from({ length: 16 }, (_, k) => autopilot(d, k * 13 + 1)).filter((r) => r.win);
      const three = def.stars(d)[1];
      expect(wins.filter((r) => r.s.score >= three).length, `level ${d}`).toBeLessThan(wins.length);
    }
  });

  it('reports turns, thrust and fire from the keyboard when mounted', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(def, d, 9);
      expect(m.score).toBe(0);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).toMatch(/rock/);
      for (const key of ['ArrowLeft', ' ']) m.inst.onKey!(new KeyboardEvent('keydown', { key }));
      m.run(4);
      expect(m.outcome).toBe('');
      expect(m.score).toBeGreaterThan(0);
      for (const key of ['ArrowLeft', ' ']) m.inst.onKey!(new KeyboardEvent('keyup', { key }));
      expect(m.inst.onKey!(new KeyboardEvent('keydown', { key: 'q' }))).toBe(false);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('has par times that grow with the level', () => {
    for (const d of LEVELS.slice(1)) expect(parFor(d)).toBeGreaterThan(parFor((d - 1) as Difficulty));
    expect(Math.abs(angleTo(0.1, Math.PI * 2 - 0.1))).toBeCloseTo(0.2);
  });

  it('deals the same kind, twist and field from the same seed, and several of each across seeds', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const a = createLevel(4, new Rng(seed));
      const b = createLevel(4, new Rng(seed));
      expect(a.kind).toBe(b.kind);
      expect(a.twist).toBe(b.twist);
      expect(a.layout?.id).toBe(b.layout?.id);
      expect(a.rocks).toEqual(b.rocks);
      expect(a.mines).toEqual(b.mines);
      expect(a.well).toEqual(b.well);
      expect(a.incoming).toEqual(b.incoming);
    }
    const seen = new Set<string>();
    const twists = new Set<string>();
    const layouts = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const s = createLevel(5, new Rng(seed));
      seen.add(s.kind);
      twists.add(String(s.twist));
      if (s.layout) layouts.add(s.layout.id);
    }
    expect(seen.size).toBe(KINDS.length);
    expect([...twists].sort()).toEqual([...TWISTS].sort());
    expect(layouts.size).toBe(layoutsAt(5).length);
    const easy = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const s = createLevel(1, new Rng(seed));
      easy.add(s.kind);
      expect(s.twist).toBeNull();
    }
    expect([...easy].sort()).toEqual(['belt', 'pack', 'swarm']);
  });

  it('deals each kind with its own pieces and about the same points', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        if (id === 'pack') continue;
        const s = createLevel(d, new Rng(5), id, { twist: null });
        expect(Math.abs(worth(s) - rockPoints(d)) / rockPoints(d), `${id} ${d}`).toBeLessThan(id === 'swarm' ? 0.1 : 0.05);
        expect(s.mines.length > 0, id).toBe(id === 'minefield');
        expect(s.well != null, id).toBe(id === 'well');
        expect(s.ufoDue >= 0, id).toBe(id === 'hunter');
        expect(s.incoming.length > 0, id).toBe(id === 'storm');
        expect(
          s.rocks.some((r) => r.iron),
          id,
        ).toBe(id === 'iron');
        expect(
          s.rocks.some((r) => r.crystal),
          id,
        ).toBe(id === 'crystal');
        expect(
          s.rocks.some((r) => r.seek),
          id,
        ).toBe(id === 'seekers');
        expect(
          s.rocks.some((r) => r.size === 4),
          id,
        ).toBe(id === 'mother');
        expect(
          s.rocks.every((r) => r.size === 2),
          id,
        ).toBe(id === 'swarm');
        // Nothing deadly starts near the ship.
        for (const m of s.mines) expect(Math.hypot(m.x - W / 2, m.y - H / 2)).toBeGreaterThan(70);
        const well = s.well ?? { x: 0, y: 0 };
        expect(Math.hypot(well.x - W / 2, well.y - H / 2)).toBeGreaterThan(100);
      }
  });

  it('twists keep the points about the same and never repeat the kind', () => {
    for (const d of [4, 5] as const)
      for (const { id } of kindsAt(d, KINDS))
        for (const t of twistsFor(id, null)) {
          const s = createLevel(d, new Rng(9), id, { twist: t, layout: 'halo' });
          expect(Math.abs(worth(s) - rockPoints(d)) / rockPoints(d), `${id}+${t} ${d}`).toBeLessThan(0.12);
          expect(s.ufoDue > 0, `${id}+${t}`).toBe(t === 'saucer' || id === 'hunter');
          expect(s.bulletLife < 0.45, `${id}+${t}`).toBe(t === 'short');
          expect(s.drag < 0.3, `${id}+${t}`).toBe(t === 'slick');
          expect(s.speedK > 1, `${id}+${t}`).toBe(t === 'fast');
        }
    expect(twistsFor('hunter', null)).not.toContain('saucer');
    expect(twistsFor('minefield', null)).not.toContain('mines');
    expect(twistsFor('well', null)).not.toContain('well');
    expect(
      twistsFor(
        'pack',
        PACK.find((l) => l.id === 'mother')!,
      ),
    ).not.toContain('well');
  });

  it('has at least twelve hand-made fields, each well formed and worth about a level’s rocks', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((l) => l.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(layoutsAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(3);
    for (const l of PACK) {
      expect(l.map.length, l.id).toBe(13);
      for (const row of l.map) expect(row, l.id).toMatch(/^[.Oo+ICsM*@]{11}$/);
      expect(l.name().length, l.id).toBeLessThanOrEqual(18);
      for (let d = l.min; d <= l.max; d++) {
        const s = createLevel(d, new Rng(3), 'pack', { layout: l.id, twist: null });
        expect(s.layout?.id).toBe(l.id);
        expect(Math.abs(worth(s) - rockPoints(d)) / rockPoints(d), `${l.id} ${d}`).toBeLessThan(0.12);
        // Room around the ship: rocks keep their distance, mines and the well too.
        for (const r of s.rocks) expect(Math.hypot(r.x - W / 2, r.y - H / 2) - ROCK_R[r.size], `${l.id} rock`).toBeGreaterThan(64);
        for (const m of s.mines) expect(Math.hypot(m.x - W / 2, m.y - H / 2), `${l.id} mine`).toBeGreaterThan(70);
        const well = s.well ?? { x: 0, y: 0 };
        expect(Math.hypot(well.x - W / 2, well.y - H / 2), `${l.id} well`).toBeGreaterThan(100);
      }
    }
  });

  it('never hits a ship that sits still for its first moments, whatever the field and twist', () => {
    for (const d of LEVELS) {
      for (const { id } of kindsAt(d, KINDS))
        for (const seed of [1, 2, 3]) expect(idleSurvives(createLevel(d, new Rng(seed), id)), `${id} ${d} ${seed}`).toBe(true);
      for (const l of layoutsAt(d))
        for (const seed of [1, 2, 3])
          expect(idleSurvives(createLevel(d, new Rng(seed), 'pack', { layout: l.id })), `${l.id} ${d} ${seed}`).toBe(true);
    }
  });

  it('clears every kind at every level with a touch autopilot, reaching the star goals', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const [two] = def.stars(d);
        // Two clears worth two stars or more: enough to know the kind can be won, and pays like the others.
        const good = clears(2, 9, (k) => {
          const r = autopilot(d, k * 31 + d, { kind: id, twist: null });
          return r.win && r.s.score >= two;
        });
        expect(good, `${id} level ${d}`).toBe(true);
      }
  });

  it('clears every hand-made field at every level of its range', () => {
    for (const l of PACK)
      for (let d = l.min; d <= l.max; d++) {
        const won = clears(2, 6, (k) => autopilot(d, k * 29 + d, { kind: 'pack', layout: l.id, twist: null }).win);
        expect(won, `${l.id} level ${d}`).toBe(true);
      }
  });

  it('clears every twist at Expert and Master', () => {
    for (const d of [4, 5] as const)
      for (const t of TWISTS) {
        const won = clears(d === 5 ? 2 : 3, d === 5 ? 10 : 5, (k) => autopilot(d, k * 37 + d, { kind: 'belt', twist: t }).win);
        expect(won, `${t} level ${d}`).toBe(true);
      }
  });

  it('iron rocks take two hits a piece', () => {
    const s = createLevel(3, new Rng(3), 'iron');
    s.rocks = [s.rocks.find((r) => r.iron)!];
    Object.assign(s.rocks[0], { x: W / 2, y: H / 2 - 60, vx: 0, vy: 0, spin: 0 });
    s.fire = true;
    let dents = 0;
    for (let i = 0; i < 60 && s.rocks.length === 1; i++) dents += step(s, 1 / 60).dents.length;
    expect(dents).toBe(1);
    expect(s.rocks.map((r) => [r.size, r.iron, r.hp])).toEqual([
      [2, true, 2],
      [2, true, 2],
    ]);
    expect(s.score).toBe(30);
  });

  it('crystal rocks split in three, all the way down', () => {
    const s = createLevel(3, new Rng(3), 'crystal');
    s.rocks = [s.rocks.find((r) => r.crystal)!];
    Object.assign(s.rocks[0], { x: W / 2, y: H / 2 - 60, vx: 0, vy: 0, spin: 0 });
    s.fire = true;
    for (let i = 0; i < 30 && s.rocks.length === 1; i++) step(s, DT);
    expect(s.rocks.map((r) => [r.size, r.crystal])).toEqual([
      [2, true],
      [2, true],
      [2, true],
    ]);
  });

  it('the mother rock takes many hits, then splits into three big rocks', () => {
    const s = createLevel(4, new Rng(3), 'mother', { twist: null });
    s.rocks = [s.rocks.find((r) => r.size === 4)!];
    Object.assign(s.rocks[0], { x: W / 2, y: H / 2 - 90, vx: 0, vy: 0, spin: 0 });
    Object.assign(s, { fire: true, safe: 99 });
    let dents = 0;
    for (let i = 0; i < 300 && s.rocks.length === 1; i++) dents += step(s, DT).dents.length;
    expect(dents).toBe(MOTHER_HP - 1);
    expect(s.rocks.map((r) => r.size)).toEqual([3, 3, 3]);
  });

  it('seekers steer at the ship', () => {
    const s = createLevel(3, new Rng(3), 'seekers');
    const r = s.rocks.find((q) => q.seek)!;
    s.rocks = [r];
    Object.assign(r, { x: W / 2 + 120, y: H / 2, vx: 0, vy: 0 });
    s.safe = 99;
    for (let i = 0; i < 60; i++) step(s, DT);
    expect(r.vx).toBeLessThan(-10);
    expect(Math.abs(wrapD(r.x, W / 2, W))).toBeLessThan(120);
  });

  it('a storm blows the rest of the rocks in from the edges, never on the ship', () => {
    const s = createLevel(4, new Rng(3), 'storm', { twist: null });
    const total = targetsLeft(s);
    expect(s.incoming.length).toBe(bigFor(4) - s.rocks.length);
    s.safe = 999;
    const gaps: number[] = [];
    for (let t = 0; t < 60 && s.incoming.length; t += DT) {
      const ev = step(s, DT);
      const r = s.rocks[s.rocks.length - 1];
      if (ev.arrived) gaps.push(Math.hypot(wrapD(r.x, s.x, W), wrapD(r.y, s.y, H)));
      expect(ev.cleared).toBe(false);
    }
    expect(gaps.length).toBe(bigFor(4) - Math.ceil(bigFor(4) / 2));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(110);
    expect(targetsLeft(s)).toBe(total);
  });

  it('the saucer shows up, fires at the ship, and must be shot down to clear', () => {
    const s = createLevel(2, new Rng(8), 'hunter');
    s.rocks = [];
    s.safe = 0;
    let came = false;
    let fired = false;
    for (let i = 0; i < 60 * 6 && !fired; i++) {
      const ev = step(s, 1 / 60);
      came ||= ev.ufoIn;
      fired ||= ev.ufoFired;
      expect(ev.cleared).toBe(false);
    }
    expect(came).toBe(true);
    expect(fired).toBe(true);
    expect(s.shots.length).toBeGreaterThan(0);
    // Park the ship's gun under it.
    let cleared = false;
    for (let i = 0; i < 60 * 20 && !cleared; i++) {
      s.shots = [];
      if (s.ufo) Object.assign(s, { x: s.ufo.x, y: (s.ufo.y + 70) % H, a: 0, vx: 0, vy: 0, fire: true, alive: true, safe: 1 });
      cleared = step(s, 1 / 60).cleared;
    }
    expect(cleared).toBe(true);
    expect(targetsLeft(s)).toBe(0);
  });

  it('a mine blast breaks the rocks around it and chains', () => {
    const s = createLevel(3, new Rng(4), 'minefield');
    const [m1, m2] = s.mines;
    s.mines = [m1, { ...m2, x: m1.x + MINE_BLAST * 0.8, y: m1.y }];
    s.rocks = [s.rocks[0]];
    Object.assign(s.rocks[0], { x: m1.x, y: m1.y + 20, vx: 0, vy: 0 });
    Object.assign(s, { x: m1.x, y: m1.y + 120 > H ? m1.y - 60 : m1.y + 60, a: m1.y + 120 > H ? Math.PI : 0, safe: 5, fire: true });
    s.a = Math.atan2(wrapD(s.x, m1.x, W), -wrapD(s.y, m1.y, H));
    let mines = 0;
    for (let i = 0; i < 60 && s.mines.length; i++) mines += step(s, 1 / 60).blasts.filter((b) => b.what === 'mine').length;
    expect(mines).toBe(2);
    expect(s.rocks.length).toBeGreaterThan(0);
    expect(s.rocks.every((r) => r.size < 3)).toBe(true);
  });

  it('the well pulls the ship in and its core is deadly', () => {
    const s = createLevel(3, new Rng(6), 'well');
    s.rocks = [];
    s.safe = 0;
    Object.assign(s, { x: s.well!.x + 40, y: s.well!.y });
    let died = false;
    for (let i = 0; i < 120 && !died; i++) died = step(s, 1 / 60).died;
    expect(died).toBe(true);
    expect(CORE_R).toBeGreaterThan(0);
  });

  it('a combo of quick hits unlocks rapid fire, then the spread shot, and pays more', () => {
    const s = createLevel(3, new Rng(12), 'belt');
    const got: Power[] = [];
    let rapid = 0;
    let paid = false;
    for (let t = 0; t < 120 && got.length < 2 && s.rocks.length; t += DT) {
      pilot(s);
      const ev = step(s, DT);
      if (ev.power) got.push(ev.power);
      if (ev.power === 'rapid') rapid = s.rapid;
      // A small rock (100) shot once a milestone is reached pays more.
      paid ||= s.tier > 0 && ev.blasts.some((b) => b.rock?.size === 1 && b.pts > 100);
    }
    expect(got).toEqual(['rapid', 'spread']);
    expect(rapid).toBeGreaterThan(0);
    expect(s.combo).toBeGreaterThanOrEqual(COMBO_TIERS[1]);
    expect(paid).toBe(true);
    // Spread fires three shots at once.
    s.bullets = [];
    s.cool = 0;
    Object.assign(s, { pointer: null, fire: true, alive: true });
    step(s, DT);
    expect(s.bullets.length).toBe(3);
  });

  it('a combo ends when the window runs out', () => {
    const s = createLevel(1, new Rng(1), 'belt');
    s.combo = 4;
    s.comboLeft = 0.1;
    const ev = step(s, 0.2);
    expect(ev.comboEnd).toBe(4);
    expect(s.combo).toBe(0);
  });

  it('the shield soaks a hit and the smart bomb breaks every rock nearby', () => {
    const s = createLevel(2, new Rng(3), 'belt');
    grant(s, 'shield');
    s.safe = 0;
    Object.assign(s, { x: s.rocks[0].x, y: s.rocks[0].y });
    const ev = step(s, DT);
    expect(ev.shielded).toBe(true);
    expect(ev.died).toBe(false);
    expect(s.lives).toBe(livesFor(2));
    expect(s.shield).toBe(false);

    const b = createLevel(4, new Rng(3), 'belt', { twist: null });
    b.rocks = b.rocks.filter((r) => r.size === 3);
    b.rocks[0].x = W / 2 + BOMB_R * 0.5;
    b.rocks[0].y = H / 2;
    const near = b.rocks.filter((r) => Math.hypot(wrapD(r.x, W / 2, W), wrapD(r.y, H / 2, H)) < BOMB_R + ROCK_R[r.size]).length;
    const n = b.rocks.length;
    grant(b, 'bomb');
    expect(near).toBeGreaterThan(0);
    expect(b.rocks.length).toBe(n + near);
    expect(b.score).toBe(near * 20);
  });

  it('names the kind, the hand-made field and the twist on the start gate', () => {
    for (let seed = 1; seed < 30; seed++) {
      const m = mountGame(def, 5, seed);
      expect(m.variant).not.toBeNull();
      expect(m.variant!.blurb).toMatch(/\+/);
      m.run(3);
      m.inst.destroy?.();
      m.root.remove();
    }
    // Every name and blurb fits, in both languages, with and without a twist.
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (const { id } of KINDS)
        for (const twist of [null, ...TWISTS])
          for (const layout of id === 'pack' ? PACK : [null]) {
            const v = variantOf({ kind: id, layout, twist });
            expect(v.name.length, `${lang} ${v.id}`).toBeLessThanOrEqual(18);
            expect((v.blurb ?? '').length, `${lang} ${v.id} ${v.blurb}`).toBeLessThanOrEqual(60);
          }
    }
    _setLocaleForTests('en');
  });
});

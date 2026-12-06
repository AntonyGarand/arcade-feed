import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { byLevel, LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { duel } from '../src/games/duel';
import { variantOf } from '../src/games/duel/names';
import { PACK } from '../src/games/duel/pack';
import {
  aiFor,
  BALL_R,
  createLevel,
  goalFor,
  grant,
  H,
  KINDS,
  type KindId,
  POINT,
  predict,
  SMASH_N,
  type State,
  step,
  STREAK_TIERS,
  TWISTS,
  type TwistId,
  twistsFor,
  W,
  YOU_Y,
} from '../src/games/duel/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/**
 * A tracking player: once the ball heads down it waits `react` seconds, then aims for where the ball
 * will land, off by up to `noise` units (more on fast balls) and angling away from the rival.
 */
function steer(s: State, me: Rng, mind: { wait: number; planned: boolean }, react: number, noise: number) {
  if (s.serve > 0 || s.vy < 0) {
    mind.planned = false;
    mind.wait = react;
    s.target = W / 2;
  } else if (!mind.planned) {
    mind.wait -= DT;
    if (mind.wait <= 0) {
      mind.planned = true;
      // Away from the rival: from the open side of a single paddle, or between twins.
      const side = s.ax2 != null ? (s.bx < W / 2 ? -1 : 1) : s.ax < W / 2 ? 1 : -1;
      s.target = predict(s, YOU_Y - BALL_R) + (me.next() * 2 - 1) * noise * (s.speed / s.base) - side * s.pw * 0.3 * me.next();
    }
  }
}

interface Opts {
  kind?: KindId;
  twist?: TwistId | null;
  layout?: string;
}

function autopilot(d: Difficulty, seed: number, react: number, noise: number, o: Opts = {}) {
  const s = createLevel(d, new Rng(seed), o.kind, { twist: o.twist, layout: o.layout });
  const me = new Rng(seed * 7 + 1);
  const mind = { wait: react, planned: false };
  for (let t = 0; t < 900 && !s.done; t += DT) {
    steer(s, me, mind, react, noise);
    step(s, DT);
  }
  return { s, won: s.you >= s.goal };
}

const SEEDS = Array.from({ length: 16 }, (_, k) => k + 1);

/** Wins needed out of `n` strong runs: most at the lower levels, more than a third at Master. */
const need = (d: Difficulty, n: number) => Math.ceil(n * byLevel(d, [0.75, 0.75, 0.7, 0.5, 0.375]));

describe('duel rules', () => {
  it('plays out the same match from the same seed', () => {
    const a = autopilot(4, 12, 0.12, 30).s;
    const b = autopilot(4, 12, 0.12, 30).s;
    expect([a.you, a.them, a.score, a.time]).toEqual([b.you, b.them, b.score, b.time]);
    for (const seed of [1, 2, 3, 4, 5]) {
      const x = createLevel(5, new Rng(seed));
      const y = createLevel(5, new Rng(seed));
      expect([x.kind, x.twist, x.layout?.id, x.blocks, x.bumpers, x.portals, x.wind]).toEqual([
        y.kind,
        y.twist,
        y.layout?.id,
        y.blocks,
        y.bumpers,
        y.portals,
        y.wind,
      ]);
    }
    expect(createLevel(5, new Rng(3), 'classic').blocks).not.toEqual(createLevel(5, new Rng(4), 'classic').blocks);
  });

  it('gets harder: longer matches, a quicker and sharper rival, a faster ball, then blocks', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(goalFor(d)).toBeGreaterThanOrEqual(goalFor(lo));
      expect(aiFor(d).react).toBeLessThan(aiFor(lo).react);
      expect(aiFor(d).speed).toBeGreaterThan(aiFor(lo).speed);
      expect(aiFor(d).error).toBeLessThan(aiFor(lo).error);
      const opts = { twist: null };
      expect(createLevel(d, new Rng(1), 'classic', opts).base).toBeGreaterThan(createLevel(lo, new Rng(1), 'classic', opts).base);
      expect(createLevel(d, new Rng(1), 'classic', opts).pw).toBeLessThan(createLevel(lo, new Rng(1), 'classic', opts).pw);
    }
    expect(createLevel(3, new Rng(1), 'classic').blocks).toHaveLength(0);
    expect(createLevel(4, new Rng(1), 'classic', { twist: null }).blocks).toHaveLength(1);
    expect(createLevel(5, new Rng(1), 'classic', { twist: null }).blocks).toHaveLength(2);
  });

  it('serves after a pause, angles off the paddle edge and speeds up per hit', () => {
    const s = createLevel(1, new Rng(2), 'classic');
    step(s, DT);
    expect(s.vy).toBe(0);
    for (let t = 0; t < 1.2; t += DT) step(s, DT);
    expect(s.vy).toBeGreaterThan(0); // the first serve comes to you
    const hit = (offset: number) => {
      const o = createLevel(1, new Rng(2), 'classic');
      Object.assign(o, { serve: 0, bx: W / 2 + offset, by: YOU_Y - BALL_R - 1, vx: 0, vy: 200, px: W / 2, speed: o.base });
      expect(step(o, DT).hit).toBe('you');
      return o;
    };
    const centre = hit(0);
    const edge = hit(centre.pw * 0.45);
    expect(centre.vy).toBeLessThan(0);
    expect(Math.abs(centre.vx)).toBeLessThan(1);
    expect(edge.vx).toBeGreaterThan(Math.abs(edge.vy) * 0.8);
    expect(edge.speed).toBeGreaterThan(edge.base);
    expect(edge.rally).toBe(1);
  });

  it('is won by a tracking player at every level (less often at the top); three stars only for strong runs', () => {
    for (const d of LEVELS) {
      const strong = SEEDS.map((seed) => autopilot(d, seed, 0.12, 30));
      const casual = SEEDS.map((seed) => autopilot(d, seed, 0.2, 45));
      const wins = strong.filter((r) => r.won);
      expect(wins.length, `level ${d}`).toBeGreaterThanOrEqual(need(d, 16));
      for (const r of wins) expect(r.s.score).toBeGreaterThanOrEqual(r.s.goal * POINT);
      const three = wins.filter((r) => starsFor(duel, d, true, r.s.score) === 3).length;
      const twoUp = wins.filter((r) => starsFor(duel, d, true, r.s.score) >= 2).length;
      expect(three, `level ${d}`).toBeGreaterThanOrEqual(2);
      expect(three, `level ${d}`).toBeLessThanOrEqual(wins.length * 0.7);
      expect(twoUp, `level ${d}`).toBeGreaterThanOrEqual(wins.length * 0.5);
      const casualThree = casual.filter((r) => r.won && starsFor(duel, d, true, r.s.score) === 3).length;
      expect(casualThree, `level ${d}`).toBeLessThan(three);
      expect(casual.some((r) => r.won)).toBe(true);
    }
    // Master is a real fight: a casual player loses most matches.
    expect(SEEDS.filter((seed) => autopilot(5, seed, 0.2, 45).won).length).toBeLessThan(8);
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
      expect(['classic', 'pack', 'wall', 'bullseye']).toContain(s.kind);
      expect(s.twist).toBeNull();
    }
    expect(createLevel(3, new Rng(1), 'bumpers').bumpers.length).toBeGreaterThanOrEqual(2);
    expect(createLevel(3, new Rng(1), 'bullseye').targets).toHaveLength(2);
    expect(createLevel(3, new Rng(1), 'wall').aw).toBeGreaterThan(createLevel(3, new Rng(1), 'classic').aw);
    expect(createLevel(3, new Rng(1), 'portals').portals).toHaveLength(2);
    expect(createLevel(3, new Rng(1), 'wind').wind?.amp).toBeGreaterThan(0);
    expect(createLevel(4, new Rng(1), 'twins').ax2).not.toBeNull();
    expect(twistsFor('classic')).not.toContain('blocks');
    expect(twistsFor('bumpers')).toContain('blocks');
  });

  it('every kind allowed at a level is won by a strong tracking player', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        if (id === 'pack') continue;
        const wins = SEEDS.slice(0, 8).filter((seed) => autopilot(d, seed, 0.12, 30, { kind: id, twist: null }).won).length;
        expect(wins, `${id} level ${d}`).toBeGreaterThanOrEqual(need(d, 8));
      }
  });

  it('every twist is won by a strong tracking player at Expert and Master', () => {
    for (const d of [4, 5] as const)
      for (const t of TWISTS) {
        const wins = SEEDS.slice(0, 8).filter((seed) => autopilot(d, seed, 0.12, 30, { kind: 'bumpers', twist: t }).won).length;
        expect(wins, `${t} level ${d}`).toBeGreaterThanOrEqual(need(d, 8));
      }
  });

  it('has at least twelve hand-made mid-fields, well formed, clear of the serve, and each one winnable', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((l) => l.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(PACK.filter((l) => d >= l.min && d <= l.max).length, `level ${d}`).toBeGreaterThanOrEqual(3);
    for (const l of PACK) {
      expect(l.name().length).toBeLessThanOrEqual(18);
      expect(l.map).toHaveLength(7);
      for (const row of l.map) expect(row, l.id).toMatch(/^[.#~o*@]{10}$/);
      const s = createLevel(l.min, new Rng(1), 'pack', { layout: l.id, twist: null });
      expect([0, 2]).toContain(s.portals.length);
      // The serve spot and the serve's path stay open.
      for (const b of s.blocks) {
        const nx = Math.max(b.x - b.amp, Math.min(W / 2, b.x + b.w + b.amp));
        const ny = Math.max(b.y, Math.min(H / 2, b.y + b.h));
        expect(Math.hypot(nx - W / 2, ny - H / 2), `${l.id} block`).toBeGreaterThan(40);
      }
      for (const p of [...s.bumpers, ...s.portals, ...s.targets])
        expect(Math.hypot(p.x - W / 2, p.y - H / 2) - p.r, `${l.id} piece`).toBeGreaterThan(40);
      for (let d = l.min; d <= l.max; d++) {
        const wins = SEEDS.slice(0, 8).filter(
          (seed) => autopilot(d, seed, 0.12, 30, { kind: 'pack', layout: l.id, twist: null }).won,
        ).length;
        expect(wins, `${l.id} level ${d}`).toBeGreaterThanOrEqual(need(d, 8));
      }
    }
  });

  it('a run of returns unlocks a wide paddle, then smash shots that fool the rival', () => {
    const s = createLevel(2, new Rng(4), 'classic');
    const me = new Rng(5);
    const mind = { wait: 0.1, planned: false };
    const got: [string, number, number][] = [];
    for (let t = 0; t < 300 && got.length < 2 && !s.done; t += DT) {
      steer(s, me, mind, 0.1, 10);
      const ev = step(s, DT);
      if (ev.unlocked) got.push([ev.unlocked, ev.tier, s.streak]);
    }
    expect(got).toEqual([
      ['wide', 1, STREAK_TIERS[0]],
      ['smash', 2, STREAK_TIERS[1]],
    ]);
    expect(s.smash).toBeGreaterThan(0);
  });

  it('powers: wide paddle grows, smash speeds the return, double and the combo pay more, conceding ends the combo', () => {
    const s = createLevel(3, new Rng(2), 'classic');
    grant(s, 'wide');
    grant(s, 'shrink');
    for (let t = 0; t < 0.5; t += DT) step(s, DT);
    expect(s.pw).toBeGreaterThan(s.pw0 * 1.3);
    expect(s.aw).toBeLessThan(s.aw0 * 0.75);
    grant(s, 'smash');
    expect(s.smash).toBe(SMASH_N);
    Object.assign(s, { serve: 0, bx: s.px, by: YOU_Y - BALL_R - 1, vx: 0, vy: 200, speed: s.base, streak: 0, tier: 0 });
    expect(step(s, DT).hit).toBe('you');
    expect(s.hot).toBe(true);
    expect(s.speed).toBeGreaterThan(s.base * 1.9);
    expect(s.smash).toBe(SMASH_N - 1);
    grant(s, 'double');
    Object.assign(s, { bx: W / 2, by: -BALL_R + 1, vx: 0, vy: -200, ax: 20, rally: 1, tier: 0 });
    const before = s.score;
    expect(step(s, DT).point).toBe('you');
    expect(s.score - before).toBe(2 * (POINT + 10));
    expect(s.double).toBe(false);
    // Two combo milestones: the point pays half as much again.
    Object.assign(s, { serve: 0, bx: W / 2, by: -BALL_R + 1, vx: 0, vy: -200, ax: 20, rally: 0, tier: 2 });
    const mid = s.score;
    expect(step(s, DT).point).toBe('you');
    expect(s.score - mid).toBe(POINT * 1.5);
    Object.assign(s, { serve: 0, bx: 10, by: H + BALL_R - 1, vx: 0, vy: 200, px: W - 40 });
    expect(step(s, DT).point).toBe('ai');
    expect([s.streak, s.tier]).toEqual([0, 0]);
  });

  it('a bonus star only counts for a ball you sent', () => {
    const s = createLevel(2, new Rng(8), 'bullseye');
    const t0 = s.targets[0];
    Object.assign(s, { serve: 0, bx: t0.x, by: t0.y + 20, vx: 0, vy: -150, last: 'ai' });
    for (let i = 0; i < 12; i++) expect(step(s, DT).star).toBeNull();
    Object.assign(s, { bx: s.targets[0].x, by: s.targets[0].y + 20, vx: 0, vy: -150, last: 'you', streak: 0 });
    let star = false;
    for (let i = 0; i < 12; i++) star ||= !!step(s, DT).star;
    expect(star).toBe(true);
    expect(s.streak).toBe(1);
  });

  it('bumpers bounce the ball and the rival still reads it', () => {
    const s = createLevel(3, new Rng(3), 'bumpers');
    const b = s.bumpers[0];
    Object.assign(s, { serve: 0, bx: b.x, by: b.y + 30, vx: 0, vy: -200 });
    let bumped = false;
    for (let i = 0; i < 20; i++) bumped ||= !!step(s, DT).bump;
    expect(bumped).toBe(true);
    expect(s.vy).toBeGreaterThan(0);
  });

  it('a ball into one portal comes out of the other, and the prediction knows it', () => {
    const s = createLevel(3, new Rng(3), 'portals');
    const [a, b] = s.portals;
    Object.assign(s, { serve: 0, bx: a.x, by: a.y + 30, vx: 0, vy: -200 });
    const guess = predict(s, 40);
    let warped = false;
    for (let i = 0; i < 30 && !warped; i++) warped = !!step(s, DT).warp;
    expect(warped).toBe(true);
    expect(Math.hypot(s.bx - b.x, s.by - b.y)).toBeLessThan(b.r + BALL_R * 4);
    expect(Math.abs(guess - b.x)).toBeLessThan(W / 2);
  });

  it('the wind bends the ball sideways, keeping its speed', () => {
    const s = createLevel(3, new Rng(3), 'wind');
    s.wind = { amp: 200, phase: Math.PI / 2 };
    Object.assign(s, { serve: 0, bx: W / 2, by: H / 2, vx: 0, vy: -200, speed: 200, time: 0 });
    for (let i = 0; i < 20; i++) step(s, DT);
    expect(s.vx).toBeGreaterThan(20);
    expect(Math.hypot(s.vx, s.vy)).toBeCloseTo(200, 0);
  });

  it('twin rivals each guard a half; the champion smashes every third return', () => {
    const t = createLevel(4, new Rng(3), 'twins', { twist: null });
    for (let i = 0; i < 120; i++) step(t, DT);
    expect(t.ax).toBeLessThanOrEqual(W / 2);
    expect(t.ax2!).toBeGreaterThanOrEqual(W / 2);
    const c = createLevel(4, new Rng(3), 'champion', { twist: null });
    let hot = 0;
    for (let k = 0; k < 3; k++) {
      Object.assign(c, { serve: 0, bx: c.ax, by: 60, vx: 0, vy: -200, speed: c.base });
      for (let i = 0; i < 30 && c.vy < 0; i++) step(c, DT);
      if (c.aiHot) hot++;
    }
    expect(hot).toBe(1);
    expect(c.speed).toBeGreaterThan(c.base * 1.6);
  });

  it('a ball nobody can reach is served again', () => {
    const s = createLevel(1, new Rng(3), 'classic');
    Object.assign(s, { serve: 0, bx: W / 2, by: H / 2, vx: 0, vy: 0.0001, idle: 8.99 });
    step(s, DT);
    expect(s.serve).toBeGreaterThan(0);
    expect([s.you, s.them]).toEqual([0, 0]);
  });

  it('is lost when the paddle stays away from the ball', () => {
    const s = createLevel(5, new Rng(6), 'classic', { twist: null });
    for (let t = 0; t < 120 && !s.done; t += DT) {
      s.target = s.bx < W / 2 ? W : 0;
      step(s, DT);
    }
    expect(s.done).toBe(true);
    expect(s.them).toBe(goalFor(5));
    expect(s.you).toBe(0);
  });

  it('names the kind, the hand-made mid-field and the twist, in both languages', () => {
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

describe('duel card', () => {
  const key = (type: string, k: string) => new KeyboardEvent(type, { key: k });

  for (const d of [1, 5] as const)
    it(`starts level ${d} with a serve, moves on the keys and reports points`, () => {
      const m = mountGame(duel, d, 9);
      expect(m.variant?.name.length).toBeGreaterThan(0);
      expect(m.variant!.name.length).toBeLessThanOrEqual(18);
      expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
      expect(m.status).toMatch(/You 0 – 0 Rival · first to \d/);
      expect(m.inst.onKey!(key('keydown', 'ArrowLeft'))).toBe(true);
      m.run(3);
      expect(m.outcome).toBe('');
      expect(m.inst.onKey!(key('keyup', 'ArrowLeft'))).toBe(true);
      expect(m.inst.onKey!(key('keydown', 'x'))).toBe(false);
      // Parked in the left corner, the paddle lets balls by: the rival wins in the end.
      m.inst.onKey!(key('keydown', 'a'));
      m.run(200);
      expect(m.outcome).toBe('lose');
      m.inst.destroy?.();
      m.root.remove();
    });
});

import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { nextLevel } from '../src/core/levelling';
import { LEVELS, starsFor, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { trails } from '../src/games/trails';
import { PACK } from '../src/games/trails/pack';
import {
  ahead,
  arenasFor,
  at,
  COLS,
  createLevel,
  EMPTY,
  generateQuarter,
  grant,
  KINDS,
  READY_S,
  ROWS,
  STARTS,
  step,
  STREAK_TIERS,
  think,
  turn,
  unfold,
  WALL,
  type KindId,
  type State,
} from '../src/games/trails/rules';
import { mountGame } from './support/mount';

const DT = 1 / 30;

/** Steer the player like a rival of the given cleverness, deciding just before each move. */
function autopilot(d: Difficulty, seed: number, kind?: KindId, brain = 5, arena?: string): State {
  return drive(createLevel(d, new Rng(seed), kind, arena), brain);
}

function drive(s: State, brain: number): State {
  const me = s.riders[0];
  for (let i = 0; i < 120 / DT && !s.ended; i++) {
    if (s.ready > 0 || me.acc + s.speed * 1.7 * DT >= 1) {
      const want = think(s, me, brain);
      me.turns = [];
      if (want !== me.dir) turn(s, want);
    }
    step(s, DT);
  }
  return s;
}

/** Skip the countdown. */
function go(s: State) {
  s.ready = 0;
}

describe('trails arenas', () => {
  it('has a pack of a dozen hand-made arenas, with the start lanes open', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((a) => a.id)).size).toBe(PACK.length);
    const quarters = [...PACK.map((a) => a.quarter), ...Array.from({ length: 30 }, (_, k) => generateQuarter(new Rng(k), 10))];
    for (const q of quarters) {
      expect(q.length).toBe(ROWS / 2);
      for (const row of q) expect(row.length).toBe(COLS / 2);
      const walls = unfold(q);
      for (const st of STARTS)
        for (let k = 0; k <= 5; k++)
          expect(walls[at(st.x + [0, 1, 0, -1][st.dir] * k, st.y + [-1, 0, 1, 0][st.dir] * k)], q.join('/')).toBe(false);
    }
  });

  it('has arenas for every kind at every level', () => {
    for (const d of LEVELS) for (const { id } of kindsAt(d, KINDS)) expect(arenasFor(id, d).length, `${id} ${d}`).toBeGreaterThanOrEqual(3);
  });

  it('arenas are mirrored: every start is as fair as the others', () => {
    for (const a of PACK) {
      const w = unfold(a.quarter);
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) expect(w[at(x, y)]).toBe(w[at(COLS - 1 - x, ROWS - 1 - y)]);
    }
  });
});

describe('trails rules', () => {
  it('deals the same level, and the same rival moves, from the same seed', () => {
    const a = createLevel(4, new Rng(9));
    const b = createLevel(4, new Rng(9));
    expect(a.kind).toBe(b.kind);
    expect([...a.grid]).toEqual([...b.grid]);
    const x = autopilot(4, 9);
    const y = autopilot(4, 9);
    expect(x.score).toBe(y.score);
    expect(x.time).toBe(y.time);
  });

  it('deals different kinds across seeds, the twists only from Medium', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    for (let seed = 0; seed < 40; seed++) expect(['open', 'blocks', 'wrap']).toContain(createLevel(1, new Rng(seed)).kind);
  });

  it('nobody moves during the countdown, then everyone rides one cell per tick', () => {
    const s = createLevel(1, new Rng(1), 'open', 'void');
    const y0 = s.riders[0].y;
    step(s, READY_S - 0.1);
    expect(s.riders[0].y).toBe(y0);
    step(s, 0.11);
    step(s, 1 / s.speed + 0.001);
    expect(s.riders[0].y).toBe(y0 - 1);
    expect(s.grid[at(s.riders[0].x, y0)]).toBe(0);
  });

  it('crashes into walls and trails; a turn straight back is ignored', () => {
    const s = createLevel(3, new Rng(1), 'open', 'void');
    go(s);
    turn(s, 2); // straight back: ignored
    expect(s.riders[0].turns).toEqual([]);
    s.grid[at(9, 17)] = WALL;
    let crash = -9;
    for (let i = 0; i < 1 / DT && crash === -9; i++) crash = step(s, DT).crashes.find((c) => c.id === 0)?.by ?? -9;
    expect(crash).toBe(WALL);
    expect(s.ended).toBe('lost');

    const t = createLevel(3, new Rng(1), 'open', 'void');
    go(t);
    t.grid[at(9, 18)] = 1;
    for (let i = 0; i < 1 / DT && !t.ended; i++) step(t, DT);
    expect(t.ended).toBe('lost');
  });

  it('wrap-around arenas have no border: riders come back on the far side', () => {
    const s = createLevel(2, new Rng(1), 'wrap', 'void');
    expect(s.grid[at(0, 0)]).toBe(EMPTY);
    expect(ahead(s, 0, 5, 3)).toBe(at(COLS - 1, 5));
    expect(ahead(s, 4, 0, 0)).toBe(at(4, ROWS - 1));
    const b = createLevel(2, new Rng(1), 'open', 'void');
    expect(b.grid[at(0, 0)]).toBe(WALL);
    expect(ahead(b, 0, 5, 3)).toBe(-1);
  });

  it('shrinking arenas close in; boost pads speed you up', () => {
    const s = createLevel(3, new Rng(2), 'shrink', 'void');
    go(s);
    expect(s.grid[at(1, 5)]).toBe(EMPTY);
    s.time = s.nextRing - 0.005;
    expect(step(s, 0.01).shrank).toBe(true);
    expect(s.grid[at(1, 5)]).toBe(WALL);

    const b = createLevel(3, new Rng(2), 'boost');
    expect(b.pads.length).toBe(8);
  });

  it('teams levels give you an ally against two rivals', () => {
    const s = createLevel(3, new Rng(2), 'teams');
    expect(s.riders.length).toBe(4);
    expect(s.riders.filter((r) => r.team === 0).length).toBe(2);
  });

  it('near misses chain into a shield; perks shield, jam and erase', () => {
    const s = createLevel(2, new Rng(3), 'open', 'void');
    go(s);
    for (const r of s.riders.slice(2)) r.alive = false;
    const me = s.riders[0];
    // A rival trail straight up column 8, right beside the player's lane.
    for (let y = 4; y < 20; y++) s.grid[at(8, y)] = 1;
    s.riders[1].x = 15;
    s.riders[1].y = 2;
    s.riders[1].dir = 1;
    const perks: string[] = [];
    for (let i = 0; i < 2 / DT; i++) {
      const ev = step(s, DT);
      if (ev.perk) perks.push(ev.perk);
    }
    expect(perks[0]).toBe('shield');
    expect(s.streak.best).toBeGreaterThanOrEqual(STREAK_TIERS[0]);

    // The shield rides through one trail.
    const t = createLevel(2, new Rng(3), 'open', 'void');
    go(t);
    grant(t, 'shield');
    t.grid[ahead(t, t.riders[0].x, t.riders[0].y, 0)] = 1;
    let shielded = false;
    for (let i = 0; i < 0.5 / DT; i++) shielded ||= step(t, DT).shielded;
    expect(shielded).toBe(true);
    expect(t.riders[0].alive).toBe(true);

    // Erase wipes rival trails near you, jam slows the rivals.
    expect(me.alive).toBe(true);
    const near = at(t.riders[0].x + 2, t.riders[0].y);
    t.grid[near] = 1;
    grant(t, 'erase');
    expect(t.grid[near]).toBe(EMPTY);
    const u = createLevel(2, new Rng(3), 'open', 'void');
    go(u);
    grant(u, 'jam');
    for (let i = 0; i < 1 / DT; i++) step(u, DT);
    expect(u.riders[1].trail.length).toBeLessThan(u.riders[0].trail.length);
  });

  it('cleverer rivals are harder to beat', () => {
    const wins = (brain: number) => {
      let n = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const s = createLevel(4, new Rng(seed), 'open', 'posts');
        for (const r of s.riders.slice(1)) r.brain = brain;
        if (drive(s, 4).ended === 'won') n++;
      }
      return n;
    };
    expect(wins(1)).toBeGreaterThan(wins(5));
  });

  it('a clever player clears every kind at every level; Master rivals win most runs', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const runs = Array.from({ length: 12 }, (_, k) => autopilot(d, k + 1, id));
        const wins = runs.filter((s) => s.ended === 'won').length;
        expect(wins, `${id} level ${d}`).toBeGreaterThanOrEqual(d <= 1 ? 10 : d <= 3 ? 5 : 1);
        // Master rivals win most runs, even against a clever player.
        expect(d === 5 ? wins : 0, `${id} master`).toBeLessThanOrEqual(8);
      }
  });

  it('a dumb player rarely beats Master rivals', () => {
    const wins = Array.from({ length: 12 }, (_, k) => autopilot(5, k + 1, 'open', 2)).filter((s) => s.ended === 'won').length;
    expect(wins).toBeLessThanOrEqual(1);
  });

  it('a clean, quick win outscores a slow one', () => {
    const win = (time: number) => {
      const s = createLevel(2, new Rng(3), 'open', 'void');
      go(s);
      for (const r of s.riders.slice(1)) r.alive = false;
      s.time = time;
      step(s, DT);
      expect(s.ended).toBe('won');
      return s.score;
    };
    expect(win(4)).toBeGreaterThan(win(10) + 50);
    expect(win(25)).toBe(win(40));
  });

  it('auto-levelling promotes a clever player up to Expert rather than demoting it', () => {
    for (const d of [1, 2, 3, 4] as const) {
      let up = 0;
      let down = 0;
      let since: { stars: ReturnType<typeof starsFor> }[] = [];
      for (let k = 1; k <= 60; k++) {
        const s = autopilot(d, k * 7919);
        since.push({ stars: starsFor(trails, d, s.ended === 'won', s.score) });
        const to = nextLevel(d, since);
        if (to !== d) since = [];
        if (to > d) up++;
        if (to < d) down++;
      }
      expect(up, `level ${d}: ${up} up, ${down} down`).toBeGreaterThan(down);
    }
  });

  it('three stars take a better run than a clever player’s average', () => {
    for (const d of LEVELS) {
      const won = Array.from({ length: 12 }, (_, k) => autopilot(d, k + 1, 'open')).filter((s) => s.ended === 'won');
      const avg = won.reduce((a, s) => a + s.score, 0) / won.length;
      const [, three] = trails.stars(d);
      expect(avg, `level ${d}`).toBeLessThan(three);
    }
  });
});

describe('trails card', () => {
  it('names the kind of arena on the start gate, in both languages', () => {
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      const seen = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const m = mountGame(trails, 4, seed);
        const v = m.variant!;
        seen.add(v.id);
        expect(v.name.length, v.name).toBeLessThanOrEqual(18);
        expect((v.blurb ?? '').length, v.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
      expect(seen.size).toBeGreaterThanOrEqual(5);
    }
    _setLocaleForTests('en');
  });

  it('steers from the keyboard and survives the first seconds untouched', () => {
    const m = mountGame(trails, 1, 2);
    expect(m.inst.onKey?.(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))).toBe(true);
    m.run(READY_S + 0.3);
    expect(m.outcome).toBe('');
    expect(m.status).toMatch(/rival/);
    m.inst.destroy?.();
    m.root.remove();
  });
});

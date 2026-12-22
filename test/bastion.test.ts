import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { bastion } from '../src/games/bastion';
import { PACK } from '../src/games/bastion/pack';
import { colOf, COLS, generateMap, mapsFor, parseMap, rowOf, ROWS } from '../src/games/bastion/map';
import {
  build,
  callWave,
  createLevel,
  CREEPS,
  grant,
  KINDS,
  livesFor,
  scoreOf,
  sell,
  step,
  STREAK_TIERS,
  TOWERS,
  towerAt,
  upgrade,
  upgradeCost,
  wavesFor,
  type KindId,
  type State,
  type TowerType,
} from '../src/games/bastion/rules';
import { mountGame } from './support/mount';

const DT = 1 / 20;

interface Pt {
  x: number;
  y: number;
  air: boolean;
}

/** Where creeps go: every road cell any route uses, plus points on the flight lines when flyers come. */
function ways(s: State): Pt[] {
  const cells = new Set(s.level.routes.flat(2));
  const out: Pt[] = [...cells].map((i) => ({ x: colOf(i) + 0.5, y: rowOf(i) + 0.5, air: false }));
  if (s.waves.some((w) => w.spawns.some((sp) => CREEPS[sp.type].air))) {
    const ex = colOf(s.level.exit) + 0.5;
    const ey = rowOf(s.level.exit) + 0.5;
    for (const e of s.level.entrances)
      for (let k = 0; k <= 12; k++) {
        const f = k / 12;
        out.push({ x: colOf(e) + 0.5 + (ex - colOf(e) - 0.5) * f, y: rowOf(e) + 0.5 + (ey - rowOf(e) - 0.5) * f, air: true });
      }
  }
  return out;
}

const reaches = (cell: number, type: TowerType, lvl: number, p: Pt) =>
  (!p.air || TOWERS[type].air) && Math.hypot(p.x - colOf(cell) - 0.5, p.y - rowOf(cell) - 0.5) <= TOWERS[type].range[lvl - 1];

/**
 * A steady player: builds a planned mix of towers where they reach the least-covered ground, upgrades
 * once the good spots run out, never calls a wave early.
 */
function autopilot(d: Difficulty, seed: number, kind?: KindId, mapId?: string) {
  const s = createLevel(d, new Rng(seed), kind, mapId);
  const pts = ways(s);
  // Bolts first; more of them when flyers come.
  const plan: TowerType[] =
    s.kind === 'flyers' ? ['bolt', 'bolt', 'frost', 'bolt', 'splash'] : ['bolt', 'splash', 'frost', 'bolt', 'splash', 'bolt'];
  let k = 0;
  // Values only change when the towers do: remember them until then.
  const memo = new Map<string, number>();
  let sig = '';
  const value = (cell: number, type: TowerType, lvl: number) => {
    const key = `${cell} ${type} ${lvl}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let v = 0;
    for (const p of pts) {
      if (!reaches(cell, type, lvl, p)) continue;
      const cover = s.towers.reduce((t, tw) => t + (tw.cell !== cell && reaches(tw.cell, tw.type, tw.lvl, p) ? tw.lvl : 0), 0);
      v += (p.air ? 0.5 : 1) / (1 + cover / 2);
    }
    memo.set(key, v);
    return v;
  };
  for (let i = 0; i < 900 / DT && !s.ended; i++) {
    if (i % 5 === 0) {
      const now = s.towers.map((t) => t.cell * 4 + t.lvl).join();
      if (now !== sig) {
        sig = now;
        memo.clear();
      }
      const type = plan[k % plan.length];
      const free = s.level.spots
        .filter((c) => !towerAt(s, c))
        .map((c) => [c, value(c, type, 1)] as const)
        .sort((a, b) => b[1] - a[1]);
      const up = [...s.towers].sort((a, b) => a.lvl - b.lvl || value(b.cell, b.type, b.lvl) - value(a.cell, a.type, a.lvl))[0];
      if (free.length && free[0][1] >= 1.2 && (!up || up.lvl > 1 || s.towers.length < 4 + d)) {
        if (build(s, free[0][0], type)) k++;
        else if (s.creeps.length) build(s, free[0][0], 'bolt');
      } else if (up && s.gold >= upgradeCost(up)) upgrade(s, up.cell);
    }
    step(s, DT);
  }
  return s;
}

describe('bastion maps', () => {
  it('has a pack of a dozen hand-made maps, each well formed', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((m) => m.id)).size).toBe(PACK.length);
    for (const m of PACK) {
      expect(m.rows.length, m.id).toBe(ROWS);
      for (const r of m.rows) expect(r.length, m.id).toBe(COLS);
      expect(m.min, m.id).toBeLessThanOrEqual(m.max);
      const lv = parseMap(m.id, m.rows);
      expect(lv.spots.length, m.id).toBeGreaterThanOrEqual(8);
      for (const g of lv.routes)
        for (const r of g) {
          expect(r.length, m.id).toBeGreaterThanOrEqual(15);
          // A drawn road: every step is to a neighbouring cell.
          for (let i = 1; i < r.length; i++)
            expect(Math.abs(colOf(r[i]) - colOf(r[i - 1])) + Math.abs(rowOf(r[i]) - rowOf(r[i - 1]))).toBe(1);
        }
    }
  });

  it('has a map for every kind at every level it deals', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        expect(mapsFor(id, d).length, `${id} ${d}`).toBeGreaterThanOrEqual(id === 'twin' || id === 'shift' ? 2 : 3);
  });

  it('generates sound maps: a long road and spots along it', () => {
    for (let seed = 0; seed < 40; seed++) {
      const lv = generateMap(new Rng(seed));
      expect(lv.routes[0][0].length).toBeGreaterThanOrEqual(18);
      expect(lv.spots.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('shifting maps have two different roads, and the gate swaps between waves', () => {
    const s = createLevel(4, new Rng(3), 'shift');
    expect(s.level.gated).toBe(true);
    expect(s.level.routes[0]).not.toEqual(s.level.routes[1]);
    let shifts = 0;
    for (let i = 0; i < 200 / DT && s.wave < 3; i++) {
      const ev = step(s, DT);
      if (ev.shifted) shifts++;
    }
    expect(shifts).toBeGreaterThanOrEqual(1);
  });
});

describe('bastion rules', () => {
  it('deals the same level and waves from the same seed', () => {
    const a = createLevel(4, new Rng(21));
    const b = createLevel(4, new Rng(21));
    expect(a.kind).toBe(b.kind);
    expect(a.level).toEqual(b.level);
    expect(a.waves).toEqual(b.waves);
    expect(scoreOf(autopilot(4, 21))).toBe(scoreOf(autopilot(4, 21)));
  });

  it('deals different kinds across seeds, only the gentle ones on Easy', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) seen.add(createLevel(4, new Rng(seed)).kind);
    expect(seen.size).toBe(KINDS.length);
    for (let seed = 0; seed < 40; seed++) expect(['road', 'flyers']).toContain(createLevel(1, new Rng(seed)).kind);
  });

  it('gets harder: more waves, fewer lives, tougher creeps', () => {
    for (const d of LEVELS.slice(1)) {
      const lo = (d - 1) as Difficulty;
      expect(wavesFor(d)).toBeGreaterThanOrEqual(wavesFor(lo));
      expect(livesFor(d)).toBeLessThan(livesFor(lo));
    }
    const hp = (d: Difficulty) => {
      const s = createLevel(d, new Rng(1), 'road', 'zigzag');
      callWave(s);
      step(s, 0.01);
      return s.creeps[0].max;
    };
    expect(hp(5)).toBeGreaterThan(hp(1));
  });

  it('builds, upgrades and sells against the gold', () => {
    const s = createLevel(2, new Rng(1), 'road', 'zigzag');
    const spot = s.level.spots[0];
    const gold = s.gold;
    expect(build(s, spot, 'bolt')).toBe(true);
    expect(s.gold).toBe(gold - TOWERS.bolt.cost[0]);
    expect(build(s, spot, 'frost')).toBe(false);
    expect(build(s, s.level.exit, 'bolt')).toBe(false);
    expect(upgrade(s, spot)).toBe(true);
    expect(towerAt(s, spot)!.lvl).toBe(2);
    s.gold = 0;
    expect(upgrade(s, spot)).toBe(false);
    const back = sell(s, spot);
    expect(back).toBeGreaterThan(0);
    expect(towerAt(s, spot)).toBeUndefined();
  });

  it('without towers the creeps walk in and the keep falls', () => {
    const s = createLevel(3, new Rng(2), 'road');
    let lost = false;
    for (let i = 0; i < 400 / DT && !lost; i++) lost = step(s, DT).lost;
    expect(lost).toBe(true);
    expect(s.lives).toBe(0);
  });

  it('calling a wave early pays a bonus and starts it now', () => {
    const s = createLevel(1, new Rng(2), 'road', 'zigzag');
    const gold = s.gold;
    const bonus = callWave(s);
    expect(bonus).toBeGreaterThan(1);
    expect(s.wave).toBe(1);
    expect(s.gold).toBe(gold + bonus);
    expect(scoreOf(s)).toBe(bonus);
    // Not again while the wave is still walking in.
    step(s, 0.1);
    expect(callWave(s)).toBe(0);
  });

  it('mortars can’t hit flyers; bolts can', () => {
    for (const type of ['splash', 'bolt'] as const) {
      const s = createLevel(1, new Rng(1), 'flyers', 'zigzag');
      s.waves = [{ spawns: [{ at: 0, type: 'flyer', entrance: 0 }], boss: false }];
      s.gold = 999;
      // Towers along the flight line.
      for (const sp of s.level.spots.slice(0, 6)) build(s, sp, type);
      callWave(s);
      for (let i = 0; i < 60 / DT && !s.ended; i++) step(s, DT);
      expect(s.kills, type).toBe(type === 'bolt' ? 1 : 0);
    }
  });

  it('kill streaks unlock a bounty, overcharge, a freeze and meteors', () => {
    const s = createLevel(3, new Rng(4), 'swarm', 'zigzag');
    s.gold = 2000;
    for (const sp of s.level.spots) build(s, sp, 'splash');
    for (const sp of s.level.spots) upgrade(s, sp);
    for (const sp of s.level.spots) upgrade(s, sp);
    const perks: string[] = [];
    for (let i = 0; i < 400 / DT && !s.ended; i++) {
      const ev = step(s, DT);
      if (ev.perk) perks.push(ev.perk);
    }
    expect(perks[0]).toBe('bounty');
    expect(perks).toContain('overcharge');
    expect(s.streak.best).toBeGreaterThanOrEqual(STREAK_TIERS[1]);

    const t = createLevel(3, new Rng(4), 'road', 'zigzag');
    callWave(t);
    for (let i = 0; i < 4 / DT; i++) step(t, DT);
    const before = t.creeps.map((c) => c.hp);
    grant(t, 'meteor');
    expect(t.creeps.every((c, i) => c.hp < before[i])).toBe(true);
    grant(t, 'freeze');
    step(t, 0.01);
    const d0 = new Map(t.creeps.map((c) => [c.id, c.d]));
    step(t, 1);
    const walked = t.creeps.filter((c) => d0.has(c.id)).map((c) => c.d - d0.get(c.id)! - CREEPS[c.type].speed * 0.25);
    expect(Math.max(...walked)).toBeLessThanOrEqual(0);
  });

  it('a steady player clears every kind at every level (Master is the hard one)', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed, id));
        const wins = runs.filter((s) => s.ended === 'won');
        expect(wins.length, `${id} level ${d}`).toBeGreaterThanOrEqual(d >= 5 ? 2 : 5);
        for (const s of wins) {
          expect(s.lives).toBeGreaterThan(0);
          expect(scoreOf(s)).toBeGreaterThan(0);
        }
      }
  });

  it('split roads and armour are held about as often as the open road at Master', () => {
    for (const id of ['twin', 'armour', 'shift'] as const) {
      const wins = Array.from({ length: 12 }, (_, i) => autopilot(5, i * 13 + 3, id)).filter((s) => s.ended === 'won').length;
      expect(wins, id).toBeGreaterThanOrEqual(9);
    }
  });

  it('every hand-made map can be held at the levels it shows up', () => {
    for (const m of PACK) {
      const d = m.max;
      const kind: KindId = mapsFor('twin', d).includes(m) ? 'twin' : mapsFor('shift', d).includes(m) ? 'shift' : 'road';
      const runs = [1, 2, 3, 4, 5, 6].map((seed) => autopilot(d, seed, kind, m.id));
      const wins = runs.filter((s) => s.ended === 'won').length;
      expect(wins, `${m.id} level ${d}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('three stars take a better run than a steady player’s average', () => {
    for (const d of LEVELS) {
      const scores = ['road', 'swarm', 'flyers']
        .filter((id) => kindsAt(d, KINDS).some((k) => k.id === id))
        .flatMap((id) => [1, 2, 3].map((seed) => autopilot(d, seed, id as KindId)))
        .filter((s) => s.ended === 'won')
        .map(scoreOf);
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      const [two, three] = bastion.stars(d);
      expect(avg, `level ${d}`).toBeGreaterThan(two * 0.9);
      expect(avg, `level ${d}`).toBeLessThan(three);
    }
  });
});

describe('bastion card', () => {
  it('names the kind of level on the start gate, in both languages', () => {
    for (const locale of ['en', 'fr'] as const) {
      _setLocaleForTests(locale);
      const seen = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const m = mountGame(bastion, 4, seed);
        const v = m.variant!;
        seen.add(v.id);
        expect(v.name.length).toBeLessThanOrEqual(18);
        expect((v.blurb ?? '').length, v.blurb).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
      expect(seen.size).toBeGreaterThanOrEqual(5);
    }
    _setLocaleForTests('en');
  });

  it('plays from the keyboard: pick a spot, build, send a wave', () => {
    const m = mountGame(bastion, 1, 3);
    m.lives = null;
    const key = (k: string) => {
      m.inst.onKey?.(new KeyboardEvent('keydown', { key: k }));
      m.inst.onKey?.(new KeyboardEvent('keyup', { key: k }));
    };
    key('ArrowUp');
    key('1');
    key(' ');
    m.run(1);
    expect(m.status).toMatch(/Wave 1\/5/);
    expect(m.score).toBeGreaterThan(0);
    m.inst.destroy?.();
    m.root.remove();
  });
});

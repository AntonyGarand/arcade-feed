import { describe, expect, it } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { formation as def } from '../src/games/formation';
import { variantOf } from '../src/games/formation/names';
import { PACK } from '../src/games/formation/pack';
import {
  aliveCount,
  bossHpFor,
  CANNON_HW,
  CANNON_Y,
  CELL_W,
  colsFor,
  COMBO_TIERS,
  comboWindow,
  createLevel,
  critterAt,
  fireGapFor,
  formationPoints,
  grant,
  KINDS,
  type KindId,
  leftCount,
  LIFE_BONUS,
  livesFor,
  offered,
  rowsFor,
  shieldUp,
  shooters,
  type State,
  step,
  tickFor,
  tickNow,
  TWISTS,
  type TwistId,
  twistsFor,
  W,
} from '../src/games/formation/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Is the cannon at `x` in the path of an enemy shot that lands within `soon` seconds? */
const danger = (s: State, x: number, soon: number) =>
  s.bombs.some((m) => {
    const t = (CANNON_Y - 10 - m.y) / m.vy;
    return Math.abs(m.x + m.vx * Math.max(0, t) - x) < CANNON_HW + 7 && t < soon && m.y < CANNON_Y + 6;
  }) || s.critters.some((k) => k.alive && k.dive && !k.dive.back && k.dive.y > CANNON_Y - 150 && Math.abs(k.dive.x - x) < CANNON_HW + 20);

/**
 * Drag like a player: under the nearest shooting critter (leading the march), fire when lined up, and
 * step aside from shots about to land. Shield bearers are only shot when their shield will be down.
 * `sloppy` aims up to that many units off and sees shots later.
 */
function pilot(s: State, sloppy: number, off: number) {
  const can = shooters(s);
  // Lead each critter by the march during the shot's flight (6 units per tick, shots at 400 units/s).
  const aims = can.map((k) => {
    const p = critterAt(s, k);
    const flight = (CANNON_Y - p.y) / 400;
    return {
      x: p.x + off * sloppy + s.dir * 6 * Math.floor(flight / tickNow(s) + 0.5),
      ok: !shieldUp(s, k, s.time + flight + 0.05) && !shieldUp(s, k, s.time + flight + 0.15),
    };
  });
  // Divers on their way down, and the mothership (lead it a little).
  for (const k of s.critters)
    if (k.alive && k.dive && !k.dive.back && k.dive.y < CANNON_Y - 120) aims.push({ x: k.dive.x + off * sloppy, ok: true });
  if (s.boss && s.boss.hp > 0) aims.push({ x: s.boss.x + s.boss.dir * 50 * 0.9 + off * sloppy, ok: true });
  if (!aims.length) return;
  const look = sloppy ? 0.55 : 0.9;
  const open = aims.some((a) => a.ok) ? aims.filter((a) => a.ok) : aims;
  let want = open.reduce((a, b) => (Math.abs(b.x - s.px) < Math.abs(a.x - s.px) ? b : a)).x;
  if (danger(s, want, look)) {
    let best = want;
    for (let dx = 4; dx < W; dx += 4)
      for (const x of [want - dx, want + dx]) if (x > 15 && x < W - 15 && !danger(s, x, look) && best === want) best = x;
    want = best;
  }
  s.target = want;
  s.fire = !danger(s, s.px, look * 0.6) && aims.some((a) => a.ok && Math.abs(a.x - s.px) < 6);
}

interface Opts {
  kind?: KindId;
  twist?: TwistId | null;
  layout?: string;
  sloppy?: number;
}

function autopilot(d: Difficulty, seed: number, o: Opts = {}) {
  const s = createLevel(d, new Rng(seed), o.kind, { twist: o.twist, layout: o.layout });
  const noise = new Rng(seed * 3);
  let off = 0;
  for (let t = 0, f = 0; t < 240; t += DT, f++) {
    if (f % 24 === 0) off = noise.next() * 2 - 1;
    pilot(s, o.sloppy ?? 0, off);
    const ev = step(s, DT);
    if (ev.cleared) return { s, win: true };
    if (ev.over) return { s, win: false };
  }
  return { s, win: false };
}

/** Clears needed out of `n` autopilot runs: Master may beat even the bot now and then. */
const need = (d: Difficulty, n: number) => Math.ceil(n * (d === 5 ? 0.5 : 0.6));

describe('formation rules', () => {
  it('deals the same formation from the same seed', () => {
    const a = createLevel(3, new Rng(42));
    const b = createLevel(3, new Rng(42));
    expect(a.kind).toBe(b.kind);
    expect([a.ox, a.dir, a.critters, a.boss, a.reserves, a.twist, a.layout?.id]).toEqual([
      b.ox,
      b.dir,
      b.critters,
      b.boss,
      b.reserves,
      b.twist,
      b.layout?.id,
    ]);
    const looks = (s: State) => s.critters.map((k) => k.k);
    expect([1, 2, 3, 4, 5].some((k) => looks(createLevel(3, new Rng(42 + k))).join() !== looks(a).join())).toBe(true);
    expect(createLevel(3, new Rng(42), 'block').critters.length).toBe(rowsFor(3) * colsFor(3));
  });

  it('gets harder: more critters, a faster march, more fire, a shorter combo window, fewer hearts at Master', () => {
    for (const d of LEVELS.slice(1)) {
      const p = (d - 1) as Difficulty;
      expect(rowsFor(d) * colsFor(d)).toBeGreaterThanOrEqual(rowsFor(p) * colsFor(p));
      expect(tickFor(d)).toBeLessThan(tickFor(p));
      expect(fireGapFor(d)).toBeLessThan(fireGapFor(p));
      expect(comboWindow(d)).toBeLessThan(comboWindow(p));
    }
    expect(livesFor(5)).toBe(2);
  });

  it('marches faster as it thins out, and steps down at the edges', () => {
    const s = createLevel(1, new Rng(3), 'block');
    const full = tickNow(s);
    for (const k of s.critters.slice(0, -3)) k.alive = false;
    expect(tickNow(s)).toBeLessThan(full / 2);
    const y = s.oy;
    s.fire = false;
    for (let t = 0; t < 10; t += DT) step(s, DT);
    expect(s.oy).toBeGreaterThan(y);
  });

  it('shoots a critter straight above the cannon', () => {
    const s = createLevel(1, new Rng(4), 'block');
    s.bombIn = 99;
    s.shields = [];
    const k = shooters(s)[0];
    s.px = critterAt(s, k).x;
    s.tick = 99;
    s.fire = true;
    for (let t = 0; t < 1.5 && aliveCount(s) === s.critters.length; t += DT) step(s, DT);
    expect(k.alive).toBe(false);
    expect(s.score).toBeGreaterThan(0);
  });

  it('is lost when the cannon sits under fire, or when the formation lands', () => {
    for (const d of [4, 5] as const) {
      const s = createLevel(d, new Rng(5), 'block', { twist: null });
      s.diveIn = 1e9;
      let over = false;
      let hurt = 0;
      for (let t = 0; t < 120 && !over; t += DT) {
        s.target = s.bombs.at(-1)?.x ?? s.px;
        const ev = step(s, DT);
        if (ev.hurt) hurt++;
        over = ev.over;
      }
      expect(over).toBe(true);
      expect(hurt).toBe(livesFor(d));
    }
    const l = createLevel(1, new Rng(6), 'block');
    l.bombIn = 1e9;
    let landed = false;
    for (let t = 0; t < 300 && !landed; t += DT) landed = step(l, DT).over;
    expect(landed).toBe(true);
    expect(l.lives).toBe(livesFor(1));
  });

  it('is cleared by an autopilot at every level, with the star goals in reach but not a given', () => {
    for (const d of LEVELS) {
      const runs = [1, 2, 3, 4, 5, 6].map((k) => autopilot(d, k * 31 + d));
      const slow = [1, 2, 3, 4, 5, 6].map((k) => autopilot(d, k * 31 + d, { sloppy: 9 }));
      const wins = runs.filter((r) => r.win);
      expect(wins.length, `level ${d}`).toBeGreaterThanOrEqual(need(d, 6));
      for (const r of wins) expect(r.s.score).toBeGreaterThanOrEqual(formationPoints(d) + r.s.lives * LIFE_BONUS);
      const [two, three] = def.stars(d);
      const scores = wins.map((r) => r.s.score);
      expect(Math.max(...scores), `level ${d}`).toBeGreaterThanOrEqual(three);
      expect(scores.filter((x) => x >= two).length, `level ${d}`).toBeGreaterThanOrEqual(wins.length / 2);
      expect(slow.filter((r) => r.win).length, `level ${d} slow`).toBeGreaterThanOrEqual(d === 5 ? 2 : 3);
      expect(two, `level ${d}`).toBeGreaterThan(formationPoints(d) + livesFor(d) * LIFE_BONUS);
    }
  });

  it('three stars take more than a perfect bot gets every time at the top levels', () => {
    for (const d of [4, 5] as const) {
      const wins = Array.from({ length: 12 }, (_, k) => autopilot(d, k * 13 + 1)).filter((r) => r.win);
      expect(wins.filter((r) => r.s.score >= def.stars(d)[1]).length, `level ${d}`).toBeLessThan(wins.length);
    }
  });

  it('plays from the keyboard when mounted', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(def, d, 9);
      expect(m.score).toBe(0);
      expect(m.lives).toEqual([livesFor(d), livesFor(d)]);
      expect(m.status).toMatch(/left/);
      m.inst.onKey!(new KeyboardEvent('keydown', { key: ' ' }));
      // Sweep left and right while firing.
      for (let i = 0; i < 4 && !m.outcome; i++) {
        const key = i % 2 ? 'ArrowRight' : 'ArrowLeft';
        m.inst.onKey!(new KeyboardEvent('keydown', { key }));
        m.run(0.7);
        m.inst.onKey!(new KeyboardEvent('keyup', { key }));
      }
      expect(m.score).toBeGreaterThan(0);
      expect(m.inst.onKey!(new KeyboardEvent('keydown', { key: 'q' }))).toBe(false);
      m.inst.destroy?.();
      m.root.remove();
    }
  });

  it('deals every kind and twist across seeds, each with the same points on offer', () => {
    const seen = new Set<string>();
    const twists = new Set<string>();
    for (let seed = 0; seed < 150; seed++) {
      const s = createLevel(5, new Rng(seed));
      seen.add(s.kind);
      twists.add(String(s.twist));
    }
    expect(seen.size).toBe(KINDS.length);
    expect([...twists].sort()).toEqual([...TWISTS].sort());
    for (let seed = 0; seed < 30; seed++) expect(createLevel(3, new Rng(seed)).twist).toBeNull();
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS))
        for (const twist of [null, ...(d >= 4 ? twistsFor(id) : [])]) {
          const s = createLevel(d, new Rng(7), id, { twist });
          expect(s.kind).toBe(id);
          expect(offered(s), `${id}+${twist} ${d}`).toBe(formationPoints(d));
        }
    expect(twistsFor('armour')).not.toContain('armour');
    expect(twistsFor('swoop')).not.toContain('divers');
  });

  it('deals the kind’s special pieces', () => {
    const armour = createLevel(3, new Rng(1), 'armour');
    expect(armour.critters.filter((k) => k.type === 'armour' && k.hp === 2).length).toBeGreaterThanOrEqual(colsFor(3));
    const swoop = createLevel(3, new Rng(1), 'swoop');
    expect(swoop.critters.filter((k) => k.type === 'diver').length).toBeGreaterThan(3);
    const boss = createLevel(3, new Rng(1), 'mothership');
    expect(boss.boss?.hp).toBe(bossHpFor(3));
    expect(leftCount(boss)).toBe(aliveCount(boss) + 1);
    expect(createLevel(3, new Rng(1), 'splitter').critters.filter((k) => k.type === 'splitter').length).toBeGreaterThan(5);
    expect(createLevel(3, new Rng(1), 'shielded').critters.filter((k) => k.type === 'shielded').length).toBeGreaterThan(5);
    expect(createLevel(3, new Rng(1), 'snipers').critters.filter((k) => k.type === 'sniper').length).toBeGreaterThan(5);
    const res = createLevel(4, new Rng(1), 'reserves', { twist: null });
    expect(res.reserves.length).toBe(colsFor(4));
    expect(leftCount(res)).toBe(rowsFor(4) * colsFor(4));
  });

  it('a splitter bursts into two diving minis, each worth a quarter', () => {
    const s = createLevel(3, new Rng(2), 'splitter');
    s.bombIn = 1e9;
    s.diveIn = 1e9;
    s.shields = [];
    s.tick = 99;
    const k = shooters(s).find((q) => q.type === 'splitter') ?? s.critters.find((q) => q.type === 'splitter')!;
    for (const q of s.critters) if (q !== k && q.c === k.c) q.alive = false;
    const worth = k.pts + 2 * k.split;
    s.px = critterAt(s, k).x;
    s.fire = true;
    let split = false;
    for (let t = 0; t < 1.5 && !split; t += DT) split = step(s, DT).split;
    expect(split).toBe(true);
    const minis = s.critters.filter((q) => q.type === 'mini');
    expect(minis.length).toBe(2);
    expect(minis.every((q) => q.dive && !q.dive.back)).toBe(true);
    expect(k.pts + minis[0].pts + minis[1].pts).toBe(worth);
  });

  it('a raised shield turns shots away without breaking the combo; a lowered one lets them through', () => {
    const s = createLevel(3, new Rng(2), 'shielded');
    s.bombIn = 1e9;
    s.shields = [];
    s.tick = 99;
    const k = shooters(s).find((q) => q.type === 'shielded')!;
    s.px = critterAt(s, k).x;
    // Time the shot to arrive while the shield is up.
    while (!shieldUp(s, k, s.time + 0.3) || !shieldUp(s, k, s.time + 0.7)) s.time += 0.05;
    s.combo.hit(3);
    s.fire = true;
    let blocked = false;
    for (let t = 0; t < 0.5 && !blocked; t += DT) blocked = step(s, DT).pops.some((p) => p.blocked);
    expect(blocked).toBe(true);
    expect(k.alive).toBe(true);
    expect(s.combo.count).toBe(3);
    for (let t = 0; t < 4 && k.alive; t += DT) step(s, DT);
    expect(k.alive).toBe(false);
  });

  it('snipers aim their shots at the cannon', () => {
    const s = createLevel(3, new Rng(2), 'snipers');
    for (const k of s.critters) if (k.type !== 'sniper') k.alive = false;
    s.px = 20;
    s.tick = 99;
    for (let t = 0; t < 6 && !s.bombs.length; t += DT) step(s, DT);
    expect(s.bombs.length).toBeGreaterThan(0);
    expect(s.bombs[0].vx).toBeLessThan(0);
  });

  it('reserves fly in to fill the lowest hole', () => {
    const s = createLevel(4, new Rng(2), 'reserves', { twist: null });
    s.bombIn = 1e9;
    const low = Math.max(...s.critters.map((k) => k.r));
    const gone = s.critters.find((k) => k.r === low)!;
    gone.alive = false;
    let came = false;
    for (let t = 0; t < 6 && !came; t += DT) came = step(s, DT).reserve;
    expect(came).toBe(true);
    const k = s.critters.at(-1)!;
    expect([k.c, k.r]).toEqual([gone.c, gone.r]);
    expect(k.dive?.back).toBe(true);
  });

  it('never steps down two ticks in a row, reserves or not', () => {
    for (const d of [4, 5] as const)
      for (const kind of ['reserves', 'splitter', 'swoop'] as const)
        for (let seed = 1; seed <= 12; seed++) {
          const s = createLevel(d, new Rng(seed * 13), kind);
          let down = 0;
          let worst = 0;
          for (let t = 0; t < 60; t += DT) {
            const { oy, pose } = s;
            pilot(s, 0, 0);
            const ev = step(s, DT);
            if (s.pose !== pose) worst = Math.max(worst, (down = s.oy > oy ? down + 1 : 0));
            if (ev.cleared || ev.over) break;
          }
          expect(worst, `${kind} level ${d} seed ${seed}`).toBeLessThanOrEqual(1);
        }
  });

  it('reserves stay out of a cleared side column that marched past the wall', () => {
    const s = createLevel(4, new Rng(2), 'reserves', { twist: null });
    s.bombIn = 1e9;
    s.diveIn = 1e9;
    s.tick = 99;
    s.ox = -CELL_W;
    for (const k of s.critters) if (k.c === 0 || k.c === 3) k.alive = false;
    let came = false;
    for (let t = 0; t < 6 && !came; t += DT) came = step(s, DT).reserve;
    expect(came).toBe(true);
    expect(s.critters.at(-1)!.c).toBe(3);
  });

  it('sends divers swooping at the cannon, and back to their slot when they miss', () => {
    const s = createLevel(3, new Rng(2), 'swoop');
    s.bombIn = 1e9;
    s.diveIn = 0;
    let dove = false;
    let back = false;
    for (let t = 0; t < 12 && !back; t += DT) {
      s.px = 20; // stay clear; it may still ram, so keep the cannon safe
      s.safe = 1;
      if (step(s, DT).dove) dove = true;
      back = s.critters.some((k) => k.dive?.back);
    }
    expect(dove).toBe(true);
    expect(back).toBe(true);
  });

  it('every kind can be cleared at every level it is dealt', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        if (id === 'pack') continue;
        const runs = [1, 2, 3, 4, 5].map((k) => autopilot(d, k * 17 + d, { kind: id, twist: null }));
        expect(runs.filter((r) => r.win).length, `${id} level ${d}`).toBeGreaterThanOrEqual(need(d, 5));
      }
  });

  it('every twist can be cleared at Expert and Master', () => {
    for (const d of [4, 5] as const)
      for (const t of TWISTS) {
        const runs = [1, 2, 3, 4, 5].map((k) => autopilot(d, k * 23 + d, { kind: 'block', twist: t }));
        expect(runs.filter((r) => r.win).length, `${t} level ${d}`).toBeGreaterThanOrEqual(need(d, 5));
      }
  });

  it('has at least twelve hand-made formations, each well formed and sized for its levels', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((l) => l.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(PACK.filter((l) => d >= l.min && d <= l.max).length, `level ${d}`).toBeGreaterThanOrEqual(3);
    for (const l of PACK) {
      expect(l.name().length).toBeLessThanOrEqual(18);
      for (const row of l.map) expect(row, l.id).toMatch(/^[.xAvsSr]{1,8}$/);
      for (let d = l.min; d <= l.max; d++) {
        const s = createLevel(d, new Rng(3), 'pack', { layout: l.id, twist: null });
        expect(s.layout?.id).toBe(l.id);
        expect(offered(s)).toBe(formationPoints(d));
        // About as many hits to clear as the level's own block.
        const hits = s.critters.reduce((n, k) => n + k.hp + (k.split ? 2 : 0), 0);
        const block = rowsFor(d) * colsFor(d);
        expect(hits / block, `${l.id} ${d}`).toBeGreaterThanOrEqual(0.7);
        expect(hits / block, `${l.id} ${d}`).toBeLessThanOrEqual(1.35);
      }
    }
  });

  it('every hand-made formation can be cleared at every level it is dealt', () => {
    for (const l of PACK)
      for (let d = l.min; d <= l.max; d++) {
        const runs = [1, 2, 3, 4, 5].map((k) => autopilot(d, k * 19 + d, { kind: 'pack', layout: l.id, twist: null }));
        expect(runs.filter((r) => r.win).length, `${l.id} level ${d}`).toBeGreaterThanOrEqual(need(d, 5));
      }
  });

  it('hits in a row unlock rapid fire, then a spread shot', () => {
    const s = createLevel(2, new Rng(8), 'block');
    s.bombIn = 1e9;
    s.shields = [];
    const powers: string[] = [];
    for (let t = 0; t < 60 && powers.length < 2 && aliveCount(s); t += DT) {
      pilot(s, 0, 0);
      const ev = step(s, DT);
      if (ev.power) powers.push(ev.power);
    }
    expect(powers).toEqual(['rapid', 'spread']);
    expect(s.combo.count).toBeGreaterThanOrEqual(COMBO_TIERS[1]);
  });

  it('the combo runs out without hits; the shield takes a hit; the smart bomb clears the front row', () => {
    const s = createLevel(1, new Rng(3), 'block');
    s.combo.hit(4);
    s.bombIn = 1e9;
    for (let t = 0; t < comboWindow(1) + 0.1; t += DT) step(s, DT);
    expect(s.combo.count).toBe(0);
    grant(s, 'guard');
    s.fire = false;
    s.bombs = [{ x: s.px, y: CANNON_Y - 10, vx: 0, vy: 100 }];
    s.bombIn = 1e9;
    const ev = step(s, DT);
    expect(ev.blocked).toBe(true);
    expect(s.lives).toBe(livesFor(1));
    const n = aliveCount(s);
    const low = Math.max(...s.critters.filter((k) => k.alive).map((k) => k.r));
    const score = s.score;
    grant(s, 'bomb');
    expect(s.critters.some((k) => k.alive && k.r === low)).toBe(false);
    expect(aliveCount(s)).toBeLessThan(n);
    expect(s.score).toBeGreaterThan(score);
  });

  it('names the kind, the hand-made formation and the twist on the gate', () => {
    const m = mountGame(def, 3, 4);
    const s = createLevel(3, new Rng(4));
    expect(m.variant?.id).toBe(s.layout ? `pack:${s.layout.id}` : s.kind);
    m.inst.destroy?.();
    m.root.remove();
    for (let seed = 1; seed < 10; seed++) {
      const top = mountGame(def, 5, seed);
      expect(top.variant!.blurb).toMatch(/\+/);
      top.inst.destroy?.();
      top.root.remove();
    }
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

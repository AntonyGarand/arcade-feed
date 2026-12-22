import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { kindsAt } from '../src/core/variety';
import { _setLocaleForTests } from '../src/core/i18n';
import { skyguard as def, variantOf } from '../src/games/skyguard';
import { colX, createLevel, type LevelOpts, packAt, packCities } from '../src/games/skyguard/level';
import { PACK } from '../src/games/skyguard/pack';
import {
  AIM_MIN_Y,
  ammoFor,
  AMMO_POINTS,
  ammoLeft,
  baseFor,
  BIG_S,
  CRATE_AMMO,
  blastMax,
  blastR,
  citiesFor,
  citiesLeft,
  CITY_POINTS,
  fire,
  FOG_Y,
  grant,
  flightTime,
  GROUND_Y,
  GROW_S,
  holdFor,
  incoming,
  KINDS,
  type KindId,
  type Missile,
  MISSILE_POINTS,
  missilesFor,
  PAYLOAD,
  predict,
  seen,
  SHOT_V,
  SLOW_S,
  STREAK_TIERS,
  SUPPLY_AMMO,
  speedFor,
  splitsFor,
  type State,
  step,
  TWIST_MIN,
  TWISTS,
  W,
  waveSize,
} from '../src/games/skyguard/rules';
import { mountGame } from './support/mount';

const DT = 1 / 60;

/** Will a pending interceptor or a live blast catch this missile? */
function covered(s: State, m: Missile): boolean {
  const r = blastMax(s) * 0.8;
  for (const sh of s.shots) {
    const p = predict(s, m, Math.hypot(sh.tx - sh.x, sh.ty - sh.y) / SHOT_V + GROW_S);
    if (Math.hypot(p.x - sh.tx - s.wind * GROW_S, p.y - sh.ty) < r) return true;
  }
  for (const b of s.blasts) {
    if (b.kind === 'impact') continue;
    const lag = Math.max(0, GROW_S - b.age);
    const p = predict(s, m, lag);
    if (Math.hypot(p.x - b.x - s.wind * lag, p.y - b.y) < Math.max(blastR(b), b.age < GROW_S ? b.max * 0.8 : 0)) return true;
  }
  return false;
}

/**
 * Defend like a player: take the lowest missile nobody covers yet, lead it so the blast peaks on it,
 * fire from the nearest launcher. It only sees what's under the fog and allows for the wind.
 * `sloppy` waits for a missile to be on screen a while, aims a few units off and fires at most
 * every 0.4 s.
 */
function pilot(s: State, sloppy: boolean, noise: Rng, wait: { t: number }) {
  if (sloppy && s.time < wait.t) return;
  const todo = s.missiles.filter((m) => seen(s, m) && !covered(s, m) && (!sloppy || m.age > 1)).sort((a, b) => b.y - a.y);
  for (const m of todo) {
    const b = baseFor(s, m.x);
    if (!b) return;
    let t = 0.5;
    for (let i = 0; i < 6; i++) {
      const p = predict(s, m, t);
      t = flightTime(b.x, p.x, p.y) + GROW_S * 0.8;
    }
    let p = predict(s, m, t);
    if (m.splitY && p.y >= m.splitY) continue; // let it split, then take the pieces
    if (p.y > AIM_MIN_Y) continue;
    if (!sloppy) {
      // Nudge the blast to also catch neighbours that will be close by then.
      const others = todo.filter((o) => o !== m).map((o) => predict(s, o, t));
      let most = 0;
      for (const q of [p, ...others.map((o) => ({ x: (o.x + p.x) / 2, y: (o.y + p.y) / 2 }))]) {
        if (Math.hypot(q.x - p.x, q.y - p.y) > blastMax(s) * 0.7) continue;
        const n = others.filter((o) => Math.hypot(o.x - q.x, o.y - q.y) < blastMax(s) * 0.75).length;
        if (n > most) [most, p] = [n, q];
      }
    }
    if (sloppy) {
      // A person leads too little and lands a bit off.
      const q = predict(s, m, t * 0.7);
      p = { x: q.x + (noise.next() - 0.5) * 30, y: q.y + (noise.next() - 0.5) * 20 };
    }
    fire(s, p.x - s.wind * GROW_S * 0.8, p.y);
    if (sloppy) {
      wait.t = s.time + 0.4;
      return;
    }
  }
}

function autopilot(d: Difficulty, seed: number, sloppy = false, opts: LevelOpts = {}) {
  const s = createLevel(d, new Rng(seed), opts);
  const noise = new Rng(seed * 5);
  const wait = { t: 0 };
  for (let t = 0; t < 120; t += DT) {
    pilot(s, sloppy, noise, wait);
    const ev = step(s, DT);
    if (ev.cleared) return { s, win: true };
    if (ev.over) return { s, win: false };
  }
  return { s, win: false };
}

const pieces = (s: State) => s.plan.reduce((n, p) => n + (p.splitY || p.bomber ? p.kids.length : 1), 0);

describe('skyguard rules', () => {
  it('deals the same wave from the same seed', () => {
    for (const d of LEVELS)
      for (const seed of [1, 42, 99]) {
        const a = createLevel(d, new Rng(seed));
        const b = createLevel(d, new Rng(seed));
        expect(a.plan).toEqual(b.plan);
        expect([a.kind, a.twist, a.pack?.id, a.wind, a.crates]).toEqual([b.kind, b.twist, b.pack?.id, b.wind, b.crates]);
        expect(a.cities).toEqual(b.cities);
      }
    expect(createLevel(4, new Rng(42)).plan).not.toEqual(createLevel(4, new Rng(43)).plan);
    expect(createLevel(2, new Rng(1), { kind: 'barrage' }).plan.length).toBe(missilesFor(2));
  });

  it('gets harder: more and faster missiles, and more of them split', () => {
    for (const d of LEVELS.slice(1)) {
      const p = (d - 1) as Difficulty;
      expect(missilesFor(d)).toBeGreaterThan(missilesFor(p));
      expect(speedFor(d)).toBeGreaterThan(speedFor(p));
      expect(splitsFor(d)).toBeGreaterThan(splitsFor(p));
      expect(waveSize(d)).toBeGreaterThan(waveSize(p));
      expect(citiesFor(d)).toBeLessThanOrEqual(citiesFor(p));
    }
    expect(createLevel(5, new Rng(3), { kind: 'barrage' }).plan.filter((p) => p.splitY).length).toBe(splitsFor(5));
  });

  it('fires from the nearest launcher with ammo, and a blast takes out a missile', () => {
    const s = createLevel(1, new Rng(4), { kind: 'barrage' });
    s.clock = 100; // launch the whole wave at once
    step(s, DT);
    const m = s.missiles[0];
    expect(fire(s, 10, 200)).toBe(true);
    expect(s.bases[0].ammo).toBe(ammoFor(1) - 1);
    s.bases[0].ammo = 0;
    fire(s, 10, 200);
    expect(s.bases[1].ammo).toBe(ammoFor(1) - 1);
    s.shots = [];
    s.blasts.push({ id: 1000, x: m.x, y: m.y + m.vy * 0.3, max: 30, age: 0, kind: 'shot', hits: 0 });
    let killed = 0;
    for (let i = 0; i < 40; i++) killed += step(s, DT).killed;
    expect(killed).toBeGreaterThan(0);
    expect(s.score).toBe(killed * MISSILE_POINTS);
  });

  it('is lost without a shot fired, at every level (Easy included)', () => {
    for (const d of LEVELS) {
      let cleared = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const s = createLevel(d, new Rng(seed * 7919));
        let ev = step(s, DT);
        for (let t = 0; t < 120 && !ev.cleared && !ev.over; t += DT) ev = step(s, DT);
        if (ev.cleared) cleared++;
      }
      expect(cleared, `level ${d}`).toBeLessThanOrEqual(1);
    }
  });

  it('no kind of wave is a gift at Master: a sloppy player clears volleys about as often as the others', () => {
    const wins = (kind: KindId) =>
      Array.from({ length: 16 }, (_, k) => autopilot(5, (k + 1) * 7919, true, { kind }).win).filter(Boolean).length;
    for (const { id } of kindsAt(5, KINDS)) expect(wins(id), id).toBeLessThanOrEqual(11);
  });

  it('is lost when too few cities stand', () => {
    const s = createLevel(5, new Rng(5));
    let over = false;
    for (let t = 0; t < 120 && !over; t += DT) over = step(s, DT).over;
    expect(over).toBe(true);
    expect(citiesLeft(s)).toBe(0);
    const easy = createLevel(1, new Rng(5));
    easy.cities.forEach((c, i) => (c.alive = i < holdFor(1)));
    expect(step(easy, DT).over).toBe(false);
    easy.cities[0].alive = false;
    expect(step(easy, DT).over).toBe(true);
  });

  it('is cleared by an autopilot at every level, with cities and ammo left; harder up the levels', () => {
    const slowWins: number[] = [];
    for (const d of LEVELS) {
      const seeds = Array.from({ length: 10 }, (_, k) => k * 23 + d);
      const runs = seeds.map((k) => autopilot(d, k));
      const slow = seeds.map((k) => autopilot(d, k, true));
      const wins = runs.filter((r) => r.win);
      expect(wins.length, `level ${d}`).toBeGreaterThanOrEqual(d < 5 ? 8 : 7);
      for (const r of wins) {
        expect(incoming(r.s)).toBe(0);
        expect(r.s.score).toBe(r.s.kills * MISSILE_POINTS + citiesLeft(r.s) * CITY_POINTS + ammoLeft(r.s) * AMMO_POINTS);
        expect(r.s.kills).toBeLessThanOrEqual(waveSize(d));
        expect(r.s.kills).toBeGreaterThanOrEqual(waveSize(d) * 0.85);
      }
      const [two, three] = def.stars(d);
      const scores = wins.map((r) => r.s.score);
      expect(Math.max(...scores), `level ${d}`).toBeGreaterThanOrEqual(three);
      expect(scores.filter((x) => x >= two).length, `level ${d}`).toBeGreaterThanOrEqual(wins.length / 2);
      // Three stars takes a clean run: never on Hard up for a player who leads too little.
      expect(slow.filter((r) => r.s.score >= three).length, `level ${d} slow`).toBeLessThanOrEqual(d >= 3 ? 2 : 10);
      slowWins.push(slow.filter((r) => r.win).length);
    }
    // A sloppy player clears Easy every time, and has a harder and harder time from there.
    expect(slowWins[0]).toBeGreaterThanOrEqual(9);
    expect(slowWins[4]).toBeLessThan(slowWins[0]);
    expect(slowWins[2]).toBeLessThanOrEqual(slowWins[1]);
  });

  it('aims and fires from the keyboard when mounted', () => {
    for (const d of [1, 5] as const) {
      const m = mountGame(def, d, 9);
      expect(m.score).toBe(0);
      expect(m.lives).toBeNull();
      expect(m.status).toMatch(/missile/);
      const before = Number(/(\d+) interceptors/.exec(m.status)![1]);
      const key = (k: string, type = 'keydown') => m.inst.onKey!(new KeyboardEvent(type, { key: k }));
      key('ArrowUp');
      m.run(0.5);
      key('ArrowUp', 'keyup');
      expect(key(' ')).toBe(true);
      expect(key('z')).toBe(true);
      m.run(3);
      expect(m.outcome).toBe('');
      expect(m.status).toContain(`${before - 2} interceptors`);
      expect(key('q')).toBe(false);
      m.inst.destroy?.();
      m.root.remove();
    }
    expect(W).toBeGreaterThan(GROUND_Y - 100);
  });

  it('deals the same kind of wave from the same seed, several kinds across seeds, and twists on top', () => {
    const seen4 = new Set<string>();
    const twists = new Set<string>();
    for (let seed = 0; seed < 120; seed++) {
      const s = createLevel(4, new Rng(seed));
      seen4.add(s.kind);
      twists.add(String(s.twist));
    }
    expect(seen4.size).toBe(kindsAt(4, KINDS).length);
    expect([...twists].sort()).toEqual([...TWISTS].sort());
    for (let seed = 0; seed < 40; seed++) {
      const s = createLevel(1, new Rng(seed));
      expect(['barrage', 'weavers', 'swarm', 'volley', 'pack']).toContain(s.kind);
      expect(s.twist).toBeNull();
      expect(s.pack?.min ?? 1).toBe(1);
    }
    for (const d of LEVELS) expect(createLevel(d, new Rng(5)).twist === null).toBe(d < TWIST_MIN);
  });

  it('deals every kind with the same number of pieces, its twist, and an autopilot clears it', () => {
    for (const d of LEVELS)
      for (const { id } of kindsAt(d, KINDS)) {
        if (id === 'pack') continue;
        const s = createLevel(d, new Rng(7), { kind: id, twist: null });
        expect(pieces(s), `${id} ${d}`).toBe(waveSize(d));
        const twist: Record<Exclude<KindId, 'pack'>, boolean> = {
          barrage: true,
          swarm: true,
          volley: true,
          weavers: s.plan.some((p) => p.wob > 0),
          heavy: s.plan.filter((p) => p.hp > 1).length > 2 && s.crates.length === 2,
          mirv: s.plan.filter((p) => p.splitY).length > splitsFor(d),
          flank: s.plan.filter((p) => p.y > 0 && (p.x < 5 || p.x > W - 5)).length > 2,
          sprinters: s.plan.filter((p) => p.boost > 0).length > 3,
          bombers: s.plan.filter((p) => p.bomber && p.kids.length === PAYLOAD).length >= 2,
        };
        expect(twist[id], `${id} ${d}`).toBe(true);
        const runs = [1, 2, 3, 4].map((k) => autopilot(d, k * 31 + d, false, { kind: id, twist: null }));
        const wins = runs.filter((r) => r.win);
        expect(wins.length, `${id} level ${d}`).toBeGreaterThanOrEqual(3);
        const [two, three] = def.stars(d);
        for (const r of wins) expect(r.s.score, `${id} level ${d}`).toBeGreaterThanOrEqual(two - 2 * CITY_POINTS);
        expect(Math.max(...wins.map((r) => r.s.score)), `${id} level ${d}`).toBeGreaterThanOrEqual(three - 150);
      }
  });

  it('every twist can be stacked on every kind at Expert and Master and still cleared', () => {
    for (const d of [4, 5] as const)
      for (const twist of TWISTS) {
        let wins = 0;
        let runs = 0;
        for (const { id } of kindsAt(d, KINDS)) {
          for (const k of [1, 2]) {
            runs++;
            if (autopilot(d, k * 17 + d, false, { kind: id, twist }).win) wins++;
          }
        }
        expect(wins / runs, `${twist} level ${d}`).toBeGreaterThanOrEqual(0.75);
      }
  });

  it('lays out every hand-made wave right, and an autopilot clears each one at its levels', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PACK.map((p) => p.id)).size).toBe(PACK.length);
    for (const d of LEVELS) expect(packAt(d).length, `level ${d}`).toBeGreaterThanOrEqual(4);
    for (const p of PACK) {
      expect(p.ground.length, p.id).toBe(15);
      expect(
        [...p.ground].flatMap((c, i) => (c === '^' ? [colX(i)] : [])),
        p.id,
      ).toEqual([30, 150, 270]);
      for (const row of p.sky) expect(row, p.id).toMatch(/^[.oxshwb<>]{15}$/);
      // Six cities, each clear of the launchers.
      const xs = packCities(p, 6);
      expect(xs.length, p.id).toBe(6);
      for (const x of xs) for (const b of [22, 150, 278]) expect(Math.abs(x - b), p.id).toBeGreaterThan(26);
      expect(p.name().length).toBeLessThanOrEqual(18);
      expect(p.tag().length).toBeLessThanOrEqual(30);
      for (let lv = p.min; lv <= p.max; lv++) {
        const d = lv;
        const s = createLevel(lv, new Rng(3), { kind: 'pack', pack: p.id, twist: null });
        expect(s.pack?.id).toBe(p.id);
        expect(s.cities.length).toBe(citiesFor(lv));
        expect(pieces(s), `${p.id} ${d}`).toBe(waveSize(lv));
        const wins = [1, 2, 3].filter((k) => autopilot(lv, k * 13 + d, false, { kind: 'pack', pack: p.id, twist: null }).win).length;
        expect(wins, `${p.id} level ${d}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('fog hides the missiles above the cloud deck', () => {
    const s = createLevel(4, new Rng(2), { kind: 'barrage', twist: 'fog' });
    expect(s.fog).toBe(FOG_Y);
    s.clock = 100;
    step(s, DT);
    const m = s.missiles[0];
    expect(seen(s, m)).toBe(false);
    m.y = FOG_Y + 1;
    expect(seen(s, m)).toBe(true);
  });

  it('wind drifts the blasts, and rationing trades interceptors for a crate', () => {
    const s = createLevel(5, new Rng(2), { kind: 'barrage', twist: 'wind' });
    expect(Math.abs(s.wind)).toBeGreaterThan(10);
    s.blasts.push({ id: 1000, x: 150, y: 100, max: 30, age: 0, kind: 'shot', hits: 0 });
    step(s, 0.5);
    expect(s.blasts.find((b) => b.id === 1000)!.x).toBeCloseTo(150 + s.wind * 0.5, 5);
    const plain = createLevel(5, new Rng(2), { kind: 'barrage', twist: null });
    const lean = createLevel(5, new Rng(2), { kind: 'barrage', twist: 'rationed' });
    expect(lean.bases[0].ammo).toBe(plain.bases[0].ammo - 2);
    expect(lean.crates.length).toBe(plain.crates.length + 1);
  });

  it('a booster crawls, then sprints past its mark', () => {
    const s = createLevel(3, new Rng(4), { kind: 'sprinters' });
    s.clock = 100;
    step(s, DT);
    const m = s.missiles.find((x) => x.boost > 0)!;
    const v0 = Math.hypot(m.vx, m.vy);
    const mark = m.boost;
    const at = predict(s, m, 3);
    let t = 0;
    while (m.boost && t < 20) {
      step(s, DT);
      t += DT;
    }
    expect(Math.hypot(m.vx, m.vy)).toBeGreaterThan(v0 * 3);
    expect(m.y).toBeGreaterThanOrEqual(mark);
    expect(at.y).toBeGreaterThan(0);
  });

  it('a bomber drops its payload on the way across, and blasting it takes the rest with it', () => {
    const s = createLevel(5, new Rng(4), { kind: 'bombers', twist: null });
    const plan = s.plan.find((p) => p.bomber)!;
    s.clock = plan.t;
    s.plan = [plan];
    s.next = 0;
    step(s, DT);
    const b = s.missiles.find((m) => m.gap > 0)!;
    let drops = 0;
    while (b.kids.length > PAYLOAD - 2) drops += step(s, DT).drops.length;
    expect(drops).toBe(2);
    expect(s.missiles.length).toBe(3);
    s.blasts.push({ id: 1000, x: b.x + b.vx * DT, y: b.y, max: 3, age: GROW_S, kind: 'shot', hits: 0 });
    const ev = step(s, DT);
    expect(ev.killed).toBe(PAYLOAD - 2);
    expect(s.missiles).not.toContain(b);
  });

  it('a heavy warhead shrugs off its first blast and falls to the second', () => {
    const s = createLevel(3, new Rng(2), { kind: 'heavy' });
    s.clock = 100;
    step(s, DT);
    const m = s.missiles.find((x) => x.hp > 1)!;
    s.blasts.push({ id: 1000, x: m.x, y: m.y, max: 30, age: GROW_S, kind: 'shot', hits: 0 });
    const ev = step(s, DT);
    expect(ev.cracked.length).toBeGreaterThan(0);
    expect(s.missiles).toContain(m);
    expect(m.hp).toBe(1);
    s.blasts.push({ id: 1001, x: m.x, y: m.y, max: 30, age: GROW_S, kind: 'shot', hits: 0 });
    step(s, DT);
    expect(s.missiles).not.toContain(m);
  });

  it('weavers swing from side to side but still land on their mark', () => {
    const s = createLevel(2, new Rng(5), { kind: 'weavers' });
    s.clock = 100;
    step(s, DT);
    const m = s.missiles.find((x) => x.wob > 0)!;
    let off = 0;
    let landed = false;
    for (let t = 0; t < 30 && !landed; t += DT) {
      off = Math.max(off, Math.abs(m.x - m.px));
      landed = step(s, DT).impacts.some((i) => i.x === m.tx);
    }
    expect(off).toBeGreaterThan(8);
    expect(landed).toBe(true);
  });

  it('a blasted supply crate hands out interceptors', () => {
    const s = createLevel(3, new Rng(8), { kind: 'barrage' });
    const c = s.crates[0];
    s.clock = c.t;
    for (let i = 0; i < 120; i++) step(s, DT);
    const before = ammoLeft(s);
    s.blasts.push({ id: 1000, x: c.x, y: c.y, max: 30, age: GROW_S, kind: 'shot', hits: 0 });
    const ev = step(s, DT);
    expect(ev.crates.length).toBe(1);
    expect(ammoLeft(s)).toBe(before + CRATE_AMMO);
    expect(s.crates.length).toBe(0);
  });

  it('a clean streak unlocks big blasts, then a resupply, and a wasted shot ends it', () => {
    const s = createLevel(2, new Rng(4), { kind: 'barrage' });
    s.clock = 100;
    step(s, DT);
    const ammo = ammoLeft(s);
    const powers: string[] = [];
    let bigAtTier1 = 0;
    while (s.missiles.length && powers.length < 2) {
      const m = s.missiles[0];
      s.blasts.push({ id: 1000, x: m.x, y: m.y, max: 4, age: GROW_S, kind: 'shot', hits: 0 });
      const ev = step(s, DT);
      if (ev.power) powers.push(`${ev.tier}:${ev.power}`);
      if (ev.power === 'big') bigAtTier1 = s.big;
    }
    expect(powers).toEqual(['1:big', '2:supply']);
    expect(bigAtTier1).toBeCloseTo(BIG_S, 0);
    expect(s.streak).toBeGreaterThanOrEqual(STREAK_TIERS[1]);
    expect(ammoLeft(s)).toBe(ammo + 3 * SUPPLY_AMMO);
    expect(blastMax(s)).toBeGreaterThan(40);
    // A shot into empty sky: when its blast fades, the streak is over.
    s.missiles = [];
    s.crates = [];
    fire(s, 150, 40);
    let broke = 0;
    for (let i = 0; i < 180 && !broke; i++) broke = step(s, DT).broke;
    expect(broke).toBeGreaterThanOrEqual(STREAK_TIERS[1]);
    expect(s.streak).toBe(0);
    expect(s.tier).toBe(0);
  });

  it('slow motion slows the missiles, and a rebuild brings back a wrecked city', () => {
    const s = createLevel(3, new Rng(6), { kind: 'barrage' });
    s.clock = 100;
    step(s, DT);
    const m = s.missiles[0];
    const y0 = m.y;
    step(s, DT);
    const fast = m.y - y0;
    grant(s, 'slow');
    expect(s.slow).toBe(SLOW_S);
    const y1 = m.y;
    step(s, DT);
    expect(m.y - y1).toBeCloseTo(fast / 2, 5);
    s.cities[2].alive = false;
    expect(grant(s, 'rebuild')).toBe(2);
    expect(s.cities[2].alive).toBe(true);
  });

  it('keeps every kind, hand-made wave and twist within the start gate limits, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      _setLocaleForTests(lang);
      for (const twist of [null, ...TWISTS])
        for (const v of [
          ...KINDS.filter((k) => k.id !== 'pack').map((k) => ({ kind: k.id, pack: null })),
          ...PACK.map((p) => ({ kind: 'pack' as const, pack: p })),
        ]) {
          const { name, blurb } = variantOf({ ...v, twist });
          expect(name.length, name).toBeLessThanOrEqual(18);
          expect(blurb.length, blurb).toBeLessThanOrEqual(60);
        }
    }
    _setLocaleForTests('en');
  });

  it('names the kind of wave (and its twist) on the start gate', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 40; seed++) {
        const m = mountGame(def, d, seed);
        const s = createLevel(d, new Rng(seed));
        expect(m.variant?.id).toBe([s.pack ? `pack-${s.pack.id}` : s.kind, s.twist].filter(Boolean).join('+'));
        expect(m.variant!.name.length).toBeLessThanOrEqual(18);
        expect(m.variant!.blurb!.length).toBeLessThanOrEqual(60);
        m.inst.destroy?.();
        m.root.remove();
      }
  });
});

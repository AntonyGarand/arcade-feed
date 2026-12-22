/** Dealing a level: the kind, the twist, and every missile of the wave (procedural or hand-made). */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind } from '../../core/variety';
import { PACK, type PackWave } from './pack';
import {
  ammoFor,
  BASE_XS,
  blank,
  BOMBER_V,
  citiesFor,
  CRATE_R,
  FOG_Y,
  H,
  kidsFor,
  KINDS,
  missilesFor,
  OVERDRIVE_K,
  PAYLOAD,
  speedFor,
  splitsFor,
  TWIST_MIN,
  TWISTS,
  W,
  waveFor,
  waveSize,
  type Aim,
  type Crate,
  type KindId,
  type Plan,
  type State,
  type TwistId,
} from './rules';

/** The hand-made waves a level can deal. */
export const packAt = (d: Difficulty) => PACK.filter((p) => d >= p.min && d <= p.max);

/** City centres: half in each gap between the launchers. */
function cityXs(n: number): number[] {
  const xs: number[] = [];
  const left = Math.ceil(n / 2);
  for (const [a, b, k] of [
    [BASE_XS[0], BASE_XS[1], left],
    [BASE_XS[1], BASE_XS[2], n - left],
  ])
    for (let i = 0; i < k; i++) xs.push(a + ((b - a) * (i + 1)) / (k + 1));
  return xs;
}

/** A pack column's centre. */
export const colX = (c: number) => 10 + 20 * c;

/** A hand-made ground's cities for a level with `n` of them: the digits 1 to n, left to right. */
export function packCities(p: PackWave, n: number): number[] {
  const xs: number[] = [];
  [...p.ground].forEach((ch, c) => {
    const k = Number(ch);
    if (k >= 1 && k <= n) xs.push(colX(c));
  });
  return xs;
}

/** Options to force what `createLevel` deals (tests); anything left out comes from the seed. */
export interface LevelOpts {
  kind?: KindId;
  twist?: TwistId | null;
  pack?: string;
}

/** Deal the wave: its kind and twist, then every missile's time, start, aim, speed and role, all from the seed. */
export function createLevel(d: Difficulty, rng: Rng, opts: LevelOpts = {}): State {
  const kind = opts.kind ?? dealKind(rng, d, KINDS).id;
  const packs = packAt(d);
  const pack = kind === 'pack' ? (PACK.find((p) => p.id === opts.pack) ?? rng.pick(packs.length ? packs : PACK)) : null;
  const twist = opts.twist !== undefined ? opts.twist : d >= TWIST_MIN ? rng.pick(TWISTS) : null;
  const cities = (pack ? packCities(pack, citiesFor(d)) : cityXs(citiesFor(d))).map((x) => ({ x, alive: true }));
  const targets = [
    ...cities.map((c, i) => ({ x: c.x, aim: { city: true, i } })),
    ...BASE_XS.map((x, i) => ({ x, aim: { city: false, i } })),
  ];
  const pickAim = (): Aim => (rng.chance(0.75) ? { city: true, i: rng.int(0, cities.length - 1) } : { city: false, i: rng.int(0, 2) });
  const wave = waveFor(d);
  const speedK = twist === 'overdrive' ? OVERDRIVE_K : 1;
  const plan = pack ? packPlan(pack, d, rng, targets, pickAim, speedK) : genPlan(kind, d, rng, targets, pickAim, speedK);
  plan.sort((a, b) => a.t - b.t);
  const heavies = plan.filter((p) => p.hp > 1).length;
  // Supply crates: one a wave from Normal up, two against heavy warheads, one more when rationed.
  const nCrates = (heavies >= 4 ? 2 : d >= 2 ? 1 : 0) + (twist === 'rationed' ? 1 : 0);
  const crates: Crate[] = Array.from({ length: nCrates }, (_, i) => ({
    x: 50 + rng.next() * (W - 100),
    y: -CRATE_R,
    t: wave * (nCrates > 1 ? 0.2 + (0.5 * i) / (nCrates - 1) : 0.3) + rng.next() * 3,
    ph: rng.next() * Math.PI * 2,
  }));
  // Heavy warheads take two blasts, so their launchers get extra interceptors. A swarm is easy to
  // chain, so its launchers get one fewer; so does a rationed wave.
  // A hand-made wave with few splitters sends more missiles in: its launchers get interceptors in
  // the same ratio to the missiles coming in as a dealt wave's.
  const base = pack ? Math.max(ammoFor(d), Math.ceil((ammoFor(d) * plan.length) / missilesFor(d))) : ammoFor(d);
  const ammo =
    base + Math.ceil(heavies / 6) + (kind === 'swarm' ? -2 : 0) + (twist === 'rationed' ? -2 : 0) + (kind === 'bombers' ? -1 : 0);
  const wind = twist === 'wind' ? (rng.chance(0.5) ? 1 : -1) * (12 + rng.next() * 8) : 0;
  return {
    d,
    kind,
    twist,
    pack,
    fog: twist === 'fog' ? FOG_Y : 0,
    wind,
    plan,
    next: 0,
    crates,
    missiles: [],
    shots: [],
    blasts: [],
    cities,
    bases: BASE_XS.map((x) => ({ x, ammo, alive: true })),
    cx: W / 2,
    cy: H / 2,
    kx: 0,
    ky: 0,
    kills: 0,
    score: 0,
    time: 0,
    clock: 0,
    ids: 0,
    streak: 0,
    tier: 0,
    big: 0,
    slow: 0,
  };
}

interface Target {
  x: number;
  aim: Aim;
}
const nearest = (ts: Target[], x: number) => ts.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).aim;

/** The procedural wave of a kind: salvos at seeded places, roles shared out by the kind's twist. */
function genPlan(kind: KindId, d: Difficulty, rng: Rng, targets: Target[], pickAim: () => Aim, speedK: number): Plan[] {
  // Every kind deals the same number of pieces in all (`waveSize`): a MIRV wave has more splitters,
  // so fewer missiles; a bomber's payload counts for its missiles.
  const kids = kidsFor(d);
  const splits = kind === 'mirv' ? splitsFor(d) + byLevel(d, [3, 3, 4, 4, 4]) : splitsFor(d);
  const bombers = kind === 'bombers' ? byLevel(d, [2, 2, 2, 3, 3]) : 0;
  const n = waveSize(d) - splits * (kids - 1) - bombers * (PAYLOAD - 1);
  const wave = waveFor(d);
  // Bombers at even places in the wave; a fixed number of splitters at seeded places (never among
  // the first salvo).
  const bomb = new Set(Array.from({ length: bombers }, (_, i) => Math.round(((i + 0.5) * n) / bombers)));
  const free = Array.from({ length: n - 3 }, (_, i) => i + 3).filter((i) => !bomb.has(i));
  const splitters = new Set(rng.shuffle(free).slice(0, splits));
  const plain = Array.from({ length: n }, (_, i) => i).filter((i) => !splitters.has(i) && !bomb.has(i));
  const heavy = new Set(rng.shuffle(plain).slice(0, kind === 'heavy' ? Math.round(n * 0.3) : 0));
  // A swarm comes in tight packs of four from one spot; a volley in wide fans (small, frequent ones at the
  // top levels: a big fan is easy to chain, then leaves a long lull); other
  // waves in salvos of about three (Hard up: sometimes a mirrored pincer).
  const pack = kind === 'swarm' ? 4 : kind === 'volley' ? (d >= 4 ? 5 : Math.max(4, Math.round(n / 6))) : 3;
  let packX = W / 2;
  let mirror = false;
  /** Volleys: how far sideways the whole fan leans. */
  let lean = 0;
  const plan: Plan[] = [];
  for (let k = 0; k < n; k++) {
    const j = k % pack;
    if (j === 0) {
      packX = 40 + rng.next() * (W - 80);
      lean = (rng.chance(0.5) ? 1 : -1) * (50 + rng.next() * 90);
      mirror = kind === 'barrage' && d >= 3 && rng.chance(0.35);
    }
    const jitter = kind === 'swarm' ? 0.6 : kind === 'volley' ? 0.8 : 1.2;
    const t = 1 + Math.floor(k / pack) * ((pack * wave) / n) + rng.next() * jitter;
    const speed = speedFor(d) * speedK * (0.85 + rng.next() * 0.3) * (1 + (0.4 * k) / n);
    let x = 10 + rng.next() * (W - 20);
    if (kind === 'swarm') x = packX + (rng.next() - 0.5) * 40;
    else if (kind === 'volley') {
      // Fans: evenly spread over the sky, all leaning the same way (crossing paths would meet at one
      // spot, where a single blast takes the whole fan).
      const slot = j % 2 ? pack - 1 - (j >> 1) : j >> 1;
      x = 16 + ((W - 32) * (slot + 0.5)) / pack + (rng.next() - 0.5) * 8;
    } else if (mirror && j > 0) x = W - plan[plan.length - 1].x;
    let aim = kind === 'volley' ? nearest(targets, (x + lean + (rng.next() - 0.5) * 70 + W) % W) : pickAim();
    if (mirror && j > 0) {
      const prev = targets.find((tg) => tg.aim.city === plan[plan.length - 1].aim.city && tg.aim.i === plan[plan.length - 1].aim.i);
      aim = nearest(targets, W - (prev?.x ?? W / 2));
    }
    const p = blank(t, x, aim, speed);
    if (bomb.has(k)) {
      // A bomber crosses high, from a side, dropping its payload as it goes.
      const right = rng.chance(0.5);
      Object.assign(p, {
        x: right ? W + 12 : -12,
        y: 26 + rng.next() * 46,
        speed: BOMBER_V * (right ? -1 : 1) * (1 + (d - 4) * 0.12) * speedK,
        kids: Array.from({ length: PAYLOAD }, pickAim),
        bomber: true,
      });
    } else if (splitters.has(k)) {
      p.splitY = 110 + rng.next() * 90;
      p.kids = Array.from({ length: kids }, pickAim);
    } else if (heavy.has(k)) {
      p.hp = 2;
      p.speed *= 0.8;
    } else if (kind === 'weavers' && rng.chance(d >= 4 ? 0.5 : 0.65)) p.wob = 12 + rng.next() * byLevel(d, [6, 8, 9, 9, 10]);
    else if (kind === 'sprinters' && rng.chance(0.6)) p.boost = 150 + rng.next() * 90;
    else if (kind === 'flank' && rng.chance(0.5)) {
      // Low raiders from the edge, aimed across at the far half of the ground.
      const left = rng.chance(0.5);
      p.x = left ? 2 : W - 2;
      p.y = 40 + rng.next() * 100;
      p.aim = nearest(targets, left ? W / 2 + rng.next() * (W / 2 - 10) : 10 + rng.next() * (W / 2 - 10));
    }
    plan.push(p);
  }
  return plan;
}

/**
 * A hand-made wave: read the script row by row (over again mirrored when it runs out) until the
 * level's count of pieces, spreading the rows over the wave.
 */
function packPlan(pk: PackWave, d: Difficulty, rng: Rng, targets: Target[], pickAim: () => Aim, speedK: number): Plan[] {
  const kids = kidsFor(d);
  const total = waveSize(d);
  const cells: { row: number; col: number; ch: string }[] = [];
  let pieces = 0;
  const rows = pk.sky.length;
  for (let cycle = 0; pieces < total; cycle++)
    for (let r = 0; r < rows && pieces < total; r++)
      for (let c = 0; c < 15 && pieces < total; c++) {
        let ch = pk.sky[r][c];
        if (ch === '.') continue;
        const flip = cycle % 2 === 1;
        if (flip && (ch === '<' || ch === '>')) ch = ch === '<' ? '>' : '<';
        if (ch === 's' && total - pieces < kids) ch = 'o';
        if (ch === 's' && d === 1) ch = 'o';
        cells.push({ row: cycle * rows + r, col: flip ? 14 - c : c, ch });
        pieces += ch === 's' ? kids : 1;
      }
  const used = cells[cells.length - 1].row + 1;
  const beat = (waveFor(d) - 1) / used;
  return cells.map(({ row, col, ch }, k) => {
    const x = colX(col);
    const p = blank(
      1 + row * beat + rng.next() * 0.4,
      Math.max(6, Math.min(W - 6, x + (rng.next() - 0.5) * 10)),
      nearest(targets, ch === 'x' ? W - x : x),
      speedFor(d) * speedK * (0.88 + rng.next() * 0.24) * (1 + (0.4 * k) / cells.length),
    );
    if (ch === 's') {
      p.splitY = 110 + rng.next() * 90;
      p.kids = Array.from({ length: kids }, pickAim);
    } else if (ch === 'h') {
      p.hp = 2;
      p.speed *= 0.8;
    } else if (ch === 'w') p.wob = 14 + rng.next() * byLevel(d, [6, 8, 10, 12, 14]);
    else if (ch === 'b') p.boost = 150 + rng.next() * 90;
    else if (ch === '>' || ch === '<') {
      p.x = ch === '>' ? 2 : W - 2;
      p.y = 40 + rng.next() * 100;
    }
    return p;
  });
}

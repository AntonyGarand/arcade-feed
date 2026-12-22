/**
 * Dealing a Snip level: level tuning, the generator (deal ropes, play a solution, then build the
 * level around its path), the hand-made pack, and `createLevel`.
 */
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind } from '../../core/variety';
import { PACK, type Puzzle } from './pack';
import {
  type Action,
  act,
  type Anchor,
  build,
  CRIT_Y,
  FPS,
  KINDS,
  type KindId,
  type Layout,
  type Pace,
  type Pt,
  restPoint,
  type Saw,
  sawAt,
  SPIKE_R,
  type State,
  step,
  SWEET_R,
  TWISTS,
  type TwistId,
  W,
  type Zap,
} from './rules';

/** Odds that a level comes from the hand-made pack (when one fits the level). */
const PACK_ODDS = 0.3;

export const ropesFor = (d: Difficulty) => byLevel(d, [2, 3, 3, 4, 4]);
export const spikesFor = (d: Difficulty) => byLevel(d, [0, 1, 1, 2, 3]);
/** Wind strength (world units/s²) in a breeze level. */
const windFor = (d: Difficulty) => byLevel(d, [100, 150, 190, 220, 250]);
/** Timing slack (frames, either way) every action of the plan must tolerate. */
export const tolFor = (d: Difficulty) => byLevel(d, [9, 6, 5, 4, 3]);
/** Sprinkles dealt along the solution path. */
const sprinklesFor = (d: Difficulty) => byLevel(d, [4, 5, 5, 6, 6]);
/** Puffs a blower holds. */
export const puffsFor = (d: Difficulty) => byLevel(d, [3, 2, 2, 1, 1]);
/** How close (to the solution path) a hazard must sit to be a threat. */
const nearFor = (d: Difficulty) => byLevel(d, [80, 75, 65, 55, 45]);
/**
 * Scores for ★★ and ★★★: two take two stars and a steady hand, or all of them slowly; three take every star,
 * most sprinkles, a chain power and most of the speed bonus.
 */
export const starGoals = (d: Difficulty) =>
  byLevel<readonly [number, number]>(d, [
    [330, 510],
    [340, 520],
    [360, 522],
    [380, 530],
    [400, 535],
  ]);
/** Twists that would only repeat their kind. */
const CLASH: Partial<Record<TwistId, KindId>> = { gust: 'breeze', restless: 'pacer', saw: 'saws', zap: 'blink' };
export const twistsFor = (kind: KindId) => TWISTS.filter((t) => CLASH[t] !== kind);
/** The twist dealt at a level (none below Expert). */
const twistAt = (d: Difficulty, rng: Rng, kind: KindId): TwistId | null => (d >= 4 ? rng.pick(twistsFor(kind)) : null);

/** What a kind and twist add to a level. */
interface Spec {
  wind: number;
  pace: boolean;
  spikes: number;
  saws: number;
  zaps: number;
  mouth: number;
}

export function specFor(d: Difficulty, kind: KindId, twist: TwistId | null): Spec {
  const sp = spikesFor(d);
  return {
    wind: kind === 'breeze' ? windFor(d) : twist === 'gust' ? Math.round(windFor(d) * 0.6) : 0,
    pace: kind === 'pacer' || twist === 'restless',
    spikes: (kind === 'saws' || kind === 'blink' ? Math.max(0, sp - 1) : sp) + (twist === 'spikes' ? 2 : 0),
    saws: (kind === 'saws' ? (d >= 4 ? 3 : 2) : 0) + (twist === 'saw' ? 1 : 0),
    zaps: (kind === 'blink' ? (d >= 5 ? 3 : 2) : 0) + (twist === 'zap' ? 1 : 0),
    mouth: twist === 'tiny' ? 0.7 : 1,
  };
}
/* ---------- Generator: deal a level, solve it, and build the level around the solution. ---------- */

interface Run {
  /** Sweet position after every frame, flattened (x, y). */
  path: number[];
  won: boolean;
  /** Frame each action happened on, and the frame the bubble caught the sweet (−1: never). */
  acts: number[];
  capture: number;
  /** Score at the end of the run. */
  score: number;
}

/** Play `plan` on a fresh copy of the layout, a frame at a time. */
function simulate(l: Layout, plan: Action[], max = 900): Run {
  const s = build(l, false);
  const run: Run = { path: [], won: false, acts: [], capture: -1, score: 0 };
  let i = 0;
  let since = 0;
  for (let f = 0; f < max && s.phase === 'play'; f++) {
    while (i < plan.length && since >= plan[i].wait) {
      act(s, plan[i++]);
      run.acts.push(f);
      since = 0;
    }
    const ev = step(s, 1 / FPS);
    since++;
    run.path.push(s.x, s.y);
    if (ev.captured) run.capture = f;
  }
  run.won = s.phase === 'won';
  run.score = s.score;
  return run;
}

const blank = (d: Difficulty, kind: KindId, anchors: Anchor[], start: Pt, wind: number): Layout => ({
  d,
  kind,
  twist: null,
  puzzle: '',
  anchors,
  start,
  wind,
  pace: null,
  saws: [],
  zaps: [],
  puff: null,
  puffs: 0,
  mouth: 1,
  sprinkles: [],
  bubble: null,
  critter: NaN,
  stars: [],
  spikes: [],
  plan: [],
});

/** Let the sweet come to rest under its ropes (and the wind). */
function settle(anchors: Anchor[], p: Pt, wind: number): Pt {
  return restPoint(build(blank(1, 'classic', anchors, p, wind), false));
}

/** Anchors fanned out above a resting point, ropes nearly taut. */
function randomLayout(d: Difficulty, rng: Rng, kind: KindId, windAbs: number): Layout | null {
  const n = ropesFor(d);
  const p = { x: rng.int(100, 200), y: rng.int(115, 175) };
  const wind = windAbs ? windAbs * (rng.chance(0.5) ? 1 : -1) : 0;
  const anchors: Anchor[] = [];
  const span = 1.35;
  for (let i = 0; i < n; i++) {
    const a = -span + ((i + 0.15 + rng.next() * 0.7) * 2 * span) / n;
    const dist = rng.int(55, 140);
    const x = Math.round(p.x + Math.sin(a) * dist);
    const y = Math.round(p.y - Math.cos(a) * dist);
    const len = Math.hypot(x - p.x, y - p.y) * (1 + rng.next() * 0.04);
    if (x < 14 || x > W - 14 || y < 14 || y + len > CRIT_Y - 50) return null;
    if (anchors.some((o) => Math.hypot(o.x - x, o.y - y) < 26)) return null;
    anchors.push({ x, y, len });
  }
  anchors.sort((a, b) => a.x - b.x);
  return blank(d, kind, anchors, settle(anchors, p, wind), wind);
}

/** Where (x) and when (fractional frame) the sweet first falls through the critter's height after frame `from`. */
function landing(run: Run, from: number): { x: number; f: number } | null {
  for (let f = Math.max(1, from); f < run.path.length / 2; f++) {
    const y0 = run.path[f * 2 - 1];
    const y1 = run.path[f * 2 + 1];
    if (y0 < CRIT_Y && y1 >= CRIT_Y) {
      const x0 = run.path[f * 2 - 2];
      const k = (CRIT_Y - y0) / (y1 - y0);
      return { x: x0 + (run.path[f * 2] - x0) * k, f: f - 1 + k };
    }
  }
  return null;
}

/** Up to `n` points along the path from frame `from` to `to`, well apart from each other and from `avoid`. */
function alongPath(run: Run, from: number, to: number, n: number, avoid: Pt[]): Pt[] {
  const pts: Pt[] = [];
  const fracs = [0.3, 0.55, 0.8, 0.42, 0.68, 0.2, 0.9, 0.12, 0.36, 0.62, 0.74, 0.5, 0.95, 0.06];
  for (const f of fracs) {
    if (pts.length >= n) break;
    const i = Math.round(from + (to - from) * f);
    const p = { x: run.path[i * 2], y: run.path[i * 2 + 1] };
    if (p.x < 14 || p.x > W - 14 || p.y < 14) continue;
    if ([...pts, ...avoid].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 34)) continue;
    pts.push(p);
  }
  return pts.sort((a, b) => a.y - b.y);
}

/** Sprinkles spread evenly in time along the path, so a run that follows it chains them with the stars. */
function placeSprinkles(run: Run, from: number, to: number, avoid: Pt[], n: number): Pt[] {
  // Every spot along the way that keeps clear of the others, then an even pick among them.
  const spots: Pt[] = [];
  for (let i = from; i <= to; i++) {
    const p = { x: run.path[i * 2], y: run.path[i * 2 + 1] };
    if (p.x < 12 || p.x > W - 12 || p.y < 12) continue;
    if ([...spots, ...avoid].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 20)) continue;
    spots.push(p);
  }
  if (spots.length <= n) return spots;
  return Array.from({ length: n }, (_, k) => spots[Math.floor(((k + 0.5) * spots.length) / n)]);
}

/** Seconds since the first action after frame `f` of a run whose first action was on frame `first`. */
const clockAt = (f: number, first: number) => Math.max(0, f - first + 1) / FPS;

const CLEAR = SPIKE_R + SWEET_R + 10;

/**
 * Hazards off every tested path (so the solution clears them) but close enough to punish a wrong cut.
 * Saws slide along a track, so they're checked against the path frame by frame.
 */
function placeHazards(rng: Rng, n: number, runs: Run[], avoid: Pt[], moving: boolean, near: number): Saw[] {
  const out: Saw[] = [];
  const first = runs[0].acts[0];
  for (let t = 0; t < 160 && out.length < n; t++) {
    const p = { x: rng.int(24, W - 24), y: rng.int(70, CRIT_Y - 40) };
    const w: Saw = { ...p, bx: p.x, by: p.y, dx: 0, dy: 0, w: 0, ph: 0 };
    if (moving) {
      const a = rng.next() * Math.PI;
      const amp = rng.int(26, 48);
      Object.assign(w, {
        dx: Math.cos(a) * amp,
        dy: Math.sin(a) * amp,
        w: (2 * Math.PI) / (2 + rng.next() * 1.5),
        ph: rng.next() * 2 * Math.PI,
      });
      if ([1, -1].some((k) => p.x + k * w.dx < 14 || p.x + k * w.dx > W - 14 || p.y + k * w.dy < 50 || p.y + k * w.dy > CRIT_Y - 30))
        continue;
    }
    let closest = Infinity;
    let ok = true;
    for (const [k, r] of runs.entries())
      for (let i = 0; i < r.path.length && ok; i += 2) {
        const q = moving ? sawAt(w, clockAt(i / 2, first)) : p;
        const d = Math.hypot(r.path[i] - q.x, r.path[i + 1] - q.y);
        if (d < CLEAR) ok = false;
        if (k === 0) closest = Math.min(closest, Math.hypot(r.path[i] - p.x, r.path[i + 1] - p.y));
      }
    if (!ok || closest > (moving ? near + 30 : near)) continue;
    if ([...out, ...avoid].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < (moving ? 60 : 40))) continue;
    out.push({ ...w, ...sawAt(w, 0) });
  }
  return out;
}

/** A zapper's phase so it is at its most "off" at clock `t`. */
const zapPhase = (w: number, t: number) => -Math.PI / 2 - w * t;

/** Is the zapper safely off every time a tested path passes through it? */
function zapClear(z: Zap, runs: Run[]): boolean {
  const first = runs[0].acts[0];
  for (const r of runs)
    for (let i = 0; i < r.path.length; i += 2)
      if (Math.hypot(r.path[i] - z.x, r.path[i + 1] - z.y) < CLEAR && Math.sin(z.w * clockAt(i / 2, first) + z.ph) > -0.2) return false;
  return true;
}

/** Zappers right on the solution path, timed to be off as the sweet goes through: gates to time. */
function placeZaps(rng: Rng, n: number, runs: Run[], avoid: Pt[]): Zap[] {
  const out: Zap[] = [];
  const main = runs[0];
  const first = main.acts[0];
  const frames = main.path.length / 2;
  if (frames < first + 40) return out;
  for (let t = 0; t < 200 && out.length < n; t++) {
    const f = rng.int(first + 12, frames - 6);
    const x = Math.round(main.path[f * 2] + rng.int(-6, 6));
    const y = Math.round(main.path[f * 2 + 1] + rng.int(-6, 6));
    if (x < 20 || x > W - 20 || y < 50 || y > CRIT_Y - 40) continue;
    // Only where the sweet is moving fast, so it whips through the gate while it is off.
    if (Math.hypot(main.path[f * 2 + 2] - main.path[f * 2 - 2], main.path[f * 2 + 3] - main.path[f * 2 - 1]) < 4) continue;
    if ([...out, ...avoid].some((q) => Math.hypot(q.x - x, q.y - y) < 30)) continue;
    // Every moment a tested run is in reach: the zapper is timed to be off across all of them.
    let t0 = Infinity;
    let t1 = -Infinity;
    for (const r of runs)
      for (let i = 0; i < r.path.length; i += 2)
        if (Math.hypot(r.path[i] - x, r.path[i + 1] - y) < CLEAR) {
          const at = clockAt(i / 2, first);
          t0 = Math.min(t0, at);
          t1 = Math.max(t1, at);
        }
    if (!(t0 > 0) || t1 - t0 > 0.7) continue;
    const w = (2 * Math.PI) / Math.max(1.3 + rng.next() * 0.9, (t1 - t0 + 0.1) / 0.42);
    const z: Zap = { x, y, w, ph: zapPhase(w, (t0 + t1) / 2), on: false };
    if (zapClear(z, runs)) out.push(z);
  }
  return out;
}

/** The `k`-th timing variant the generator tries (action ⌈k/2⌉ early, then late, by `tol` frames). */
function variant(plan: Action[], k: number, tol: number): Action[] {
  const j = Math.ceil(k / 2);
  const sign = k % 2 ? -1 : 1;
  return plan.map((a, i) => (i === j ? { ...a, wait: Math.max(0, a.wait + sign * tol) } : a));
}

/** The plan with its cuts only, all at once. */
const allAtOnce = (plan: Action[]) => plan.filter((a) => a.rope >= 0).map((a, i) => ({ rope: a.rope, wait: i ? 0 : 30 }));

/** The plan with its cut order reversed (same timing). */
function reversed(plan: Action[]): Action[] {
  const ropes = plan.filter((a) => a.rope >= 0).map((a) => a.rope);
  return plan.map((a) => (a.rope >= 0 ? { ...a, rope: ropes.pop()! } : a));
}

/** Does a lazy line win? Cutting everything at once, cutting in reverse (from Hard up), or skipping the blower. */
const shortcut = (l: Layout, plan: Action[]) =>
  simulate(l, allAtOnce(plan)).won ||
  (l.d >= 3 && simulate(l, reversed(plan)).won) ||
  (l.puff !== null &&
    simulate(
      l,
      plan.filter((a) => a.rope !== -2),
    ).won);

/** A pacing critter that reaches the landing spot (x, at fractional frame `f`) just in time. */
function pacer(rng: Rng, x: number, f: number, first: number, amp = rng.int(24, 44), period = 3 + rng.next()): Pace | null {
  const w = (2 * Math.PI) / period;
  const ph = rng.next() * 2 * Math.PI;
  const cx = x - amp * Math.sin(w * clockAt(f, first) + ph);
  return cx - Math.abs(amp) < 40 || cx + Math.abs(amp) > W - 40 ? null : { cx, amp, w, ph };
}

/** Do the plan and its timing variants (±tol on every action after the first) all clear? */
function slackRuns(l: Layout, plan: Action[], tol: number): Run[] | null {
  const runs = [simulate(l, plan)];
  if (!runs[0].won) return null;
  if (tol)
    for (let k = 1; k < plan.length * 2 - 1; k++) {
      const r = simulate(l, variant(plan, k, tol));
      if (!r.won) return null;
      runs.push(r);
    }
  return runs;
}

function generate(d: Difficulty, rng: Rng, kind: KindId, twist: TwistId | null): Layout {
  const spec = specFor(d, kind, twist);
  for (let attempt = 0; ; attempt++) {
    const strict = attempt < 200;
    const tol = attempt < 120 ? tolFor(d) : attempt < 180 ? Math.ceil(tolFor(d) / 2) : 0;
    const l = randomLayout(d, rng, kind, spec.wind);
    if (!l) continue;
    l.twist = twist;
    l.mouth = spec.mouth;
    const plan: Action[] = rng.shuffle(l.anchors.map((_, i) => i)).map((rope, i) => ({ rope, wait: i ? rng.int(12, 80) : 30 }));
    if (kind === 'rail') {
      // The rope cut last rides a rail: where its anchor is when the others go matters.
      const a = l.anchors[plan[plan.length - 1].rope];
      const amp = rng.int(24, 46);
      const w = (2 * Math.PI) / (1.8 + rng.next());
      const ph = rng.next() * 2 * Math.PI;
      const bx = a.x - amp * Math.sin(ph);
      if (bx - amp < 14 || bx + amp > W - 14) continue;
      a.rail = { bx, amp, w, ph };
    }
    if (kind === 'puffer') {
      l.puff = { y: rng.int(110, 250), dir: rng.chance(0.5) ? 1 : -1 };
      l.puffs = puffsFor(d);
      plan.splice(rng.int(1, plan.length), 0, { rope: -2, wait: rng.int(8, 45) });
    }
    let run = simulate(l, plan);
    const last = run.acts.at(-1) ?? 0;
    if (kind === 'bubble') {
      const spots: number[] = [];
      for (let f = last + 8; f < last + 40 && f < run.path.length / 2; f++) {
        const x = run.path[f * 2];
        const y = run.path[f * 2 + 1];
        if (x > 50 && x < W - 50 && y > 110 && y < 260) spots.push(f);
      }
      if (!spots.length) continue;
      const f = rng.pick(spots);
      l.bubble = { x: Math.round(run.path[f * 2]), y: Math.round(run.path[f * 2 + 1]) };
      run = simulate(l, plan);
      if (run.capture < 0) continue;
      plan.push({ rope: -1, wait: run.capture - last + rng.int(25, 60) });
      run = simulate(l, plan);
      const popped = run.acts.at(-1) ?? 0;
      if (run.acts.length < plan.length || run.path[popped * 2 + 1] < 60) continue;
    }
    const land = landing(run, run.acts.at(-1) ?? 0);
    if (!land || land.x < 40 || land.x > W - 40) continue;
    const x = land.x;
    l.critter = x;
    if (spec.pace) {
      l.pace = pacer(rng, x, land.f, run.acts[0]);
      if (!l.pace) continue;
    }
    const runs = slackRuns(l, plan, tol);
    if (!runs) continue;
    if (strict && shortcut(l, plan)) continue;
    const mouth = { x, y: CRIT_Y };
    const end = runs[0].path.length / 2 - 1;
    l.stars = alongPath(runs[0], runs[0].acts[0], end, 3, [mouth, l.start]);
    if (l.stars.length < 3 && strict) continue;
    l.sprinkles = placeSprinkles(runs[0], runs[0].acts[0] + 4, end - 6, [mouth, l.start, ...l.stars], sprinklesFor(d));
    if (l.sprinkles.length < 3 && strict) continue;
    const avoid = [mouth, ...l.stars, ...l.sprinkles, ...l.anchors, ...(l.bubble ? [l.bubble] : [])];
    l.spikes = placeHazards(rng, spec.spikes, runs, avoid, false, nearFor(d)).map((h) => ({ x: h.x, y: h.y }));
    if (l.spikes.length < spec.spikes && strict) continue;
    l.saws = placeHazards(rng, spec.saws, runs, [...avoid, ...l.spikes], true, nearFor(d));
    if (l.saws.length < spec.saws && strict) continue;
    l.zaps = placeZaps(rng, spec.zaps, runs, [mouth, l.start, ...l.stars, ...l.spikes, ...l.saws]);
    if (l.zaps.length < spec.zaps && strict) continue;
    // Saws and zappers move: make sure the solution and its slack still get through them.
    if ((l.saws.length || l.zaps.length) && !slackRuns(l, plan, tol)) continue;
    // A clean run along the solution must be worth three stars, and the pickups must open no shortcut.
    if (strict && (simulate(l, plan).score < starGoals(d)[1] || shortcut(l, plan))) continue;
    l.plan = plan;
    return l;
  }
}

/* ---------- Hand-made puzzles (pack.ts), dealt alongside the generator. ---------- */

/** Build a hand-made puzzle (mirrored left to right or not): its critter, stars and sprinkles come from its solution. */
function fromPuzzle(p: Puzzle, d: Difficulty, mirror: boolean): Layout | null {
  const m = (x: number) => (mirror ? W - x : x);
  const sx = mirror ? -1 : 1;
  const anchors: Anchor[] = p.ropes.map(([x, y, slack = 0.02]) => ({
    x: m(x),
    y,
    len: Math.hypot(x - p.at[0], y - p.at[1]) * (1 + slack),
  }));
  const wind = (p.wind ?? 0) * sx;
  const l = blank(d, p.kind, anchors, settle(anchors, { x: m(p.at[0]), y: p.at[1] }, wind), wind);
  l.puzzle = p.id;
  if (p.rail) {
    const [i, amp, period, ph] = p.rail;
    const a = anchors[i];
    const w = (2 * Math.PI) / period;
    a.rail = { bx: a.x - amp * sx * Math.sin(ph), amp: amp * sx, w, ph };
  }
  if (p.puff) {
    l.puff = { y: p.puff[0], dir: p.puff[1] * sx > 0 ? 1 : -1 };
    l.puffs = p.puff[2] ?? 1;
  }
  if (p.bubble) l.bubble = { x: m(p.bubble[0]), y: p.bubble[1] };
  l.spikes = (p.spikes ?? []).map(([x, y]) => ({ x: m(x), y }));
  l.saws = (p.saws ?? []).map(([x, y, dx, dy, period, ph]) => {
    const w: Saw = { x: m(x), y, bx: m(x), by: y, dx: dx * sx, dy, w: (2 * Math.PI) / period, ph };
    return { ...w, ...sawAt(w, 0) };
  });
  const plan = p.plan.map(([rope, wait]) => ({ rope, wait }));
  const run = simulate(l, plan);
  const land = landing(run, run.acts.at(-1) ?? 0);
  if (!land || land.x < 40 || land.x > W - 40) return null;
  l.critter = land.x;
  const first = run.acts[0];
  if (p.pace) {
    const [reach, period] = p.pace;
    const w = (2 * Math.PI) / period;
    // In the middle of its beat as the sweet lands, its beat kept on the floor.
    const amp = Math.max(12, Math.min(reach, land.x - 30, W - 30 - land.x)) * sx;
    l.pace = { cx: land.x, amp, w, ph: -w * clockAt(land.f, first) };
  }
  l.zaps = (p.zaps ?? []).map(([zx, zy, period]) => {
    const x = m(zx);
    const w = (2 * Math.PI) / period;
    // Off when the solution passes closest.
    let best = 0;
    for (let f = first; f < run.path.length / 2; f++)
      if (Math.hypot(run.path[f * 2] - x, run.path[f * 2 + 1] - zy) < Math.hypot(run.path[best * 2] - x, run.path[best * 2 + 1] - zy))
        best = f;
    return { x, y: zy, w, ph: zapPhase(w, clockAt(best, first)), on: false };
  });
  const main = simulate(l, plan);
  if (!main.won) return null;
  const mouth = { x: land.x, y: CRIT_Y };
  const end = main.path.length / 2 - 1;
  l.stars = alongPath(main, first, end, 3, [mouth, l.start]);
  l.sprinkles = placeSprinkles(main, first + 4, end - 6, [mouth, l.start, ...l.stars, ...l.zaps], sprinklesFor(d));
  l.plan = plan;
  return l;
}

/** Deal hand-made puzzle `i` of the pack at level `d`, mirrored or not (null if it doesn't build). */
export function createPuzzle(d: Difficulty, i: number, mirror = false): State | null {
  const l = fromPuzzle(PACK[i], d, mirror);
  return l && build(l, true);
}

/** Deal a level: sometimes a hand-made puzzle, else a generated one (a kind, plus a twist at the top levels). */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId): State {
  if (!kindId) {
    const fits = PACK.filter((p) => d >= p.min && d <= p.max);
    if (fits.length && rng.chance(PACK_ODDS)) {
      const p = rng.pick(fits);
      const mirror = rng.chance(0.5);
      const l = fromPuzzle(p, d, mirror) ?? fromPuzzle(p, d, !mirror);
      if (l) return build(l, true);
    }
  }
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  return build(generate(d, rng, kind, twistAt(d, rng, kind)), true);
}

import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { dealKind, type Kind } from '../../core/variety';
import { hasChord, hasHold, parsePhrase, PHRASES, type Phrase, type PhraseNote } from './pack';

/** The kinds of level: what the chart throws at you. */
export const KINDS = [
  { id: 'groove', weight: 2 },
  { id: 'holds' },
  { id: 'swing' },
  { id: 'chords', min: 2 },
  { id: 'tempo', min: 2 },
  { id: 'swap', min: 3 },
  { id: 'hidden', min: 3 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

type Judge = 'perfect' | 'good' | 'miss';
/** What a combo milestone unlocks. */
export type Power = 'double' | 'shield' | 'fever' | 'heal';
/** Hits in a row that reach a milestone: points ×2, a shield, a fever, a heal (and the multiplier grows each time). */
export const COMBO_TIERS = [10, 25, 45, 70] as const;
const POWERS: readonly Power[] = ['double', 'shield', 'fever', 'heal'];
/** Seconds a fever lasts: goods count as perfects. */
export const FEVER_S = 6;
export const HEAL = 25;
export const MAX_LIFE = 100;
/** Points for a perfect and a good, times the combo multiplier. */
export const PERFECT_POINTS = 100;
export const GOOD_POINTS = 50;

export const lanesFor = (d: Difficulty) => byLevel(d, [3, 4, 4, 5, 5]);
export const bpmFor = (d: Difficulty) => byLevel(d, [88, 100, 112, 124, 136]);
const barsFor = (d: Difficulty) => byLevel(d, [8, 10, 12, 16, 20]);
/** How far notes scroll per second (world units, before a tempo level's speed changes). */
const scrollFor = (d: Difficulty) => byLevel(d, [150, 175, 200, 230, 260]);
/** Hit windows (seconds either side of the note): perfect and good. */
const perfectFor = (d: Difficulty) => byLevel(d, [0.075, 0.065, 0.055, 0.05, 0.045]);
export const goodFor = (d: Difficulty) => byLevel(d, [0.15, 0.135, 0.12, 0.11, 0.1]);
/** Life lost to a miss, and to a tap on an empty lane (which also breaks the combo: mashing never pays). */
const missDamage = (d: Difficulty) => byLevel(d, [7, 9, 11, 13, 15]);
const ghostDamage = (d: Difficulty) => byLevel(d, [1, 2, 2, 3, 4]);
/** Accuracy needed at the end of the song to clear it. */
export const passFor = (d: Difficulty) => byLevel(d, [0.5, 0.6, 0.68, 0.75, 0.8]);
/** The most notes at once (chords), and the shortest gap between two notes in one lane. */
export const chordMax = (d: Difficulty, kind: KindId) => Math.min(3, byLevel(d, [1, 1, 2, 2, 3]) + (kind === 'chords' ? 1 : 0));
export const jackGap = (d: Difficulty) => byLevel(d, [0.5, 0.4, 0.3, 0.22, 0.16]);
/** Shortest gap between two notes anywhere (chords aside). */
export const minGap = (d: Difficulty) => byLevel(d, [0.26, 0.21, 0.16, 0.12, 0.1]);
/** Share of the bars that come from the hand-written pack (the rest are generated). */
const PACK_SHARE = 0.65;
/** Odds a generated eighth (or sixteenth from Expert up, where eighths get busier) gets a note. */
const density = (d: Difficulty, grid: number) =>
  grid === 16 ? byLevel(d, [0.4, 0.4, 0.45, 0.5, 0.55]) : byLevel(d, [0.45, 0.5, 0.55, 0.7, 0.8]);
const hiddenShare = (d: Difficulty) => byLevel(d, [0.4, 0.45, 0.5, 0.6, 0.75]);
/** A swing level's off-beat eighths fall two thirds into the beat. */
const SWING = 2 / 3;
/** Notes cleared around a lane swap so the lanes never move under a note about to be played. */
const SWAP_CLEAR: readonly [before: number, after: number] = [0.35, 0.55];
/** Pentatonic steps per lane, for each lane's note. */
const SCALE = [0, 2, 4, 7, 9];
/** Chord roots of the bars, a step a bar. */
const PROGRESSION = [0, -3, 5, 7];

export interface Note {
  t: number;
  lane: number;
  /** End of a hold (0: a tap). */
  end: number;
  /** MIDI pitch played when it's hit. */
  pitch: number;
  /** Fades out before it reaches the line. */
  hidden: boolean;
  /** 0 waiting, 1 held down (a hold), 2 hit, 3 missed. */
  st: 0 | 1 | 2 | 3;
  judge: Judge | '';
}

/** Two lane positions trade places at `t`. */
interface Swap {
  t: number;
  a: number;
  b: number;
}

/** From `t` on, notes scroll at `m` times the base speed. */
interface Speed {
  t: number;
  m: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  lanes: number;
  /** Seconds per beat. */
  beat: number;
  bars: number;
  notes: Note[];
  /** Song time (the first bar is a count-in). */
  t: number;
  end: number;
  /** Lane at each position (left to right). */
  order: number[];
  swaps: Swap[];
  swapped: number;
  speeds: Speed[];
  scroll: number;
  /** MIDI note of the song's key, and the bars' chord offsets. */
  key: number;
  roots: number[];
  life: number;
  perfect: number;
  good: number;
  miss: number;
  points: number;
  maxPoints: number;
  combo: number;
  best: number;
  tier: number;
  shield: boolean;
  fever: number;
  /** Milestone just reached and what it unlocked, for the view to announce (it clears them). */
  fired: number;
  unlocked: Power | '';
  over: '' | 'win' | 'lose';
}

/** The bar starting at `bar` (1-based: bar 0 is the count-in) in seconds. */
const barStart = (s: Pick<State, 'beat'>, bar: number) => bar * 4 * s.beat;

/** Seconds into a bar of step `i` on a grid of `grid` steps (swing pushes off-beat eighths late). */
function stepTime(beat: number, grid: number, i: number, swing: boolean): number {
  if (grid === 8 && swing) return Math.floor(i / 2) * beat + (i % 2) * beat * SWING;
  return (i * 4 * beat) / grid;
}

/** A generated bar: random notes on the grid, lanes chosen not to repeat too fast. */
function genPhrase(rng: Rng, d: Difficulty, grid: number, lanes: number): PhraseNote[] {
  const out: PhraseNote[] = [];
  let last = -1;
  for (let i = 0; i < grid; i++) {
    // Downbeats always play on Easy so the song keeps its pulse.
    const on = i % (grid / 4) === 0;
    if (!(on && d <= 2) && !rng.chance(density(d, grid) * (on ? 1.3 : 1))) continue;
    let lane = rng.int(0, lanes - 1);
    if (lane === last) lane = (lane + rng.int(1, lanes - 1)) % lanes;
    out.push({ step: i, lane, hold: 0 });
    last = lane;
  }
  return out;
}

/** Pick a phrase for a bar: level range, lanes, the kind's taste (holds and chords levels lean on theirs). */
function pickPhrase(rng: Rng, d: Difficulty, kind: KindId, lanes: number): Phrase {
  const ok = PHRASES.filter((p) => {
    const { grid, width } = parsePhrase(p);
    if (d < p.min || d > p.max || width > lanes) return false;
    if (grid === 16 && kind === 'swing') return false;
    if (hasHold(p) && kind !== 'holds' && d < 3) return false;
    if (hasChord(p) && chordMax(d, kind) < 2) return false;
    return true;
  });
  const weight = (p: Phrase) => ((kind === 'holds' && hasHold(p)) || (kind === 'chords' && hasChord(p)) ? 4 : 1);
  let r = rng.next() * ok.reduce((t, p) => t + weight(p), 0);
  for (const p of ok) if ((r -= weight(p)) < 0) return p;
  return ok[0];
}

/**
 * Make the chart playable for the level: no more notes at once than the level allows, no jack faster
 * than it allows in one lane, no note too close after another, nothing in a lane while it's held (and
 * from Easy to Medium nothing at all during a hold), nothing next to a lane swap.
 */
function sanitize(s: State, raw: Note[]): Note[] {
  const d = s.d;
  raw.sort((a, b) => a.t - b.t || a.lane - b.lane);
  const out: Note[] = [];
  const lastIn = new Array<number>(s.lanes).fill(-9);
  let lastT = -9;
  const max = chordMax(d, s.kind);
  for (const n of raw) {
    const same = out.filter((o) => Math.abs(o.t - n.t) < 1e-6);
    if (same.length >= max) continue;
    if (!same.length && n.t - lastT < minGap(d) - 1e-6) continue;
    // Held lanes are busy until their hold ends; on easy levels any hold keeps the hands busy.
    const busy = (lane: number) =>
      out.some((o) => o.end && o.t < n.t + 1e-6 && (o.lane === lane || d <= 2) && o.end + minGap(d) > n.t) ||
      same.some((o) => o.lane === lane) ||
      n.t - lastIn[lane] < jackGap(d) - 1e-6;
    if (busy(n.lane)) {
      // Slide it to a free lane rather than lose it.
      const free = [...Array(s.lanes).keys()].filter((l) => !busy(l));
      if (!free.length) continue;
      n.lane = free.reduce((a, l) => (Math.abs(l - n.lane) < Math.abs(a - n.lane) ? l : a));
    }
    // A hold can't run into the next note in its lane, nor past the song.
    if (n.end) {
      const stop = raw.find((o) => o !== n && o.lane === n.lane && o.t > n.t);
      if (stop && n.end > stop.t - jackGap(d)) n.end = 0;
      if (same.length && d <= 2) n.end = 0;
    }
    // Lane swaps: a short breather around each one, and no hold across it.
    if (s.swaps.some((w) => n.t > w.t - SWAP_CLEAR[0] && n.t < w.t + SWAP_CLEAR[1])) continue;
    if (n.end > 0 && s.swaps.some((w) => n.t < w.t + SWAP_CLEAR[1] && n.end > w.t - SWAP_CLEAR[0])) n.end = 0;
    out.push(n);
    lastIn[n.lane] = Math.max(lastIn[n.lane], n.end || n.t);
    if (!same.length) lastT = n.t;
  }
  return out;
}

/** Judgements in a perfect run (a hold counts its head and its tail). */
const judgements = (notes: Note[]) => notes.reduce((t, n) => t + (n.end ? 2 : 1), 0);

/** Combo multiplier after `count` hits in a row: ×1, +1 per milestone. */
export const multAt = (count: number) => 1 + COMBO_TIERS.filter((c) => count >= c).length;

/** Points for a perfect run: every judgement perfect, one unbroken combo. */
function maxPointsFor(n: number): number {
  let p = 0;
  for (let i = 1; i <= n; i++) p += PERFECT_POINTS * multAt(i);
  return p;
}

/** Deal a level: its kind, lanes, tempo and the chart. */
export function createLevel(d: Difficulty, rng: Rng, kindId?: KindId): State {
  const kind = kindId ?? dealKind(rng, d, KINDS).id;
  const lanes = lanesFor(d);
  const beat = 60 / (bpmFor(d) * (kind === 'swing' ? 0.92 : 1));
  const bars = barsFor(d);
  const s: State = {
    d,
    kind,
    lanes,
    beat,
    bars,
    notes: [],
    t: 0,
    end: barStart({ beat }, bars + 1) + 0.6,
    order: [...Array(lanes).keys()],
    swaps: [],
    swapped: 0,
    speeds: [{ t: -99, m: 1 }],
    scroll: scrollFor(d),
    key: 57 + rng.int(0, 5),
    roots: Array.from({ length: bars + 2 }, (_, b) => PROGRESSION[Math.max(0, b - 1) % PROGRESSION.length]),
    life: MAX_LIFE,
    perfect: 0,
    good: 0,
    miss: 0,
    points: 0,
    maxPoints: 0,
    combo: 0,
    best: 0,
    tier: 0,
    shield: false,
    fever: 0,
    fired: 0,
    unlocked: '',
    over: '',
  };
  if (kind === 'swap')
    for (let bar = 3; bar <= bars - 1; bar += rng.int(2, 3)) {
      const a = rng.int(0, lanes - 2);
      s.swaps.push({ t: barStart(s, bar), a, b: rng.chance(0.6) ? a + 1 : rng.int(a + 1, lanes - 1) });
    }
  if (kind === 'tempo') {
    const steps = d >= 4 ? [0.65, 1, 1.4, 1.75] : [0.7, 1, 1.35];
    let m = 1;
    for (let bar = 3; bar <= bars; bar += 2) {
      m = rng.pick(steps.filter((x) => x !== m));
      s.speeds.push({ t: barStart(s, bar), m });
    }
  }
  const raw: Note[] = [];
  const swing = kind === 'swing';
  // Sixteenth notes from Expert up (never on a swing level).
  const genGrid = d >= 4 && !swing ? 16 : 8;
  for (let bar = 1; bar <= bars; bar++) {
    let notes: PhraseNote[];
    let grid: number;
    let width: number;
    if (rng.chance(PACK_SHARE) || bar === 1) {
      ({ grid, width, notes } = parsePhrase(pickPhrase(rng, d, kind, lanes)));
    } else {
      grid = genGrid;
      width = lanes;
      notes = genPhrase(rng, d, grid, lanes);
    }
    // Slide or mirror the phrase onto the lanes; a narrow phrase is spread out on five lanes now and then.
    const mirror = rng.chance(0.5);
    const spread = width === 3 && lanes === 5 && rng.chance(0.4);
    const off = rng.int(0, lanes - width);
    const map = (l: number) => {
      const r = mirror ? width - 1 - l : l;
      return spread ? r * 2 : r + off;
    };
    const t0 = barStart(s, bar);
    // A holds level turns some taps with room after them into holds.
    const room = (n: PhraseNote) => {
      const next = notes.find((o) => o.step > n.step);
      return (next ? next.step : grid) - n.step;
    };
    for (const n of notes) {
      let hold = n.hold;
      if (kind === 'holds' && !hold && room(n) >= grid / 4 + 1 && rng.chance(0.6)) hold = room(n) - 1;
      const t = t0 + stepTime(beat, grid, n.step, swing);
      const end = hold ? t0 + stepTime(beat, grid, n.step + hold, swing) : 0;
      raw.push({ t, lane: map(n.lane), end, pitch: 0, hidden: false, st: 0, judge: '' });
      // A chords level doubles some downbeats.
      if (kind === 'chords' && n.step % (grid / 4) === 0 && rng.chance(0.5)) {
        const other = (map(n.lane) + rng.int(1, lanes - 1)) % lanes;
        raw.push({ t, lane: other, end: 0, pitch: 0, hidden: false, st: 0, judge: '' });
      }
    }
  }
  s.notes = sanitize(s, raw);
  for (const n of s.notes) {
    const bar = Math.floor(n.t / (4 * beat) + 1e-6);
    n.pitch = s.key + s.roots[bar] + SCALE[n.lane % SCALE.length] + (n.lane >= SCALE.length ? 12 : 0);
    n.hidden = kind === 'hidden' && rng.chance(hiddenShare(d));
  }
  s.maxPoints = maxPointsFor(judgements(s.notes));
  return s;
}

/** Scroll distance from song start to time `t` (speed changes add up), in world units. */
export function travel(s: State, t: number): number {
  let x = 0;
  for (let i = 0; i < s.speeds.length; i++) {
    const a = Math.max(s.speeds[i].t, -10);
    const b = i + 1 < s.speeds.length ? s.speeds[i + 1].t : Infinity;
    if (t <= a) break;
    x += (Math.min(t, b) - a) * s.speeds[i].m;
  }
  return x * s.scroll;
}

/** Scroll speed multiplier at `t`. */
export function speedAt(s: State, t: number): number {
  let m = 1;
  for (const v of s.speeds) if (v.t <= t) m = v.m;
  return m;
}

/** How much a good counts towards accuracy (a perfect counts 1, a miss 0). */
const GOOD_ACC = 0.75;

export const accuracy = (s: State) => {
  const n = s.perfect + s.good + s.miss;
  return n ? (s.perfect + s.good * GOOD_ACC) / n : 1;
};

/** The score shown: points against a perfect run's, on a 1000-per-level scale. */
export const scaleFor = (d: Difficulty) => 1000 * d;
export const scoreOf = (s: State) => Math.round((s.points / Math.max(1, s.maxPoints)) * scaleFor(s.d));

/** Count a judgement: points, life, the combo and its milestones. */
function judge(s: State, n: Note, j: Judge) {
  if (j === 'miss') {
    if (s.shield) {
      // The shield takes the miss: no damage, the combo lives on.
      s.shield = false;
      s.miss++;
      n.judge = j;
      return;
    }
    s.miss++;
    s.combo = 0;
    s.tier = 0;
    s.life = Math.max(0, s.life - missDamage(s.d));
  } else {
    if (j === 'perfect') s.perfect++;
    else s.good++;
    s.combo++;
    s.best = Math.max(s.best, s.combo);
    s.life = Math.min(MAX_LIFE, s.life + (j === 'perfect' ? 2 : 1));
    if (s.tier < COMBO_TIERS.length && s.combo >= COMBO_TIERS[s.tier]) {
      const p = POWERS[s.tier];
      s.fired = ++s.tier;
      s.unlocked = p;
      if (p === 'shield') s.shield = true;
      else if (p === 'fever') s.fever = FEVER_S;
      else if (p === 'heal') s.life = Math.min(MAX_LIFE, s.life + HEAL);
    }
    s.points += (j === 'perfect' ? PERFECT_POINTS : GOOD_POINTS) * (1 + s.tier);
  }
  n.judge = j;
  if (s.life <= 0) s.over = 'lose';
}

export interface Hit {
  note: Note;
  judge: Judge;
  /** Seconds off the beat (negative: early). */
  off: number;
  /** A hold's tail rather than a head or a tap. */
  tail: boolean;
}

/** Lane at position `pos` right now. */
const laneAt = (s: State, pos: number) => s.order[pos];
export const posOf = (s: State, lane: number) => s.order.indexOf(lane);

/** The next note waiting in `lane` within the good window, if any. */
export function nextIn(s: State, lane: number): Note | undefined {
  const w = goodFor(s.d);
  return s.notes.find((n) => n.st === 0 && n.lane === lane && Math.abs(n.t - s.t) <= w);
}

/**
 * A press at lane position `pos`. Hits the waiting note there (perfect or good by timing; under a
 * fever a good counts as perfect), or is a stray tap on an empty lane (null). `late`: seconds since the
 * song clock last moved, so a press between two slow frames is judged when it really came.
 */
export function press(s: State, pos: number, late = 0): Hit | null {
  if (s.over || pos < 0 || pos >= s.lanes) return null;
  const n = nextIn(s, laneAt(s, pos));
  if (!n) {
    if (s.t > barStart(s, 1) - 0.5) {
      s.combo = 0;
      s.tier = 0;
      s.life = Math.max(0, s.life - ghostDamage(s.d));
      if (s.life <= 0) s.over = 'lose';
    }
    return null;
  }
  const off = s.t + late - n.t;
  const j: Judge = Math.abs(off) <= perfectFor(s.d) || s.fever > 0 ? 'perfect' : 'good';
  n.st = n.end ? 1 : 2;
  judge(s, n, j);
  return { note: n, judge: j, off, tail: false };
}

/** A release at lane position `pos`: lets go of a hold there (early: its tail is missed). */
export function release(s: State, pos: number): Hit | null {
  if (s.over || pos < 0 || pos >= s.lanes) return null;
  const n = s.notes.find((o) => o.st === 1 && o.lane === laneAt(s, pos));
  if (!n) return null;
  n.st = 2;
  const ok = s.t >= n.end - goodFor(s.d);
  judge(s, n, ok ? 'perfect' : 'miss');
  return { note: n, judge: ok ? 'perfect' : 'miss', off: s.t - n.end, tail: true };
}

export interface StepEvents {
  /** Misses (notes that went by) and holds completed this step. */
  hits: Hit[];
  /** A lane swap happened. */
  swap: Swap | null;
  /** Beat crossed this step (song beat index, the count-in is 0–3), or -1. */
  beat: number;
}

/** Advance the song: notes that went by are missed, holds held to the end complete, lanes swap. */
export function step(s: State, dt: number): StepEvents {
  const ev: StepEvents = { hits: [], swap: null, beat: -1 };
  if (s.over) return ev;
  const before = Math.floor(s.t / s.beat);
  s.t += dt;
  const now = Math.floor(s.t / s.beat);
  if (now !== before && s.t > 0) ev.beat = now;
  s.fever = Math.max(0, s.fever - dt);
  const w = goodFor(s.d);
  for (const n of s.notes) {
    if (n.st === 0 && s.t > n.t + w) {
      n.st = 3;
      judge(s, n, 'miss');
      if (n.end) judge(s, n, 'miss');
      ev.hits.push({ note: n, judge: 'miss', off: w, tail: false });
    } else if (n.st === 1 && s.t >= n.end) {
      n.st = 2;
      judge(s, n, 'perfect');
      ev.hits.push({ note: n, judge: 'perfect', off: 0, tail: true });
    }
    if (s.over) return ev;
  }
  const sw = s.swaps[s.swapped] as Swap | undefined;
  if (sw && s.t >= sw.t) {
    [s.order[sw.a], s.order[sw.b]] = [s.order[sw.b], s.order[sw.a]];
    s.swapped++;
    ev.swap = sw;
  }
  if (s.t >= s.end && s.notes.every((n) => n.st >= 2)) s.over = accuracy(s) >= passFor(s.d) && s.life > 0 ? 'win' : 'lose';
  return ev;
}

/** Song length in seconds. */
export const songSeconds = (d: Difficulty) => ((barsFor(d) + 1) * 4 * 60) / bpmFor(d);

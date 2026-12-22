import { countsForLevel, estimateLevel, fairResults, nextLevel, type Evidence, type Result } from './levelling';
import { streaks } from './streak';
import { LEVELS, type Difficulty, type Stars } from './types';

/** 0 = off, 1 = less, 2 = normal, 3 = more */
export type Weight = 0 | 1 | 2 | 3;
export type Theme = 'system' | 'light' | 'dark' | 'oled';
/** Look of the whole app (styles/themes.css), on top of light / dark. */
export type Style = 'neo' | 'minimal' | 'soft' | 'newsprint';

export interface TypePrefs {
  level: Difficulty;
  /** true once the player picked a level by hand: auto-levelling stops for this game. */
  manual: boolean;
  /** The game has results of its own. Without them (and unless `manual`), it starts at `startFor(id)`, not at `level`. */
  own?: true;
  /** Level that auto-levelling last eased off from: getting back to it takes more (see `nextLevel`). */
  eased?: Difficulty;
  /** The runs left unfinished behind the last ease-off: clearing one takes it back. */
  drop?: { seeds: number[]; from: Difficulty; since: number };
  weight: Weight;
  /** Timestamp of the last level change; only results after it count for auto-levelling. */
  since: number;
}

export interface TypeStats {
  played: number;
  cleared: number;
  lost: number;
  skipped: number;
  /** Time spent in runs (ms, paused time excluded). */
  time: number;
  /** Best score per level. */
  best: Partial<Record<Difficulty, number>>;
  /** Most stars earned per level. */
  stars: Partial<Record<Difficulty, Stars>>;
  /** Latest results, oldest first, runs left unfinished included. */
  recent: Result[];
}

/** One of a day's daily runs, with the player's best on it (see core/daily.ts). */
export interface DailyEntry {
  id: string;
  d: Difficulty;
  seed: number;
  /** Best score and most stars over every try; absent until a run ended. */
  score?: number;
  stars?: Stars;
  tries?: number;
}

export interface Profile {
  v: 1;
  name: string;
  created: number;
  theme: Theme;
  /** Absent = Neo. */
  style?: Style;
  autoAdvance: boolean;
  /** Sound effects; absent = on. */
  sound?: boolean;
  /** Vibration on impacts (phones); absent = on. */
  haptics?: boolean;
  /** On-screen buttons under the field; absent = on. */
  pad?: boolean;
  /** The feed deals fewer cards of games the player keeps leaving; absent = on. */
  taste?: boolean;
  /** Level of games without results of their own, adjusted by the results in other games (`form`). */
  startLevel: Difficulty;
  /** Latest results that count for levelling, over every game: they decide where unplayed games start. */
  form?: Evidence[];
  types: Record<string, TypePrefs>;
  stats: Record<string, TypeStats>;
  /** Clears per local day (`dayKey`). */
  days: Record<string, number>;
  /** Daily runs by day (`dayKey`), stored the first time the player opens a day. */
  daily?: Record<string, DailyEntry[]>;
  /** Unlocked goals: id → when (0 = already earned when goals arrived). Absent until the first check. */
  goals?: Record<string, number>;
  /** Games whose off-by-default was already applied, so turning one back on sticks. */
  offApplied?: string[];
}

const KEY = 'arcade-feed:v1';
/** Where a profile that couldn't be read is kept, instead of being overwritten by a fresh one. */
const BACKUP_KEY = 'arcade-feed:v1:backup';
/** Results kept per game, and pieces of evidence kept over every game. */
const RECENT = 30;
const FORM = 40;

const fresh = (): Profile => ({
  v: 1,
  name: '',
  created: Date.now(),
  theme: 'system',
  autoAdvance: true,
  startLevel: 1,
  form: [],
  types: {},
  stats: {},
  days: {},
});

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A saved or imported profile, brought up to date. Throws when it isn't one. */
function parse(json: string): Profile {
  const p = JSON.parse(json) as unknown;
  if (!isObject(p) || p['v'] !== 1 || !isObject(p['types']) || !isObject(p['stats'])) throw new Error('Not an arcade feed profile');
  const { form: _, ...base } = fresh();
  const out: Profile = { ...base, ...p };
  if (!isObject(out.days)) out.days = {};
  if (!Array.isArray(out.form)) out.form = firstForm(out);
  return out;
}

/**
 * Profiles from before `form` stored a level for every game the feed looked at. Only games with results
 * keep theirs; the latest results become the evidence that places the others.
 */
function firstForm(p: Profile): Evidence[] {
  const form: Evidence[] = [];
  for (const [id, s] of Object.entries(p.stats)) {
    if (!s.played) continue;
    const t = p.types[id];
    if (t) t.own = true;
    if (!t?.manual) for (const r of fairResults(s.recent ?? [])) form.push({ ...r, id });
  }
  return form.sort((a, b) => a.at - b.at).slice(-FORM);
}

function load(): Profile {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) return parse(raw);
  } catch {
    // Unreadable: start over, but keep what was there.
    try {
      if (raw) localStorage.setItem(BACKUP_KEY, raw);
    } catch {
      /* storage full or unavailable */
    }
  }
  return fresh();
}

let profile = load();

const defaultOff = new Set<string>();

/** Switch these games off in the feed, once per profile: a player who turns one back on keeps it. */
export function setDefaultOff(ids: string[]) {
  for (const id of ids) defaultOff.add(id);
  applyDefaultOff();
}

function applyDefaultOff() {
  const done = (profile.offApplied ??= []);
  let changed = false;
  for (const id of defaultOff) {
    if (done.includes(id)) continue;
    ownPrefs(id).weight = 0;
    done.push(id);
    changed = true;
  }
  if (changed) save();
}

const retired = new Set<string>();

/**
 * Games that left the app (moved to puzzle feed): drop their levels and stats from the profile, now
 * and on every import, so old saves never point at a game that no longer exists.
 */
export function retireGames(ids: string[]) {
  for (const id of ids) retired.add(id);
  if (pruneRetired()) save();
}

/** The most Copycat pays per level since slips stopped paying. Older bests above it could never be beaten. */
const COPYCAT_MAX = [850, 1180, 1645, 1995, 2375];

function pruneRetired(): boolean {
  let changed = false;
  const best = profile.stats['echo']?.best ?? {};
  for (const d of LEVELS)
    if ((best[d] ?? 0) > COPYCAT_MAX[d - 1]) {
      best[d] = COPYCAT_MAX[d - 1];
      changed = true;
    }
  for (const id of retired) {
    if (id in profile.types || id in profile.stats) changed = true;
    delete profile.types[id];
    delete profile.stats[id];
  }
  if (profile.form?.some((e) => retired.has(e.id))) {
    profile.form = profile.form.filter((e) => !retired.has(e.id));
    changed = true;
  }
  if (profile.offApplied?.some((id) => retired.has(id))) {
    profile.offApplied = profile.offApplied.filter((id) => !retired.has(id));
    changed = true;
  }
  return changed;
}

type Listener = (kind: 'level' | 'weight' | 'profile' | 'record', id?: string) => void;
const listeners = new Set<Listener>();
export const onChange = (fn: Listener) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit: Listener = (kind, id) => listeners.forEach((fn) => fn(kind, id));

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* quota / private mode: keep in memory */
  }
}

// Another tab saved: take its profile, or the next save here would undo what was played there.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    profile = parse(e.newValue);
  } catch {
    return;
  }
  emit('profile');
  emit('level');
});

export const getProfile = () => profile;

type Settings = 'name' | 'theme' | 'style' | 'autoAdvance' | 'startLevel' | 'taste' | 'sound' | 'haptics' | 'pad';

export function update(patch: Partial<Pick<Profile, Settings>>) {
  Object.assign(profile, patch);
  // The level the player asks for wins over what past results suggest; the next results adjust it.
  if (patch.startLevel) profile.form = [];
  save();
  emit('profile');
  if (patch.startLevel) emit('level');
}

/** Store goal unlocks (see core/goals.ts). Saves without notifying: nothing else depends on them. */
export function setGoals(goals: Record<string, number>) {
  profile.goals = goals;
  save();
}

/** Category of every game: skill carries over within a category first. */
const categories = new Map<string, string>();

export function setCategories(defs: { id: string; category: string }[]) {
  for (const d of defs) categories.set(d.id, d.category);
}

/** The level a game starts at while it has no results of its own. */
function startFor(id: string): Difficulty {
  const cat = categories.get(id);
  return estimateLevel(profile.startLevel, profile.form ?? [], (other) => cat != null && categories.get(other) === cat);
}

/** The player's settings for a game. Looking stores nothing: change them with `setLevel` and `setWeight`. */
export function prefs(id: string): Readonly<TypePrefs> {
  const p = profile.types[id];
  if (p?.manual || p?.own) return p;
  return { level: startFor(id), manual: false, weight: p?.weight ?? 2, since: p?.since ?? 0 };
}

/** The stored settings of a game, created on first use. */
const ownPrefs = (id: string): TypePrefs => (profile.types[id] ??= { ...prefs(id), since: Date.now() });

const noStats = (): TypeStats => ({ played: 0, cleared: 0, lost: 0, skipped: 0, time: 0, best: {}, stars: {}, recent: [] });

/** The player's stats for a game: all zero, and not stored, before the first run. */
export const stats = (id: string): Readonly<TypeStats> => profile.stats[id] ?? noStats();

/** Set a fixed level (manual) or hand control back to auto-levelling. */
export function setLevel(id: string, level: Difficulty | 'auto') {
  const before = prefs(id).level;
  const p = ownPrefs(id);
  if (level === 'auto') {
    p.manual = false;
  } else {
    p.manual = true;
    if (before !== level) p.since = Date.now();
    p.level = level;
    delete p.eased;
    delete p.drop;
  }
  save();
  emit('level', id);
}

export function setWeight(id: string, w: Weight) {
  ownPrefs(id).weight = w;
  save();
  emit('weight', id);
}

export function resetAllToAuto() {
  for (const p of Object.values(profile.types)) p.manual = false;
  save();
  emit('level');
}

/** A "day" (streaks, the Daily) starts at 4 am, so a late-night session counts as one day. */
const DAY_START_HOURS = 4;
export const dayKey = (t = Date.now()) => new Date(t - DAY_START_HOURS * 3_600_000).toLocaleDateString('en-CA');

export interface RecordOutcome {
  levelChange?: { from: Difficulty; to: Difficulty };
  /** Beat the previous best score at this level. */
  best?: boolean;
  /** Best score at this level before this run, if any. */
  prevBest?: number | undefined;
  /** First time this level was cleared. */
  firstClear?: boolean;
}

const isFinished = (r: Pick<Result, 'o'>) => r.o === 'cleared' || r.o === 'lost';

/** What the player already did on one exact level: finished runs and best score (among the recent results). */
export function seedHistory(id: string, d: Difficulty, seed: number): { tries: number; best: number | undefined } {
  const scores = stats(id)
    .recent.filter((r) => r.d === d && r.seed === seed && isFinished(r))
    .map((r) => r.score);
  return { tries: scores.length, best: scores.length ? Math.max(...scores) : undefined };
}

/**
 * Record a run, and move the game's level when it's on Auto (rules in core/levelling.ts). A run left
 * unfinished (`left`) counts for the level and the feed's taste, not in the totals. Daily (`dy`) and
 * challenge (`ch`) runs count in the totals and never move a level.
 */
export function record(id: string, r: Omit<Result, 'at'>): RecordOutcome {
  const s = (profile.stats[id] ??= noStats());
  const out: RecordOutcome = {};
  if (r.o !== 'left') {
    s.played++;
    s.time += r.ms;
  }
  if (r.o === 'cleared') {
    s.cleared++;
    out.firstClear = !s.stars[r.d];
    if (r.stars > (s.stars[r.d] ?? 0)) s.stars[r.d] = r.stars;
    const k = dayKey();
    profile.days[k] = (profile.days[k] ?? 0) + 1;
  } else if (r.o === 'lost') s.lost++;
  else if (r.o === 'skipped') s.skipped++;
  if (isFinished(r)) {
    const prev = s.best[r.d];
    out.prevBest = prev;
    if (prev == null || r.score > prev) {
      s.best[r.d] = r.score;
      out.best = prev != null;
    }
  }

  const res: Result = { ...r, at: Date.now() };
  s.recent.push(res);
  if (s.recent.length > RECENT) s.recent.splice(0, s.recent.length - RECENT);
  if (countsForLevel(r)) moveLevel(id, res, s, out);
  save();
  if (out.levelChange) emit('level', id);
  emit('record', id);
  return out;
}

/** Auto-levelling after the result `r`. Results at another level than the game's say nothing about it. */
function moveLevel(id: string, r: Result, s: TypeStats, out: RecordOutcome) {
  const now = prefs(id);
  const { drop } = now;
  if (drop && !now.manual && r.o === 'cleared' && r.seed != null && r.d === drop.from && drop.seeds.includes(r.seed)) {
    const p = ownPrefs(id);
    out.levelChange = { from: p.level, to: drop.from };
    Object.assign(p, { level: drop.from, since: drop.since });
    delete p.drop;
    delete p.eased;
    noteForm(id, r, fairResults(s.recent));
    return;
  }
  const first = !now.own && !now.manual;
  // A feed card may have been dealt before the starting level moved: its level becomes the game's own.
  if (r.d !== now.level && !(first && !r.lb)) return;
  const p = ownPrefs(id);
  if (first) {
    p.level = r.d;
    p.since = r.at;
  }
  p.own = true;
  if (p.manual) return;

  const fair = fairResults(s.recent);
  noteForm(id, r, fair);
  const to = nextLevel(
    p.level,
    fair.filter((x) => x.d === p.level && x.at >= p.since),
    p.eased,
  );
  if (to === p.level) return;
  out.levelChange = { from: p.level, to };
  delete p.drop;
  if (to < p.level) {
    p.eased = p.level;
    const left = s.recent.filter((x) => x.o === 'left' && x.d === p.level && x.at >= p.since && x.seed != null).slice(-2);
    if (left.length) p.drop = { seeds: left.map((x) => x.seed!), from: p.level, since: p.since };
  } else if (p.eased && to > p.eased) delete p.eased;
  p.level = to;
  p.since = Date.now();
}

/** Keep the evidence for unplayed games up to date: a new level adds a piece, a replay only corrects its own. */
function noteForm(id: string, r: Result, fair: { d: Difficulty; stars: Stars; at: number; seed?: number }[]) {
  const form = (profile.form ??= []);
  const known = r.seed == null ? undefined : form.find((e) => e.id === id && e.d === r.d && e.seed === r.seed);
  const mine = r.seed == null ? fair.at(-1) : fair.find((x) => x.d === r.d && x.seed === r.seed);
  if (!mine) return;
  if (known) known.stars = mine.stars;
  else if (mine.at === r.at) form.push({ ...mine, id });
  if (form.length > FORM) form.splice(0, form.length - FORM);
}

/** Days in a row with at least one clear, forgiving one missed day a week (see core/streak.ts). */
export const dayStreak = (): number => streaks(Object.keys(profile.days), dayKey()).now;

/** The daily runs of `date` as stored; `make` builds (and stores) them the first time. */
export function dailyRuns(date: string, make: () => DailyEntry[]): readonly DailyEntry[] {
  const all = (profile.daily ??= {});
  if (!all[date]) {
    all[date] = make();
    save();
  }
  return all[date];
}

/** The end of a try at a daily run: keep the best score and the most stars. */
export function recordDaily(date: string, slot: number, score: number, stars: Stars) {
  const e = profile.daily?.[date]?.[slot];
  if (!e) return;
  e.tries = (e.tries ?? 0) + 1;
  e.score = Math.max(e.score ?? score, score);
  e.stars = Math.max(e.stars ?? 0, stars) as Stars;
  save();
  emit('record');
}

export function exportProfile(): string {
  return JSON.stringify(profile, null, 2);
}

export function importProfile(json: string) {
  profile = parse(json);
  pruneRetired();
  applyDefaultOff();
  save();
  emit('profile');
  emit('level');
}

export function resetProfile() {
  profile = fresh();
  applyDefaultOff();
  save();
  emit('profile');
  emit('level');
}

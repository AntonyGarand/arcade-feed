import { beforeEach, describe, expect, it } from 'vitest';
import { DAILY_LEVELS, dailyShareText, dailyStats, dayTotals, generateDaily, getDaily, isDone } from '../src/core/daily';
import { checkGoals, goalStates } from '../src/core/goals';
import { getProfile, prefs, record, recordDaily, resetProfile } from '../src/core/store';
import { shiftDate, streaks } from '../src/core/streak';
import { GAMES } from '../src/games';

const days = (n: number, from = '2027-01-01') => Array.from({ length: n }, (_, i) => shiftDate(from, i));

beforeEach(() => resetProfile());

describe('daily runs', () => {
  it('deals three games of different categories at fixed levels, the same every time', () => {
    for (const date of days(200)) {
      const runs = generateDaily(date, GAMES);
      expect(runs.map((r) => r.d)).toEqual([...DAILY_LEVELS]);
      expect(new Set(runs.map((r) => GAMES.find((g) => g.id === r.id)!.category)).size).toBe(3);
      expect(generateDaily(date, GAMES.toReversed())).toEqual(runs);
    }
  });

  it('spreads the games out, and rarely repeats one from the day before', () => {
    const count = new Map<string, number>();
    let repeats = 0;
    let before: string[] = [];
    const list = days(1000);
    for (const date of list) {
      const ids = generateDaily(date, GAMES).map((r) => r.id);
      for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1);
      if (ids.some((id) => before.includes(id))) repeats++;
      before = ids;
    }
    const fair = (3 * list.length) / GAMES.length;
    expect(count.size).toBe(GAMES.length);
    expect(Math.max(...count.values())).toBeLessThan(2 * fair);
    expect(Math.min(...count.values())).toBeGreaterThan(fair / 2);
    expect(repeats / list.length).toBeLessThan(0.05);
  });

  it('barely changes when a game is added', () => {
    const more = [...GAMES, { id: 'brand-new', category: 'reflex' as const }];
    let same = 0;
    const list = days(300);
    for (const date of list) {
      const a = generateDaily(date, GAMES);
      const b = generateDaily(date, more);
      same += a.filter((r, i) => r.id === b[i].id && r.seed === b[i].seed).length;
    }
    expect(same / (3 * list.length)).toBeGreaterThan(0.93);
  });

  it('keeps the best score and stars, and never touches a level', () => {
    const date = '2027-03-01';
    const [first] = getDaily(date, GAMES);
    recordDaily(date, 0, 500, 0);
    recordDaily(date, 0, 300, 2);
    expect(getDaily(date, GAMES)[0]).toMatchObject({ score: 500, stars: 2, tries: 2 });
    record(first.id, { d: 1, o: 'cleared', score: 500, stars: 3, ms: 1, dy: true });
    expect(getProfile().types[first.id]).toBeUndefined();
    expect(prefs(first.id).level).toBe(1);
  });

  it('shares stars and scores without naming a game', () => {
    const date = '2027-03-01';
    const runs = getDaily(date, GAMES);
    recordDaily(date, 0, 598, 3);
    recordDaily(date, 1, 1240, 1);
    const text = dailyShareText(runs, { title: 'Arcade Feed · Mar 1', origin: 'https://x.test', number: String });
    expect(text).toBe('Arcade Feed · Mar 1 · 4/9 ★\n⭐⭐⭐ 598\n⭐▫️▫️ 1240\n➖➖➖\nhttps://x.test/daily');
    for (const r of runs) expect(text).not.toContain(GAMES.find((g) => g.id === r.id)!.name);
    expect(dayTotals(runs)).toEqual({ stars: 4, score: 1838 });
    expect(isDone(runs)).toBe(false);
  });
});

describe('streaks', () => {
  const pick = (from: string, marks: string) => days(marks.length, from).filter((_, i) => marks[i] === 'x');
  /** Streaks when the last mark is today. */
  const of = (marks: string) => streaks(pick('2027-02-20', marks), shiftDate('2027-02-20', marks.length - 1));

  it('counts days in a row, today still open', () => {
    expect(of('xxx')).toEqual({ now: 3, best: 3, forgiven: false });
    expect(of('xxx.')).toEqual({ now: 3, best: 3, forgiven: false });
    expect(of('')).toMatchObject({ now: 0 });
  });

  it('forgives one missed day a week', () => {
    expect(of('xxx.xx')).toEqual({ now: 5, best: 5, forgiven: true });
    expect(of('xxx..')).toEqual({ now: 3, best: 3, forgiven: true });
    expect(of('x.xxxxxx.x').now).toBe(8);
  });

  it('breaks on two missed days, in a row or in the same week', () => {
    expect(of('xxxx..x')).toEqual({ now: 1, best: 4, forgiven: false });
    expect(of('xxxx...').now).toBe(0);
    expect(of('xxxx.xx.x')).toMatchObject({ now: 3, best: 6 });
  });

  it('follows the calendar across months and clock changes', () => {
    expect(streaks(days(90, '2027-02-01'), '2027-05-01').now).toBe(90);
  });

  it('counts a day for the Daily once its three runs were played, won or lost', () => {
    const list = days(3, '2027-04-01');
    for (const date of list) {
      getDaily(date, GAMES);
      for (const slot of date === list[1] ? [0, 1] : [0, 1, 2]) recordDaily(date, slot, 10, 0);
    }
    expect(dailyStats(list[2])).toMatchObject({ now: 2, best: 2, days: 2, forgiven: true });
  });
});

describe('goals', () => {
  const clear = (id: string) => record(id, { d: 1, o: 'cleared', score: 1, stars: 3, ms: 1 });

  it('records what an older profile already earned without announcing it', () => {
    for (let i = 0; i < 10; i++) clear('bricks');
    expect(checkGoals(GAMES)).toEqual([]);
    expect(getProfile().goals?.['clears-10']).toBe(0);
  });

  it('announces a goal once', () => {
    checkGoals(GAMES);
    for (let i = 0; i < 9; i++) clear('bricks');
    expect(checkGoals(GAMES)).toEqual([]);
    clear('bricks');
    expect(checkGoals(GAMES).map((g) => g.id)).toEqual(['clears-10']);
    expect(checkGoals(GAMES)).toEqual([]);
  });

  it('has unique ids, texts and targets that can be reached', () => {
    const all = goalStates(GAMES);
    expect(new Set(all.map((s) => s.goal.id)).size).toBe(all.length);
    for (const { goal, need, have } of all) {
      expect(goal.name(), goal.id).toBeTruthy();
      expect(goal.desc(), goal.id).toBeTruthy();
      expect(need, goal.id).toBeGreaterThan(0);
      expect(have, goal.id).toBe(0);
    }
    expect(Math.max(...all.filter((s) => s.goal.series === 'stars').map((s) => s.need))).toBeLessThan(GAMES.length * 15);
  });
});

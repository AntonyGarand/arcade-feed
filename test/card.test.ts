import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Card, runOpen, type CardOptions } from '../src/app/card/card';
import { telemetry } from '../src/core/analytics';
import { prefs, resetProfile, stats, update } from '../src/core/store';
import { likelyRetry, verdict, type FixedRun } from '../src/app/card/run-extras';
import type { GameCtx, GameDef } from '../src/core/types';

/** What the game under the card saw. */
let keys: string[] = [];
let created = 0;
let destroyed = 0;
let rolls: number[] = [];
let ctx: GameCtx;

const game: GameDef = {
  id: 'fake',
  name: 'Fake',
  rules: 'Press things',
  category: 'reflex',
  stars: () => [10, 20],
  par: () => 30,
  pad: () => ({ left: [{ key: 'ArrowLeft', icon: 'left', label: 'Left' }] }),
  create(c) {
    ctx = c;
    created++;
    rolls.push(c.rng.next());
    c.root.append(document.createElement('canvas'));
    return {
      frame() {},
      draw() {},
      onKey(e) {
        keys.push(`${e.type === 'keydown' ? '+' : '-'}${e.key}`);
        return true;
      },
      destroy: () => void destroyed++,
    };
  },
};

const down = (key: string) => new KeyboardEvent('keydown', { key, code: key });
const up = (key: string) => new KeyboardEvent('keyup', { key, code: key });

const cards: Card[] = [];
const onNext = vi.fn<(c: Card) => void>();
/** A card on screen, its run started. */
function playing(opts: CardOptions = {}) {
  const card = new Card(game, onNext, opts);
  cards.push(card);
  document.body.append(card.el);
  card.setActive(true);
  card.go();
  return card;
}
const pauseGate = (c: Card) => !!c.el.querySelector('.gate:not([hidden]) .paused');

beforeEach(() => {
  keys = [];
  rolls = [];
  created = destroyed = 0;
  onNext.mockClear();
  vi.useFakeTimers();
});
afterEach(() => {
  for (const c of cards.splice(0)) {
    c.destroy();
    c.el.remove();
  }
  vi.useRealTimers();
});

describe('card: pause and resume', () => {
  it('P pauses behind the gate, Space resumes the same run', () => {
    const card = playing();
    ctx.score(7);
    expect(card.onKey(down('p'))).toBe(true);
    expect(card.phase).toBe('paused');
    expect(pauseGate(card)).toBe(true);
    card.onKey(down(' '));
    expect(card.phase).toBe('playing');
    expect(pauseGate(card)).toBe(false);
    expect(card.el.querySelector('.score strong')?.textContent).toBe('7');
    expect(created).toBe(1);
  });

  it('pauses when another window takes the focus, only while on screen', () => {
    const card = playing();
    window.dispatchEvent(new Event('blur'));
    expect(card.phase).toBe('paused');
    card.go();
    card.setActive(false);
    expect(card.phase).toBe('paused');
    card.setActive(true);
    expect(card.phase).toBe('paused');
  });
});

describe('card: held keys', () => {
  it('sends the keyup of a held key when the run pauses, whatever paused it', () => {
    const stops: ((c: Card) => void)[] = [
      (c) => void c.onKey(down('Escape')),
      () => void window.dispatchEvent(new Event('blur')),
      (c) => c.setActive(false),
      (c) => c.pause(),
    ];
    for (const stop of stops) {
      const card = playing();
      keys = [];
      card.onKey(down('ArrowRight'));
      card.onKey(down('ArrowRight')); // auto-repeat
      stop(card);
      expect(keys).toEqual(['+ArrowRight', '+ArrowRight', '-ArrowRight']);
      // The real release, while paused, is not sent twice.
      card.onKey(up('ArrowRight'));
      expect(keys).toHaveLength(3);
      card.setActive(false);
    }
  });

  it('sends it when the run ends too', () => {
    const card = playing();
    card.onKey(down('ArrowUp'));
    ctx.lose();
    expect(keys).toEqual(['+ArrowUp', '-ArrowUp']);
  });

  it('does not send the release of the Space that resumed the run', () => {
    const card = playing();
    card.pause();
    card.onKey(down(' '));
    card.onKey(up(' '));
    expect(keys).toEqual([]);
  });

  it('releases a held pad button on pause, once', () => {
    const card = playing();
    const b = card.el.querySelector('.pad-btn')!;
    b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1 }));
    card.pause();
    b.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
    expect(keys).toEqual(['+ArrowLeft', '-ArrowLeft']);
  });
});

describe('card: off screen', () => {
  it('drops an untouched level and deals the same one again', () => {
    const card = new Card(game, onNext);
    cards.push(card);
    card.mount();
    const seed = card.levelSeed;
    card.sleep();
    expect(card.el.childNodes).toHaveLength(0);
    expect([card.mounted, destroyed]).toEqual([false, 1]);
    card.wake();
    expect(card.levelSeed).toBe(seed);
    expect(rolls[1]).toBe(rolls[0]);
    expect(card.el.querySelector('.gate .ready')).not.toBeNull();
  });

  it('keeps a paused run and a finished one', () => {
    const paused = playing();
    ctx.score(3);
    paused.setActive(false);
    paused.sleep();
    expect(paused.el.childNodes).toHaveLength(0);
    paused.wake();
    expect(pauseGate(paused)).toBe(true);
    expect(paused.el.querySelector('.score strong')?.textContent).toBe('3');

    const over = playing();
    ctx.score(25);
    ctx.win();
    vi.advanceTimersByTime(1000);
    over.setActive(false);
    over.sleep();
    over.wake();
    expect(over.el.querySelector('.win-clock')?.textContent).toBe('25');
    expect(over.el.classList.contains('settled')).toBe(true);
    expect([created, destroyed]).toEqual([2, 0]);
  });

  it('never puts the card on screen to sleep', () => {
    const card = playing();
    card.sleep();
    expect(card.awake).toBe(true);
  });
});

describe('card: around the run', () => {
  it('counts a run as open from its start until it ends or is left behind', () => {
    expect(runOpen()).toBe(false);
    const card = playing();
    card.setActive(false); // the app goes to the background: an update must wait
    expect(runOpen()).toBe(true);
    card.left();
    expect(runOpen()).toBe(false);
    const other = playing();
    expect(runOpen()).toBe(true);
    ctx.win();
    expect(other.done).toBe(true);
    expect(runOpen()).toBe(false);
  });

  it('moves on after a clear, unless the player already left', () => {
    update({ autoAdvance: true });
    playing();
    ctx.win();
    vi.advanceTimersByTime(6000);
    expect(onNext).toHaveBeenCalledTimes(1);
    const second = playing();
    ctx.win();
    vi.advanceTimersByTime(1000);
    second.setActive(false);
    vi.advanceTimersByTime(6000);
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('card: telemetry', () => {
  it('reports what was shown, played and pressed, once', () => {
    resetProfile();
    const track = vi.spyOn(telemetry, 'track').mockImplementation(() => {});
    const events = (name: string) => track.mock.calls.filter(([e]) => e === name).map(([, a]) => a);
    const flicked = new Card(game, onNext, { level: 2, seed: 5 });
    cards.push(flicked);
    document.body.append(flicked.el);
    flicked.setActive(true);
    vi.advanceTimersByTime(700);
    flicked.setActive(false);
    flicked.left();
    flicked.left();
    expect(events('card.shown')).toEqual([expect.objectContaining({ 'game.seed': 5, 'card.shown_ms': 700, 'card.phase': 'ready' })]);

    const card = playing({ level: 2, seed: 6 });
    vi.advanceTimersByTime(1500);
    card.onKey(down('ArrowUp'));
    ctx.lose();
    vi.advanceTimersByTime(1000);
    (card.el.querySelector('.again') as HTMLElement).click();
    card.go();
    ctx.win();
    expect(events('game.result')).toEqual([
      expect.objectContaining({ 'game.seed': 6, 'game.attempt': 1, 'game.first_input_ms': 1500, 'game.mode': 'feed' }),
      expect.objectContaining({ 'game.seed': 6, 'game.attempt': 2, 'game.first_input_ms': null }),
    ]);
    track.mockRestore();
  });
});

describe('card: results and the profile', () => {
  beforeEach(() => resetProfile());
  const panel = (c: Card) => c.el.querySelector('.win-card')?.textContent ?? '';
  const end = (score: number, won = true) => {
    ctx.score(score);
    if (won) ctx.win();
    else ctx.lose();
    vi.advanceTimersByTime(1000);
  };
  const again = (c: Card) => {
    (c.el.querySelector('.again') as HTMLElement).click();
    c.go();
  };

  it('counts a run left halfway as a loss for the level, and a quick look as nothing', () => {
    update({ startLevel: 3 });
    for (const seconds of [2, 2, 2, 20, 20]) {
      const card = playing();
      vi.advanceTimersByTime(seconds * 1000);
      card.setActive(false);
      card.left();
      card.left();
    }
    expect(prefs('fake').level).toBe(2);
    expect(stats('fake').played).toBe(0);
    expect(stats('fake').recent).toHaveLength(5);
  });

  it('shows the best on this very level next to the best overall, from the second try on', () => {
    playing({ level: 1 });
    end(30);
    const card = playing({ level: 1 });
    end(12);
    expect(panel(card)).not.toContain('This level');
    again(card);
    end(11);
    expect(panel(card)).toContain('This level12Best30');
  });

  it('does not move on by itself when the player probably wants another try', () => {
    const goals = [100, 200] as const;
    const wants = (stars: 0 | 1 | 2 | 3, score: number, tries = 1) => likelyRetry({ stars, score, goals, tries });
    expect(wants(0, 0)).toBe(true);
    expect([wants(1, 80), wants(1, 90), wants(2, 150), wants(2, 175)]).toEqual([false, true, false, true]);
    expect([wants(1, 20, 2), wants(3, 200, 2)]).toEqual([true, false]);
    update({ autoAdvance: true });
    playing();
    end(9); // one point short of two stars
    vi.advanceTimersByTime(6000);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('keeps a fixed run on its level, whatever deals it again', () => {
    const results: number[] = [];
    const fixed: FixedRun = {
      kind: 'challenge',
      tag: 'Challenge',
      target: 15,
      onResult: (r) => results.push(r.score),
      next: { label: () => 'More', go: () => {} },
    };
    const card = new Card(game, onNext, { lab: true, level: 4, seed: 77, fixed });
    cards.push(card);
    document.body.append(card.el);
    card.setActive(true);
    expect(card.el.querySelector('.gate-goal.target')?.textContent).toBe('To beat15');
    card.go();
    end(18);
    expect(panel(card)).toContain('You beat 15 by 3!');
    again(card);
    end(9, false);
    expect(panel(card)).toContain('6 short of 15');
    card.mount();
    expect([card.level, card.levelSeed]).toEqual([4, 77]);
    expect(results).toEqual([18, 9]);
    expect(prefs('fake').level).toBe(1);
    expect(verdict(15, 15).won).toBe(false);
  });
});

describe('card: moving on', () => {
  /** A clear that isn't worth retrying, up to the result panel. */
  const clear = (card: Card) => {
    ctx.score(25);
    ctx.win();
    return card;
  };

  it('happens by itself after a clear', () => {
    clear(playing());
    vi.advanceTimersByTime(20_000);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('never pulls back a player who scrolled away before the result showed', () => {
    clear(playing()).setActive(false);
    vi.advanceTimersByTime(20_000);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('waits when the player opens a sheet', () => {
    const card = clear(playing());
    vi.advanceTimersByTime(1_500);
    card.el.querySelector<HTMLElement>('[data-action="settings"]')!.click();
    vi.advanceTimersByTime(20_000);
    expect(onNext).not.toHaveBeenCalled();
    document.querySelector('dialog')?.remove();
  });
});

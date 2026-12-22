import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Card, runOpen, type CardOptions } from '../src/app/card/card';
import { update } from '../src/core/store';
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

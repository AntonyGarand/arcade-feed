import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Feed } from '../src/app/feed';
import type { Card } from '../src/app/card/card';
import { resetProfile, setLevel } from '../src/core/store';
import type { GameDef } from '../src/core/types';

/** Levels dealt so far, in order. */
let dealt: string[] = [];
const def = (id: string): GameDef => ({
  id,
  name: id,
  rules: '',
  category: 'reflex',
  stars: () => [10, 20],
  par: () => 30,
  create(ctx) {
    dealt.push(`${id}:${ctx.difficulty}:${ctx.rng.next()}`);
    return {};
  },
});

/** happy-dom lays nothing out: the tests say which card came into view. */
type Seen = (entries: Partial<IntersectionObserverEntry>[]) => void;
let observers: { cb: Seen; threshold: number }[] = [];
class FakeObserver {
  constructor(cb: Seen, o: { threshold?: number[] }) {
    observers.push({ cb, threshold: o.threshold?.length ?? 1 });
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

const cardsOf = (feed: Feed) => [...feed.el.querySelectorAll('.card')].map((el) => (el as HTMLElement & { card: Card }).card);
let at = 0;
/** Scroll to card `i`, and let the feed settle. */
function show(feed: Feed, i: number) {
  const cards = cardsOf(feed);
  const active = observers.find((o) => o.threshold > 1)!;
  active.cb([
    { target: cards[at].el, intersectionRatio: 0 },
    { target: cards[i].el, intersectionRatio: 1 },
  ]);
  at = i;
  vi.advanceTimersByTime(1000);
}

beforeEach(() => {
  dealt = [];
  observers = [];
  at = 0;
  resetProfile();
  vi.useFakeTimers();
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  vi.stubGlobal('requestIdleCallback', (fn: () => void) => setTimeout(fn, 1));
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get: () => document.body });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function open() {
  const feed = new Feed(['a', 'b', 'c', 'd'].map(def));
  document.body.append(feed.el);
  feed.setShown(true);
  return feed;
}

describe('feed', () => {
  it('deals only the card on screen at first, then two ahead when idle', () => {
    open();
    expect(dealt).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(dealt).toHaveLength(3);
  });

  it('keeps few cards awake however far it scrolls, and every article in place', () => {
    const feed = open();
    vi.advanceTimersByTime(1000);
    for (let i = 1; i <= 30; i++) show(feed, i);
    const cards = cardsOf(feed);
    expect(cards.length).toBeGreaterThan(30);
    expect(cards.filter((c) => c.awake).map((c) => cards.indexOf(c))).toEqual([27, 28, 29, 30, 31, 32]);
    expect(cards.slice(0, 27).every((c) => c.el.childNodes.length === 0)).toBe(true);
  });

  it('deals the same levels again on the way back', () => {
    const feed = open();
    vi.advanceTimersByTime(1000);
    const first = dealt[0];
    for (let i = 1; i <= 8; i++) show(feed, i);
    dealt = [];
    for (let i = 7; i >= 0; i--) show(feed, i);
    expect(dealt).toContain(first);
  });

  it('deals nothing during a run, and catches up when it stops', () => {
    const feed = open();
    const card = cardsOf(feed)[0];
    card.go();
    vi.advanceTimersByTime(5000);
    expect(dealt).toHaveLength(1);
    card.pause();
    vi.advanceTimersByTime(1000);
    expect(dealt).toHaveLength(3);
  });

  it('gives a sleeping card ahead its new level when the level changes', () => {
    const feed = open();
    feed.setOnly('a');
    vi.advanceTimersByTime(1000);
    for (let i = 1; i <= 8; i++) show(feed, i);
    show(feed, 0);
    setLevel('a', 5);
    dealt = [];
    for (let i = 1; i <= 8; i++) show(feed, i);
    expect(dealt.length).toBeGreaterThan(3);
    expect(dealt.every((d) => d.startsWith('a:5:'))).toBe(true);
  });
});

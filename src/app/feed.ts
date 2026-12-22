import { sheetOpen } from '../ui/sheet';
import { L } from '../core/i18n';
import { Card, type CardOptions } from './card/card';
import { isReload, sessionGet, sessionSet } from '../core/session';
import { getProfile, onChange, prefs, stats } from '../core/store';
import { affinity } from '../core/taste';
import { telemetry } from '../core/analytics';
import { LEVELS, type Difficulty, type GameDef } from '../core/types';
import { h } from '../ui/dom';

const WEIGHTS = [0, 1, 2.5, 5];
const AHEAD = 3;
/** Cards further than this from the one on screen sleep (`Card.sleep`): their memory is freed. */
const KEEP = 3;
/** Levels kept dealt ahead of the one on screen. */
const READY = 2;
/** Milliseconds without scrolling before the feed deals more levels. */
const SETTLE = 120;

/** The card on screen, remembered for the tab so a reload deals the same level again. */
interface Spot {
  only: string | null;
  id: string;
  seed: number;
  level: Difficulty;
}

/** A stored feed position, or undefined if sessionStorage held something else. */
function asSpot(v: unknown): Spot | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const s = v as Partial<Spot>;
  return (s.only === null || typeof s.only === 'string') &&
    typeof s.id === 'string' &&
    typeof s.seed === 'number' &&
    LEVELS.includes(s.level as Difficulty)
    ? (s as Spot)
    : undefined;
}

export class Feed {
  readonly el: HTMLElement;
  private cards: Card[] = [];
  private active: Card | null = null;
  private recentTypes: string[] = [];
  private activeObs: IntersectionObserver;
  private mountObs: IntersectionObserver;
  private empty: HTMLElement;
  private ratios = new Map<Card, number>();
  private settleTimer = 0;
  /** When set, the feed only deals this game (practice mode). */
  private only: string | null = null;
  /** After a reload: the card to put back first. */
  private restore = isReload ? asSpot(sessionGet('feed')) : undefined;

  constructor(private readonly defs: GameDef[]) {
    this.el = h('main', { class: 'feed' });
    this.empty = h(
      'div',
      { class: 'empty' },
      h('p', null, L('All games are turned off.', 'Tous les jeux sont désactivés.')),
      h('a', { class: 'btn', href: '/games' }, L('Pick some games', 'Choisir des jeux')),
    );

    const ratios = this.ratios;
    this.activeObs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) ratios.set(cardOf(e.target), e.intersectionRatio);
        let best: Card | null = null;
        let bestR = 0.55;
        for (const [c, r] of ratios)
          if (r > bestR) {
            best = c;
            bestR = r;
          }
        if (best && best !== this.active) this.setActive(best);
      },
      { root: this.el, threshold: [0, 0.25, 0.55, 0.75, 1] },
    );
    // Levels are normally dealt ahead of time (see `tidy`). This catches a card that comes into view
    // before that; the inset keeps the cards just touching the edge of the screen out of it.
    this.mountObs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) cardOf(e.target).wake();
      },
      { root: this.el, rootMargin: '-2px' },
    );
    this.el.addEventListener('scroll', () => this.settle(), { passive: true });

    onChange((kind, id) => {
      if (kind === 'level') this.regenPending((c) => !id || c.def.id === id, true);
      if (kind === 'weight' || kind === 'profile') this.prunePending();
      for (const c of this.cards) c.refreshLevelLabel();
    });

    document.addEventListener('visibilitychange', () => {
      this.active?.setActive(!document.hidden && this.visible());
      if (document.hidden) this.remember();
    });
    document.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('keyup', (e) => this.onKey(e));
    window.addEventListener('pagehide', () => {
      this.remember();
      this.active?.reportShown();
      telemetry.flush();
    });

    this.fill();
  }

  private visible() {
    return this.el.isConnected && this.el.offsetParent !== null;
  }

  /** Pause/resume when the feed view is hidden by the router. */
  setShown(shown: boolean) {
    this.active?.setActive(shown && !document.hidden);
    if (shown) {
      this.prunePending();
      this.fill();
    }
  }

  /** Switch between the mixed feed and a single-game feed; rebuilds the cards if it changed. */
  setOnly(id: string | null) {
    if (id === this.only) return;
    this.only = id;
    for (const c of this.cards) {
      this.detach(c);
      c.el.remove();
    }
    this.cards = [];
    this.active = null;
    this.recentTypes = [];
    this.el.scrollTop = 0;
    this.fill();
    this.restore = undefined;
  }

  /** Deal the next levels once nothing has moved for a moment, when the browser has time for it. */
  private settle(ms = SETTLE) {
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => whenIdle(() => this.tidy()), ms);
  }

  /**
   * Get the cards around the one on screen ready, one level at a time (dealing one can take a tenth of a
   * second). Never during a run: the card reports when it stops.
   */
  private tidy() {
    const at = this.active ? this.cards.indexOf(this.active) : -1;
    if (at === -1 || !this.visible() || this.active?.phase === 'playing') return;
    const near = [...this.cards.slice(at + 1, at + 1 + READY), ...this.cards.slice(Math.max(0, at - KEEP), at).reverse()];
    const next = near.find((c) => !c.awake);
    if (!next) return;
    next.wake();
    this.settle(0);
  }

  /** A card of this feed. */
  private deal(def: GameDef, opts: CardOptions = {}): Card {
    return new Card(def, (c) => this.next(c), { ...opts, onQuiet: () => this.settle() });
  }

  /** Note the card on screen for this tab; a finished one isn't worth dealing again. */
  private remember() {
    const c = this.active;
    if (c && !c.mounted) return; // the feed wasn't opened: keep what a reload should restore
    sessionSet('feed', c && c.mounted && !c.done ? { only: this.only, id: c.def.id, seed: c.levelSeed, level: c.level } : null);
  }

  /** The card a reload should start on, if it still fits this feed. */
  private restored(): Card | null {
    const spot = this.restore;
    if (!spot || spot.only !== this.only) return null;
    this.restore = undefined;
    const def = this.defs.find((d) => d.id === spot.id);
    if (!def || !this.enabled(def)) return null;
    return this.deal(def, { level: spot.level, seed: spot.seed });
  }

  private enabled(d: GameDef) {
    return this.only ? d.id === this.only : prefs(d.id).weight > 0;
  }

  private pick(): GameDef | null {
    const taste = !this.only && getProfile().taste !== false;
    const pool = this.defs
      .filter((d) => this.enabled(d))
      .map((d) => ({ d, w: (this.only ? 1 : WEIGHTS[prefs(d.id).weight]) * (taste ? affinity(stats(d.id).recent) : 1) }));
    if (!pool.length) return null;
    // Mixed feed: lean away from the previous card's category.
    const prev = this.defs.find((d) => d.id === this.recentTypes.at(-1));
    if (!this.only && prev)
      for (const x of pool) if (x.d.category === prev.category && pool.some((y) => y.d.category !== prev.category)) x.w *= 0.5;
    // Avoid immediate repeats (and soften repeats from the last few cards) when there is variety.
    for (const x of pool) {
      const idx = this.recentTypes.lastIndexOf(x.d.id);
      if (idx === -1 || pool.length === 1) continue;
      const age = this.recentTypes.length - idx; // 1 = previous card
      x.w *= age === 1 ? 0 : age === 2 ? 0.3 : age === 3 ? 0.6 : 1;
    }
    const total = pool.reduce((a, x) => a + x.w, 0);
    if (total <= 0) return pool[Math.floor(Math.random() * pool.length)].d;
    let r = Math.random() * total;
    for (const x of pool) if ((r -= x.w) <= 0) return x.d;
    return pool[pool.length - 1].d;
  }

  private append(): boolean {
    const first = this.cards.length ? null : this.restored();
    const def = first?.def ?? this.pick();
    if (!def) return false;
    this.recentTypes.push(def.id);
    if (this.recentTypes.length > 6) this.recentTypes.shift();
    const card = first ?? this.deal(def);
    this.cards.push(card);
    this.el.append(card.el);
    this.activeObs.observe(card.el);
    this.mountObs.observe(card.el);
    return true;
  }

  private fill() {
    const idx = this.active ? this.cards.indexOf(this.active) : -1;
    while (this.cards.length - 1 - idx < AHEAD) if (!this.append()) break;
    if (!this.cards.length) this.el.replaceChildren(this.empty);
    else this.empty.remove();
    if (!this.active && this.cards.length) this.setActive(this.cards[0]);
  }

  private setActive(card: Card) {
    this.active?.setActive(false);
    this.active?.left();
    this.active = card;
    card.setActive(!document.hidden && this.visible());
    this.fill();
    const at = this.cards.indexOf(card);
    this.cards.forEach((c, i) => Math.abs(i - at) > KEEP && c.sleep());
    this.settle();
  }

  next(card: Card) {
    const i = this.cards.indexOf(card);
    if (i === -1) return;
    if (i + 1 >= this.cards.length) this.fill();
    const to = this.cards[i + 1];
    to?.wake(); // before the scroll starts, not in the middle of it
    to?.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** Cards ahead of the current one that haven't been touched. */
  private pending(): Card[] {
    const idx = this.active ? this.cards.indexOf(this.active) : -1;
    return this.cards.slice(idx + 1).filter((c) => c.pristine);
  }

  private regenPending(match: (c: Card) => boolean, includeActive = false) {
    const list = this.pending();
    if (includeActive && this.active?.pristine) list.unshift(this.active);
    for (const c of list) {
      if (!match(c) || c.level === prefs(c.def.id).level) continue;
      if (c.mounted) c.mount();
      else c.forget();
    }
  }

  private detach(c: Card) {
    c.destroy();
    this.activeObs.unobserve(c.el);
    this.mountObs.unobserve(c.el);
    this.ratios.delete(c);
  }

  /** Drop upcoming cards whose game has been turned off. */
  private prunePending() {
    for (const c of this.pending()) {
      if (!this.enabled(c.def)) {
        this.detach(c);
        c.el.remove();
        this.cards.splice(this.cards.indexOf(c), 1);
      }
    }
    if (this.active && this.active.pristine && !this.enabled(this.active.def) && this.cards.length > 1) {
      // current card's type was turned off: replace it in place
      const i = this.cards.indexOf(this.active);
      const old = this.active;
      this.active = null;
      const def = this.pick();
      if (def) {
        const card = this.deal(def);
        this.detach(old);
        old.el.replaceWith(card.el);
        this.cards[i] = card;
        this.activeObs.observe(card.el);
        this.mountObs.observe(card.el);
        this.setActive(card);
      } else this.active = old;
    }
    this.fill();
  }

  private onKey(e: KeyboardEvent) {
    if (!this.active || !this.visible() || sheetOpen()) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Enter on a button or link of the result presses it.
    if (e.key === 'Enter' && this.active.done && t?.closest('button, a')) return;
    if (this.active.onKey(e)) {
      e.preventDefault();
      return;
    }
    if (e.type === 'keydown' && e.key === 'Enter' && this.active.done) {
      e.preventDefault();
      this.next(this.active);
    }
  }
}

const cardOf = (el: Element) => (el as Element & { card: Card }).card;

/** Run `fn` when the browser is idle, within half a second (at once in Safari, which can't tell). */
function whenIdle(fn: () => void) {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 500 });
  else fn();
}

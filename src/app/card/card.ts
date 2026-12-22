import { telemetry } from '../../core/analytics';
import { L, P } from '../../core/i18n';
import { Rng } from '../../core/rng';
import type { Outcome } from '../../core/levelling';
import { getProfile, prefs, record, seedHistory, stats } from '../../core/store';
import {
  LEVEL_IDS,
  LEVEL_NAMES,
  starsFor,
  type Difficulty,
  type Stars,
  type GameDef,
  type GameInstance,
  type Variant,
} from '../../core/types';
import { confetti } from '../../ui/confetti';
import { cogIcon, h } from '../../ui/dom';
import { helpButton } from '../../ui/help';
import { levelTag, resultCard, starRow } from '../../ui/result';
import { pickLevel, trackHelp } from '../choices';
import { Clock } from './clock';
import { fitBoard, fitGate, fitHead } from './fit';
import { glyph, pauseGate, readyGate } from './gate';
import { FrameLoop } from './loop';
import { PadView } from './pad';
import { challengeButton, likelyRetry, verdict, type FixedRun } from './run-extras';
import { openGameSettings } from './settings-sheet';
import { sideways } from '../rotate';
import { releaseArenas } from '../../kits/arena/arena';
import { haptic, sfx } from '../../kits/sound/sound';

export interface CardOptions {
  /** Games tab: fixed level (doesn't touch feed prefs), no auto-advance, "New level" instead of "Next". */
  lab?: boolean;
  /** A daily run or a challenge (with `lab`, `level` and `seed`): this one level only, never another. */
  fixed?: FixedRun;
  /** Start at this level instead of the game's current level. */
  level?: Difficulty | undefined;
  /** Play this exact seed on the first mount. */
  seed?: number | undefined;
  /** No run is live on this card any more (paused, over, scrolled away): a good time for heavy work. */
  onQuiet?: () => void;
}

/**
 * Where a run is: `ready` shows the start gate over the level, `playing` runs the frame loop while the
 * card is on screen, `paused` shows the gate again (scrolled away, a sheet, the tab hidden, P / Esc),
 * `over` shows the result.
 */
type Phase = 'ready' | 'playing' | 'paused' | 'over';

/** Milliseconds between the end of a run and its result panel, so the game's last effects show. */
const RESULT_DELAY = 650;

/** Keys the browser would use to scroll the feed. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'PageUp', 'PageDown', 'Home', 'End']);

/** Cards whose run was started and is neither finished nor left behind (it may be paused). */
const openRuns = new Set<Card>();

/** Whether reloading the page now would throw away a run the player means to come back to. */
export const runOpen = () => openRuns.size > 0;

/**
 * One arcade card: header (level, lives, score, help, settings), the game on its stage with the
 * start / pause gate over it, and the footer (status, result actions). Owns the run around the game:
 * the frame loop, pausing, timing, recording the result.
 */
export class Card {
  readonly el: HTMLElement;
  private head!: HTMLElement;
  private stage!: HTMLElement;
  private gate!: HTMLElement;
  /** What the gate shows, so it isn't rebuilt for nothing. */
  private showing = '';
  private foot!: HTMLElement;
  private statusEl!: HTMLElement;
  private levelEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private scoreVal!: HTMLElement;
  private livesEl!: HTMLElement;
  private pad: PadView | null = null;
  private inst: GameInstance = {};
  private root: HTMLElement | null = null;
  private resize = new ResizeObserver(() => {
    this.fit();
    this.inst.draw?.();
  });
  private loop = new FrameLoop((dt) => this.inst.frame?.(dt));
  private clock = new Clock();

  level: Difficulty = 1;
  mounted = false;
  phase: Phase = 'ready';
  private active = false;
  private score = 0;
  /** The kind of level the game dealt (shown on the gate), if it named one. */
  private variant: Variant | null = null;
  /** Keys down that the game knows about, by physical key: it gets their keyup when the run stops. */
  private held = new Map<string, KeyboardEvent>();
  /** The card's content while it's far off screen (see `sleep`). */
  private parked: ChildNode[] | null = null;
  /** Bumped for every mount: callbacks from an older game instance are ignored. */
  private gen = 0;
  /** `gen` of the run already reported as left (scrolled past), so it's reported once. */
  private leftGen = -1;
  private seed = 0;
  /** Finished runs of this very level before this one, plus one. */
  private attempt = 1;
  /** Run time at the player's first input (ms), for telemetry. */
  private firstInput: number | null = null;
  /** Time on screen since it was last reported. */
  private shown = new Clock();
  private advanceTimer = 0;
  /** Pending result panel (shown a moment after the run ends); 0 once shown. */
  private resultTimer = 0;
  private first: { level?: Difficulty | undefined; seed?: number | undefined } | null;

  constructor(
    readonly def: GameDef,
    private readonly onNext: (card: Card) => void,
    private readonly opts: CardOptions = {},
  ) {
    this.first = { level: opts.level, seed: opts.seed };
    this.el = h('article', { class: 'card', 'data-puzzle': def.id });
    (this.el as HTMLElement & { card?: Card }).card = this;
    this.build();
  }

  get done() {
    return this.phase === 'over';
  }

  /** Not started yet: safe to regenerate or drop. */
  get pristine() {
    return this.phase === 'ready';
  }

  /** Seed of the level on this card (with `level`, enough to deal the same level again). */
  get levelSeed() {
    return this.seed;
  }

  private build() {
    this.scoreVal = h('strong', null, '0');
    this.scoreEl = h('span', { class: 'score', title: L('Score', 'Score') }, h('small', null, L('Score', 'Score')), this.scoreVal);
    this.livesEl = h('span', { class: 'lives', title: L('Lives', 'Vies'), hidden: true });
    this.levelEl = h('span', { class: 'level-label' });
    this.stage = h('div', { class: 'stage' });
    this.gate = h('div', { class: 'gate' });
    this.gate.addEventListener('click', () => this.go());
    this.stage.addEventListener('pointerdown', () => this.noteInput(), true);
    this.statusEl = h('span', { class: 'status' });
    this.foot = h('footer', { class: 'card-foot' });
    const settings = h(
      'button',
      {
        type: 'button',
        class: 'icon-btn',
        'data-action': 'settings',
        title: L('Game settings', 'Réglages du jeu'),
        'aria-label': L('Game settings', 'Réglages du jeu'),
      },
      cogIcon(),
    );
    settings.addEventListener('click', () => this.openSettings());
    let resume = () => {};
    const help = helpButton(this.def, {
      onOpen: () => {
        trackHelp(this.def.id, 'card', this.phase);
        resume = this.pauseWhile();
      },
      onClose: () => resume(),
    });
    const pad = this.def.pad?.();
    this.pad = pad ? new PadView(pad, { key: (e) => this.padKey(e) }) : null;
    this.head = h(
      'header',
      { class: 'card-head' },
      h('div', { class: 'title' }, h('h2', null, this.def.name), this.levelEl),
      h('div', { class: 'meta' }, this.livesEl, this.scoreEl, help, settings),
    );
    this.el.replaceChildren(this.head, this.stage, ...(this.pad ? [this.pad.el] : []), this.foot);
    this.resize.observe(this.stage);
  }

  /** Whether the level is dealt and in the page. */
  get awake() {
    return this.mounted && !this.parked;
  }

  /**
   * The card is far off screen: take its content out of the page and free its canvas memory (about 12 MB
   * a card on a phone). The empty article keeps its place, so the feed doesn't move. A level nobody
   * started is dropped, to be dealt again from its seed; a paused or finished run keeps its game, so it
   * comes back as it was.
   */
  sleep() {
    if (this.parked || this.active) return;
    if (this.mounted && this.phase === 'ready') {
      this.gen++;
      this.first = { level: this.level, seed: this.seed };
      this.inst.destroy?.();
      this.inst = {};
      if (this.root) this.resize.unobserve(this.root);
      this.root = null;
      this.stage.replaceChildren();
      this.mounted = false;
    } else releaseArenas(this.el);
    // The result panel has played its entrance: it must not replay it when it comes back.
    this.el.classList.toggle('settled', this.done);
    this.parked = [...this.el.childNodes];
    this.el.replaceChildren();
  }

  /** Put the card's content back and deal its level if needed, before it comes on screen. */
  wake() {
    if (this.parked) this.el.append(...this.parked);
    this.parked = null;
    if (!this.mounted) this.mount();
  }

  /** The game's level changed while this untouched card slept: deal a new one instead of the old seed. */
  forget() {
    if (this.parked) this.first = null;
  }

  /** Pause while a sheet (help, settings) is open. Returns the function that puts things back. */
  private pauseWhile(): () => void {
    this.stay(); // and don't move on behind it
    const was = this.phase === 'playing';
    if (was) this.pause();
    return () => {
      if (was && this.active) this.syncGate();
    };
  }

  private openSettings() {
    const lab = !!this.opts.lab;
    openGameSettings({
      def: this.def,
      level: this.level,
      lab,
      fixed: !!this.opts.fixed,
      done: this.done,
      pause: () => this.pauseWhile(),
      pickLevel: (v) => {
        if (lab) return this.mount({ level: v });
        pickLevel(this.def.id, v, 'card'); // picking a level turns Auto off
        this.mount(); // the feed also regenerates untouched upcoming cards
      },
      skip: () => this.finish('skipped'),
    });
  }

  private syncLevelLabel() {
    const auto = !this.opts.lab && !prefs(this.def.id).manual;
    const best = stats(this.def.id).stars[this.level] ?? 0;
    this.levelEl.replaceChildren(levelTag(this.level, auto), starRow(best, 'lvl-stars'));
  }

  /** Re-sync the level label without regenerating (e.g. auto→manual elsewhere). */
  refreshLevelLabel() {
    this.syncLevelLabel();
  }

  private syncLives(count: number, max: number) {
    const left = Math.max(0, Math.min(max, count));
    const el = this.livesEl;
    const first = el.hidden;
    const lost = el.dataset['left'] !== '' && left < Number(el.dataset['left']);
    el.dataset['left'] = String(left);
    el.hidden = false;
    el.setAttribute('aria-label', P(left, ['life left', 'lives left'], ['vie restante', 'vies restantes']));
    // A row of hearts, or the first one and a count: past five, or when there's no room (fitHead).
    el.classList.toggle('many', max > 5);
    el.replaceChildren(...Array.from({ length: max }, (_, i) => h('i', { class: i < left ? 'on' : '' })), h('b', null, `${left}`));
    if (first) fitHead(this.head);
    if (lost) {
      bump(el);
      sfx('hurt');
      haptic(60);
    }
  }

  private syncScore(n: number) {
    const up = n > this.score;
    this.score = n;
    const wider = String(n).length > (this.scoreVal.textContent?.length ?? 0);
    this.scoreVal.textContent = String(n);
    if (wider) fitHead(this.head);
    if (up) bump(this.scoreEl);
  }

  /** Size the game to the space left between header and footer. */
  fit() {
    // The header and the pad first: they can change the height left for the board.
    fitHead(this.head);
    this.pad?.fit();
    fitBoard(this.stage);
    fitGate(this.gate);
  }

  /** Deal a level: a fresh game behind the start gate. */
  mount(launch = this.first) {
    this.first = null; // the launch options only apply to the first mount
    const gen = ++this.gen;
    clearTimeout(this.advanceTimer);
    clearTimeout(this.resultTimer);
    this.resultTimer = 0;
    openRuns.delete(this);
    this.held.clear();
    this.pad?.releaseAll();
    this.loop.stop();
    this.clock.reset();
    this.inst.destroy?.();
    this.inst = {};
    this.level = launch?.level ?? (this.opts.lab && this.mounted ? this.level : prefs(this.def.id).level);
    this.seed = launch?.seed ?? (this.opts.fixed ? this.seed : (Math.random() * 2 ** 32) >>> 0);
    this.attempt = seedHistory(this.def.id, this.level, this.seed).tries + 1;
    this.firstInput = null;
    this.mounted = true;
    this.phase = 'ready';
    this.score = 0;
    this.variant = null;
    this.scoreVal.textContent = '0';
    this.el.classList.remove('is-cleared', 'is-lost', 'is-skipped', 'settled');
    this.livesEl.hidden = true;
    this.livesEl.dataset['left'] = '';
    this.statusEl.textContent = '';
    this.foot.replaceChildren(this.statusEl);
    this.syncLevelLabel();

    if (this.root) this.resize.unobserve(this.root);
    const root = h('div', { class: 'puzzle' });
    this.root = root;
    this.stage.replaceChildren(root, this.gate);
    const live = () => gen === this.gen && this.phase !== 'over';
    this.inst =
      this.def.create({
        difficulty: this.level,
        rng: new Rng(this.seed),
        root,
        score: (n) => live() && this.syncScore(n),
        lives: (left, max) => live() && this.syncLives(left, max),
        status: (t) => {
          if (live()) this.statusEl.textContent = t;
        },
        variant: (v) => {
          if (gen === this.gen) this.variant = v;
        },
        win: () => live() && this.finish('cleared'),
        lose: () => live() && this.finish('lost'),
      }) || {};
    this.resize.observe(root);
    this.fit();
    this.inst.draw?.();
    this.syncGate();
    // First visit: the header, pad and gate were measured in the fallback font.
    const fonts = document.fonts as FontFaceSet | undefined;
    if (fonts?.status === 'loading') void fonts.ready.then(() => gen === this.gen && this.fit());
  }

  /** Start or resume the run (the gate's tap, Space or Enter). */
  go() {
    if (this.phase !== 'ready' && this.phase !== 'paused') return;
    if (this.phase === 'ready') {
      telemetry.track('game.start', this.trackAttrs());
      sfx('start');
    }
    openRuns.add(this);
    this.phase = 'playing';
    this.syncGate();
  }

  /** Pause a live run (scrolled away, a sheet, P / Esc, another window, the phone turned sideways). */
  pause() {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.releaseKeys();
    this.syncGate();
  }

  private readonly onAway = () => this.pause();

  /** Run the loop and the clock only while the run is live and on screen; show the gate otherwise. */
  private syncGate() {
    const live = this.phase === 'playing' && this.active;
    if (live) {
      this.loop.start();
      this.clock.start();
    } else {
      this.loop.stop();
      this.clock.stop();
    }
    const show = this.phase === 'ready' || this.phase === 'paused';
    this.gate.hidden = !show;
    this.pad?.el.classList.toggle('idle', !live);
    if (this.root) this.root.inert = !live;
    // Scrolling syncs the gate several times: only rebuild it for something new to show.
    const { def, level, variant, score } = this;
    const { fixed } = this.opts;
    // On a fixed level, the score that matters is the one on that very level.
    const best = fixed ? seedHistory(def.id, level, this.seed).best : stats(def.id).best[level];
    const showing = !show ? '' : this.phase === 'ready' ? `${this.gen} ready ${best}` : `${this.gen} paused ${score}`;
    if (show && showing !== this.showing) {
      this.gate.replaceChildren(this.phase === 'ready' ? readyGate({ def, level, variant, best, fixed }) : pauseGate(score));
      fitGate(this.gate);
    }
    this.showing = showing;
    if (!live) this.opts.onQuiet?.();
  }

  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    if (on) {
      this.wake();
      this.shown.start();
      // Another window can take the keyboard while this one stays visible: the keyup would be lost.
      window.addEventListener('blur', this.onAway);
      sideways.addEventListener('change', this.onAway);
      this.fit();
    } else {
      this.shown.stop();
      this.stopWatching();
      // Someone who left the result on their own isn't waiting to be moved on.
      clearTimeout(this.advanceTimer);
      // Scrolling away (or hiding the tab) mid-run pauses: coming back shows the Resume gate.
      this.pause();
    }
    this.syncGate();
    if (!on) {
      const f = document.activeElement as HTMLElement | null;
      if (f && this.el.contains(f)) f.blur();
    }
  }

  onKey(e: KeyboardEvent): boolean {
    const down = e.type === 'keydown';
    if (this.phase === 'ready' || this.phase === 'paused') {
      if (down && (e.key === ' ' || e.key === 'Enter')) {
        this.go();
        return true;
      }
      return false;
    }
    // Between the end of a run and its result panel, keep the feed (and the finale) in place.
    if (this.phase === 'over') return !!this.resultTimer && SCROLL_KEYS.has(e.key);
    if (this.phase !== 'playing') return false;
    if (down && (e.key === 'Escape' || e.key.toLowerCase() === 'p')) {
      this.pause();
      return true;
    }
    if (this.send(e)) return true;
    // A live run owns the scroll keys: a stray arrow or Space must not scroll the feed away mid-run.
    return SCROLL_KEYS.has(e.key);
  }

  /** A key from the on-screen pad. Before the run (or while paused) a press starts it, like Space. */
  private padKey(e: KeyboardEvent) {
    if (e.type === 'keydown' && (this.phase === 'ready' || this.phase === 'paused')) {
      if (!e.repeat) this.go();
    } else if (this.phase === 'playing') this.send(e);
  }

  /** Hand a key to the game, noting what's down. A keyup it never saw the press of stops here. */
  private send(e: KeyboardEvent): boolean {
    const id = e.code || e.key.toLowerCase();
    this.noteInput();
    if (e.type === 'keydown') this.held.set(id, e);
    else if (!this.held.delete(id)) return false;
    return !!this.inst.onKey?.(e);
  }

  /** The run stopped: let go of every held key, so nothing keeps moving by itself after a resume. */
  private releaseKeys() {
    const down = [...this.held.values()];
    this.held.clear();
    this.pad?.releaseAll();
    for (const e of down) this.inst.onKey?.(new KeyboardEvent('keyup', { key: e.key, code: e.code }));
  }

  private trackAttrs() {
    return {
      'game.id': this.def.id,
      'game.difficulty': this.level,
      'game.difficulty_name': LEVEL_IDS[this.level],
      'game.mode': this.opts.fixed?.kind ?? (this.opts.lab ? 'lab' : 'feed'),
      'game.seed': this.seed,
      'game.attempt': this.attempt,
      'game.variant': this.variant?.id ?? '',
    };
  }

  private noteInput() {
    if (this.phase === 'playing') this.firstInput ??= Math.round(this.clock.time());
  }

  /** Report how long the card was on screen, since the last report. */
  reportShown() {
    const ms = this.shown.time();
    const on = this.shown.running;
    this.shown.reset();
    if (on) this.shown.start();
    if (ms >= 1) telemetry.track('card.shown', { ...this.trackAttrs(), 'card.shown_ms': Math.round(ms), 'card.phase': this.phase });
  }

  /** The feed scrolled away. A started run that isn't over counts as given up, once (see core/levelling.ts). */
  left() {
    this.reportShown();
    openRuns.delete(this);
    if (!this.mounted || this.phase === 'ready' || this.done || this.leftGen === this.gen) return;
    this.leftGen = this.gen;
    const ms = Math.round(this.clock.time());
    telemetry.track('game.leave', { ...this.trackAttrs(), 'game.duration_ms': ms, 'game.score': this.score });
    record(this.def.id, { d: this.level, o: 'left', score: this.score, stars: 0, ms, seed: this.seed });
  }

  /** Where the run was played, for the profile: only feed and Games-tab runs move a level. */
  private origin() {
    const kind = this.opts.fixed?.kind;
    return {
      ...(this.opts.lab && { lb: true as const }),
      ...(kind === 'daily' && { dy: true as const }),
      ...(kind === 'challenge' && { ch: true as const }),
    };
  }

  private finish(o: Outcome) {
    if (this.done) return;
    const prev = this.phase;
    openRuns.delete(this);
    this.phase = 'over';
    this.releaseKeys();
    this.syncGate();
    this.gate.hidden = true;
    const ms = Math.round(this.clock.time());
    const cleared = o === 'cleared';
    const stars = starsFor(this.def, this.level, cleared, this.score);
    // A level skipped before it started isn't a result: just move on.
    const res =
      prev === 'ready' && o === 'skipped'
        ? null
        : record(this.def.id, { d: this.level, o, score: this.score, stars, ms, seed: this.seed, ...this.origin() });
    if (res)
      telemetry.track('game.result', {
        ...this.trackAttrs(),
        'game.outcome': o,
        'game.score': this.score,
        'game.stars': stars,
        'game.duration_ms': ms,
        'game.first_input_ms': this.firstInput,
        'game.par_ms': this.def.par(this.level) * 1000,
        'game.personal_best': !!res.best,
        'game.level_change': res.levelChange ? res.levelChange.to - res.levelChange.from : 0,
      });
    if (o !== 'skipped') this.opts.fixed?.onResult?.({ score: this.score, stars });
    this.el.classList.add(`is-${o}`);
    if (cleared) sfx('win');
    else if (o === 'lost') {
      sfx('lose');
      haptic([50, 60, 90]);
    }
    this.syncLevelLabel();
    if (o === 'skipped') {
      this.foot.replaceChildren(h('span', { class: 'status result' }, h('strong', null, L('Skipped', 'Passé'))));
      if (!this.opts.lab) this.onNext(this);
      else this.mount({ level: this.level });
      return;
    }

    // Let the game's last effects (fx.linger) play on the open field before the panel covers it.
    const gen = this.gen;
    this.resultTimer = window.setTimeout(() => {
      this.resultTimer = 0;
      if (gen === this.gen) this.showResult(o, res, stars, ms);
    }, RESULT_DELAY);
  }

  private showResult(o: Outcome, res: ReturnType<typeof record> | null, stars: Stars, ms: number) {
    const cleared = o === 'cleared';
    const st = stats(this.def.id);
    const { fixed, lab } = this.opts;
    const goals = this.def.stars(this.level);
    const here = seedHistory(this.def.id, this.level, this.seed);
    const retry = likelyRetry({ stars, score: this.score, goals, tries: this.attempt });
    const advance = this.active && !lab && cleared && getProfile().autoAdvance && !retry;
    const advanceMs = res?.best || res?.firstClear || res?.levelChange ? 3600 : 2800;
    const levelUp = res?.levelChange && { up: res.levelChange.to > res.levelChange.from, to: LEVEL_NAMES[res.levelChange.to] };
    const panel = resultCard({
      cleared,
      name: this.def.name,
      level: LEVEL_NAMES[this.level],
      score: this.score,
      stars,
      ms,
      best: st.best[this.level],
      newBest: !!res?.best,
      firstClear: cleared && !!res?.firstClear,
      goals,
      clears: st.cleared,
      here: here.tries > 1 ? here.best : undefined,
      verdict: fixed?.target == null ? undefined : verdict(this.score, fixed.target),
      extra:
        fixed?.kind === 'daily' || !this.score
          ? undefined
          : challengeButton(this.def, this.level, this.seed, Math.max(this.score, here.best ?? 0), () => this.stay()),
      levelUp,
      advanceMs: advance ? advanceMs : undefined,
    });
    // Tap the panel to peek at the finished board (and stop auto-advance). Only taps that start on the
    // panel count: the tap that ended the run may fire its click after the panel appears.
    let pressed = false;
    panel.addEventListener('pointerdown', () => (pressed = true));
    panel.addEventListener('click', () => {
      if (!pressed) return;
      pressed = false;
      panel.classList.toggle('peek');
      this.stay();
    });
    this.stage.append(panel);
    if (cleared && (stars === 3 || res?.best || res?.firstClear)) {
      const r = this.stage.getBoundingClientRect();
      if (r.height) confetti(r.left + r.width / 2, r.top + r.height / 2, res?.best ? 90 : 50);
    }

    this.foot.replaceChildren(
      h(
        'span',
        { class: 'status result' },
        cleared ? h('strong', { class: 'good' }, L('Cleared', 'Réussi')) : h('strong', { class: 'bad' }, L('Game over', 'Partie terminée')),
        h('span', { class: 'status-pts' }, `${this.score} ${L('points', 'points')}`),
      ),
      h(
        'div',
        { class: 'actions' },
        h(
          'button',
          { type: 'button', class: 'btn again', onclick: () => this.mount({ level: this.level, seed: this.seed }) },
          glyph('M4 12a8 8 0 1 0 2.4-5.7', 'M4 4v4.5h4.5'),
          L('Again', 'Rejouer'),
        ),
        h(
          'button',
          { type: 'button', class: 'btn primary next', onclick: () => (fixed ? fixed.next.go() : this.onNext(this)) },
          fixed ? fixed.next.label() : lab ? L('New level', 'Nouveau niveau') : L('Next', 'Suivant'),
          lab ? glyph('M5 12h14', 'M13 6l6 6-6 6') : glyph('M12 5v14', 'M6 13l6 6 6-6'),
        ),
      ),
    );
    if (advance) {
      const gen = this.gen;
      this.advanceTimer = window.setTimeout(() => gen === this.gen && this.onNext(this), advanceMs);
    }
  }

  /** Don't move on by itself. The panel's draining bar goes with it. */
  private stay() {
    clearTimeout(this.advanceTimer);
    this.stage.querySelector('.win-advance')?.remove();
  }

  private stopWatching() {
    window.removeEventListener('blur', this.onAway);
    sideways.removeEventListener('change', this.onAway);
  }

  destroy() {
    openRuns.delete(this);
    this.stopWatching();
    clearTimeout(this.advanceTimer);
    clearTimeout(this.resultTimer);
    this.loop.stop();
    this.resize.disconnect();
    this.inst.destroy?.();
    this.gen++;
  }
}

/** Replay the little "bump" animation on a counter that just changed. */
function bump(el: HTMLElement) {
  el.classList.remove('bump');
  void el.offsetWidth; // restart the CSS animation
  el.classList.add('bump');
}

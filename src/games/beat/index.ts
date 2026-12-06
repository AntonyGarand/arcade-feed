import './style.css';
import { L } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { outBack } from '../../kits/arena/ease';
import { comboTier } from '../../kits/combo/combo';
import { sfx } from '../../kits/sound/sound';
import { drawHead, drawHold, drawKey, laneColour } from './draw';
import {
  accuracy,
  COMBO_TIERS,
  createLevel,
  FEVER_S,
  GOOD_POINTS,
  HEAL,
  MAX_LIFE,
  multAt,
  nextIn,
  passFor,
  PERFECT_POINTS,
  posOf,
  press,
  release,
  scaleFor,
  scoreOf,
  songSeconds,
  speedAt,
  step,
  travel,
  type Hit,
  type KindId,
  type Power,
} from './rules';
import { bass, drum, lead, sour } from './synth';

const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  groove: () => [L('Groove', 'Groove'), L('Tap the notes on the line, in time.', 'Touchez les notes sur la ligne, en mesure.')],
  holds: () => [L('Long notes', 'Notes longues'), L('Hold the long notes to their end.', 'Tenez les notes longues jusqu’au bout.')],
  swing: () => [L('Swing', 'Swing'), L('Off-beats lean late: feel the shuffle.', 'Les contretemps traînent : sentez le balancement.')],
  chords: () => [L('Chords', 'Accords'), L('Two notes at once: tap both together.', 'Deux notes à la fois : touchez-les ensemble.')],
  tempo: () => [
    L('Tempo shifts', 'Tempo changeant'),
    L('The notes speed up and slow down mid-song.', 'Les notes accélèrent et ralentissent en cours de route.'),
  ],
  swap: () => [
    L('Lane swap', 'Voies mêlées'),
    L('Lanes trade places: follow the colours.', 'Les voies changent de place : suivez les couleurs.'),
  ],
  hidden: () => [L('Vanishing', 'Disparition'), L('Some notes fade out before the line.', 'Certaines notes s’effacent avant la ligne.')],
};

const POWER_NAMES: Record<Power, () => string> = {
  double: () => L('Points ×2!', 'Points ×2!'),
  shield: () => L('Shield: one miss forgiven', 'Bouclier : un raté pardonné'),
  fever: () => L(`Fever: every hit perfect for ${FEVER_S} s`, `Fièvre : tout est parfait pendant ${FEVER_S} s`),
  heal: () => L(`+${HEAL} life!`, `+${HEAL} de vie!`),
};

const W = 300;
const H = 424;
const LX = 12;
const LW = W - LX * 2;
const TOP = 36;
const HIT = 336;
const KEY_Y = 350;
const KEY_H = 62;
/** Keys by lane position (D F J K L), and the arrows for three, four and five lanes. */
const LETTERS = ['d', 'f', 'j', 'k', 'l'];
const ARROWS: Record<number, string[]> = {
  3: ['ArrowLeft', 'ArrowDown', 'ArrowRight'],
  4: ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'],
  5: ['ArrowLeft', 'ArrowDown', ' ', 'ArrowUp', 'ArrowRight'],
};
/** Share of a perfect run's score for two and three stars. */
const TWO = [0.45, 0.5, 0.55, 0.6, 0.65] as const;
const THREE = [0.7, 0.75, 0.8, 0.85, 0.9] as const;

export const beat: GameDef = {
  id: 'beat',
  get name() {
    return L('Beat', 'Rythme');
  },
  get rules() {
    return L('Tap the lanes as the notes cross the line.', 'Touchez les voies quand les notes passent la ligne.');
  },
  category: 'reflex',
  help: () => ({
    goal: L(
      'Play the song to the end with enough accuracy and some life left.',
      'Jouez la chanson jusqu’au bout avec assez de précision et un peu de vie.',
    ),
    steps: [
      L(
        'Notes scroll down the lanes. Tap a lane as its note crosses the line: right on it is Perfect, close is Good.',
        'Les notes descendent dans les voies. Touchez une voie quand sa note passe la ligne : pile dessus, c’est Parfait, tout près, c’est Bien.',
      ),
      L(
        'A note that goes by is a miss and costs life. From Hard up, tapping an empty lane breaks your combo too.',
        'Une note qui passe est ratée et coûte de la vie. À partir de Difficile, toucher une voie vide brise aussi le combo.',
      ),
      L(
        'Hold long notes down until their end. Chords are notes side by side: tap them together.',
        'Tenez les notes longues jusqu’au bout. Les accords sont des notes côte à côte : touchez-les ensemble.',
      ),
      L(
        'Levels vary: swing rhythm, tempo shifts, lanes that trade places, notes that vanish before the line.',
        'Les niveaux varient : rythme swing, changements de vitesse, voies qui changent de place, notes qui disparaissent avant la ligne.',
      ),
      L(
        'Tap the lanes (several fingers for chords). Keyboard: D F J K L, the number keys or the arrows (Space for the middle).',
        'Touchez les voies (plusieurs doigts pour les accords). Clavier : D F J K L, les chiffres ou les flèches (Espace pour le milieu).',
      ),
    ],
    tips: [
      L(
        `A perfect is worth ${PERFECT_POINTS}, a good ${GOOD_POINTS}, times your combo multiplier.`,
        `Un parfait vaut ${PERFECT_POINTS}, un bien ${GOOD_POINTS}, fois le multiplicateur de combo.`,
      ),
      L(
        `Hits in a row unlock: ${COMBO_TIERS[0]} points ×2, ${COMBO_TIERS[1]} a shield, ${COMBO_TIERS[2]} a fever, ${COMBO_TIERS[3]} a heal. Each one raises the multiplier.`,
        `Les coups d’affilée débloquent : ${COMBO_TIERS[0]} points ×2, ${COMBO_TIERS[1]} un bouclier, ${COMBO_TIERS[2]} une fièvre, ${COMBO_TIERS[3]} des soins. Chacun hausse le multiplicateur.`,
      ),
      L(
        'On a lane swap, watch the colours and shapes: the lanes move, your keys stay put.',
        'Quand les voies se mêlent, suivez les couleurs et les formes : les voies bougent, vos touches restent.',
      ),
    ],
  }),
  stars: (d) => [Math.round(scaleFor(d) * byLevel(d, TWO)), Math.round(scaleFor(d) * byLevel(d, THREE))],
  par: (d) => Math.round(songSeconds(d)),
  pad: () => ({
    left: [btn('ArrowLeft', 'left', L('Lane 1', 'Voie 1')), btn('ArrowDown', 'down', L('Lane 2', 'Voie 2'))],
    right: [
      btn(' ', 'fire', L('Middle', 'Milieu')),
      btn('ArrowUp', 'up', L('Lane 4', 'Voie 4')),
      btn('ArrowRight', 'right', L('Last lane', 'Dernière')),
    ],
  }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
    ctx.variant({ id: s.kind, name: kindName, blurb: kindBlurb });
    const n = s.lanes;
    const lw = LW / n;
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    /** Each lane's drawn position (glides to its slot on a swap). */
    const lx = [...Array(n).keys()];
    /** Per position: how many fingers or keys hold it down, and its press glow (1 → 0). */
    const holding = new Array<number>(n).fill(0);
    const glow = new Float32Array(n);
    const pointers = new Map<number, number>();
    let shown = '';
    let ended = false;
    let comboAt = -10;
    let lastBar = -1;

    const xOf = (lane: number) => LX + (lx[lane] + 0.5) * lw;
    const yOf = (t: number) => HIT - (travel(s, t) - travel(s, s.t));

    const status = () => {
      const text =
        s.t < 4 * s.beat
          ? L('Get ready…', 'Préparez-vous…')
          : [`${Math.round(accuracy(s) * 100)} %`, s.combo > 1 ? `combo ${s.combo}` : ''].filter(Boolean).join(' · ');
      if (text !== shown) ctx.status((shown = text));
    };

    function report(h: Hit) {
      const c = arena.colors;
      const x = xOf(h.note.lane);
      if (h.judge === 'miss') {
        sour(h.note.pitch);
        sfx('error', { vol: 0.35 });
        fx.text(x, HIT - 26, L('Miss', 'Raté'), c.bad, 12, 0.6);
        fx.shake(2, 0.15);
        if (!s.shield) fx.flash(c.bad, 0.08, 0.2);
      } else {
        const perfect = h.judge === 'perfect';
        if (h.tail) lead(h.note.pitch + 12, 0.18, 0.6);
        else lead(h.note.pitch, h.note.end ? Math.min(1.2, h.note.end - h.note.t) : 0.22);
        fx.burst(x, HIT, laneColour(arena, h.note.lane), perfect ? 10 : 5, perfect ? 150 : 100, 3, 0.45, perfect ? 'spark' : 'dot', 0);
        fx.ring(x, HIT, perfect ? c.accent : c.fg, 6, lw * 0.6, 0.3, arena.lw);
        if (!h.tail)
          fx.text(x, HIT - 26, perfect ? L('Perfect', 'Parfait') : L('Good', 'Bien'), perfect ? c.accent : c.fg, perfect ? 13 : 11, 0.55);
        if (s.combo > 1 && s.combo % 10 === 0) comboAt = arena.time;
      }
      if (s.unlocked) {
        comboTier(fx, s.fired, c.accent, POWER_NAMES[s.unlocked]());
        s.unlocked = '';
      }
    }

    function finish() {
      if (ended) return;
      ended = true;
      const c = arena.colors;
      if (s.over === 'win') {
        for (let k = 0; k < n; k++) fx.burst(xOf(k), HIT, laneColour(arena, k), 12, 200, 4, 0.9, 'square', 200);
        fx.flash(c.good, 0.2, 0.5);
      } else {
        fx.shake(4, 0.4);
        fx.flash(c.bad, 0.2, 0.4);
      }
      arena.linger(1.4);
      ctx.score(scoreOf(s));
      draw();
      if (s.over === 'win') ctx.win();
      else ctx.lose();
    }

    function down(pos: number) {
      if (ended || pos < 0 || pos >= n) return;
      holding[pos]++;
      glow[pos] = 1;
      const h = press(s, pos);
      if (h) report(h);
      else sfx('tick', { vol: 0.35, pitch: -4 });
      ctx.score(scoreOf(s));
      status();
      if (s.over) finish();
    }

    function up(pos: number) {
      if (pos < 0 || pos >= n) return;
      holding[pos] = Math.max(0, holding[pos] - 1);
      if (ended || holding[pos] > 0) return;
      const h = release(s, pos);
      if (h) report(h);
      ctx.score(scoreOf(s));
      if (s.over) finish();
    }

    /** Lane position for a key, or -1. Space on four lanes plays whichever middle lane has a note due. */
    function posForKey(key: string): number {
      const k = key.toLowerCase();
      const letter = LETTERS.indexOf(k);
      if (letter >= 0) return letter < n ? letter : -2;
      if (/^[1-5]$/.test(k)) return Number(k) - 1 < n ? Number(k) - 1 : -2;
      if (n === 3 && (key === ' ' || key === 'ArrowUp')) return 1;
      if (n === 4 && key === ' ') {
        const due = [1, 2].map((p) => nextIn(s, s.order[p])?.t ?? Infinity);
        return due[1] < due[0] ? 2 : 1;
      }
      return ARROWS[n].indexOf(key);
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      arena.field(g, LX, TOP, LW, KEY_Y - TOP - 6, 0, 4);
      // Lanes: a faint stripe each, brighter while pressed; fever warms them all.
      for (let lane = 0; lane < n; lane++) {
        const x = LX + lx[lane] * lw;
        const pos = posOf(s, lane);
        g.fillStyle = alpha(laneColour(arena, lane), 0.06 + 0.22 * glow[pos] + (s.fever > 0 ? 0.08 : 0));
        g.fillRect(x + 1, TOP, lw - 2, KEY_Y - TOP - 6);
      }
      g.strokeStyle = alpha(c.ink, 0.15);
      g.lineWidth = arena.lw * 0.4;
      g.beginPath();
      for (let p = 1; p < n; p++) {
        g.moveTo(LX + p * lw, TOP);
        g.lineTo(LX + p * lw, KEY_Y - 6);
      }
      g.stroke();
      // Bar lines scrolling down, faint, so the pulse is visible.
      g.strokeStyle = alpha(c.ink, 0.12);
      for (let bar = 1; bar <= s.bars + 1; bar++) {
        const y = yOf(bar * 4 * s.beat);
        if (y < TOP || y > HIT) continue;
        g.beginPath();
        g.moveTo(LX, y);
        g.lineTo(LX + LW, y);
        g.stroke();
      }
      // Big faint combo number behind the notes.
      if (s.combo >= 5) {
        const pop = 1 + 0.25 * (1 - outBack(Math.min(1, (arena.time - comboAt) * 3)));
        g.save();
        g.translate(W / 2, TOP + 110);
        g.scale(pop, pop);
        g.fillStyle = alpha(c.fg, 0.12);
        g.font = `900 56px ${arena.family}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(s.combo), 0, 0);
        g.font = `800 12px ${arena.family}`;
        g.fillText(`×${multAt(s.combo)}`, 0, 38);
        g.restore();
      }
      // Notes, clipped to the lanes.
      g.save();
      g.beginPath();
      g.rect(LX, TOP, LW, KEY_Y - TOP - 6);
      g.clip();
      for (const note of s.notes) {
        if (note.st === 2 && !note.end) continue;
        if (note.st === 3 && s.t > note.t + 0.4) continue;
        const y = yOf(note.t);
        if (y < TOP - 400) break;
        const y1 = note.end ? yOf(note.end) : y;
        if (y1 > KEY_Y + 10 || (note.end && note.st === 2)) continue;
        const x = xOf(note.lane);
        let a = note.st === 3 ? 0.35 : 1;
        // Vanishing notes fade out on their way down.
        if (note.hidden && note.st === 0) a *= Math.min(1, Math.max(0, (HIT - y - 70) / 60));
        if (a <= 0.01) continue;
        g.globalAlpha = a;
        if (note.end) drawHold(arena, g, note.lane, x, note.st === 1 ? HIT : y, y1, lw, note.st === 1);
        if (note.st !== 1) drawHead(arena, g, note.lane, x, y, lw - 10, s.fever > 0);
        g.globalAlpha = 1;
      }
      g.restore();
      // The hit line.
      g.strokeStyle = s.fever > 0 ? c.accent : c.fg;
      g.lineWidth = arena.lw * 1.2;
      g.beginPath();
      g.moveTo(LX, HIT);
      g.lineTo(LX + LW, HIT);
      g.stroke();
      // Keys under the line, by position (the lanes above glide on a swap; the keys stay).
      for (let p = 0; p < n; p++) {
        const lane = s.order[p];
        const label = (LETTERS[p] ?? '').toUpperCase();
        drawKey(arena, g, lane, LX + (p + 0.5) * lw, KEY_Y, lw - 8, KEY_H, holding[p] > 0 ? 1 : glow[p] * 0.5, label);
      }
      // A swap coming: arrows between the two lanes, a beat or two ahead.
      const sw = s.swaps[s.swapped];
      if (sw && sw.t - s.t < 2 * s.beat && sw.t > s.t) {
        const xa = LX + (sw.a + 0.5) * lw;
        const xb = LX + (sw.b + 0.5) * lw;
        const blink = 0.55 + 0.45 * Math.sin(arena.time * 14);
        g.strokeStyle = alpha(c.accent, blink);
        g.lineWidth = arena.lw * 1.4;
        g.beginPath();
        g.moveTo(xa, HIT - 40);
        g.quadraticCurveTo((xa + xb) / 2, HIT - 80, xb, HIT - 40);
        g.moveTo(xb - 5, HIT - 46);
        g.lineTo(xb, HIT - 40);
        g.lineTo(xb + 5, HIT - 47);
        g.moveTo(xa - 5, HIT - 47);
        g.lineTo(xa, HIT - 40);
        g.lineTo(xa + 5, HIT - 46);
        g.stroke();
      }
      // Top bar: life, accuracy, song progress, shield and fever.
      const life = s.life / MAX_LIFE;
      arena.block(g, LX, 8, 130, 12, c.cellAlt, 5, false, 0);
      if (life > 0) arena.block(g, LX + 2, 10, 126 * life, 8, life < 0.3 ? c.bad : c.good, 4, false, 0);
      if (s.shield) arena.disc(g, LX + 142, 14, 6, c.p[5]);
      g.fillStyle = accuracy(s) < passFor(s.d) ? c.bad : c.fg;
      g.font = `800 12px ${arena.family}`;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(`${Math.round(accuracy(s) * 100)} %`, W - LX, 14);
      const speed = speedAt(s, s.t);
      g.textAlign = 'center';
      if (s.fever > 0) {
        g.fillStyle = c.accent;
        g.fillText(L('FEVER', 'FIÈVRE'), W / 2 + 40, 14);
      } else if (s.kind === 'tempo') {
        g.fillStyle = speed > 1 ? c.bad : c.fg;
        g.fillText(`×${speed.toFixed(2).replace(/0$/, '')}`, W / 2 + 40, 14);
      }
      g.fillStyle = c.cellAlt;
      g.fillRect(LX, 25, LW, 3);
      g.fillStyle = c.accent;
      g.fillRect(LX, 25, LW * Math.min(1, s.t / s.end), 3);
      // Count-in: 4 3 2 1 in the middle.
      if (s.t < 4 * s.beat) {
        const k = Math.floor(s.t / s.beat);
        const f = (s.t / s.beat) % 1;
        g.save();
        g.translate(W / 2, (TOP + HIT) / 2);
        const sc = 1 + 0.4 * (1 - outBack(Math.min(1, f * 3)));
        g.scale(sc, sc);
        g.fillStyle = alpha(c.fg, 0.8);
        g.font = `900 40px ${arena.family}`;
        g.textBaseline = 'middle';
        g.fillText(String(4 - k), 0, 0);
        g.restore();
      }
      arena.overlay(g);
    }

    // Raw pointers rather than the gesture kit: chords need several fingers at once.
    const cv = arena.canvas;
    const posAt = (e: PointerEvent) => Math.floor((arena.toWorld(e).x - LX) / lw);
    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      const p = Math.max(0, Math.min(n - 1, posAt(e)));
      pointers.set(e.pointerId, p);
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {
        /* not capturable (synthetic event) */
      }
      down(p);
    };
    const onUp = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (p == null) return;
      pointers.delete(e.pointerId);
      up(p);
    };
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);

    /** Music time: a half-beat (or a swung off-beat) already played. */
    let lastBeat = -1;
    let lastOff = -1;
    function music() {
      const b = Math.floor(s.t / s.beat);
      if (b !== lastBeat && s.t >= 0) {
        lastBeat = b;
        const bar = Math.floor(b / 4);
        if (bar === 0) sfx('tick', { pitch: b % 4 === 0 ? 7 : 0, vol: 0.6 });
        else if (bar <= s.bars) {
          drum(false, b % 4 === 0);
          if (bar !== lastBar) {
            lastBar = bar;
            bass(s.key + s.roots[bar], 4 * s.beat * 0.9);
          }
        }
      }
      const off = s.kind === 'swing' ? 2 / 3 : 0.5;
      const ob = Math.floor(s.t / s.beat - off);
      if (ob !== lastOff && s.t >= 4 * s.beat && s.t < (s.bars + 1) * 4 * s.beat) {
        lastOff = ob;
        drum(true);
      }
    }

    ctx.score(0);
    status();
    return {
      draw,
      frame(dt) {
        arena.update(dt);
        if (!ended) {
          const speed = speedAt(s, s.t);
          const ev = step(s, dt);
          for (const h of ev.hits) report(h);
          if (ev.hits.length) ctx.score(scoreOf(s));
          if (ev.swap) {
            sfx('flip');
            fx.text(W / 2, HIT - 60, L('Swap!', 'Échange!'), arena.colors.accent, 16, 0.8);
          }
          const now = speedAt(s, s.t);
          if (now !== speed) {
            fx.banner(
              now > speed ? L('Faster!', 'Plus vite!') : L('Slower…', 'Plus lent…'),
              now > speed ? arena.colors.bad : arena.colors.p[1],
              '',
              0.9,
            );
            sfx(now > speed ? 'jump' : 'splash', { vol: 0.6 });
          }
          music();
          status();
          if (s.over) finish();
        }
        for (let lane = 0; lane < n; lane++) lx[lane] += (posOf(s, lane) - lx[lane]) * Math.min(1, dt * 12);
        for (let p = 0; p < n; p++) glow[p] = Math.max(0, glow[p] - dt * 5);
        draw();
      },
      onKey(e) {
        const p = posForKey(e.key);
        if (p === -1) return false;
        if (p < 0 || e.repeat) return true;
        if (e.type === 'keydown') down(p);
        else up(p);
        return true;
      },
      destroy() {
        cv.removeEventListener('pointerdown', onDown);
        cv.removeEventListener('pointerup', onUp);
        cv.removeEventListener('pointercancel', onUp);
        arena.destroy();
      },
    };
  },
};

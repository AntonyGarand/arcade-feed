import './style.css';
import { L, P } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { outBack, outCubic } from '../../kits/arena/ease';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { gestures, keyDir } from '../../kits/gesture/gesture';
import { haptic, sfx } from '../../kits/sound/sound';
import { drawGem, gemColour } from './draw';
import {
  BLAST_POINTS,
  CASCADE_WILD,
  COMBO_TIERS,
  createLevel,
  CRACK_POINTS,
  cycle,
  dropDistance,
  fallRate,
  GEM_POINTS,
  goalFor,
  gravityFor,
  hardDrop,
  move,
  ROWS,
  softDrop,
  step,
  STICK,
  WIDE,
  type KindId,
  type Reward,
  type StepEvents,
} from './rules';

/** What each kind of level is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  rubble: () => [L('Rubble', 'Décombres'), L('A hand-made pile of gems to dig through.', 'Un tas de gemmes fait à la main à déblayer.')],
  scatter: () => [L('Scatter', 'Éparpillé'), L('Loose gems piled at random.', 'Des gemmes empilées au hasard.')],
  wild: () => [L('Wild gems', 'Gemmes jokers'), L('Sticks bring wild gems and bombs.', 'Les bâtons apportent des jokers et des bombes.')],
  rising: () => [
    L('Rising floor', 'Fond montant'),
    L('A row of gems pushes up every few sticks.', 'Une rangée de gemmes monte tous les quelques bâtons.'),
  ],
  locked: () => [L('Caged', 'En cage'), L('Caged gems need two clears.', 'Les gemmes en cage partent en deux fois.')],
  narrow: () => [L('Narrow well', 'Puits étroit'), L('One column less to work with.', 'Une colonne de moins pour manœuvrer.')],
  colours: () => [
    L('Extra colour', 'Couleur de plus'),
    L('One more colour, falling a bit slower.', 'Une couleur de plus, qui tombe un peu moins vite.'),
  ],
};

const REWARD_NAMES: Record<Reward, () => string> = {
  slow: () => L('Slow time!', 'Temps ralenti!'),
  bomb: () => L('Bomb gem!', 'Gemme bombe!'),
  rainbow: () => L('Rainbow stick!', 'Bâton arc-en-ciel!'),
  wild: () => L('Wild gem!', 'Gemme joker!'),
};

const CELL = 20;
const R = CELL * 0.42;
const FY = 8 + CELL * 2;
const WX = 8;
const PANEL = WX + WIDE * CELL + 10;
const W = PANEL + 62;
const H = FY + ROWS * CELL + 8;
const POP_S = 0.28;
/** Delay between the pops of two cascade steps. */
const WAVE_S = 0.14;

export const gemfall: GameDef = {
  id: 'gemfall',
  get name() {
    return L('Gem Fall', 'Pluie de gemmes');
  },
  get rules() {
    return L('Line up 3 gems of a colour before the well fills.', 'Alignez 3 gemmes d’une couleur avant que le puits déborde.');
  },
  category: 'stack',
  help: () => ({
    goal: L('Clear the number of gems shown before the well overflows.', 'Effacez le nombre de gemmes demandé avant que le puits déborde.'),
    steps: [
      L(
        'A stick of three gems falls into the well. Move it, cycle the order of its gems, and drop it.',
        'Un bâton de trois gemmes tombe dans le puits. Déplacez-le, changez l’ordre de ses gemmes et lâchez-le.',
      ),
      L(
        'Three or more of a colour in a row, a column or a diagonal clear. Gems above fall and can clear again: a cascade.',
        'Trois gemmes ou plus d’une couleur en rangée, en colonne ou en diagonale s’effacent. Celles du dessus tombent et peuvent s’effacer à leur tour : une cascade.',
      ),
      L(
        'If a stick can’t fit in the well, the run is over. The fall speeds up as you clear.',
        'Si un bâton ne trouve plus de place, la partie est finie. La chute accélère à mesure que vous effacez.',
      ),
      L(
        'Levels vary: wild gems that match any colour, bombs that blast around them, caged gems that need two clears, a rising floor, a narrow well, an extra colour.',
        'Les niveaux varient : jokers qui vont avec toutes les couleurs, bombes qui soufflent autour d’elles, gemmes en cage à effacer deux fois, fond qui monte, puits étroit, couleur de plus.',
      ),
      L(
        'Drag left or right to move, tap to cycle the gems, swipe down to drop.',
        'Glissez à gauche ou à droite pour déplacer, touchez pour faire tourner les gemmes, balayez vers le bas pour lâcher.',
      ),
      L(
        'Keyboard: ← → or A D move, ↑ W or X cycle (Z the other way), ↓ S soft drop, Space drop.',
        'Clavier : ← → ou A D déplacent, ↑ W ou X font tourner (Z dans l’autre sens), ↓ S descend, Espace lâche.',
      ),
    ],
    tips: [
      L(
        `Each gem is worth ${GEM_POINTS} times the cascade step, a cracked cage ${CRACK_POINTS}, a blasted gem ${BLAST_POINTS}.`,
        `Chaque gemme vaut ${GEM_POINTS} fois l’étape de la cascade, une cage brisée ${CRACK_POINTS}, une gemme soufflée ${BLAST_POINTS}.`,
      ),
      L(
        `Clear with stick after stick for a combo: ${COMBO_TIERS[0]} gems slow time, ${COMBO_TIERS[1]} bring a bomb gem, ${COMBO_TIERS[2]} a rainbow stick. A ${CASCADE_WILD}-step cascade brings a wild gem.`,
        `Effacez bâton après bâton pour un combo : ${COMBO_TIERS[0]} gemmes ralentissent le temps, ${COMBO_TIERS[1]} donnent une gemme bombe, ${COMBO_TIERS[2]} un bâton arc-en-ciel. Une cascade de ${CASCADE_WILD} étapes donne un joker.`,
      ),
      L('Diagonals are easy to miss: look for them.', 'Les diagonales passent facilement inaperçues : cherchez-les.'),
    ],
  }),
  // Points per gem climb with the level (deeper cascades, more rubble): three stars takes chained clears all the way.
  stars: (d) => [goalFor(d) * byLevel(d, [17, 19, 21, 22, 24]), goalFor(d) * byLevel(d, [26, 29, 33, 37, 44])],
  par: (d) => Math.round(goalFor(d) * 1.5 + 20),
  pad: () => ({
    left: [
      btn('ArrowLeft', 'left', L('Left', 'Gauche'), true),
      btn('ArrowDown', 'down', L('Soft drop', 'Descendre'), true),
      btn('ArrowRight', 'right', L('Right', 'Droite'), true),
    ],
    right: [btn('x', 'swap', L('Cycle', 'Tourner')), btn(' ', 'drop', L('Drop', 'Lâcher'))],
  }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
    ctx.variant({ id: s.kind, name: kindName, blurb: kindBlurb });
    const cols = s.b.cols;
    // A narrow well sits in the middle of the wide one's space.
    const FX = WX + ((WIDE - cols) * CELL) / 2;
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    let done = false;
    let won = false;
    let endAt = 0;
    let anchor: { x: number; col: number } | null = null;
    /** Gems popping after a lock: where, what, and when each one starts. */
    let pops: { x: number; y: number; v: number; at: number }[] = [];
    /** Cells of the stick that just landed, flashing. */
    let landed: number[] = [];
    let landAt = -1;
    /** Cycle wobble: when the gems last turned. */
    let turnAt = -10;
    let barGems = 0;
    let gemsAt = -10;

    const cx = (i: number) => FX + ((i % cols) + 0.5) * CELL;
    const cy = (i: number) => FY + (Math.floor(i / cols) + 0.5) * CELL;

    const status = () =>
      ctx.status(
        [
          P(Math.max(0, s.goal - s.cleared), ['gem to go', 'gems to go'], ['gemme à faire', 'gemmes à faire']),
          s.clears > 1 ? `combo ${s.combo}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );

    function apply(ev: StepEvents) {
      if (done || !ev.locked) return;
      const c = arena.colors;
      const res = ev.res!;
      landed = ev.landed.filter((i) => i >= 0);
      landAt = arena.time;
      anchor = null;
      const t0 = arena.time;
      for (const b of res.booms) {
        fx.burst(cx(b), cy(b), c.bad, 22, 200, 4, 0.7, 'spark', 0);
        fx.burst(cx(b), cy(b), c.accent, 12, 140, 3.5, 0.6, 'square', 200);
        fx.ring(cx(b), cy(b), c.bad, 6, CELL * 3, 0.45, arena.lw * 1.6);
        fx.shake(5, 0.35);
      }
      if (res.booms.length) {
        sfx('boom');
        haptic(40);
      }
      for (const g of res.blasted) pops.push({ x: cx(g.i), y: cy(g.i), v: g.v, at: t0 });
      res.waves.forEach((w, k) => {
        const at = t0 + (k + (res.booms.length ? 1 : 0)) * WAVE_S;
        for (const g of w.gone) {
          pops.push({ x: cx(g.i), y: cy(g.i), v: g.v, at });
          fx.burst(cx(g.i), cy(g.i), gemColour(arena, g.v), 4, 120, 3, 0.55, 'square', 200);
        }
        for (const i of w.cracked) {
          fx.burst(cx(i), cy(i), c.ink, 6, 90, 2, 0.4, 'spark', 220);
          fx.ring(cx(i), cy(i), c.fg, R, R * 2, 0.3, arena.lw);
        }
      });
      if (res.waves.length) {
        sfx('pop', { vol: 0.7 });
        res.waves.forEach((_, k) => sfx('combo', { step: k + 2 + Math.min(4, s.clears) }));
        if (res.waves.some((w) => w.cracked.length)) sfx('hit', { pitch: 7, vol: 0.6 });
        const all = res.waves.flatMap((w) => w.gone.map((g) => g.i));
        const mx = all.length ? all.reduce((a, i) => a + cx(i), 0) / all.length : FX + (cols * CELL) / 2;
        const my = all.length ? all.reduce((a, i) => a + cy(i), 0) / all.length : FY + ROWS * CELL * 0.6;
        fx.text(mx, my, `+${res.points}`, res.waves.length > 1 ? c.accent : c.fg, 13 + Math.min(5, res.waves.length) * 2);
        if (res.waves.length > 1) {
          fx.text(
            FX + (cols * CELL) / 2,
            my - 22,
            L(`Cascade ×${res.waves.length}!`, `Cascade ×${res.waves.length}!`),
            c.accent,
            14 + res.waves.length * 2,
            1.1,
          );
          fx.ring(mx, my, c.accent, 8, CELL * 4, 0.45, arena.lw * 1.4);
          fx.flash(c.paper, 0.14, 0.3);
          if (res.waves.length >= 3) haptic(30);
        }
        if (s.clears >= 2) comboPop(fx, FX + cols * CELL - 14, my - 4, s.clears, c.accent);
        fx.shake(1 + Math.min(4, res.waves.length), 0.25);
        gemsAt = arena.time;
      } else if (!res.booms.length) sfx('hit', { vol: 0.6 });
      if (ev.tier) comboTier(fx, ev.tier, c.accent, REWARD_NAMES[ev.rewards[0]]());
      else if (ev.rewards.includes('wild')) {
        fx.banner(L('Cascade!', 'Cascade!'), c.accent, REWARD_NAMES.wild(), 1.2);
        sfx('power', { pitch: 2 });
      }
      if (ev.rose) {
        sfx('hit', { pitch: -6 });
        fx.shake(2, 0.2);
        fx.burst(FX + (cols * CELL) / 2, FY + ROWS * CELL, c.muted, 12, 110, 3, 0.5, 'square', 200, -Math.PI / 2, Math.PI * 0.8);
      }
      status();
      ctx.score(s.score);
      if (ev.won || ev.over) finish(ev.won);
    }

    function finish(w: boolean) {
      const c = arena.colors;
      done = true;
      won = w;
      barGems = s.cleared;
      endAt = arena.time;
      if (won) {
        for (let k = 0; k < 4; k++) fx.burst(FX + (cols * CELL) / 2, FY + ROWS * CELL * 0.5, c.p[k], 10, 200, 4, 0.9, 'square', 200);
        fx.flash(c.good, 0.22, 0.5);
      } else {
        fx.shake(4, 0.4);
        fx.flash(c.bad, 0.2, 0.4);
      }
      arena.linger(1.4);
      draw();
      if (won) ctx.win();
      else ctx.lose();
    }

    function hard() {
      const n = dropDistance(s);
      const x = s.stick.x;
      const ev = hardDrop(s);
      if (n > 0) {
        fx.shake(1.5, 0.15);
        haptic(15);
        fx.burst(FX + (x + 0.5) * CELL, FY + (s.stick.y + 1) * CELL, arena.colors.muted, 3, 60, 2.5, 0.35, 'dot', 120, -Math.PI / 2, 2.4);
      }
      apply(ev);
    }

    function nudge(dx: number) {
      const ok = move(s, dx);
      if (ok) sfx('tick', { vol: 0.3 });
      return ok;
    }

    function turn(dir: 1 | -1) {
      cycle(s, dir);
      turnAt = arena.time;
      sfx('tick', { vol: 0.4, pitch: 5 });
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      const { b } = s;
      // The well, with the mouth above it where sticks come in.
      g.fillStyle = alpha(c.muted, 0.12);
      g.fillRect(FX, 4, cols * CELL, FY - 4);
      arena.field(g, FX, FY, cols * CELL, ROWS * CELL, CELL, 3);
      const grey = done && !won ? Math.floor(((arena.time - endAt) / 0.9) * ROWS) : -1;
      // The spawn column's danger glow when the stack nears the top.
      if (!done) {
        let top = ROWS;
        for (let y = 0; y < ROWS; y++)
          if (b.cells[y * cols + (cols >> 1)] >= 0) {
            top = y;
            break;
          }
        const risk = Math.min(1, Math.max(0, (5 - top) / 4));
        if (risk > 0) {
          const beat = 0.65 + 0.35 * Math.sin(arena.time * (5 + risk * 5));
          const band = g.createLinearGradient(0, FY, 0, FY + 5 * CELL);
          band.addColorStop(0, alpha(c.bad, 0.45 * risk * beat));
          band.addColorStop(1, alpha(c.bad, 0));
          g.fillStyle = band;
          g.fillRect(FX, FY, cols * CELL, 5 * CELL);
        }
      }
      for (let i = 0; i < b.cells.length; i++) {
        const v = b.cells[i];
        if (v < 0) continue;
        const row = Math.floor(i / cols);
        if (grey >= 0 && ROWS - row <= grey) {
          arena.gem(g, cx(i), cy(i), R, c.muted, (h, r) => h.arc(0, 0, r * 0.9, 0, Math.PI * 2), false);
          continue;
        }
        drawGem(arena, g, v, cx(i), cy(i), R, b.lock[i] === 1);
      }
      // The stick that just landed flashes.
      const la = arena.time - landAt;
      if (landed.length && la < 0.16) {
        g.globalAlpha = 0.6 * (1 - la / 0.16);
        g.fillStyle = c.paper;
        for (const i of landed) g.fillRect(FX + (i % cols) * CELL, FY + Math.floor(i / cols) * CELL, CELL, CELL);
        g.globalAlpha = 1;
      }
      // Cleared gems swell, then shrink away inside a white flash, a cascade step after the other.
      pops = pops.filter((p) => arena.time - p.at < POP_S);
      for (const p of pops) {
        const t = (arena.time - p.at) / POP_S;
        if (t < 0) {
          drawGem(arena, g, p.v, p.x, p.y, R);
          continue;
        }
        const e = outCubic(t);
        drawGem(arena, g, p.v, p.x, p.y, R, false, (1 + 0.3 * Math.sin(Math.min(1, t * 3) * Math.PI)) * (1 - e));
        g.globalAlpha = 0.7 * (1 - t);
        g.fillStyle = c.paper;
        g.beginPath();
        g.arc(p.x, p.y, R * (0.6 + e), 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
      if (!done) {
        const { x, y, gems } = s.stick;
        const land = y + dropDistance(s);
        // Landing ghost: dashed outlines where the stick would land.
        g.strokeStyle = c.fg;
        g.globalAlpha = 0.45;
        g.lineWidth = arena.lw * 0.5;
        g.setLineDash([3, 2]);
        for (let k = 0; k < STICK; k++) {
          const gy = land - (STICK - 1 - k);
          if (gy < 0 || gy <= y) continue;
          g.beginPath();
          g.roundRect(FX + x * CELL + 2, FY + gy * CELL + 2, CELL - 4, CELL - 4, arena.r(4));
          g.stroke();
        }
        g.setLineDash([]);
        g.globalAlpha = 1;
        const wob = 1 + 0.12 * (1 - outBack(Math.min(1, (arena.time - turnAt) * 5)));
        const slide = s.fall / fallRate(s);
        const sy = dropDistance(s) > 0 ? Math.min(0.6, slide) * CELL * 0.4 : 0;
        gems.forEach((v, k) => {
          const gy = y - (STICK - 1 - k);
          drawGem(arena, g, v, FX + (x + 0.5) * CELL, FY + (gy + 0.5) * CELL + sy, R, false, wob);
        });
      }

      // Side panel: the next stick, the twist chip, then progress towards the goal.
      const px = PANEL;
      const pw = 52;
      g.fillStyle = c.muted;
      g.font = `700 9px ${arena.family}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillText(L('NEXT', 'SUIVANT'), px + pw / 2, 12);
      arena.block(g, px + 8, 16, pw - 16, 64, c.cellAlt, 6, true, 0);
      const bob = Math.sin(arena.time * 3) * 0.8;
      s.queue[0].forEach((v, k) => drawGem(arena, g, v, px + pw / 2, 28 + k * 20 + bob, R * 0.85));
      const chip: [string, string] | null =
        s.slow > 0
          ? [L(`SLOW ${s.slow}`, `LENT ${s.slow}`), c.p[4]]
          : s.rise
            ? [L(`RISE ${s.rise - (s.sticks % s.rise)}`, `MONTÉE ${s.rise - (s.sticks % s.rise)}`), c.bad]
            : [`×${(gravityFor(s.d) / s.gravity).toFixed(1)}`, c.accent];
      g.fillStyle = chip[1];
      g.font = `800 9px ${arena.family}`;
      g.fillText(chip[0], px + pw / 2, 94);
      const barTop = 112;
      const barH = H - barTop - 32;
      const inner = barH - 6;
      const fill = Math.min(1, barGems / s.goal) * inner;
      g.fillStyle = c.muted;
      g.font = `700 9px ${arena.family}`;
      g.fillText(L('GEMS', 'GEMMES'), px + pw / 2, barTop - 6);
      arena.block(g, px + 14, barTop, 24, barH, c.cellAlt, 8, true, 0);
      if (fill > 1) arena.block(g, px + 17, barTop + barH - 3 - fill, 18, fill, c.accent, 6, false);
      const bump = 1 + 0.35 * (1 - outBack(Math.min(1, (arena.time - gemsAt) * 3)));
      g.save();
      g.translate(px + pw / 2, barTop + barH + 14);
      g.scale(bump, bump);
      g.fillStyle = bump > 1.02 ? c.accent : c.fg;
      g.font = `800 13px ${arena.family}`;
      g.textBaseline = 'middle';
      g.fillText(`${Math.min(s.cleared, s.goal)}/${s.goal}`, 0, 0);
      g.restore();
      g.textBaseline = 'alphabetic';
      // Slow time tints the well.
      if (s.slow > 0 && !done) {
        g.fillStyle = alpha(c.p[4], 0.08 + 0.04 * Math.sin(arena.time * 3));
        g.fillRect(FX, FY, cols * CELL, ROWS * CELL);
      }
      arena.overlay(g);
    }

    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: CELL * 0.6,
      onDown(p) {
        anchor = { x: p.x, col: s.stick.x };
      },
      onMove(p, from) {
        if (!from || done) return;
        anchor ??= { x: p.x, col: s.stick.x };
        const want = anchor.col + Math.round((p.x - anchor.x) / CELL);
        while (s.stick.x < want && nudge(1));
        while (s.stick.x > want && nudge(-1));
        draw();
      },
      onTap() {
        if (!done) turn(1);
        draw();
      },
      onRelease(p, from, v) {
        if (done) return;
        const dy = p.y - from.y;
        if (v.y > 450 && dy > CELL * 1.5 && Math.abs(dy) > Math.abs(p.x - from.x)) hard();
        anchor = null;
        draw();
      },
    });

    ctx.score(0);
    status();
    return {
      draw,
      frame(dt) {
        arena.update(dt);
        barGems += (s.cleared - barGems) * Math.min(1, dt * 8);
        if (!done) apply(step(s, dt));
        draw();
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        const dir = keyDir(e.key);
        if (dir === -1 && k !== 'x' && k !== 'z' && k !== ' ') return false;
        if (e.type !== 'keydown' || done) return true;
        if (k === ' ') hard();
        else if (k === 'z') turn(-1);
        else if (dir === 0 || k === 'x') turn(1);
        else if (dir === 2) apply(softDrop(s));
        else nudge(dir === 1 ? 1 : -1);
        draw();
        return true;
      },
      destroy() {
        stopGestures();
        arena.destroy();
      },
    };
  },
};

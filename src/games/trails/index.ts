import './style.css';
import { L, P } from '../../core/i18n';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { alpha, mix } from '../../kits/arena/color';
import { outBack, outCubic } from '../../kits/arena/ease';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { DX, DY, gestures, keyDir } from '../../kits/gesture/gesture';
import { haptic, sfx } from '../../kits/sound/sound';
import { KIND_NAMES, PERK_NAMES } from './names';
import {
  ALLY_POINTS,
  at,
  COLS,
  createLevel,
  CUT_POINTS,
  depthOf,
  ERASE_R,
  KO_POINTS,
  nextRingDepth,
  QUICK_POINTS,
  QUICK_S,
  READY_S,
  ringWarning,
  ROWS,
  step,
  STREAK_TIERS,
  turn,
  WALL,
  type Rider,
} from './rules';

const CELL = 16;
const W = COLS * CELL;
const H = ROWS * CELL;

export const trails: GameDef = {
  id: 'trails',
  get name() {
    return L('Trails', 'Traces');
  },
  get rules() {
    return L('Steer your light cycle and outlast every rival.', 'Pilotez votre moto de lumière et survivez aux rivaux.');
  },
  category: 'reflex',
  help: () => ({
    goal: L(
      'Be the last rider on the grid: every rival crashes before you do.',
      'Soyez le dernier pilote sur la grille : tous les rivaux s’écrasent avant vous.',
    ),
    steps: [
      L(
        'Your cycle (the bright one at the bottom) rides on its own and leaves a solid trail behind it.',
        'Votre moto (la plus vive, en bas) avance toute seule et laisse une trace solide derrière elle.',
      ),
      L(
        'Hitting a wall, a rival’s trail or your own ends your run. Rivals crash the same way.',
        'Toucher un mur, la trace d’un rival ou la vôtre met fin à la partie. Les rivaux s’écrasent de la même façon.',
      ),
      L(
        'Each arena has a twist: wrap-around edges, boost pads, walls closing in, or an ally on your side.',
        'Chaque arène a sa surprise : des bords qui se rejoignent, des turbos, des murs qui se resserrent ou un allié à vos côtés.',
      ),
      L('Swipe to turn, or use the arrows below the field.', 'Balayez pour tourner, ou utilisez les flèches sous le terrain.'),
      L('Keyboard: arrows or WASD to turn, P to pause.', 'Clavier : flèches ou WASD pour tourner, P pour la pause.'),
    ],
    tips: [
      L(
        `A rival out is worth ${KO_POINTS}, and ${CUT_POINTS} more if it hit your trail: cut in front of them.`,
        `Un rival éliminé vaut ${KO_POINTS}, et ${CUT_POINTS} de plus s’il frappe votre trace : coupez-leur la route.`,
      ),
      L(
        `Riding right alongside a rival’s trail is a near miss. Chain them: ${STREAK_TIERS[0]} give a shield, ${STREAK_TIERS[1]} jam the rivals, ${STREAK_TIERS[2]} erase trails within ${ERASE_R} cells, ${STREAK_TIERS[3]} give both shield and jam.`,
        `Longer de près la trace d’un rival compte comme frôlement. Enchaînez-les : ${STREAK_TIERS[0]} donnent un bouclier, ${STREAK_TIERS[1]} brouillent les rivaux, ${STREAK_TIERS[2]} effacent les traces à moins de ${ERASE_R} cases, ${STREAK_TIERS[3]} donnent bouclier et brouillage.`,
      ),
      L(
        `Keep the big open side for yourself. On tag-team arenas, a clear with your ally alive pays ${ALLY_POINTS} more.`,
        `Gardez le grand espace libre pour vous. En équipe, gagner avec votre allié encore en piste rapporte ${ALLY_POINTS} de plus.`,
      ),
      L(
        `Winning quickly pays: ${QUICK_POINTS} points for every second under ${QUICK_S}. After a while the arena closes in on everyone.`,
        `Gagner vite rapporte : ${QUICK_POINTS} points par seconde sous ${QUICK_S}. Après un moment, l’arène se resserre sur tout le monde.`,
      ),
    ],
  }),
  stars: (d) =>
    byLevel(d, [
      [500, 600],
      [620, 760],
      [650, 810],
      [740, 900],
      [740, 950],
    ] as const),
  par: (d) => byLevel(d, [7, 10, 10, 10, 9]),
  pad: () => ({ left: 'dpad' }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
    ctx.variant({ id: s.kind, name: kindName, blurb: kindBlurb });
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    let lastStatus = '';
    let lastScore = -1;
    let over = false;
    /** When each rider crashed (arena time), for its trail fading out. */
    const crashedAt = new Map<number, number>();

    const colorOf = (r: Rider) => {
      const c = arena.colors;
      if (r.id === 0) return c.accent;
      if (r.team === 0) return c.p[2];
      return [c.p[0], c.p[6], c.p[4]][(r.id - 1) % 3];
    };

    function status() {
      const left = s.riders.filter((r) => r.alive && r.team !== 0).length;
      const text = [
        P(left, ['rival left', 'rivals left'], ['rival en piste', 'rivaux en piste']),
        s.shield > 0 ? L('shield', 'bouclier') : '',
        s.jam > 0 ? L('jam', 'brouillage') : '',
        s.streak.count > 1 ? L(`near miss ×${s.streak.count}`, `frôlement ×${s.streak.count}`) : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (text !== lastStatus) ctx.status((lastStatus = text));
      if (s.score !== lastScore) ctx.score((lastScore = s.score));
    }

    const cx = (x: number) => x * CELL + CELL / 2;
    const cy = (y: number) => y * CELL + CELL / 2;

    /** Where a rider's head is drawn: gliding from its last cell into the current one. */
    function headAt(r: Rider): [number, number] {
      const f = r.alive && s.ready <= 0 ? outCubic(Math.min(1, r.acc * 2.2)) : 1;
      // Wrapping across an edge: no glide.
      if (Math.abs(r.x - r.px) + Math.abs(r.y - r.py) !== 1) return [cx(r.x), cy(r.y)];
      return [cx(r.px) + (cx(r.x) - cx(r.px)) * f, cy(r.py) + (cy(r.y) - cy(r.py)) * f];
    }

    function drawTrail(g: CanvasRenderingContext2D, r: Rider) {
      const col = colorOf(r);
      const tone = arena.tone(col);
      let a = 1;
      if (!r.alive) {
        const t = crashedAt.get(r.id) ?? arena.time;
        a = Math.max(0, 1 - (arena.time - t) / 1.1);
        if (a <= 0 || r.faded) return;
      }
      const [hx, hy] = headAt(r);
      // The trail: a glow, an outline and a bright core, broken wherever a cell was erased or wrapped.
      const path = () => {
        g.beginPath();
        let prev = -1;
        for (const i of r.trail) {
          if (s.grid[i] !== r.id && !(i === at(r.x, r.y))) {
            prev = -1;
            continue;
          }
          const x = i % COLS;
          const y = Math.floor(i / COLS);
          const near = prev >= 0 && Math.abs((prev % COLS) - x) + Math.abs(Math.floor(prev / COLS) - y) === 1;
          if (i === at(r.x, r.y) && near) g.lineTo(hx, hy);
          else if (near) g.lineTo(cx(x), cy(y));
          else g.moveTo(cx(x), cy(y));
          prev = i;
        }
      };
      g.globalAlpha = a;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      path();
      g.strokeStyle = tone.glow;
      g.lineWidth = CELL * 0.95;
      g.stroke();
      g.strokeStyle = tone.edge;
      g.lineWidth = CELL * 0.55;
      g.stroke();
      g.strokeStyle = col;
      g.lineWidth = CELL * 0.55 - arena.lw * 1.2;
      g.stroke();
      if (arena.look !== 'newsprint') {
        g.strokeStyle = alpha(tone.hi, 0.8);
        g.lineWidth = CELL * 0.12;
        g.stroke();
      }
      g.globalAlpha = 1;
      g.lineCap = 'butt';
    }

    function drawHead(g: CanvasRenderingContext2D, r: Rider) {
      if (!r.alive) return;
      const c = arena.colors;
      const col = colorOf(r);
      const [x, y] = headAt(r);
      const dx = DX[r.dir];
      const dy = DY[r.dir];
      if (r.boost > 0) {
        // Speed streaks behind it.
        g.strokeStyle = alpha(c.p[3], 0.8);
        g.lineWidth = 1.5;
        g.beginPath();
        for (const side of [-1, 1]) {
          g.moveTo(x - dx * 8 + dy * side * 5, y - dy * 8 + dx * side * 5);
          g.lineTo(x - dx * 18 + dy * side * 5, y - dy * 18 + dx * side * 5);
        }
        g.stroke();
      }
      g.fillStyle = arena.tone(col).glow;
      g.beginPath();
      g.arc(x, y, CELL * (0.75 + 0.08 * Math.sin(arena.time * 10 + r.id)), 0, Math.PI * 2);
      g.fill();
      // The cycle: a rounded body pointing where it rides, with a visor.
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(dy, dx));
      arena.block(g, -CELL * 0.5, -CELL * 0.34, CELL, CELL * 0.68, col, CELL * 0.3, true, 0.6);
      g.fillStyle = r.id === 0 ? c.paper : c.coal;
      g.beginPath();
      g.roundRect(CELL * 0.08, -CELL * 0.2, CELL * 0.3, CELL * 0.4, 2);
      g.fill();
      g.restore();
      if (r.team !== 0 && s.jam > 0) {
        g.strokeStyle = alpha(c.p[5], 0.9);
        g.lineWidth = 1.5;
        g.setLineDash([2, 2]);
        g.beginPath();
        g.arc(x, y, CELL * 0.72, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      }
      if (r.id === 0 && s.shield > 0) {
        const blink = s.shield < 1.5 && Math.sin(arena.time * 20) > 0;
        g.strokeStyle = alpha(c.p[3], blink ? 0.3 : 0.95);
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(x, y, CELL * 0.85, 0, Math.PI * 2);
        g.stroke();
      }
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      arena.field(g, 0, 0, W, H, CELL, 0, !s.wrap);
      const wall = arena.dark ? mix(c.muted, c.cell, 0.5) : c.muted;
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++)
          if (s.grid[at(x, y)] === WALL) arena.block(g, x * CELL + 0.5, y * CELL + 0.5, CELL - 1, CELL - 1, wall, 3, true, 0.7);
      if (s.wrap) {
        // Open edges: a dashed glow where riders wrap around.
        g.strokeStyle = alpha(c.accent, 0.5 + 0.2 * Math.sin(arena.time * 3));
        g.lineWidth = 2;
        g.setLineDash([6, 5]);
        g.strokeRect(1, 1, W - 2, H - 2);
        g.setLineDash([]);
      }
      // The next ring about to close blinks.
      const warn = ringWarning(s);
      if (warn < 1.6 && s.ready <= 0 && !over && Math.sin(arena.time * 18) > 0) {
        const dd = nextRingDepth(s);
        g.fillStyle = alpha(c.bad, 0.35);
        for (let y = 0; y < ROWS; y++)
          for (let x = 0; x < COLS; x++) if (depthOf(x, y) === dd && s.grid[at(x, y)] !== WALL) g.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
      // Boost pads: chevrons, dim while recharging.
      s.pads.forEach((p, k) => {
        const x = cx(p % COLS);
        const y = cy(Math.floor(p / COLS));
        const ready = s.padCool[k] <= 0;
        g.globalAlpha = ready ? 1 : 0.3;
        g.fillStyle = alpha(c.p[3], 0.25);
        g.fillRect(x - CELL / 2 + 1, y - CELL / 2 + 1, CELL - 2, CELL - 2);
        g.strokeStyle = c.p[3];
        g.lineWidth = 2;
        const bob = ready ? Math.sin(arena.time * 6) * 1.5 : 0;
        g.beginPath();
        for (const o of [-3, 2]) {
          g.moveTo(x - 4, y + o + 2 + bob);
          g.lineTo(x, y + o - 2 + bob);
          g.lineTo(x + 4, y + o + 2 + bob);
        }
        g.stroke();
        g.globalAlpha = 1;
      });
      for (const r of s.riders) drawTrail(g, r);
      for (const r of s.riders) drawHead(g, r);
      // Countdown before the start.
      if (s.ready > 0) {
        const n = Math.ceil((s.ready / READY_S) * 3);
        const t = 1 - (((s.ready / READY_S) * 3) % 1);
        g.font = `800 ${Math.round(64 * outBack(Math.min(1, t * 2.5), 2))}px ${arena.family}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = alpha(c.fg, 0.85);
        g.fillText(String(n), W / 2, H / 2);
      }
      arena.overlay(g);
    }

    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: CELL * 0.9,
      repeat: true,
      onSwipe: (dir) => turn(s, dir),
    });

    ctx.score(0);
    status();
    return {
      draw,
      frame(dt) {
        const ev = step(s, dt);
        arena.update(dt);
        const c = arena.colors;
        const me = s.riders[0];
        if (ev.go) {
          fx.banner(L('Go!', 'Partez!'), c.accent, '', 0.8);
          sfx('power', { pitch: 5, vol: 0.6 });
        }
        for (const cr of ev.crashes) {
          const r = s.riders[cr.id];
          crashedAt.set(r.id, arena.time);
          const x = cx(cr.x);
          const y = cy(cr.y);
          const col = colorOf(r);
          fx.burst(x, y, col, 22, 160, 3.5, 0.7, 'spark', 0);
          fx.ring(x, y, col, 4, CELL * 3, 0.45, arena.lw * 1.4);
          sfx('boom', { vol: r.id === 0 ? 1 : 0.6 });
          if (r.team !== 0) {
            const cut = cr.by === 0;
            fx.text(
              x,
              y - 14,
              cut ? L(`Cut off! +${KO_POINTS + CUT_POINTS}`, `Coupé! +${KO_POINTS + CUT_POINTS}`) : `+${KO_POINTS}`,
              cut ? c.p[3] : c.fg,
              cut ? 15 : 13,
            );
            fx.shake(3, 0.25);
            if (cut) haptic(40);
          } else if (r.id !== 0) fx.text(x, y - 14, L('Ally down!', 'Allié tombé!'), c.bad, 12);
          else {
            fx.shake(7, 0.45);
            fx.flash(c.bad, 0.3, 0.45);
          }
        }
        if (ev.shielded) {
          sfx('power', { vol: 0.6 });
          fx.ring(cx(me.x), cy(me.y), c.p[3], 4, CELL * 2.5, 0.4, arena.lw * 1.4);
          fx.text(cx(me.x), cy(me.y) - 14, L('Shielded!', 'Bouclier!'), c.p[3], 13);
        }
        if (ev.near >= 2) comboPop(fx, cx(me.x), cy(me.y) - 10, ev.near, c.p[3]);
        else if (ev.near === 1) sfx('tick', { vol: 0.5 });
        if (ev.perk) {
          comboTier(fx, ev.tier, c.p[3], PERK_NAMES[ev.perk]());
          if (ev.perk === 'erase') fx.ring(cx(me.x), cy(me.y), c.p[5], 4, ERASE_R * CELL, 0.5, arena.lw * 1.6);
        }
        for (const id of ev.pads) {
          const r = s.riders[id];
          fx.ring(cx(r.x), cy(r.y), c.p[3], 3, CELL * 1.6, 0.3, arena.lw);
          if (id === 0) {
            sfx('jump', { vol: 0.7 });
            fx.text(cx(r.x), cy(r.y) - 12, L('Boost!', 'Turbo!'), c.p[3], 12);
          }
        }
        if (ev.shrank) {
          sfx('hit', { pitch: -4 });
          fx.shake(3, 0.25);
          fx.text(W / 2, 22, L('Closing in!', 'Ça se resserre!'), c.bad, 13);
        }
        if (ev.won || ev.lost) {
          over = true;
          if (ev.won) {
            fx.banner(
              L('Last one riding!', 'Dernier en piste!'),
              c.good,
              ev.quick ? L(`Quick win +${ev.quick}`, `Victoire éclair +${ev.quick}`) : '',
              1.4,
            );
            fx.flash(c.good, 0.2, 0.5);
            for (const p of me.trail.filter((_, k) => k % 6 === 0))
              fx.burst(cx(p % COLS), cy(Math.floor(p / COLS)), c.accent, 2, 80, 3, 0.7, 'square', 0);
          }
          arena.linger(1.4);
        }
        if (ev.moved || ev.points || ev.perk) status();
        draw();
        if (ev.won) ctx.win();
        else if (ev.lost) ctx.lose();
      },
      onKey(e) {
        const dir = keyDir(e.key);
        if (dir === -1) return false;
        if (e.type === 'keydown' && !e.repeat) turn(s, dir);
        return true;
      },
      destroy() {
        stopGestures();
        arena.destroy();
      },
    };
  },
};

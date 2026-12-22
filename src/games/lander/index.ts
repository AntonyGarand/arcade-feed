import './style.css';
import { L } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { outBack } from '../../kits/arena/ease';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { haptic, sfx } from '../../kits/sound/sound';
import {
  CHAIN_WINDOW,
  createLevel,
  DRAG_FULL,
  FOOT_X,
  FOOT_Y,
  groundAt,
  H,
  HUD,
  MAX_TILT,
  SAFE_TILT,
  SAFE_VX,
  SAFE_VY,
  SHIP_R,
  SLOW_S,
  slowEnough,
  step,
  W,
  windNow,
  padsOpen,
  padUp,
  RING_R,
} from './rules';
import { help, REWARD_NAMES, variantOf } from './text';

/** Where the touch hints sit during the first seconds. */
const HINT_Y = 214;

export const lander: GameDef = {
  id: 'lander',
  get name() {
    return L('Lander', 'Atterrissage');
  },
  get rules() {
    return L('Set the ship down gently on a flat pad.', 'Posez le vaisseau en douceur sur une plateforme.');
  },
  category: 'move',
  help,
  // ★★★ takes the ×3 pad with fuel to spare and, from Hard up, a chain of crystals on the way: a
  // flawless landing with no pickups only makes it on the friendliest grounds.
  stars: (d) =>
    byLevel(d, [
      [440, 770],
      [440, 760],
      [400, 675],
      [380, 630],
      [330, 555],
    ] as const),
  par: (d) => byLevel(d, [16, 15, 14, 14, 14]),
  pad: () => ({
    left: [btn('ArrowLeft', 'ccw', L('Tilt left', 'Pencher à gauche')), btn('ArrowRight', 'cw', L('Tilt right', 'Pencher à droite'))],
    right: [btn('ArrowUp', 'thrust', L('Engine', 'Moteur'))],
  }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    ctx.variant(variantOf(s));
    const max = s.lives;
    const arena = new Arena(ctx.root, W, H, () => draw());
    const keys = new Set<string>();
    /** Shape of the far ridges, different at each site (from its ground, not the rng: scenery deals nothing). */
    const scenery = (s.ground[0] + s.ground[7] * 3) % 6.28;
    let thrustOn = false;
    let pointer = -1;
    let pressX = 0;
    const fx = arena.fx;
    /** Seconds since the ship (re)appeared at the start: it pops in. */
    let spawn = 0;
    let shown = '';
    const font = (px: number) => `700 ${px}px ${arena.family}`;

    const padColor = (mult: number) => arena.colors.p[[5, 3, 6][mult - 1]];

    const status = () => {
      const fuel = Math.ceil((100 * s.fuel) / s.fuelMax);
      const text =
        s.phase === 'landed'
          ? L(`Landed on ×${s.pad?.mult}!`, `Posé sur ×${s.pad?.mult}!`)
          : [
              L(`Fuel ${fuel}%`, `Carburant ${fuel} %`),
              s.phase === 'boom' ? L('Crashed', 'Écrasé') : slowEnough(s) ? L('speed OK', 'vitesse OK') : L('too fast', 'trop vite'),
              s.chain > 1 ? L(`chain ${s.chain}`, `chaîne ${s.chain}`) : '',
            ]
              .filter(Boolean)
              .join(' · ');
      if (text !== shown) ctx.status((shown = text));
    };

    function gauge(g: CanvasRenderingContext2D, x: number, label: string, share: number, fill: string, tick?: number) {
      const c = arena.colors;
      g.font = font(9);
      g.textAlign = 'left';
      g.fillStyle = c.muted;
      g.fillText(label, x, 11);
      arena.box(g, x, 15, 80, 9, c.cellAlt, 4, false);
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(x, 15, Math.max(4, 80 * Math.min(1, share)), 9, 4);
      g.fill();
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.7;
      g.beginPath();
      g.roundRect(x, 15, 80, 9, 4);
      g.stroke();
      if (tick != null) {
        g.beginPath();
        g.moveTo(x + 80 * tick, 12.5);
        g.lineTo(x + 80 * tick, 26.5);
        g.stroke();
      }
    }

    function drawShip(g: CanvasRenderingContext2D) {
      const c = arena.colors;
      const pop = spawn < 0.45 ? Math.max(0.02, outBack(spawn / 0.45)) : 1;
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.angle);
      if (pop !== 1) g.scale(pop, pop);
      if (s.thrust && s.fuel > 0 && s.phase === 'fly') {
        const len = 13 + Math.sin(s.time * 60) * 3;
        g.strokeStyle = c.ink;
        g.lineWidth = arena.lw * 0.6;
        for (const [w, l, col] of [
          [5.5, len, c.p[0]],
          [3, len * 0.6, c.p[3]],
        ] as const) {
          g.fillStyle = col;
          g.beginPath();
          g.moveTo(-w, SHIP_R + 1);
          g.quadraticCurveTo(-w * 0.6, SHIP_R + l * 0.6, 0, SHIP_R + 1 + l);
          g.quadraticCurveTo(w * 0.6, SHIP_R + l * 0.6, w, SHIP_R + 1);
          g.closePath();
          g.fill();
          if (w > 4) g.stroke();
        }
      }
      // Legs and feet, the nozzle, then the hull and its window.
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw;
      g.lineCap = 'round';
      for (const k of [-1, 1]) {
        g.beginPath();
        g.moveTo(k * 4, 4);
        g.lineTo(k * FOOT_X, FOOT_Y);
        g.moveTo(k * FOOT_X - 3, FOOT_Y);
        g.lineTo(k * FOOT_X + 3, FOOT_Y);
        g.stroke();
      }
      g.lineCap = 'butt';
      arena.box(g, -4, SHIP_R - 3, 8, 5, c.muted, 1.5, false);
      arena.ball(g, 0, 0, SHIP_R, c.accent);
      arena.disc(g, 0, -1.5, 3.8, c.coal);
      g.fillStyle = c.paper;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.arc(-1.2, -2.8, 1.3, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.restore();
      if (s.shield) {
        g.strokeStyle = c.p[4];
        g.lineWidth = arena.lw * 1.2;
        g.globalAlpha = 0.55 + 0.3 * Math.sin(arena.time * 6);
        g.beginPath();
        g.arc(s.x, s.y + 1, SHIP_R + 8, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      }
    }

    /** Crystals, fuel cans and drifting rocks. */
    function drawSky(g: CanvasRenderingContext2D) {
      const c = arena.colors;
      for (const p of s.pickups) {
        if (p.taken) continue;
        const y = p.y + Math.sin(arena.time * 3 + p.x) * 2;
        if (p.type === 'gem') {
          g.fillStyle = c.p[4];
          g.strokeStyle = c.ink;
          g.lineWidth = arena.lw * 0.7;
          g.beginPath();
          g.moveTo(p.x, y - 7);
          g.lineTo(p.x + 5, y);
          g.lineTo(p.x, y + 7);
          g.lineTo(p.x - 5, y);
          g.closePath();
          g.fill();
          g.stroke();
          g.fillStyle = arena.tone(c.p[4]).hi;
          g.fillRect(p.x - 1.5, y - 3, 2, 3);
        } else {
          arena.block(g, p.x - 5, y - 7, 10, 14, c.good, 2);
          g.fillStyle = c.coal;
          g.font = font(8);
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('F', p.x, y + 1);
          g.textBaseline = 'alphabetic';
        }
      }
      for (const r of s.rings) {
        // A hoop seen edge-on: dashed once passed.
        g.strokeStyle = r.passed ? c.muted : c.p[2];
        g.lineWidth = arena.lw * (r.passed ? 0.8 : 1.8);
        if (r.passed) g.setLineDash([3, 4]);
        g.beginPath();
        g.ellipse(r.x, r.y, RING_R * 0.45, RING_R, 0, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      }
      for (const r of s.rocks) {
        if (r.bob) {
          // A mine: a ball with spikes, on a faint track showing how far it bobs.
          g.strokeStyle = c.muted;
          g.lineWidth = 1;
          g.globalAlpha = 0.35;
          g.setLineDash([2, 4]);
          g.beginPath();
          g.moveTo(r.x, r.bob.y0 - r.bob.amp);
          g.lineTo(r.x, r.bob.y0 + r.bob.amp);
          g.stroke();
          g.setLineDash([]);
          g.globalAlpha = 1;
          g.strokeStyle = c.ink;
          g.lineWidth = arena.lw;
          g.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4 + arena.time;
            g.moveTo(r.x + Math.cos(a) * r.r * 0.8, r.y + Math.sin(a) * r.r * 0.8);
            g.lineTo(r.x + Math.cos(a) * (r.r + 4), r.y + Math.sin(a) * (r.r + 4));
          }
          g.stroke();
          arena.ball(g, r.x, r.y, r.r, c.bad);
          continue;
        }
        arena.ball(g, r.x, r.y, r.r, c.muted);
        g.fillStyle = arena.tone(c.muted).lo;
        g.beginPath();
        g.arc(r.x - r.r * 0.3, r.y - r.r * 0.2, r.r * 0.28, 0, Math.PI * 2);
        g.arc(r.x + r.r * 0.35, r.y + r.r * 0.3, r.r * 0.2, 0, Math.PI * 2);
        g.fill();
      }
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      // The sky: deep blue overhead, warm at the horizon, with far ridges fading into it.
      const sky = g.createLinearGradient(0, HUD, 0, H);
      sky.addColorStop(0, alpha(c.p[1], arena.dark ? 0.32 : 0.3));
      sky.addColorStop(0.55, alpha(c.p[4], arena.dark ? 0.16 : 0.2));
      sky.addColorStop(1, alpha(c.p[0], arena.dark ? 0.2 : 0.28));
      g.fillStyle = sky;
      g.fillRect(0, HUD, W, H - HUD);
      for (const [k, base, amp] of [
        [0, 232, 26],
        [1, 276, 20],
      ] as const) {
        g.fillStyle = alpha(c.p[4], arena.dark ? 0.13 : 0.16);
        g.beginPath();
        g.moveTo(0, H);
        for (let x = 0; x <= W; x += 10)
          g.lineTo(x, base + amp * (Math.sin(x * 0.021 + scenery + k * 2) + 0.45 * Math.sin(x * 0.067 + scenery * 3 + k)));
        g.lineTo(W, H);
        g.closePath();
        g.fill();
      }
      // A few fixed stars, twinkling.
      g.fillStyle = c.muted;
      for (let i = 0; i < 28; i++) {
        g.globalAlpha = 0.5 + 0.4 * Math.sin(arena.time * (0.8 + (i % 5) * 0.35) + i * 1.7);
        g.beginPath();
        g.arc((i * 97 + i * i * 31) % W, HUD + 8 + ((i * 61 + i * i * 17) % 190), i % 4 ? 0.8 : 1.3, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      if (s.kind === 'moon') {
        // The Earth hangs in the sky.
        arena.ball(g, W - 58, 92, 22, c.p[4]);
        g.fillStyle = c.good;
        g.beginPath();
        g.ellipse(W - 64, 86, 8, 5, 0.4, 0, Math.PI * 2);
        g.ellipse(W - 50, 100, 6, 4, -0.3, 0, Math.PI * 2);
        g.fill();
      }
      if (s.swing) {
        // Rain streaks blown by the wind.
        const lean = windNow(s) * 0.9;
        g.strokeStyle = c.muted;
        g.lineWidth = 1;
        g.globalAlpha = 0.45;
        g.beginPath();
        for (let i = 0; i < 26; i++) {
          const x = ((i * 53 + arena.time * lean * 6) % (W + 40)) + (lean < 0 ? W + 40 : 0) - 20;
          const y = (i * 89 + arena.time * 260) % H;
          g.moveTo(x, y);
          g.lineTo(x + lean, y + 10);
        }
        g.stroke();
        g.globalAlpha = 1;
      }
      // Ground: the textured field inside the terrain's outline.
      const ridge = () => s.ground.forEach((y, i) => g.lineTo((i * W) / (s.ground.length - 1), y));
      g.save();
      g.beginPath();
      g.moveTo(0, H + 2);
      ridge();
      g.lineTo(W, H + 2);
      g.closePath();
      g.clip();
      arena.field(g, 0, 0, W, H, 14, 0, false);
      g.restore();
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(0, s.ground[0]);
      ridge();
      g.stroke();
      if (s.roof) {
        // The cave roof: the same rock, hanging from the top.
        const roof = s.roof;
        const edge = () => roof.forEach((y, i) => g.lineTo((i * W) / (roof.length - 1), y));
        g.save();
        g.beginPath();
        g.moveTo(0, -2);
        edge();
        g.lineTo(W, -2);
        g.closePath();
        g.clip();
        arena.field(g, 0, 0, W, H, 14, 0, false);
        g.restore();
        g.beginPath();
        g.moveTo(0, roof[0]);
        edge();
        g.stroke();
      }
      // Where the ship would come down: a dashed drop line, in the pad's colour while over a pad.
      const under = s.phase === 'fly' ? s.pads.find((p) => s.x - FOOT_X >= p.x0 && s.x + FOOT_X <= p.x1) : undefined;
      if (s.phase === 'fly' && spawn > 0.3) {
        const gy = groundAt(s, s.x);
        const top = s.y + FOOT_Y + 3;
        if (gy - top > 6) {
          g.strokeStyle = under ? padColor(under.mult) : c.muted;
          g.globalAlpha = under ? 0.85 : 0.45;
          g.lineWidth = arena.lw * 0.6;
          g.setLineDash([2, 4]);
          g.beginPath();
          g.moveTo(s.x, top);
          g.lineTo(s.x, gy - 3);
          g.stroke();
          g.setLineDash([]);
          g.globalAlpha = 1;
        }
      }
      for (const p of s.pads) {
        if (!p.rail) continue;
        // The moving pad's rail: a dashed track with stops at both ends.
        const w = p.x1 - p.x0;
        g.strokeStyle = g.fillStyle = padColor(p.mult);
        g.lineWidth = arena.lw;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(p.rail.lo, p.y + 6);
        g.lineTo(p.rail.hi + w, p.y + 6);
        g.stroke();
        g.setLineDash([]);
        for (const x of [p.rail.lo, p.rail.hi + w]) g.fillRect(x - 1.5, p.y - 2, 3, 10);
      }
      drawSky(g);
      const open = padsOpen(s);
      for (const p of s.pads) {
        const up = padUp(s, p);
        // A crumbling pad shakes in its last 3 seconds, then is gone (rubble); shut pads are greyed out.
        const left = p.life == null ? Infinity : p.life - s.flight;
        if (!up) {
          g.fillStyle = c.muted;
          for (let x = p.x0 + 3; x < p.x1 - 2; x += 7) g.fillRect(x, p.y - 2, 4, 3);
          continue;
        }
        const fill = open ? padColor(p.mult) : c.muted;
        const mid = (p.x0 + p.x1) / 2;
        if (left < 3) {
          g.save();
          g.translate(Math.sin(arena.time * 40) * (3 - left) * 0.6, 0);
        }
        arena.block(g, p.x0, p.y - 3, p.x1 - p.x0, 7, fill, 2);
        // Landing lights at both ends: they blink fast while the ship is over this pad.
        const on = Math.sin(arena.time * (under === p ? 16 : 3) + p.x0) > 0;
        for (const x of [p.x0 + 3, p.x1 - 3]) arena.disc(g, x, p.y - 5.5, 2, on ? c.paper : arena.tone(fill).lo);
        g.font = font(12);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const lw = g.measureText(`×${p.mult}`).width + 10;
        arena.box(g, mid - lw / 2, p.y + 9, lw, 15, fill, 7, false);
        g.fillStyle = c.coal;
        g.fillText(`×${p.mult}`, mid, p.y + 17);
        g.textBaseline = 'alphabetic';
        if (left < 3) g.restore();
      }
      if (s.phase === 'fly' || s.phase === 'landed') drawShip(g);
      // The touch zones, for the first seconds of the run.
      if (s.time < 5) {
        // Labels sit low in each third, on their own plates: clear of the ship, readable over rock.
        g.globalAlpha = Math.min(1, 5 - s.time) * 0.95;
        g.font = font(9);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (const [x, label] of [
          [W / 6, L('◀ tilt', '◀ pencher')],
          [W / 2, L('hold: engine', 'maintenir : moteur')],
          [(5 * W) / 6, L('tilt ▶', 'pencher ▶')],
        ] as const) {
          const w = g.measureText(label).width + 10;
          arena.box(g, x - w / 2, HINT_Y - 8, w, 16, c.cell, 8, false);
          g.fillStyle = c.fg;
          g.fillText(label, x, HINT_Y + 0.5);
        }
        g.textBaseline = 'alphabetic';
        g.globalAlpha = 1;
        g.strokeStyle = c.muted;
        g.lineWidth = arena.lw * 0.5;
        g.setLineDash([2, 5]);
        g.globalAlpha = Math.min(1, 5 - s.time) * 0.4;
        g.beginPath();
        for (const x of [W / 3, (2 * W) / 3]) {
          g.moveTo(x, HUD + 4);
          g.lineTo(x, HINT_Y);
        }
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
      // The gauges' own strip, so nothing in the sky ever runs behind them.
      g.fillStyle = c.cell;
      g.fillRect(0, 0, W, HUD);
      g.fillStyle = c.ink;
      g.fillRect(0, HUD - arena.lw * 0.7, W, arena.lw * 0.7);
      // Gauges: fuel, and speed against the safe limit (the tick), green when slow enough.
      const speed = Math.max(Math.abs(s.vx) / SAFE_VX, Math.max(0, s.vy) / SAFE_VY);
      const safe = slowEnough(s) && Math.abs(s.angle) <= SAFE_TILT;
      gauge(g, 10, L('FUEL', 'CARBURANT'), s.fuel / s.fuelMax, s.fuel / s.fuelMax > 0.25 ? c.accent : c.bad);
      gauge(g, 104, L('SPEED', 'VITESSE'), speed / 2, slowEnough(s) ? c.good : c.bad, 0.5);
      // Touchdown light: speed and tilt both fine (a tick or a cross, not just its colour).
      arena.disc(g, 200, 16, 7, safe ? c.good : c.bad);
      g.strokeStyle = c.coal;
      g.lineWidth = 1.8;
      g.lineCap = 'round';
      g.beginPath();
      if (safe) {
        g.moveTo(196.8, 16.2);
        g.lineTo(199, 18.6);
        g.lineTo(203.4, 13.4);
      } else {
        g.moveTo(197.4, 13.4);
        g.lineTo(202.6, 18.6);
        g.moveTo(202.6, 13.4);
        g.lineTo(197.4, 18.6);
      }
      g.stroke();
      g.lineCap = 'butt';
      // Wind: an arrow showing which way and how hard.
      const wind = windNow(s);
      if (wind) {
        const x = 254;
        const len = 8 + Math.abs(wind) * 2;
        const k = Math.sign(wind);
        g.font = font(9);
        g.textAlign = 'center';
        g.fillStyle = c.muted;
        g.fillText(L('WIND', 'VENT'), x, 11);
        g.strokeStyle = c.fg;
        g.lineWidth = arena.lw;
        g.beginPath();
        g.moveTo(x - (k * len) / 2, 20);
        g.lineTo(x + (k * len) / 2, 20);
        g.lineTo(x + (k * len) / 2 - k * 5, 16);
        g.moveTo(x + (k * len) / 2, 20);
        g.lineTo(x + (k * len) / 2 - k * 5, 24);
        g.stroke();
      }
      // Chain meter: drains until the chain of pickups runs out.
      if (s.chain > 0 && s.phase === 'fly') {
        g.fillStyle = c.p[4];
        g.globalAlpha = 0.85;
        g.fillRect(0, HUD, W * Math.max(0, s.chainLeft / CHAIN_WINDOW), 3);
        g.globalAlpha = 1;
      }
      // Slow motion: a tinted sky and a draining bar along the bottom.
      if (s.slow > 0) {
        g.fillStyle = c.p[4];
        g.globalAlpha = 0.08;
        g.fillRect(0, HUD, W, H - HUD);
        g.globalAlpha = 0.85;
        g.fillRect(0, H - 4, W * (s.slow / SLOW_S), 4);
        g.globalAlpha = 1;
      }
      arena.overlay(g);
    }

    const syncKeys = () => {
      if (!sides.size) s.turn = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
      if (pointer === -1) s.thrust = keys.has('up');
    };

    // Touch / mouse. Pressing in the middle third fires the engine, and dragging sideways while holding
    // tilts; pressing in the left or right third only tilts that way (no engine). Fingers combine.
    const sides = new Map<number, -1 | 1>();
    const syncTouch = () => {
      let turn = 0;
      for (const k of sides.values()) turn += k;
      s.turn = Math.sign(turn) || (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
    };
    const down = (e: PointerEvent) => {
      if (e.button > 0) return;
      const x = arena.toWorld(e).x;
      arena.canvas.setPointerCapture?.(e.pointerId);
      if (x < W / 3 || x > (2 * W) / 3) {
        sides.set(e.pointerId, x < W / 3 ? -1 : 1);
        syncTouch();
        return;
      }
      if (pointer !== -1) return;
      pointer = e.pointerId;
      pressX = x;
      s.thrust = true;
      s.tilt = sides.size ? null : s.angle;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer || sides.size) return;
      const dx = arena.toWorld(e).x - pressX;
      s.tilt = Math.max(-1, Math.min(1, dx / DRAG_FULL)) * MAX_TILT;
    };
    const up = (e: PointerEvent) => {
      if (sides.delete(e.pointerId)) {
        syncTouch();
        return;
      }
      if (e.pointerId !== pointer) return;
      pointer = -1;
      s.tilt = null;
      syncKeys();
    };
    const listeners = [
      ['pointerdown', down],
      ['pointermove', move],
      ['pointerup', up],
      ['pointercancel', up],
    ] as const;
    for (const [type, fn] of listeners) arena.canvas.addEventListener(type, fn);

    ctx.score(0);
    ctx.lives(s.lives, max);
    status();
    return {
      draw,
      frame(dt) {
        spawn += dt;
        arena.update(dt);
        const ev = step(s, dt);
        const c = arena.colors;
        if (s.thrust !== thrustOn) {
          thrustOn = s.thrust;
          if (thrustOn && s.fuel > 0) sfx('tick', { vol: 0.5 });
        }
        if (s.phase === 'fly' && s.thrust && s.fuel > 0) {
          // Exhaust out of the nozzle, and dust kicked up when the flame nears the ground.
          const a = s.angle + Math.PI / 2;
          const nx = s.x - Math.sin(s.angle) * (SHIP_R + 4);
          const ny = s.y + Math.cos(s.angle) * (SHIP_R + 4);
          fx.burst(nx, ny, Math.random() < 0.5 ? c.p[0] : c.p[3], 1, 90, 2.6, 0.3, 'dot', 0, a, 0.5);
          const gy = groundAt(s, nx);
          if (gy - ny < 50 && Math.random() < 0.5) {
            const right = Math.random() < 0.5;
            fx.burst(nx, gy - 1, c.muted, 1, 90 * (1 - (gy - ny) / 60), 2.4, 0.5, 'dot', -20, right ? -0.25 : Math.PI + 0.25, 0.5);
          }
        }
        if (ev.crashed) {
          fx.burst(s.x, s.y, c.accent, 16, 150, 4, 0.8, 'square', 240, -Math.PI / 2, Math.PI * 1.4);
          fx.burst(s.x, s.y, c.p[0], 12, 120, 3, 0.55, 'dot', 60);
          fx.burst(s.x, s.y, c.p[3], 8, 90, 2.5, 0.4, 'spark', 0);
          fx.ring(s.x, s.y, c.bad, 6, 46, 0.5, arena.lw * 1.5);
          fx.shake(6, 0.4);
          fx.flash(c.bad, 0.3, 0.35);
          sfx('boom');
          haptic(30);
          ctx.lives(s.lives, max);
        }
        if (ev.ring) {
          fx.ring(s.x, s.y, c.p[2], 8, 36, 0.4, arena.lw * 1.5);
          sfx('coin', { pitch: padsOpen(s) ? 7 : 3 });
          if (padsOpen(s)) fx.text(W / 2, 70, L('Pads open!', 'Plateformes ouvertes!'), c.good, 14, 1.2);
          ctx.score(s.bonus);
        }
        for (const p of ev.picked) {
          const col = p.type === 'gem' ? c.p[4] : c.good;
          fx.burst(p.x, p.y, col, 10, 110, 3, 0.45, 'spark', 0);
          fx.ring(p.x, p.y, col, 3, 20, 0.3, arena.lw);
          if (s.chain >= 2) comboPop(fx, p.x, p.y - 6, s.chain, col);
          else sfx('coin', { vol: 0.6 });
          ctx.score(s.bonus);
        }
        if (ev.tier && ev.reward) {
          comboTier(fx, ev.tier, c.p[4], REWARD_NAMES[ev.reward]());
          fx.ring(s.x, s.y, ev.reward === 'refill' ? c.good : c.p[4], 6, 40, 0.5, arena.lw * 1.5);
        }
        if (ev.shielded) {
          fx.ring(s.x, s.y, c.p[4], 8, 50, 0.45, arena.lw * 1.5);
          fx.burst(s.x, s.y, c.p[4], 14, 140, 3, 0.5, 'spark', 0);
          fx.shake(4, 0.3);
          sfx('hit');
          haptic(20);
        }
        if (ev.retry) {
          spawn = 0;
          fx.ring(s.x, s.y, c.accent, 2, 26, 0.4, arena.lw);
        }
        if (ev.landed) {
          const fy = s.y + FOOT_Y;
          fx.burst(s.x - 6, fy, c.muted, 8, 80, 2.6, 0.6, 'dot', -10, Math.PI, 0.5);
          fx.burst(s.x + 6, fy, c.muted, 8, 80, 2.6, 0.6, 'dot', -10, 0, 0.5);
          fx.ring(s.x, fy, c.good, 6, 60, 0.6, arena.lw * 1.5);
          for (const k of [2, 3, 4, 5]) fx.burst(s.x, s.y - 10, c.p[k], 6, 150, 3.5, 0.9, 'square', 200, -Math.PI / 2, Math.PI);
          fx.text(s.x, s.y - 28, `+${s.score}`, padColor(s.pad?.mult ?? 1), 18, 1.4);
          fx.flash(c.good, 0.22, 0.5);
          ctx.score(s.score);
          sfx('coin');
          arena.linger(1.6);
        }
        if (ev.over) arena.linger();
        status();
        draw();
        if (ev.landed) ctx.win();
        else if (ev.over) ctx.lose();
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        const name =
          k === 'arrowup' || k === 'w' || k === ' '
            ? 'up'
            : k === 'arrowleft' || k === 'a'
              ? 'left'
              : k === 'arrowright' || k === 'd'
                ? 'right'
                : '';
        if (!name) return false;
        if (e.type === 'keydown') keys.add(name);
        else keys.delete(name);
        syncKeys();
        return true;
      },
      destroy() {
        for (const [type, fn] of listeners) arena.canvas.removeEventListener(type, fn);
        arena.destroy();
      },
    };
  },
};

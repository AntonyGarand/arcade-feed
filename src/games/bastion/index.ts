import './style.css';
import { L, P } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { DX, DY, gestures, keyDir, type Point } from '../../kits/gesture/gesture';
import { haptic, sfx } from '../../kits/sound/sound';
import {
  CELL,
  cellX,
  cellY,
  creepColor,
  drawCoin,
  drawCreep,
  drawEnds,
  drawFlight,
  drawMap,
  drawRange,
  drawSpot,
  drawTower,
  H,
  TOP,
  towerColor,
  W,
  wx,
  wy,
} from './draw';
import { KIND_NAMES, PERK_NAMES, TOWER_NAMES } from './names';
import { colOf, COLS, rowOf, ROWS } from './map';
import {
  build,
  callBonus,
  callWave,
  canCall,
  createLevel,
  CREEPS,
  LIFE_POINTS,
  noEvents,
  refundOf,
  scoreOf,
  sell,
  step,
  STREAK_S,
  STREAK_TIERS,
  TOWER_TYPES,
  TOWERS,
  towerAt,
  upgrade,
  upgradeCost,
  type Events,
  type TowerType,
} from './rules';

/** Radius of a choice bubble (build, upgrade, sell). */
const BR = 16;

interface Bubble {
  x: number;
  y: number;
  act: 'build' | 'upgrade' | 'sell';
  type: TowerType;
  cost: number;
  ok: boolean;
}

/** A bolt or frost shot, drawn as a fading beam. */
interface Beam {
  x0: number;
  y0: number;
  x: number;
  y: number;
  t: number;
  type: TowerType;
}

export const bastion: GameDef = {
  id: 'bastion',
  get name() {
    return L('Bastion', 'Bastion');
  },
  get rules() {
    return L('Build towers on the spots to stop every wave.', 'Bâtissez des tours pour arrêter chaque vague.');
  },
  category: 'think',
  help: () => ({
    goal: L(
      'Hold the keep: survive every wave of creeps with at least one life left.',
      'Tenez le donjon : survivez à toutes les vagues avec au moins une vie.',
    ),
    steps: [
      L(
        'Creeps walk the road from their burrows to your keep. Each one that gets in costs a life (a boss costs 3).',
        'Les envahisseurs suivent le chemin, de leurs terriers jusqu’à votre donjon. Chacun qui entre vous coûte une vie (un chef, 3).',
      ),
      L(
        'Tap a build spot, then pick a tower: Bolt (quick, hits flyers), Frost (slows, ignores armour) or Mortar (blasts groups, ground only).',
        'Touchez un emplacement, puis choisissez une tour : Éclair (rapide, touche les volants), Givre (ralentit, ignore l’armure) ou Mortier (frappe les groupes, au sol seulement).',
      ),
      L(
        'Kills pay gold. Tap a tower to upgrade it (up to level 3) or sell it back.',
        'Chaque ennemi abattu rapporte de l’or. Touchez une tour pour l’améliorer (jusqu’au niveau 3) ou la revendre.',
      ),
      L(
        'Waves come on their own; Send wave (or Space) calls the next one early for bonus gold and points.',
        'Les vagues arrivent toutes seules; « Envoyer » (ou Espace) appelle la suivante plus tôt pour de l’or et des points en prime.',
      ),
      L(
        'Keyboard: arrows pick a spot, 1 / 2 / 3 build, U upgrades, X sells.',
        'Clavier : les flèches choisissent un emplacement, 1 / 2 / 3 bâtissent, U améliore, X vend.',
      ),
    ],
    tips: [
      L(
        `Score: 10 points per unit of threat stopped, ${LIFE_POINTS} per life left at the end and half your leftover gold.`,
        `Pointage : 10 points par unité de menace arrêtée, ${LIFE_POINTS} par vie restante à la fin et la moitié de l’or qui reste.`,
      ),
      L(
        `Kill streaks (kills under ${STREAK_S} s apart) unlock events: ${STREAK_TIERS[0]} kills pay a bounty, ${STREAK_TIERS[1]} overcharge every tower, ${STREAK_TIERS[2]} freeze the field and ${STREAK_TIERS[3]} call down meteors.`,
        `Les séries (moins de ${STREAK_S} s entre deux victimes) débloquent des événements : ${STREAK_TIERS[0]} rapportent une prime, ${STREAK_TIERS[1]} surchargent toutes les tours, ${STREAK_TIERS[2]} gèlent le terrain et ${STREAK_TIERS[3]} font pleuvoir des météores.`,
      ),
      L(
        'Armoured creeps shrug off weak hits: Frost and upgraded towers punch through.',
        'Les blindés encaissent les petits coups : le Givre et les tours améliorées passent à travers.',
      ),
      L(
        'Mortars can’t hit flyers, and flyers cut straight for the keep: keep a Bolt on their line.',
        'Les mortiers ne touchent pas les volants, qui foncent tout droit vers le donjon : gardez un Éclair sur leur trajet.',
      ),
    ],
  }),
  stars: (d) =>
    byLevel(d, [
      [900, 1080],
      [1150, 1420],
      [1300, 1600],
      [1850, 2350],
      [2700, 3450],
    ] as const),
  par: (d) => byLevel(d, [80, 95, 100, 125, 150]),
  pad: () => ({ right: [btn(' ', 'launch', L('Send wave', 'Envoyer'))] }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
    ctx.variant({ id: s.kind, name: kindName, blurb: kindBlurb });
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    const flyers = s.waves.some((w) => w.spawns.some((sp) => CREEPS[sp.type].air));
    /** Selected spot or tower cell (-1: none). */
    let sel = -1;
    let beams: Beam[] = [];
    /** Each creep's heading (radians), from its last two positions. */
    const heading = new Map<number, { x: number; y: number; dir: number }>();
    let keepHurt = 0;
    let shotSound = 0;
    let lastStatus = '';
    let lastScore = -1;
    let lastGold = s.gold;
    let goldPop = 0;
    let over = false;

    const send = { x: W - 104, y: 4, w: 100, h: TOP - 8 };

    function status() {
      const n = s.waves.length;
      const parts = [
        L(`Wave ${Math.min(n, Math.max(1, s.wave))}/${n}`, `Vague ${Math.min(n, Math.max(1, s.wave))}/${n}`),
        P(s.gold, ['gold', 'gold'], ['pièce', 'pièces']),
      ];
      if (s.wave < n && Number.isFinite(s.nextIn))
        parts.push(L(`next in ${Math.ceil(s.nextIn)} s`, `prochaine dans ${Math.ceil(s.nextIn)} s`));
      const text = parts.join(' · ');
      if (text !== lastStatus) ctx.status((lastStatus = text));
      const sc = scoreOf(s);
      if (sc !== lastScore) ctx.score((lastScore = sc));
    }

    /** The choices shown over the selected spot or tower. */
    function bubbles(): Bubble[] {
      if (sel < 0) return [];
      const t = towerAt(s, sel);
      const list: Omit<Bubble, 'x' | 'y'>[] = t
        ? [
            { act: 'upgrade', type: t.type, cost: upgradeCost(t), ok: s.gold >= upgradeCost(t) },
            { act: 'sell', type: t.type, cost: refundOf(t), ok: true },
          ]
        : TOWER_TYPES.map((type) => ({ act: 'build', type, cost: TOWERS[type].cost[0], ok: s.gold >= TOWERS[type].cost[0] }));
      const gap = BR * 2 + 6;
      const y = cellY(sel) + (rowOf(sel) >= 2 ? -1 : 1) * CELL * 1.05;
      let x0 = cellX(sel) - ((list.length - 1) * gap) / 2;
      x0 = Math.max(BR + 3, Math.min(W - BR - 3 - (list.length - 1) * gap, x0));
      return list.map((b, k) => ({ ...b, x: x0 + k * gap, y }));
    }

    function act(b: Bubble) {
      const x = cellX(sel);
      const y = cellY(sel);
      const c = arena.colors;
      if (!b.ok) {
        sfx('error');
        fx.text(b.x, b.y - BR - 4, Number.isFinite(b.cost) ? L(`${b.cost} gold`, `${b.cost} pièces`) : L('Max', 'Max'), c.bad, 11, 0.7);
        return;
      }
      if (b.act === 'build' && build(s, sel, b.type)) {
        sfx('hit');
        fx.burst(x, y + 8, c.muted, 10, 80, 3, 0.4, 'square', 200);
        fx.ring(x, y, towerColor(arena, b.type), 6, CELL * 0.8, 0.35, arena.lw);
        fx.text(x, y - 18, TOWER_NAMES[b.type](), towerColor(arena, b.type), 11, 0.7);
        sel = -1;
      } else if (b.act === 'upgrade' && upgrade(s, sel)) {
        sfx('power', { vol: 0.5, pitch: towerAt(s, sel)!.lvl * 2 });
        fx.burst(x, y, towerColor(arena, b.type), 14, 110, 3, 0.5, 'spark', 0);
        fx.ring(x, y, c.p[3], 6, CELL, 0.4, arena.lw);
      } else if (b.act === 'sell') {
        const back = sell(s, sel);
        sfx('coin');
        fx.burst(x, y, c.p[3], 10, 90, 3, 0.5, 'dot', 160);
        fx.text(x, y - 14, `+${back}`, c.p[3], 12);
        sel = -1;
      }
      status();
    }

    function call() {
      const ev = noEvents();
      const bonus = callWave(s, ev);
      if (!bonus) {
        sfx('error', { vol: 0.5 });
        return;
      }
      if (bonus > 1) fx.text(send.x + send.w / 2, TOP + 12, `+${bonus}`, arena.colors.p[3], 13);
      react(ev);
      status();
    }

    /** Move the selection to the nearest spot in a direction (keyboard). */
    function moveSel(dir: 0 | 1 | 2 | 3) {
      const spots = s.level.spots;
      if (sel < 0) {
        sel = spots.reduce((a, b) =>
          Math.hypot(colOf(b) - COLS / 2, rowOf(b) - ROWS / 2) < Math.hypot(colOf(a) - COLS / 2, rowOf(a) - ROWS / 2) ? b : a,
        );
        sfx('tick');
        return;
      }
      let best = -1;
      let bestD = Infinity;
      for (const sp of spots) {
        const dx = colOf(sp) - colOf(sel);
        const dy = rowOf(sp) - rowOf(sel);
        const along = dx * DX[dir] + dy * DY[dir];
        if (along <= 0) continue;
        const d = along + Math.abs(dx * DY[dir] - dy * DX[dir]) * 2;
        if (d < bestD) {
          bestD = d;
          best = sp;
        }
      }
      if (best >= 0) {
        sel = best;
        sfx('tick');
      }
    }

    function tap(p: Point) {
      for (const b of bubbles())
        if (Math.hypot(p.x - b.x, p.y - b.y) <= BR + 5) {
          act(b);
          return;
        }
      if (p.y < TOP) {
        if (p.x >= send.x - 4) call();
        return;
      }
      const cell = Math.floor((p.y - TOP) / CELL) * COLS + Math.floor(p.x / CELL);
      if (s.level.spots.includes(cell) && cell !== sel) {
        sel = cell;
        sfx('tick');
      } else sel = -1;
    }

    /** Juice for what happened this step. */
    function react(ev: Events) {
      const c = arena.colors;
      for (const sh of ev.shots) {
        if (sh.type !== 'splash') beams.push({ x0: wx(sh.x0), y0: wy(sh.y0) - 8, x: wx(sh.x), y: wy(sh.y), t: 0, type: sh.type });
        if (arena.time - shotSound > 0.07) {
          shotSound = arena.time;
          sfx('shoot', { vol: sh.type === 'splash' ? 0.35 : 0.2, pitch: sh.type === 'bolt' ? 5 : sh.type === 'frost' ? 9 : -5 });
        }
      }
      for (const b of ev.booms) {
        const x = wx(b.x);
        const y = wy(b.y);
        fx.ring(x, y, c.p[0], 4, b.r * CELL, 0.3, arena.lw * 1.2);
        fx.burst(x, y, c.p[0], 8, 90, 3, 0.35, 'dot', 120);
        sfx('boom', { vol: 0.3, pitch: 4 });
      }
      for (const k of ev.kills) {
        const x = wx(k.x);
        const y = wy(k.y);
        const col = creepColor(arena, k.type);
        fx.burst(x, y, col, k.type === 'boss' ? 30 : 10, k.type === 'boss' ? 180 : 110, 3, 0.5, 'square', 200);
        fx.text(x, y - 12, `+${k.gold}`, c.p[3], 11, 0.6);
        sfx('pop', { pitch: k.type === 'boss' ? -6 : k.type === 'swift' ? 4 : 0, vol: 0.55 });
        if (k.type === 'boss') {
          fx.shake(5, 0.4);
          haptic(50);
        }
      }
      if (ev.streak >= 2 && ev.kills.length) {
        const k = ev.kills.at(-1)!;
        comboPop(fx, wx(k.x), wy(k.y) - 14, ev.streak, c.p[3]);
      }
      if (ev.perk) {
        comboTier(fx, ev.tier, c.p[3], PERK_NAMES[ev.perk]());
        if (ev.perk === 'freeze') fx.flash(c.p[5], 0.3, 0.6);
        if (ev.perk === 'meteor') {
          for (const cr of s.creeps) fx.burst(wx(cr.x), wy(cr.y), c.p[0], 14, 150, 3.5, 0.6, 'spark', 100);
          fx.flash(c.p[0], 0.3, 0.5);
          sfx('boom');
          haptic(60);
        }
        if (ev.perk === 'bounty') fx.text(W / 2, H / 2 + 26, PERK_NAMES.bounty(), c.p[3], 13);
      }
      for (const lk of ev.leaks) {
        keepHurt = 0.5;
        fx.shake(4 + lk.lives * 2, 0.3);
        fx.flash(c.bad, 0.2, 0.35);
        fx.burst(cellX(s.level.exit), cellY(s.level.exit), c.bad, 12, 110, 3, 0.5);
        ctx.lives(s.lives, s.maxLives);
      }
      if (ev.waveStarted >= 0) {
        const n = s.waves.length;
        const last = ev.waveStarted === n - 1;
        const title = ev.boss
          ? L('Boss wave!', 'Vague du chef!')
          : last
            ? L('Final wave!', 'Dernière vague!')
            : L(`Wave ${ev.waveStarted + 1}`, `Vague ${ev.waveStarted + 1}`);
        const sub = ev.shifted
          ? L('The road shifts!', 'Le chemin change!')
          : P(n - ev.waveStarted - 1, ['wave after this', 'waves after this'], ['vague après celle-ci', 'vagues après celle-ci']);
        fx.banner(title, ev.boss ? c.bad : c.accent, sub, 1.4);
        sfx(ev.boss ? 'boom' : 'jump', { vol: 0.6 });
        if (ev.boss) haptic(40);
      }
      if (ev.cleared >= 0 && !ev.won) {
        sfx('coin', { pitch: 4 });
        fx.text(cellX(s.level.exit), cellY(s.level.exit) - 30, `+${ev.clearGold}`, c.p[3], 14);
      }
    }

    function drawHud(g: CanvasRenderingContext2D) {
      const c = arena.colors;
      g.fillStyle = c.cell;
      g.fillRect(0, 0, W, TOP);
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.6;
      g.beginPath();
      g.moveTo(0, TOP);
      g.lineTo(W, TOP);
      g.stroke();
      g.textBaseline = 'middle';
      // Gold.
      drawCoin(arena, g, 14, TOP / 2, 7);
      const pop = goldPop > 0 ? 1 + goldPop * 0.4 : 1;
      g.fillStyle = c.fg;
      g.font = `700 ${Math.round(14 * pop)}px ${arena.family}`;
      g.textAlign = 'left';
      g.fillText(String(s.gold), 26, TOP / 2 + 1);
      // Wave count, with the streak meter under it.
      const n = s.waves.length;
      g.textAlign = 'center';
      g.font = `600 12px ${arena.family}`;
      g.fillStyle = c.muted;
      g.fillText(
        L(`Wave ${Math.min(n, Math.max(1, s.wave))}/${n}`, `Vague ${Math.min(n, Math.max(1, s.wave))}/${n}`),
        W / 2 - 18,
        TOP / 2 + 1,
      );
      if (s.streak.count >= 2) {
        g.fillStyle = c.p[3];
        g.fillRect(W / 2 - 58, TOP - 5, 80 * s.streak.heat, 2.5);
      }
      // Send wave button: shows the early-call bonus, or a countdown to the next wave.
      const can = canCall(s);
      g.globalAlpha = can ? 1 : 0.45;
      arena.box(g, send.x, send.y, send.w, send.h, can ? c.accent : c.cellAlt, 6, can);
      if (can && Number.isFinite(s.nextIn)) {
        const k = Math.max(0, Math.min(1, s.nextIn / 12));
        g.fillStyle = alpha(c.ink, 0.15);
        g.fillRect(send.x + 2, send.y + send.h - 4, (send.w - 4) * k, 2.5);
      }
      g.fillStyle = can ? c.ink : c.muted;
      g.font = `700 11px ${arena.family}`;
      const bonus = callBonus(s);
      const label =
        s.wave >= n
          ? L('Last wave', 'Dernière')
          : can
            ? bonus
              ? `▶ ${L('Send', 'Envoyer')} +${bonus}`
              : `▶ ${L('Send', 'Envoyer')}`
            : L('Incoming', 'En approche');
      g.fillText(label, send.x + send.w / 2, send.y + send.h / 2 + 1);
      g.globalAlpha = 1;
    }

    function drawBubble(g: CanvasRenderingContext2D, b: Bubble) {
      const c = arena.colors;
      g.globalAlpha = b.ok ? 1 : 0.5;
      const col = b.act === 'sell' ? c.p[3] : b.act === 'upgrade' ? c.good : towerColor(arena, b.type);
      arena.box(g, b.x - BR, b.y - BR, BR * 2, BR * 2, c.cell, BR, true);
      g.strokeStyle = col;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(b.x, b.y, BR - 3, 0, Math.PI * 2);
      g.stroke();
      if (b.act === 'build')
        drawTower(arena, g, { cell: 0, type: b.type, lvl: 1, cool: 0, angle: -Math.PI / 2, fired: 9, spent: 0 }, b.x, b.y + 2, 0.55);
      else if (b.act === 'upgrade') {
        g.fillStyle = Number.isFinite(b.cost) ? c.good : c.muted;
        g.beginPath();
        g.moveTo(b.x, b.y - 9);
        g.lineTo(b.x + 8, b.y);
        g.lineTo(b.x + 3, b.y);
        g.lineTo(b.x + 3, b.y + 8);
        g.lineTo(b.x - 3, b.y + 8);
        g.lineTo(b.x - 3, b.y);
        g.lineTo(b.x - 8, b.y);
        g.closePath();
        g.fill();
      } else drawCoin(arena, g, b.x, b.y, 8);
      // Cost tag.
      const tag = b.act === 'sell' ? `+${b.cost}` : Number.isFinite(b.cost) ? String(b.cost) : L('max', 'max');
      g.font = `700 10px ${arena.family}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const tw = g.measureText(tag).width + 8;
      arena.box(g, b.x - tw / 2, b.y + BR - 4, tw, 13, b.ok ? c.p[3] : c.cellAlt, 4, false);
      g.fillStyle = c.coal;
      g.fillText(tag, b.x, b.y + BR + 2.5);
      g.globalAlpha = 1;
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      drawMap(arena, g, s);
      if (flyers) drawFlight(arena, g, s);
      drawEnds(arena, g, s, keepHurt);
      const cheapest = Math.min(...TOWER_TYPES.map((t) => TOWERS[t].cost[0]));
      for (const sp of s.level.spots) if (!towerAt(s, sp)) drawSpot(arena, g, sp, s.gold >= cheapest && !over, sp === sel);
      // The selected tower's (or the hovered spot's first tower's) reach.
      const selT = sel >= 0 ? towerAt(s, sel) : undefined;
      if (selT) drawRange(arena, g, cellX(sel), cellY(sel), selT.type, selT.lvl);
      // Creeps on the ground, towers, then flyers above them.
      for (const cr of s.creeps) if (!CREEPS[cr.type].air) drawCreep(arena, g, cr, heading.get(cr.id)?.dir ?? 0, s.freeze > 0);
      for (const t of s.towers) drawTower(arena, g, t, cellX(t.cell), cellY(t.cell), 1, s.overcharge > 0);
      for (const cr of s.creeps) if (CREEPS[cr.type].air) drawCreep(arena, g, cr, heading.get(cr.id)?.dir ?? 0, s.freeze > 0);
      // Shots.
      g.lineCap = 'round';
      for (const b of beams) {
        const k = 1 - b.t / 0.12;
        g.strokeStyle = alpha(towerColor(arena, b.type), k);
        g.lineWidth = b.type === 'bolt' ? 2.6 : 3.4;
        g.beginPath();
        g.moveTo(b.x0, b.y0);
        if (b.type === 'bolt') {
          // A zigzag spark.
          const mx = (b.x0 + b.x) / 2 + (b.y - b.y0) * 0.12;
          const my = (b.y0 + b.y) / 2 - (b.x - b.x0) * 0.12;
          g.lineTo(mx, my);
        }
        g.lineTo(b.x, b.y);
        g.stroke();
      }
      g.lineCap = 'butt';
      for (const sh of s.shells) {
        const k = Math.min(1, sh.t / 0.45);
        arena.ball(g, wx(sh.x), wy(sh.y) - Math.sin(k * Math.PI) * CELL * 0.9, 4.5, c.coal, false);
      }
      if (s.overcharge > 0) {
        g.strokeStyle = alpha(c.p[3], 0.4 + 0.3 * Math.sin(arena.time * 12));
        g.lineWidth = 3;
        g.strokeRect(1.5, TOP + 1.5, W - 3, H - TOP - 3);
      }
      if (s.freeze > 0) {
        g.fillStyle = alpha(c.p[5], 0.1 * Math.min(1, s.freeze));
        g.fillRect(0, TOP, W, H - TOP);
      }
      for (const b of bubbles()) drawBubble(g, b);
      drawHud(g);
      arena.overlay(g);
    }

    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: 10,
      onTap: tap,
    });

    ctx.lives(s.lives, s.maxLives);
    status();
    return {
      draw,
      frame(dt) {
        const ev = step(s, dt);
        arena.update(dt);
        keepHurt = Math.max(0, keepHurt - dt);
        goldPop = Math.max(0, goldPop - dt * 3);
        if (s.gold > lastGold) goldPop = 1;
        lastGold = s.gold;
        for (const b of beams) b.t += dt;
        beams = beams.filter((b) => b.t < 0.12);
        for (const cr of s.creeps) {
          const h = heading.get(cr.id);
          if (!h) heading.set(cr.id, { x: cr.x, y: cr.y, dir: Math.PI / 2 });
          else if (Math.hypot(cr.x - h.x, cr.y - h.y) > 0.02) {
            h.dir = Math.atan2(cr.y - h.y, cr.x - h.x);
            h.x = cr.x;
            h.y = cr.y;
          }
        }
        if (heading.size > s.creeps.length * 2 + 20)
          for (const id of heading.keys()) if (!s.creeps.some((cr) => cr.id === id)) heading.delete(id);
        react(ev);
        if (ev.won || ev.lost) {
          over = true;
          sel = -1;
          const c = arena.colors;
          if (ev.won) {
            const x = cellX(s.level.exit);
            const y = cellY(s.level.exit);
            fx.banner(
              L('The keep holds!', 'Le donjon tient bon!'),
              c.good,
              L(`+${s.endPts} for lives and gold`, `+${s.endPts} pour les vies et l’or`),
              1.6,
            );
            for (let k = 0; k < 6; k++) fx.burst(x, y - 10, c.p[k % 8], 8, 160, 3.5, 0.9, 'square', 180);
            fx.flash(c.good, 0.2, 0.5);
          } else {
            fx.shake(7, 0.5);
            fx.flash(c.bad, 0.3, 0.5);
          }
          arena.linger(1.6);
        }
        status();
        draw();
        if (ev.won) ctx.win();
        else if (ev.lost) ctx.lose();
      },
      onKey(e) {
        const down = e.type === 'keydown';
        const dir = keyDir(e.key);
        if (dir !== -1) {
          if (down) moveSel(dir);
          return true;
        }
        const k = e.key.toLowerCase();
        if (k === ' ' || k === 'n' || k === 'enter') {
          if (down && !e.repeat) call();
          return true;
        }
        const pick = ['1', '2', '3'].indexOf(k);
        if (pick >= 0 || k === 'u' || k === 'x') {
          if (!down || e.repeat || sel < 0) return true;
          const want = pick >= 0 ? (towerAt(s, sel) ? null : ('build' as const)) : k === 'u' ? ('upgrade' as const) : ('sell' as const);
          const b = bubbles().find((bb) => bb.act === want && (pick < 0 || bb.type === TOWER_TYPES[pick]));
          if (b) act(b);
          return true;
        }
        return false;
      },
      destroy() {
        stopGestures();
        arena.destroy();
      },
    };
  },
};

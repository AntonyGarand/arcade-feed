import './style.css';
import { L } from '../../core/i18n';
import { aimUpDown, btn, power } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { mix } from '../../kits/arena/color';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { gestures, type Point } from '../../kits/gesture/gesture';
import { haptic, sfx } from '../../kits/sound/sound';
import { drawArrow, drawBalloons, drawRoof, drawWall, drawWind } from './draw';
import {
  aimPath,
  ARROW_LEN,
  arrowsFor,
  BALLOON_PTS,
  BALLOON_R,
  BOW,
  createLevel,
  current,
  GROUND,
  guided,
  H,
  mult,
  RINGS,
  STREAK_MIN,
  STREAK_TIERS,
  setAim,
  shoot,
  step,
  targetX,
  targetY,
  W,
  wind,
  WIND_STEP,
  type Reward,
} from './rules';
import { twistName, variantId, variantText } from './text';

const REWARD_NAMES: Record<Reward, () => string> = {
  guide: () => L('Wind guide!', 'Guide du vent!'),
  double: () => L('Points ×2!', 'Points ×2!'),
  extra: () => L('Bonus arrow!', 'Flèche en prime!'),
};

/** Drag length (world units) for a full draw. */
const PULL_MAX = 120;
const FONT = "'Space Grotesk Variable', system-ui, sans-serif";

export const archery: GameDef = {
  id: 'archery',
  get name() {
    return L('Archery', 'Tir à l’arc');
  },
  get rules() {
    return L('Mind the wind and hit the bullseye.', 'Tenez compte du vent et visez le centre.');
  },
  category: 'aim',
  help: () => ({
    goal: L(
      'Score the points shown with the arrows you have. Rings pay 10, 8, 6, 4 and 2.',
      'Marquez les points demandés avec les flèches que vous avez. Les anneaux valent 10, 8, 6, 4 et 2.',
    ),
    steps: [
      L(
        'Shoot at the marked target; with several targets, they take turns.',
        'Tirez sur la cible marquée; s’il y en a plusieurs, elles passent à tour de rôle.',
      ),
      L(
        'Arrows drop with gravity and drift with the wind: the flag shows its side and strength, new for every arrow.',
        'Les flèches tombent et dérivent au vent : le drapeau montre son sens et sa force, différents à chaque flèche.',
      ),
      L(
        'The dotted guide only shows the start of the flight, without the wind. Some targets move.',
        'Le guide pointillé ne montre que le début du vol, sans le vent. Certaines cibles bougent.',
      ),
      L(
        `Ranges vary: balloons to pop on the way (+${BALLOON_PTS}), a palisade to lob over, low branches to shoot under, gusts, targets that slide or swing, a shot clock.`,
        `Les champs varient : des ballons à crever au passage (+${BALLOON_PTS}), une palissade à franchir, des branches basses, des rafales, des cibles qui glissent ou se balancent, un chrono.`,
      ),
      L(
        'Drag back from anywhere to draw and aim (the arrow flies the other way), release to shoot.',
        'Glissez vers l’arrière n’importe où pour bander l’arc et viser (la flèche part à l’opposé), relâchez pour tirer.',
      ),
      L(
        'Keyboard: ↑ ↓ to aim, ← → for power, Space to shoot, P to pause.',
        'Clavier : ↑ ↓ pour viser, ← → pour la puissance, Espace pour tirer, P pour la pause.',
      ),
    ],
    tips: [
      L(
        'Wind blowing towards the target carries the arrow further: aim a little lower.',
        'Un vent vers la cible porte la flèche plus loin : visez un peu plus bas.',
      ),
      L('A flatter, faster shot gives the wind less time to act.', 'Un tir plus tendu et plus fort laisse moins de prise au vent.'),
      L(
        'From Expert up, a twist stacks on top: heavier arrows, smaller faces, gusts, a shot clock or bobbing targets.',
        'Dès Expert, un défi s’ajoute : flèches plus lourdes, cibles plus petites, rafales, chrono ou cibles qui bougent.',
      ),
      L(
        `Hit the ${STREAK_MIN}-ring or better in a row: ${STREAK_TIERS[0]} unlock a guide that shows the wind, ${STREAK_TIERS[1]} double your points, ${STREAK_TIERS[2]} earn a bonus arrow. A weaker shot ends the streak.`,
        `Touchez l’anneau de ${STREAK_MIN} ou mieux d’affilée : ${STREAK_TIERS[0]} débloquent un guide qui montre le vent, ${STREAK_TIERS[1]} doublent vos points, ${STREAK_TIERS[2]} donnent une flèche en prime. Un tir plus faible brise la série.`,
      ),
    ],
  }),
  // The streak's double points and bonus arrow lift a sharp run well above the goal: three stars need
  // most arrows in the 6-ring or better, the streak kept going (at Master, nearly every arrow of 6).
  stars: (d) =>
    byLevel(d, [
      [55, 88],
      [62, 100],
      [66, 104],
      [70, 104],
      [72, 96],
    ] as const),
  par: (d) => arrowsFor(d) * 6 + 8,
  pad: () => ({ left: aimUpDown(), right: [...power('ArrowLeft', 'ArrowRight'), btn(' ', 'fire', L('Shoot', 'Tirer'))] }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const v = variantText(s);
    ctx.variant({ id: variantId(s), name: L(...v.name), blurb: L(...v.blurb) });
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    /** When each arrow stuck (arena time), for its quiver. */
    const stuckAt = new WeakMap<object, number>();
    /** Recent positions of the arrow in flight. */
    let trail: Point[] = [];
    /** Pointer drag in progress: where it started and where it is. */
    let drag: { from: Point; to: Point } | null = null;
    /** Impact wobble of the last target hit. */
    let shake = 0;
    let shaken = -1;
    let ended = false;

    const status = () =>
      ctx.status(
        [
          `${L('Points', 'Points')} ${s.score}/${s.goal}`,
          `${L('arrow', 'flèche')} ${Math.min(s.shot + 1, s.arrows)}/${s.arrows}`,
          s.streak > 1 ? L(`streak ${s.streak}`, `série ${s.streak}`) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      // Sky and ground: a grass strip over the earth.
      arena.field(g, 0, 0, W, GROUND, 25, 0, false);
      const w = s.phase === 'done' ? 0 : wind(s);
      drawWind(arena, g, w);
      g.fillStyle = mix(c.p[7], c.cellAlt, 0.55);
      g.fillRect(0, GROUND, W, H - GROUND);
      g.fillStyle = mix(c.p[7], c.cellAlt, 0.2);
      g.fillRect(0, GROUND, W, 7);
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.8;
      g.beginPath();
      g.moveTo(0, GROUND);
      g.lineTo(W, GROUND);
      g.stroke();

      // Targets: a face seen at an angle (rings as ellipses) on a stand; the current one is marked.
      const cur = current(s);
      const ringFill = ringFills();
      for (const [i, t] of s.targets.entries()) {
        const y = targetY(s, t) + (i === shaken ? Math.sin(shake * 40) * shake * 3 : 0);
        const x = targetX(s, t);
        const live = i === cur && s.phase !== 'done';
        g.globalAlpha = live || s.phase === 'done' ? 1 : 0.35;
        if (t.amp && !t.rope) {
          g.strokeStyle = c.muted;
          g.lineWidth = 1;
          g.setLineDash([3, 4]);
          g.beginPath();
          g.moveTo(x + t.r * 0.7, t.y - t.amp);
          g.lineTo(x + t.r * 0.7, t.y + t.amp);
          g.stroke();
          g.setLineDash([]);
        }
        // Easel legs (a bobbing target slides on a pole, a rail target rides a track, a pendulum hangs
        // from a beam), then the straw back and the face.
        g.strokeStyle = c.ink;
        g.lineCap = 'round';
        if (t.rope) {
          const px = t.x;
          const py = t.y - t.rope;
          g.lineWidth = arena.lw * 1.4;
          g.beginPath();
          g.moveTo(px - 12, py);
          g.lineTo(px + 12, py);
          g.stroke();
          g.lineWidth = arena.lw * 0.6;
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(x + 2, y - t.r);
          g.stroke();
        } else if (t.sx) {
          g.strokeStyle = c.muted;
          g.lineWidth = arena.lw * 0.8;
          g.beginPath();
          g.moveTo(t.x - t.sx - 6, GROUND - 2);
          g.lineTo(t.x + t.sx + 10, GROUND - 2);
          g.stroke();
          g.strokeStyle = c.ink;
          g.lineWidth = arena.lw;
          g.beginPath();
          g.moveTo(x + 3, y);
          g.lineTo(x + 3, GROUND - 2);
          g.stroke();
          arena.disc(g, x + 3, GROUND - 3, 3, c.cell);
        } else if (t.amp) {
          g.lineWidth = arena.lw;
          g.beginPath();
          g.moveTo(x + 3, y);
          g.lineTo(x + 3, GROUND);
          g.moveTo(x - 7, GROUND);
          g.lineTo(x + 13, GROUND);
          g.stroke();
        } else {
          g.lineWidth = arena.lw * 1.2;
          g.beginPath();
          g.moveTo(x + 3, y + t.r * 0.5);
          g.lineTo(x - 10, GROUND);
          g.moveTo(x + 3, y + t.r * 0.5);
          g.lineTo(x + 14, GROUND);
          g.stroke();
        }
        g.lineCap = 'butt';
        const face = 0.46;
        g.fillStyle = arena.tone(c.p[3]).lo;
        g.strokeStyle = c.ink;
        g.lineWidth = arena.lw * 0.8;
        g.beginPath();
        g.ellipse(x + 4, y, t.r * face, t.r, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        for (let k = RINGS.length; k >= 1; k--) {
          const ry = (t.r * k) / RINGS.length;
          g.fillStyle = ringFill[k - 1];
          g.strokeStyle = k === RINGS.length ? c.ink : mix(c.coal, c.paper, 0.45);
          g.lineWidth = k === RINGS.length ? arena.lw * 0.8 : arena.lw * 0.35;
          g.beginPath();
          g.ellipse(x, y, Math.max(2, ry * face), ry, 0, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
        for (const a of s.stuck) if (a.t === i) drawArrow(arena, g, x, y + a.y, a.a + wobble(a));
        if (live) {
          const bob = Math.sin(arena.time * 5) * 2;
          g.fillStyle = c.accent;
          g.strokeStyle = c.ink;
          g.lineWidth = arena.lw * 0.6;
          g.beginPath();
          g.moveTo(x - 8, y - t.r - 19 + bob);
          g.lineTo(x + 8, y - t.r - 19 + bob);
          g.lineTo(x, y - t.r - 8 + bob);
          g.closePath();
          g.fill();
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      drawWall(arena, g, s);
      drawRoof(arena, g, s);
      drawBalloons(arena, g, s);
      for (const a of s.stuck) if (a.t < 0) drawArrow(arena, g, a.x, a.y, a.a + wobble(a));

      // Aim guide: dots fading out along the first stretch of the flight (longer, bent by the wind and
      // in the accent colour while the streak's wind guide is on).
      if (s.phase === 'aim') {
        const path = aimPath(s);
        const g2 = guided(s);
        g.fillStyle = g2 ? c.accent : c.fg;
        for (const [i, p] of path.entries())
          if (i % 2 === 0) {
            g.globalAlpha = 0.85 * (1 - i / (path.length + 2));
            g.beginPath();
            g.arc(p.x, p.y, g2 ? 2.6 : 2.2, 0, Math.PI * 2);
            g.fill();
          }
        g.globalAlpha = 1;
      }

      // The arrow's trail in flight.
      if (s.phase === 'flight' && trail.length > 1) {
        g.strokeStyle = arena.tone(c.accent).glow;
        g.lineWidth = 3;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(trail[0].x, trail[0].y);
        for (const p of trail) g.lineTo(p.x, p.y);
        g.stroke();
        g.lineCap = 'butt';
      }

      // The archer: legs, body, head, arms, and the bow turned to the aim with the string drawn back.
      const ca = Math.cos(s.angle);
      const sa = -Math.sin(s.angle);
      const hip = { x: BOW.x - 14, y: GROUND - 30 };
      const shoulder = { x: hip.x, y: BOW.y - 4 };
      const drawn = s.phase === 'aim' ? s.power : 0;
      const nock = { x: BOW.x - ca * (4 + drawn * 14), y: BOW.y - sa * (4 + drawn * 14) };
      g.strokeStyle = c.ink;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.lineWidth = 4.5;
      g.beginPath();
      g.moveTo(hip.x - 7, GROUND);
      g.lineTo(hip.x, hip.y);
      g.lineTo(hip.x + 8, GROUND);
      g.moveTo(hip.x, hip.y);
      g.lineTo(shoulder.x, shoulder.y);
      g.stroke();
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(shoulder.x, shoulder.y);
      g.lineTo(BOW.x, BOW.y);
      g.moveTo(shoulder.x, shoulder.y);
      g.lineTo(nock.x, nock.y);
      g.stroke();
      arena.ball(g, hip.x, BOW.y - 17, 7.5, c.accent);
      const tipA = { x: BOW.x + ca * 3 - sa * 22, y: BOW.y + sa * 3 + ca * 22 };
      const tipB = { x: BOW.x + ca * 3 + sa * 22, y: BOW.y + sa * 3 - ca * 22 };
      g.strokeStyle = c.ink;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(tipA.x, tipA.y);
      g.lineTo(nock.x, nock.y);
      g.lineTo(tipB.x, tipB.y);
      g.stroke();
      g.beginPath();
      g.moveTo(tipA.x, tipA.y);
      g.quadraticCurveTo(BOW.x + ca * 16, BOW.y + sa * 16, tipB.x, tipB.y);
      g.lineWidth = 5;
      g.stroke();
      g.lineWidth = 2.6;
      g.strokeStyle = c.p[3];
      g.stroke();
      g.lineCap = 'butt';
      if (s.phase === 'aim') drawArrow(arena, g, nock.x + ca * ARROW_LEN, nock.y + sa * ARROW_LEN, -s.angle);
      if (s.phase === 'flight') drawArrow(arena, g, s.ax, s.ay, Math.atan2(s.vy, s.vx));

      // Power gauge by the archer: fills as the bow is drawn, red near full draw.
      const gh = 84;
      const gy = BOW.y - gh + 6;
      arena.box(g, 6, gy, 11, gh, c.cell, 3, false);
      const pw = s.phase === 'aim' ? s.power : 0;
      const ph = (gh - 4) * pw;
      if (ph > 0) {
        g.fillStyle = pw > 0.85 ? c.bad : c.accent;
        g.beginPath();
        g.roundRect(8, gy + gh - 2 - ph, 7, ph, 2);
        g.fill();
      }

      // Tally: one box per arrow with its points, and a bar towards the goal under it.
      g.font = `700 11px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let i = 0; i < s.arrows; i++) {
        const x = 8 + i * 25;
        const pts = s.hits[i];
        const now = i === s.shot && s.phase !== 'done';
        arena.box(g, x, 8, 21, 21, now ? c.accent : pts ? c.cell : c.cellAlt, 3, now);
        if (pts != null) {
          g.fillStyle = pts ? c.fg : c.muted;
          g.fillText(pts ? String(pts) : '×', x + 10.5, 19);
        }
      }
      const bw = s.arrows * 25 - 4;
      const done = Math.min(1, s.score / s.goal);
      arena.box(g, 8, 34, bw, 8, c.cellAlt, 4, false);
      if (done > 0) {
        g.fillStyle = done >= 1 ? c.good : c.accent;
        g.beginPath();
        g.roundRect(9.5, 35.5, (bw - 3) * done, 5, 2.5);
        g.fill();
      }
      g.fillStyle = c.fg;
      g.font = `700 11px ${FONT}`;
      g.textAlign = 'left';
      g.fillText(`${s.score}/${s.goal}`, 13 + bw, 38.5);

      // Streak meter under the tally: one pip per good shot towards the next reward, and the rewards on.
      if (s.streak > 0 && s.phase !== 'done') {
        const next = STREAK_TIERS.find((t) => t > s.streak) ?? STREAK_TIERS.at(-1)!;
        for (let i = 0; i < next; i++) {
          arena.disc(g, 13 + i * 11, 52, 3.8, i < s.streak ? c.accent : c.cellAlt);
        }
        const tags = [guided(s) ? L('wind guide', 'guide du vent') : '', mult(s) > 1 ? '×2' : ''].filter(Boolean).join(' · ');
        if (tags) {
          g.fillStyle = mult(s) > 1 ? c.accent : c.fg;
          g.font = `800 10px ${FONT}`;
          g.fillText(tags, 13 + next * 11, 52.5);
        }
      }

      // Wind flag: side and strength (in steps), fresh for every arrow.
      const fx0 = W - 40;
      g.strokeStyle = c.ink;
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(fx0, 8);
      g.lineTo(fx0, 46);
      g.stroke();
      const len = 8 + Math.min(28, Math.abs(w) / 4);
      const dir = w >= 0 ? 1 : -1;
      const wave = Math.sin(arena.time * (4 + Math.abs(w) / 20)) * 2.5;
      g.fillStyle = c.accent;
      g.lineWidth = arena.lw * 0.6;
      g.beginPath();
      g.moveTo(fx0, 9);
      g.quadraticCurveTo(fx0 + (dir * len) / 2, 9 + wave, fx0 + dir * len, 15 + wave);
      g.quadraticCurveTo(fx0 + (dir * len) / 2, 22 + wave, fx0, 23);
      g.closePath();
      g.fill();
      g.stroke();
      const steps = Math.round(Math.abs(w) / WIND_STEP);
      arena.box(g, fx0 - 24, 50, 48, 18, c.cell, 4, false);
      g.fillStyle = c.fg;
      g.font = `800 12px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(steps ? `${dir > 0 ? '→' : '←'} ${steps}` : L('calm', 'calme'), fx0, 59.5);
      // The twist stacked on this range (Expert and Master), under the wind box.
      if (s.twist) {
        g.fillStyle = c.muted;
        g.font = `700 10px ${FONT}`;
        g.textAlign = 'right';
        g.fillText(L(...twistName(s.twist)), W - 8, 80);
      }
      // Shot clock: a bar in the ground strip that drains while you aim, red near the end.
      if (s.clock && s.phase !== 'done') {
        const k = s.phase === 'aim' ? s.left / s.clock : 1;
        const bx = 30;
        const cw = W - bx - 10;
        const by = GROUND + 20;
        arena.box(g, bx, by, cw, 10, c.cellAlt, 5, false);
        if (k > 0) {
          g.fillStyle = k < 0.3 ? c.bad : c.accent;
          g.beginPath();
          g.roundRect(bx + 1.5, by + 1.5, (cw - 3) * k, 7, 3.5);
          g.fill();
        }
        g.fillStyle = c.fg;
        g.font = `800 11px ${FONT}`;
        g.textAlign = 'center';
        g.fillText('⏱', 18, by + 5.5);
      }
      g.textBaseline = 'alphabetic';

      // Drag band while drawing with the pointer.
      if (drag) {
        g.strokeStyle = c.muted;
        g.lineWidth = 1.5;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(drag.from.x, drag.from.y);
        g.lineTo(drag.to.x, drag.to.y);
        g.stroke();
        g.setLineDash([]);
        arena.disc(g, drag.from.x, drag.from.y, 3.5, c.cell);
        arena.disc(g, drag.to.x, drag.to.y, 5, c.accent);
      }
      arena.overlay(g);
    }

    /** Ring colours, centre first: gold, red, blue, black, white. */
    const ringFills = () => {
      const c = arena.colors;
      return [c.p[3], c.bad, c.p[1], c.coal, c.paper];
    };

    /** A freshly stuck arrow quivers for a moment. */
    function wobble(a: object) {
      const at = stuckAt.get(a);
      const age = at == null ? 9 : arena.time - at;
      return age < 0.5 ? Math.sin(age * 55) * 0.12 * (1 - age / 0.5) : 0;
    }

    const aim = (from: Point, to: Point) => {
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      drag = { from, to };
      if (Math.hypot(dx, dy) < 6) return;
      setAim(s, Math.atan2(-dy, dx), Math.hypot(dx, dy) / PULL_MAX);
    };
    const fire = () => {
      if (!ended && shoot(s)) {
        sfx('shoot');
        status();
      }
    };
    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: 6,
      onMove: (p, from) => {
        if (from && s.phase === 'aim') aim(from, p);
      },
      onTap: () => {
        drag = null;
      },
      onRelease: (p, from) => {
        drag = null;
        if (s.phase !== 'aim' || Math.hypot(from.x - p.x, from.y - p.y) < 12) return;
        aim(from, p);
        drag = null;
        fire();
      },
    });

    ctx.score(0);
    status();
    return {
      draw,
      frame(dt) {
        const ev = step(s, dt);
        arena.update(dt);
        shake = Math.max(0, shake - dt * 2.5);
        if (s.phase === 'flight') {
          trail.push({ x: s.ax, y: s.ay });
          if (trail.length > 14) trail.shift();
        } else trail = [];
        for (const p of ev.pops) {
          const c = arena.colors;
          sfx('pop', { pitch: 6 });
          fx.burst(p.x, p.y, c.accent, 14, 120, 3, 0.45, 'dot', 120);
          fx.ring(p.x, p.y, c.fg, 3, BALLOON_R * 2.2, 0.3, arena.lw);
          fx.text(p.x, p.y - 14, `+${p.points}`, c.accent, 13);
          ctx.score(s.score);
        }
        if (ev.landed && ev.streak >= 2) comboPop(fx, ev.x - 10, ev.y - 42, ev.streak, arena.colors.accent);
        if (ev.tier && ev.unlocked) {
          comboTier(fx, ev.tier, arena.colors.accent, REWARD_NAMES[ev.unlocked]());
          status();
        }
        if (ev.landed) {
          const c = arena.colors;
          const last = s.stuck.at(-1);
          if (last) stuckAt.set(last, arena.time);
          if (ev.points) {
            shake = 1;
            shaken = last?.t ?? -1;
            const r = ev.ring;
            const fill = ringFills()[RINGS.findIndex((k) => k === r)] ?? c.accent;
            fx.burst(ev.x, ev.y, fill, 8 + r, 90 + r * 8, 3, 0.5, 'square', 160, Math.PI, Math.PI * 0.9);
            fx.ring(ev.x, ev.y, fill, 3, 14 + r * 2, 0.35, arena.lw);
            if (r >= 10) {
              sfx('power');
              haptic(20);
              fx.text(ev.x - 10, ev.y - 30, L('Bullseye!', 'En plein dans le mille!'), c.accent, 15, 1.2);
              fx.text(ev.x - 10, ev.y - 10, `+${ev.points}`, c.accent, 17, 1.1);
              fx.flash(c.accent, 0.18, 0.3);
              fx.shake(2.5, 0.2);
            } else {
              sfx('hit', { pitch: r / 2 });
              fx.text(ev.x - 10, ev.y - 16, `+${ev.points}`, r >= STREAK_MIN ? c.accent : c.fg, 13 + r * 0.3);
            }
          } else if (ev.timeout) {
            sfx('error');
            fx.text(ev.x, ev.y, L('Too slow!', 'Trop lent!'), c.bad, 14, 1);
            fx.shake(2, 0.2);
          } else if (ev.blocked) {
            sfx('hit', { pitch: -4 });
            fx.burst(ev.x, ev.y, mix(c.p[3], c.coal, 0.35), 10, 80, 2.5, 0.4, 'square', 200, Math.PI, Math.PI * 0.8);
            fx.text(ev.x, ev.y - 16, L('Blocked', 'Bloquée'), c.fg, 12);
          } else {
            sfx('error');
            fx.burst(ev.x, ev.y, c.muted, 10, 70, 2.5, 0.45, 'dot', 220, -Math.PI / 2, Math.PI * 0.8);
            fx.text(ev.x, ev.y - 16, L('Miss', 'Raté'), c.fg, 12);
          }
          ctx.score(s.score);
          status();
        }
        if (ev.next) status();
        if (!ended && (ev.cleared || ev.over)) {
          const c = arena.colors;
          if (ev.cleared) {
            const t = s.targets[s.stuck.at(-1)?.t ?? current(s)] ?? s.targets[0];
            for (let i = 0; i < 4; i++) fx.burst(targetX(s, t), targetY(s, t), c.p[i], 10, 170, 3.5, 0.9, 'square', 200);
            fx.flash(c.good, 0.22, 0.5);
          }
          arena.linger(1.4);
        }
        draw();
        if (ended) return;
        if (ev.cleared) {
          ended = true;
          ctx.win();
        } else if (ev.over) {
          ended = true;
          ctx.lose();
        }
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        const down = e.type === 'keydown';
        const turn = k === 'arrowup' || k === 'w' ? 1 : k === 'arrowdown' || k === 's' ? -1 : 0;
        if (turn) {
          if (down) s.turn = turn;
          else if (s.turn === turn) s.turn = 0;
          return true;
        }
        const pull = k === 'arrowright' || k === 'd' ? 1 : k === 'arrowleft' || k === 'a' ? -1 : 0;
        if (pull) {
          if (down) s.pull = pull;
          else if (s.pull === pull) s.pull = 0;
          return true;
        }
        if (k === ' ' || k === 'enter') {
          if (down && !e.repeat) fire();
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

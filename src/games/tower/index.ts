import './style.css';
import { L } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { haptic, sfx } from '../../kits/sound/sound';
import { KIND_NAMES, POWER_NAMES, TWIST_BLURBS } from './names';
import {
  BH,
  BLOCK_POINTS,
  createLevel,
  dropAt,
  floorY,
  goalFor,
  GOLD_POINTS,
  GROUND,
  H,
  height,
  hidden,
  landX,
  PERFECT_POINTS,
  POWER_FLOORS,
  REGROW_EVERY,
  speedFor,
  step,
  STREAK_TIERS,
  tolerance,
  type Trait,
  W,
} from './rules';

/** Where the sliding block sits on screen once the camera starts to climb. */
const VIEW_Y = 130;
/** The sliding block hovers this far above its floor, and drops into place. */
const HOVER = 12;

export const tower: GameDef = {
  id: 'tower',
  get name() {
    return L('Block Stack', 'Empilage');
  },
  get rules() {
    return L('Drop each block right on top of the last.', 'Lâchez chaque bloc pile sur le précédent.');
  },
  category: 'stack',
  help: () => ({
    goal: L(
      'Build the tower up to the flag before your blocks get too thin.',
      'Montez la tour jusqu’au drapeau avant que vos blocs deviennent trop minces.',
    ),
    steps: [
      L(
        'A block slides back and forth above the tower. Drop it when it lines up.',
        'Un bloc glisse de gauche à droite au-dessus de la tour. Lâchez-le quand il est aligné.',
      ),
      L(
        'Whatever hangs over the edge is sliced off: the next block is only as wide as what is left.',
        'Ce qui dépasse est tranché : le bloc suivant n’est pas plus large que ce qui reste.',
      ),
      L(
        `A near-perfect drop keeps the full width; ${REGROW_EVERY} in a row grow the block back a little.`,
        `Un lâcher presque parfait garde toute la largeur; ${REGROW_EVERY} de suite font regrandir le bloc un peu.`,
      ),
      L(
        'Golden blocks pay a bonus for a perfect drop on them; icy ones skid on; steel ones slide faster but count double.',
        'Les blocs dorés paient un bonus pour un parfait sur eux; les glacés dérapent; ceux d’acier glissent plus vite mais comptent double.',
      ),
      L(
        'Miss the tower completely and it’s over. Some levels roll the tower on a cart, put girders in the block’s way, or hide the block over the tower.',
        'Si le bloc rate complètement la tour, c’est terminé. Certains niveaux font rouler la tour sur un chariot, mettent des poutres sur le chemin du bloc ou le cachent au-dessus de la tour.',
      ),
      L(
        'Tap anywhere (or Space, Enter, ↓) to drop the block; P to pause.',
        'Touchez n’importe où (ou Espace, Entrée, ↓) pour lâcher le bloc; P pour la pause.',
      ),
    ],
    tips: [
      L(
        `Each block is worth ${BLOCK_POINTS}; perfects add ${PERFECT_POINTS} per step of the streak (up to ×5), and ${GOLD_POINTS} more on a golden block.`,
        `Chaque bloc vaut ${BLOCK_POINTS}; les parfaits ajoutent ${PERFECT_POINTS} par cran de la série (jusqu’à ×5), et ${GOLD_POINTS} de plus sur un bloc doré.`,
      ),
      L(
        `Perfects in a row unlock crane events: ${STREAK_TIERS[0]} rebuild the block wider, ${STREAK_TIERS[1]} slow the crane, ${STREAK_TIERS[2]} switch on a magnet for easy perfects (${POWER_FLOORS} floors each).`,
        `Des parfaits d’affilée débloquent des événements : ${STREAK_TIERS[0]} rélargissent le bloc, ${STREAK_TIERS[1]} ralentissent la grue, ${STREAK_TIERS[2]} activent un aimant pour des parfaits faciles (${POWER_FLOORS} étages chacun).`,
      ),
      L(
        'Watch the edge of the block below, not the middle: it’s easier to time.',
        'Regardez le bord du bloc du dessous plutôt que le milieu : c’est plus facile à synchroniser.',
      ),
    ],
  }),
  stars: (d) => {
    const n = goalFor(d);
    return [n * byLevel(d, [26, 24, 22, 20, 18]), n * byLevel(d, [48, 50, 51, 46, 42])];
  },
  par: (d) => Math.round(goalFor(d) * (W / speedFor(d)) * 0.9 + 8),
  pad: () => ({ right: [btn(' ', 'drop', L('Drop', 'Lâcher'))] }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
    ctx.variant({
      id: [s.kind, s.layout?.id, s.twist].filter(Boolean).join(':'),
      name: s.layout ? s.layout.name() : kindName,
      blurb: s.twist ? TWIST_BLURBS[s.twist]() : kindBlurb,
    });
    let ended = false;
    /** After the run, the arena's own frames keep the sliced pieces falling (see `linger`). */
    let lingerAt = 0;
    const arena = new Arena(ctx.root, W, H, () => {
      if (ended) {
        const dt = arena.time - lingerAt;
        lingerAt = arena.time;
        if (dt > 0) step(s, dt);
        wash.a = Math.max(0, wash.a - dt * 0.6);
      }
      draw();
    });
    const fx = arena.fx;
    /** Camera offset (world y + cam = screen y), eased towards the top of the tower. */
    let cam = 0;
    const camTarget = () => Math.max(0, VIEW_Y - floorY(s.blocks.length));
    /** Effects are drawn in screen space (so the banner stays put): a world y on screen. */
    const at = (y: number) => y + cam;
    /** 1 just after a drop, easing to 0 as the block settles; the perfect glow fades the same way. */
    let land = 0;
    let glow = 0;
    /** A wash over the whole field (fx's own flash would scroll with the camera). */
    let wash = { color: '', a: 0 };

    const status = () =>
      ctx.status(
        [
          `${L('Floor', 'Étage')} ${height(s)}/${s.goal}`,
          s.streak > 1 ? `${L('perfect', 'parfait')} ×${s.streak}` : '',
          s.slow > 0 ? L('slow crane', 'grue lente') : '',
          s.magnet > 0 ? L('magnet', 'aimant') : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );

    /** A floor's colour: its palette slot, or the special block's own (gold, ice, steel). */
    const fill = (floor: number, trait: Trait = 'plain') => {
      const c = arena.colors;
      return trait === 'gold' ? c.p[3] : trait === 'ice' ? c.p[5] : trait === 'heavy' ? c.coal : c.p[floor % 8];
    };

    /** One floor of the tower: a bevelled slab with a row of windows, marked by its trait. */
    function slab(g: CanvasRenderingContext2D, x: number, y: number, w: number, color: string, trait: Trait = 'plain') {
      const c = arena.colors;
      arena.block(g, x, y, w, BH, color, 2.5);
      if (w < 14) return;
      const t = arena.tone(color);
      if (trait === 'ice') {
        // Frosty shine streaks instead of windows.
        g.strokeStyle = c.paper;
        g.globalAlpha = 0.7;
        g.lineWidth = 1.6;
        g.beginPath();
        for (let k = 8; k < w - 6; k += 18) {
          g.moveTo(x + k, y + BH - 5);
          g.lineTo(x + k + 6, y + 4);
        }
        g.stroke();
        g.globalAlpha = 1;
        return;
      }
      if (trait === 'heavy') {
        // A steel plate: rivets along the top and bottom.
        g.fillStyle = arena.tone(c.muted).hi;
        for (let k = x + 5; k < x + w - 3; k += 10) {
          g.fillRect(k - 1, y + 3.5, 2, 2);
          g.fillRect(k - 1, y + BH - 6.5, 2, 2);
        }
        return;
      }
      g.fillStyle = t.lo;
      const n = Math.max(1, Math.floor((w - 6) / 14));
      const gap = (w - 6) / n;
      for (let k = 0; k < n; k++) g.fillRect(x + 3 + k * gap + gap / 2 - 3, y + 5, 6, 6);
      if (trait === 'gold') {
        // A star in the middle that twinkles.
        const cx = x + w / 2;
        const cy = y + BH / 2;
        const r = 5.5 + Math.sin(arena.time * 6 + x) * 0.6;
        g.fillStyle = c.paper;
        g.strokeStyle = t.edge;
        g.lineWidth = arena.lw * 0.5;
        g.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const rr = k % 2 ? r * 0.45 : r;
          g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        g.closePath();
        g.fill();
        g.stroke();
      }
    }

    /** Wind streaks blowing across the field, and a sock showing which way and how hard. */
    function drawWind(g: CanvasRenderingContext2D) {
      const c = arena.colors;
      const dir = Math.sign(s.wind);
      const k = Math.abs(s.wind);
      g.strokeStyle = c.muted;
      g.lineWidth = arena.lw * 0.6;
      g.globalAlpha = 0.25 + 0.35 * k;
      g.beginPath();
      for (let i = 0; i < 9; i++) {
        const y = 40 + ((i * 47) % (H - 80));
        const len = 18 + (i % 3) * 10;
        const x = ((((i * 71 + arena.time * 160 * k * dir) % (W + 60)) + W + 60) % (W + 60)) - 30;
        g.moveTo(x, y);
        g.lineTo(x - dir * len, y);
      }
      g.stroke();
      g.globalAlpha = 1;
      // The sock, top left: a cone pointing downwind, longer in a strong gust.
      const px = 22;
      const py = 22;
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.8;
      g.beginPath();
      g.moveTo(px, py - 6);
      g.lineTo(px, py + 22);
      g.stroke();
      const len = 10 + 16 * k;
      const flap = Math.sin(arena.time * 12) * 1.5 * k;
      g.fillStyle = c.bad;
      g.beginPath();
      g.moveTo(px, py - 5);
      g.lineTo(px + dir * len, py - 1 + flap);
      g.lineTo(px + dir * len, py + 3 + flap);
      g.lineTo(px, py + 7);
      g.closePath();
      g.fill();
      g.stroke();
    }

    /** What sets this block apart while it slides: the magnet zone, the melt, the cable, the skid. */
    function drawSlider(g: CanvasRenderingContext2D, y: number) {
      const c = arena.colors;
      const t = s.blocks[s.blocks.length - 1];
      if (s.magnet > 0) {
        // The perfect zone glows around where the block's edges should land.
        const tol = tolerance(s);
        const off = (t.w - s.w) / 2;
        g.fillStyle = c.good;
        g.globalAlpha = 0.25 + 0.1 * Math.sin(arena.time * 8);
        g.fillRect(t.x + s.cart + off - tol, y - 4, tol * 2, BH + 4);
        g.fillRect(t.x + s.cart + off + s.w - tol, y - 4, tol * 2, BH + 4);
        g.globalAlpha = 1;
      }
      if (s.kind === 'shrink' && s.w0 - s.w > 1) {
        // The width it started with, dashed.
        g.strokeStyle = c.muted;
        g.lineWidth = arena.lw * 0.5;
        g.setLineDash([2, 3]);
        g.strokeRect(s.x - (s.w0 - s.w) / 2, y, s.w0, BH);
        g.setLineDash([]);
      }
      if (s.kind === 'crane') {
        const cx = s.x + s.w / 2;
        g.strokeStyle = c.ink;
        g.lineWidth = arena.lw * 0.8;
        g.beginPath();
        g.moveTo(W / 2, y - 160);
        g.lineTo(cx, y - 7);
        g.moveTo(cx - 9, y);
        g.lineTo(cx, y - 7);
        g.lineTo(cx + 9, y);
        g.stroke();
        arena.disc(g, cx, y - 7, 2.5, c.muted);
      }
      // Girders: steel beams the block bounces off.
      for (const [x0, x1] of [
        [0, s.lo],
        [s.hi, W],
      ])
        if (x1 - x0 > 0.5) {
          arena.block(g, x0, y + 2, x1 - x0, BH - 4, c.coal, 1.5, false);
          g.strokeStyle = c.muted;
          g.lineWidth = arena.lw * 0.5;
          g.beginPath();
          for (let k = x0 + 4; k < x1 - 4; k += 10) {
            g.moveTo(k, y + BH - 3);
            g.lineTo(k + 6, y + 3);
          }
          g.stroke();
        }
      if (hidden(s)) {
        // A ghost block: only a faint outline while it crosses the tower.
        g.strokeStyle = c.muted;
        g.globalAlpha = 0.25;
        g.lineWidth = arena.lw * 0.5;
        g.setLineDash([2, 4]);
        g.strokeRect(s.x, y, s.w, BH);
        g.setLineDash([]);
        g.globalAlpha = 1;
        return;
      }
      slab(g, s.x, y, s.w, fill(s.blocks.length, s.trait), s.trait);
      if (s.trait === 'ice') {
        // Where it would skid to if dropped now.
        g.strokeStyle = c.p[5];
        g.lineWidth = arena.lw;
        g.globalAlpha = 0.7;
        g.setLineDash([3, 2]);
        g.strokeRect(landX(s), y + 2, s.w, BH - 2);
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      arena.field(g, 0, 0, W, H, 20, 0, false);
      // Clouds drifting by, slower than the tower climbs (parallax).
      g.fillStyle = c.cell;
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.5;
      for (let i = 0; i < 6; i++) {
        const y = ((i * 110 + cam * 0.4) % 660) - 40;
        const x = ((i * 97 + arena.time * (6 + i * 2)) % (W + 80)) - 40;
        const r = 9 + (i % 3) * 3;
        g.beginPath();
        g.arc(x, y, r, Math.PI * 0.5, Math.PI * 1.5);
        g.arc(x + r * 0.9, y - r * 0.55, r * 0.95, Math.PI, Math.PI * 2);
        g.arc(x + r * 2, y, r, Math.PI * 1.5, Math.PI * 0.5);
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.save();
      g.translate(0, cam);
      // Height marks every 5 floors, and the goal: a dashed line with a flag.
      g.font = `700 11px ${arena.family}`;
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      for (let i = 5; i < s.goal; i += 5) {
        const y = floorY(i);
        g.fillStyle = c.muted;
        g.fillRect(0, y - 0.75, 10, 1.5);
        g.fillText(String(i), 13, y);
      }
      const gy = floorY(s.goal);
      g.strokeStyle = c.good;
      g.lineWidth = arena.lw * 0.7;
      g.setLineDash([6, 5]);
      g.beginPath();
      g.moveTo(0, gy);
      g.lineTo(W, gy);
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.8;
      g.beginPath();
      g.moveTo(W - 24, gy);
      g.lineTo(W - 24, gy - 30);
      g.stroke();
      const wave = Math.sin(arena.time * 5) * 2;
      g.fillStyle = c.good;
      g.beginPath();
      g.moveTo(W - 24, gy - 30);
      g.quadraticCurveTo(W - 34, gy - 28 + wave, W - 46, gy - 23 + wave);
      g.lineTo(W - 24, gy - 16);
      g.closePath();
      g.fill();
      g.stroke();

      // Ground: earth with a strip of grass.
      arena.box(g, -4, GROUND, W + 8, H, c.cellAlt, 0, false);
      arena.box(g, -4, GROUND, W + 8, 5, c.p[2], 0, false);

      // The tower, base first (the base is a plain foundation slab).
      const last = s.blocks.length - 1;
      if (s.cartAmp) {
        // The cart: a flatbed on wheels under the base, and its track.
        const b = s.blocks[0];
        g.fillStyle = c.muted;
        g.fillRect(-4, GROUND - 2, W + 8, 2);
        for (const wx of [b.x + 14, b.x + b.w - 14]) {
          arena.disc(g, wx + s.cart, GROUND - 6, 6, c.coal);
          arena.disc(g, wx + s.cart, GROUND - 6, 2, c.muted);
        }
      }
      for (const [i, b] of s.blocks.entries()) {
        const y = floorY(i) - (i === last ? HOVER * land : 0) - (i === 0 && s.cartAmp ? 10 : 0);
        if (i === 0) arena.block(g, b.x + s.cart, y, b.w, BH + (s.cartAmp ? 10 : 0), c.muted, 2.5);
        else slab(g, b.x + s.cart, y, b.w, fill(i, b.trait), b.trait);
      }
      // Perfect glow: the last block shines, then fades.
      if (glow > 0 && last > 0) {
        const b = s.blocks[last];
        g.globalAlpha = glow * 0.6;
        g.fillStyle = c.paper;
        g.beginPath();
        g.roundRect(b.x + s.cart, floorY(last), b.w, BH, arena.r(2.5));
        g.fill();
        g.globalAlpha = 1;
      }
      // Sliced pieces tumbling away.
      for (const ch of s.chunks) {
        g.save();
        g.translate(ch.x + ch.w / 2, ch.y + BH / 2);
        g.rotate(ch.a);
        arena.block(g, -ch.w / 2, -BH / 2, ch.w, BH, fill(ch.floor, ch.trait), 2, false);
        g.restore();
      }
      // The sliding block, with guides from the edges of the block below.
      if (!s.done) {
        const y = floorY(s.blocks.length) - HOVER;
        const t = s.blocks[last];
        g.strokeStyle = c.muted;
        g.globalAlpha = 0.6;
        g.lineWidth = arena.lw * 0.5;
        g.setLineDash([3, 3]);
        g.beginPath();
        for (const ex of [t.x + s.cart, t.x + t.w + s.cart]) {
          g.moveTo(ex, floorY(last));
          g.lineTo(ex, y - 8);
        }
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
        drawSlider(g, y);
      }
      g.restore();
      if (s.wind && !s.done) drawWind(g);
      // Slow motion and the magnet: a row of pips (one per floor left) at the top.
      let row = 0;
      for (const [left, col] of [
        [s.slow, c.p[5]],
        [s.magnet, c.good],
      ] as const) {
        if (left <= 0 || ended) continue;
        for (let k = 0; k < POWER_FLOORS; k++) arena.disc(g, W / 2 - 16 + k * 11, 12 + row * 11, 4, k < left ? col : c.cellAlt);
        row++;
      }
      // Progress to the flag, along the right edge (fixed on screen).
      const bar = H - 60;
      const k = Math.min(1, height(s) / s.goal);
      arena.box(g, W - 12, 30, 8, bar, c.cellAlt, 4, false);
      if (k > 0) {
        g.fillStyle = c.good;
        g.beginPath();
        g.roundRect(W - 12, 30 + bar * (1 - k), 8, bar * k, 4);
        g.fill();
      }
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.6;
      g.beginPath();
      g.roundRect(W - 12, 30, 8, bar, 4);
      g.stroke();
      arena.overlay(g);
      if (wash.a > 0) {
        g.globalAlpha = wash.a;
        g.fillStyle = wash.color;
        g.fillRect(-10, -10, W + 20, H + 20);
        g.globalAlpha = 1;
      }
    }

    /** When the last frame ran (event time, ms), and seconds the slider already moved past it for a drop. */
    let frameAt = -1;
    let ahead = 0;
    /** Drop, at the time of the press itself (`stamp`, ms) rather than of the last frame drawn. */
    const fire = (stamp: number) => {
      if (ended) return;
      const { result: r, ahead: ran } = dropAt(s, frameAt < 0 ? 0 : (stamp - frameAt) / 1000 - ahead);
      ahead += ran;
      if (!r) return;
      const c = arena.colors;
      if (!r.over) land = 1;
      const i = s.blocks.length - 1;
      const b = s.blocks[r.over ? 0 : i];
      const cx = r.over ? W / 2 : b.x + s.cart + b.w / 2;
      const y = at(floorY(i) + BH / 2);
      const rise = Math.min(i, 14);
      if (r.kind === 'perfect') {
        sfx('power', { pitch: Math.min(rise / 2, 6) });
        haptic(15);
        glow = 1;
        fx.ring(cx, y, c.accent, b.w * 0.3, b.w * 0.75, 0.4, arena.lw * 1.4);
        fx.burst(b.x + s.cart, y, c.paper, 5, 90, 2.5, 0.35, 'spark', 0, Math.PI, 1);
        fx.burst(b.x + s.cart + b.w, y, c.paper, 5, 90, 2.5, 0.35, 'spark', 0, 0, 1);
        fx.text(cx, y - 22, L('Perfect', 'Parfait'), c.accent, 15, 0.9);
        comboPop(fx, cx + 44, y - 18, s.streak, c.accent);
        if (r.gold) {
          fx.burst(cx, y, c.p[3], 14, 140, 3.5, 0.6, 'spark', 0);
          fx.text(cx, y - 54, `${L('Gold', 'Or')} +${GOLD_POINTS}`, c.p[3], 13, 1);
        }
        if (r.grew) fx.text(cx, y - 40, L('Wider!', 'Plus large!'), c.good, 12, 0.9);
        if (r.power) {
          comboTier(fx, r.tier, r.power === 'slow' ? c.p[5] : r.power === 'magnet' ? c.good : c.accent, POWER_NAMES[r.power]());
          if (r.power === 'wide') fx.ring(cx, y, c.accent, b.w * 0.5, b.w, 0.5, arena.lw * 2);
        }
      } else if (r.kind === 'cut') {
        sfx('hit', { pitch: rise - 4 });
        // Dust where the overhang snapped off.
        for (const ch of s.chunks.slice(-2))
          if (ch.floor === i)
            fx.burst(ch.x < b.x + s.cart ? b.x + s.cart : b.x + s.cart + b.w, y, fill(i, b.trait), 8, 90, 3, 0.4, 'square', 300);
        fx.shake(1.5 + Math.min(3, r.cut / 15), 0.2);
      } else {
        sfx('error');
        fx.shake(5, 0.4);
        wash = { color: c.bad, a: 0.22 };
      }
      if (r.points) fx.text(cx, y - 6, `+${r.points}`, c.fg, 12, 0.7);
      ctx.score(s.score);
      status();
      if (r.cleared || r.over) {
        ended = true;
        lingerAt = arena.time;
        if (r.cleared) {
          for (let k = 0; k < 5; k++) fx.burst(cx, y - 10, c.p[k], 10, 200, 4, 0.9, 'square', 220);
          fx.ring(cx, y, c.good, 10, 120, 0.6, arena.lw * 1.5);
          wash = { color: c.good, a: 0.22 };
        }
        arena.linger(1.6);
      }
      if (r.cleared) ctx.win();
      else if (r.over) ctx.lose();
    };
    const onDown = (e: PointerEvent) => {
      if (e.button > 0) return;
      fire(e.timeStamp);
    };
    arena.canvas.addEventListener('pointerdown', onDown);

    ctx.score(0);
    status();
    return {
      draw,
      frame(dt) {
        step(s, Math.max(0, dt - ahead));
        ahead = Math.max(0, ahead - dt);
        frameAt = performance.now();
        arena.update(dt);
        cam += (camTarget() - cam) * Math.min(1, dt * 5);
        glow = Math.max(0, glow - dt * 2.5);
        wash.a = Math.max(0, wash.a - dt * 0.6);
        land = Math.max(0, land - dt * 12);
        draw();
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        if (k === ' ' || k === 'enter' || k === 'arrowdown' || k === 's') {
          if (e.type === 'keydown' && !e.repeat) fire(e.timeStamp);
          return true;
        }
        return false;
      },
      destroy() {
        arena.canvas.removeEventListener('pointerdown', onDown);
        arena.destroy();
      },
    };
  },
};

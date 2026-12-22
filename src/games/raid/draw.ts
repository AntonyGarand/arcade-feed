/** Drawing for Sky Raid: the scrolling backdrop, the ship, enemies, the boss, bullets and the HUD. */
import type { Arena, Trace } from '../../kits/arena/arena';
import { alpha, mix } from '../../kits/arena/color';
import { type Boss, COMBO_TIERS, DIVE_WARN, type Enemy, MAX_BOMBS, SAFE_S, SHIP_R, SPREAD_S, type State } from './rules';
import { H, type KindId, LOOK_K, type Pattern, W } from './waves';

/** Shapes traced around (0, 0) for the gem helper. */
const dartTrace: Trace = (g, r) => {
  g.beginPath();
  g.moveTo(0, r);
  g.lineTo(r, -r * 0.55);
  g.lineTo(0, -r * 0.15);
  g.lineTo(-r, -r * 0.55);
  g.closePath();
};
const spikeTrace: Trace = (g, r) => {
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + Math.PI / 2;
    const k = i % 2 ? 0.5 : 1;
    if (i) g.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
    else g.moveTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
  }
  g.closePath();
};
const shipTrace: Trace = (g, r) => {
  g.beginPath();
  g.moveTo(0, -r);
  g.lineTo(r * 0.32, -r * 0.2);
  g.lineTo(r, r * 0.45);
  g.lineTo(r * 0.3, r * 0.6);
  g.lineTo(0, r * 0.35);
  g.lineTo(-r * 0.3, r * 0.6);
  g.lineTo(-r, r * 0.45);
  g.lineTo(-r * 0.32, -r * 0.2);
  g.closePath();
};

/** Stone grey for rocks: reads on light and dark surfaces alike. */
const stone = (arena: Arena) => mix(arena.colors.fg, arena.colors.cellAlt, arena.dark ? 0.62 : 0.55);

/** Bullet colours by pattern, so a volley's shape reads at a glance. */
export function bulletColor(arena: Arena, p: Pattern): string {
  const c = arena.colors;
  return { aimed: c.bad, fan: c.p[3], ring: c.p[4], spiral: c.p[5], curtain: c.p[0] }[p];
}

/** Whole tiles scrolling down the field: calls `f` with each visible tile's index (it never changes for a tile) and top. */
function tiles(s: State, size: number, speed: number, f: (i: number, y: number) => void) {
  const at = s.scroll * speed;
  for (let i = -Math.floor(at / size) - 1; i * size + at < H; i++) f(-i, i * size + at);
}

/** A steady pseudo-random number (0 to 1) for a backdrop tile: no rng, so it can't change the level. */
const hash = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A soft cloud or island: three overlapping discs in one path. */
function puff(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x - r * 0.9, y + r * 0.15, r * 0.65, 0, Math.PI * 2);
  g.arc(x, y - r * 0.15, r, 0, Math.PI * 2);
  g.arc(x + r * 0.95, y + r * 0.1, r * 0.7, 0, Math.PI * 2);
  g.fill();
}

type Ground = (arena: Arena, g: CanvasRenderingContext2D, s: State) => void;

/** Deep space: hazy bands and slow planets. */
const space: Ground = (arena, g, s) => {
  const c = arena.colors;
  g.fillStyle = alpha(c.p[4], arena.dark ? 0.16 : 0.24);
  g.fillRect(0, 0, W, H);
  tiles(s, 170, 0.35, (i, y) => {
    g.fillStyle = alpha(c.p[i % 2 ? 4 : 5], 0.09);
    g.beginPath();
    g.ellipse(W * hash(i, 1), y + 85, 190, 46, 0.35, 0, Math.PI * 2);
    g.fill();
  });
  tiles(s, 260, 0.5, (i, y) => {
    const r = 22 + hash(i, 2) * 26;
    const x = W * (0.12 + 0.76 * hash(i, 3));
    const col = c.p[[3, 1, 6][((i % 3) + 3) % 3]];
    g.fillStyle = alpha(col, 0.28);
    g.beginPath();
    g.arc(x, y + 130, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = alpha(c.ink, 0.1);
    g.beginPath();
    g.arc(x + r * 0.2, y + 130 + r * 0.2, r * 0.7, 0, Math.PI * 2);
    g.fill();
    if (i % 2) return;
    g.strokeStyle = alpha(col, 0.35);
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(x, y + 130, r * 1.6, r * 0.4, -0.3, 0, Math.PI * 2);
    g.stroke();
  });
};

/** A blossoming valley: hills and trees, the swarm's home. */
const valley: Ground = (arena, g, s) => {
  const c = arena.colors;
  g.fillStyle = alpha(c.p[6], arena.dark ? 0.12 : 0.1);
  g.fillRect(0, 0, W, H);
  tiles(s, 96, 1, (i, y) => {
    g.fillStyle = alpha(c.p[i % 2 ? 6 : 2], 0.1);
    g.beginPath();
    g.ellipse(W * hash(i, 1), y + 48, 130, 52, 0, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 5; k++) {
      const x = W * hash(i, k + 4);
      const ty = y + 96 * hash(i, k + 12);
      g.fillStyle = alpha(c.p[k % 2 ? 2 : 6], 0.26);
      g.beginPath();
      g.arc(x, ty, 7 + 4 * hash(i, k + 20), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = alpha(c.ink, 0.1);
      g.beginPath();
      g.arc(x + 2, ty + 3, 4, 0, Math.PI * 2);
      g.fill();
    }
  });
};

/** Farmland: striped fields and hedges, with the road the turrets guard. */
const farmland: Ground = (arena, g, s) => {
  const c = arena.colors;
  const half = W / 2 - 18;
  tiles(s, 110, 1, (i, y) => {
    const k = ((i % 3) + 3) % 3;
    for (const side of [0, 1]) {
      const x = side ? W / 2 + 18 : 0;
      const green = side === k % 2;
      g.fillStyle = alpha(green ? c.good : c.p[3], 0.15 + k * 0.035);
      g.fillRect(x, y, half, 106);
      g.strokeStyle = alpha(c.ink, 0.08);
      g.lineWidth = 2;
      g.beginPath();
      for (let r = 8; r < (green ? half : 106); r += 12) {
        g.moveTo(green ? x + r : x, green ? y : y + r);
        g.lineTo(green ? x + r : x + half, green ? y + 106 : y + r);
      }
      g.stroke();
    }
  });
  g.fillStyle = alpha(c.ink, 0.12);
  g.fillRect(half, 0, 36, H);
  g.strokeStyle = alpha(c.paper, 0.6);
  g.lineWidth = 2;
  g.setLineDash([12, 14]);
  g.lineDashOffset = -s.scroll;
  g.beginPath();
  g.moveTo(W / 2, 0);
  g.lineTo(W / 2, H);
  g.stroke();
  g.setLineDash([]);
};

/** Above the clouds at dusk: the gunship's hunting ground. */
const dusk: Ground = (arena, g, s) => {
  const c = arena.colors;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, alpha(c.p[0], 0.2));
  sky.addColorStop(0.6, alpha(c.p[3], 0.14));
  sky.addColorStop(1, alpha(c.p[1], 0.14));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  tiles(s, 120, 0.7, (i, y) => puff(g, W * hash(i, 1), y + 60, 34 + 16 * hash(i, 2), alpha(c.paper, arena.dark ? 0.07 : 0.5)));
  tiles(s, 190, 1.3, (i, y) => puff(g, W * hash(i, 5), y + 95, 26, alpha(c.paper, arena.dark ? 0.1 : 0.7)));
};

/** A city: blocks with lit windows. */
const city: Ground = (arena, g, s) => {
  const c = arena.colors;
  g.fillStyle = alpha(c.p[4], arena.dark ? 0.14 : 0.13);
  g.fillRect(0, 0, W, H);
  tiles(s, 84, 1, (i, y) => {
    for (let k = 0; k < 4; k++) {
      const x = k * 75 + 8;
      g.fillStyle = alpha(c.ink, 0.07 + 0.05 * hash(i, k + 9));
      g.fillRect(x, y + 6, 59, 44 + 28 * hash(i, k));
      g.fillStyle = alpha(c.p[3], arena.dark ? 0.3 : 0.45);
      for (let j = 0; j < 6; j++) if (hash(i, k * 8 + j + 30) > 0.45) g.fillRect(x + 9 + (j % 3) * 17, y + 16 + (j > 2 ? 18 : 0), 6, 5);
    }
  });
};

/** Open sea with islands under the convoy. */
const sea: Ground = (arena, g, s) => {
  const c = arena.colors;
  g.fillStyle = alpha(c.p[1], arena.dark ? 0.16 : 0.34);
  g.fillRect(0, 0, W, H);
  tiles(s, 230, 1, (i, y) => {
    const x = W * (hash(i, 1) > 0.5 ? 0.86 : 0.14);
    puff(g, x, y + 110, 40, alpha(c.p[3], 0.3));
    puff(g, x, y + 108, 29, alpha(c.good, 0.35));
  });
  g.strokeStyle = alpha(c.paper, arena.dark ? 0.14 : 0.6);
  g.lineWidth = 2;
  g.beginPath();
  tiles(s, 46, 1, (i, y) => {
    for (let k = 0; k < 2; k++) {
      const x = 20 + (W - 60) * hash(i, k + 3);
      const wy = y + 46 * hash(i, k + 7);
      g.moveTo(x, wy);
      g.quadraticCurveTo(x + 6, wy - 5, x + 12, wy);
      g.quadraticCurveTo(x + 18, wy - 5, x + 24, wy);
    }
  });
  g.stroke();
};

/** What each kind of raid flies over: pale enough for bullets to stand out. */
const GROUND: Record<KindId, Ground> = { belt: space, swarm: valley, turrets: farmland, gunship: dusk, curtain: city, escort: sea };

/** The ground of the raid's kind, scrolling, then stars or wind streaks at two speeds. */
export function drawBackdrop(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = arena.colors;
  arena.field(g, 0, 0, W, H, 0, 0, false);
  GROUND[s.kind](arena, g, s);
  const stars = s.kind === 'belt';
  for (let i = 0; i < 24; i++) {
    const far = i % 3 !== 0;
    const x = (i * 97.3) % W;
    const y = ((((i * 61.7 + s.scroll * (far ? 0.6 : 1.6)) % (H + 20)) + H + 20) % (H + 20)) - 10;
    if (stars) {
      g.fillStyle = alpha(c.fg, far ? 0.3 : 0.5);
      g.fillRect(x, y, 2, 2);
    } else {
      g.fillStyle = alpha(c.paper, arena.dark ? 0.12 : 0.55);
      g.fillRect(x, y, far ? 1.5 : 2, far ? 6 : 14);
    }
  }
}

/** One enemy, by type. */
export function drawEnemy(arena: Arena, g: CanvasRenderingContext2D, s: State, e: Enemy) {
  const c = arena.colors;
  const flash = e.hit < 0.06;
  const { x, y } = e;
  const r = e.r * LOOK_K;
  switch (e.type) {
    case 'dart':
      arena.gem(g, x, y, r, flash ? c.paper : c.p[1], dartTrace);
      break;
    case 'kamikaze': {
      const warn = e.path.k === 'dive' && e.phase === 1;
      const lit = warn && Math.floor((e.pt / DIVE_WARN) * 6) % 2 === 0;
      if (warn) {
        // Where it's about to dash: a dotted line to the ship.
        g.strokeStyle = alpha(c.bad, 0.45);
        g.lineWidth = 1.2;
        g.setLineDash([3, 5]);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(s.px, s.py);
        g.stroke();
        g.setLineDash([]);
      }
      arena.gem(g, x, y, r, flash || lit ? c.bad : c.p[6], spikeTrace, true, 1, e.t * 6);
      break;
    }
    case 'gunner': {
      arena.block(g, x - 3, y + r * 0.2, 6, r * 0.9, c.muted, 1.5);
      arena.block(g, x - r, y - r * 0.7, r * 2, r * 1.3, flash ? c.paper : c.p[0], 5);
      g.fillStyle = arena.tone(c.p[0]).edge;
      g.beginPath();
      g.arc(x, y - r * 0.05, 2.6, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'weaver': {
      // A comb: the curtain comes out of its teeth.
      for (let i = -3; i <= 3; i++) arena.box(g, x + i * 4 - 1, y + r * 0.3, 2, 6, c.muted, 1, false);
      arena.block(g, x - r * 1.4, y - r * 0.55, r * 2.8, r, flash ? c.paper : c.p[3], 4);
      break;
    }
    case 'carrier': {
      arena.block(g, x - r * 0.75, y - r * 1.5, r * 1.5, r * 3, flash ? c.paper : c.p[5], 6);
      g.fillStyle = c.paper;
      for (let i = -1; i <= 1; i++) g.fillRect(x - 2, y + i * r * 0.7 - 2, 4, 4);
      break;
    }
    case 'escort':
      arena.ball(g, x, y, r, flash ? c.paper : c.p[6]);
      break;
    case 'turret': {
      arena.disc(g, x, y, r + 2, mix(c.cellAlt, c.ink, 0.25));
      arena.ball(g, x, y, r * 0.7, flash ? c.paper : c.p[4], false);
      const a = Math.atan2(s.py - y, s.px - x);
      g.strokeStyle = c.ink;
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * r * 1.1, y + Math.sin(a) * r * 1.1);
      g.stroke();
      g.lineCap = 'butt';
      break;
    }
    case 'rock': {
      const t = arena.tone(flash ? c.paper : stone(arena));
      const n = 9;
      const rot = e.t * (e.seed - 0.5) * 2;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const a = rot + (i * Math.PI * 2) / n;
        const k = 0.78 + 0.22 * Math.sin(e.seed * 40 + i * 2.3);
        if (i) g.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
        else g.moveTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
      }
      g.closePath();
      g.fillStyle = t.base;
      g.fill();
      g.strokeStyle = t.edge;
      g.lineWidth = arena.lw * 0.8;
      g.stroke();
      g.fillStyle = t.lo;
      g.beginPath();
      g.arc(x + r * 0.25, y + r * 0.15, r * 0.22, 0, Math.PI * 2);
      g.arc(x - r * 0.3, y - r * 0.25, r * 0.14, 0, Math.PI * 2);
      g.fill();
      break;
    }
    default:
      break;
  }
  if (e.max >= 8 && e.hp < e.max) {
    g.fillStyle = alpha(c.ink, 0.3);
    g.fillRect(x - r, y - r - 7, r * 2, 2.5);
    g.fillStyle = c.bad;
    g.fillRect(x - r, y - r - 7, (r * 2 * e.hp) / e.max, 2.5);
  }
}

/** The boss: a hull shaped by its id, gun pods, a cockpit that glows hotter each phase. */
export function drawBoss(arena: Arena, g: CanvasRenderingContext2D, b: Boss) {
  const c = arena.colors;
  const { w, h, id } = b.spec;
  const flash = b.hit < 0.05;
  const fill = flash ? c.paper : { warden: c.p[0], hive: c.p[6], fortress: c.p[4], dreadnought: c.p[1] }[id];
  const { x, y } = b;
  if (id === 'hive') {
    for (const side of [-1, 1]) arena.gem(g, x + side * w * 0.7, y, h * 0.8, fill, spikeTrace, true, 1, arena.time * side);
    arena.ball(g, x, y, h * 1.15, fill);
  } else {
    arena.block(g, x - w, y - h * 0.4, w * 2, h * 0.9, fill, 6);
    arena.block(g, x - w * 0.45, y - h, w * 0.9, h * 2, fill, 8);
    if (id !== 'warden') for (const side of [-1, 1]) arena.block(g, x + side * (w * 0.8) - 6, y + h * 0.2, 12, h * 0.9, c.muted, 3);
  }
  const hot = mix(c.accent, c.bad, b.phase / 2);
  g.fillStyle = alpha(hot, 0.35 + 0.25 * Math.sin(arena.time * (4 + b.phase * 3)));
  g.beginPath();
  g.arc(x, y + 1, h * 0.55, 0, Math.PI * 2);
  g.fill();
  arena.disc(g, x, y + 1, h * 0.32, hot);
}

/** Enemy bullets: a soft glow, a coloured body and a pale core. */
export function drawBullets(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = arena.colors;
  for (const b of s.bullets) {
    const col = bulletColor(arena, b.p);
    g.fillStyle = arena.tone(col).glow;
    g.beginPath();
    g.arc(b.x, b.y, b.r + 2.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = col;
    g.strokeStyle = c.ink;
    g.lineWidth = arena.lw * 0.45;
    g.beginPath();
    g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = c.paper;
    g.beginPath();
    g.arc(b.x, b.y, b.r * 0.42, 0, Math.PI * 2);
    g.fill();
  }
}

/** Your shots and the ship: blinking while safe, its hit core shown as a bright dot, the shield bubble. */
export function drawShip(arena: Arena, g: CanvasRenderingContext2D, s: State, dead: boolean) {
  const c = arena.colors;
  const at = arena.tone(c.accent);
  for (const sh of s.shots) {
    g.fillStyle = at.glow;
    g.fillRect(sh.x - 2.5, sh.y - 6, 5, 14);
    arena.box(g, sh.x - 1.5, sh.y - 5, 3, 10, c.accent, 1.5, false);
  }
  if (dead || (s.safe > 0 && s.safe < SAFE_S && Math.floor(s.safe * 12) % 2 === 1)) return;
  const { px: x, py: y } = s;
  // Engine flame.
  g.fillStyle = arena.tone(c.bad).glow;
  g.beginPath();
  g.ellipse(x, y + 12, 4, 6 + Math.sin(arena.time * 40) * 2, 0, 0, Math.PI * 2);
  g.fill();
  arena.gem(g, x, y, 14, c.accent, shipTrace);
  if (s.shield) {
    g.strokeStyle = c.good;
    g.fillStyle = arena.tone(c.good).glow;
    g.lineWidth = arena.lw * (0.8 + 0.3 * Math.sin(arena.time * 8));
    g.beginPath();
    g.arc(x, y, 20, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // The hit core: only this dot counts.
  g.fillStyle = c.paper;
  g.strokeStyle = c.coal;
  g.lineWidth = arena.lw * 0.5;
  g.beginPath();
  g.arc(x, y + 1, SHIP_R, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

/** Boss hits left, the combo meter, the spread timer and the bombs in stock. */
export function drawHud(arena: Arena, g: CanvasRenderingContext2D, s: State) {
  const c = arena.colors;
  const b = s.boss;
  if (b?.alive && b.y > 0) {
    g.fillStyle = alpha(c.ink, 0.25);
    g.fillRect(10, 8, W - 20, 5);
    g.fillStyle = mix(c.accent, c.bad, b.phase / 2);
    g.fillRect(10, 8, ((W - 20) * Math.max(0, b.hp)) / b.spec.hp, 5);
    g.fillStyle = c.ink;
    for (const k of [1 / 3, 2 / 3]) g.fillRect(10 + (W - 20) * k - 0.5, 7, 1, 7);
  }
  const n = s.combo.count;
  if (n > 1) {
    const next = COMBO_TIERS.find((x) => x > n) ?? n;
    const prev = COMBO_TIERS.findLast((x) => x <= n) ?? 0;
    g.fillStyle = alpha(c.accent, 0.85);
    g.fillRect(0, H - 3, next > prev ? (W * (n - prev)) / (next - prev) : W, 3);
  }
  if (s.spread > 0) {
    g.fillStyle = alpha(c.good, 0.8);
    g.fillRect(0, H - 7, (W * s.spread) / SPREAD_S, 2.5);
  }
  for (let i = 0; i < MAX_BOMBS; i++) {
    const on = i < s.bombs;
    g.globalAlpha = on ? 1 : 0.25;
    arena.ball(g, 14 + i * 15, H - 18, 5, on ? c.bad : c.muted, false);
    g.globalAlpha = 1;
  }
}

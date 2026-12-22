import './style.css';
import { L, P } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { gestures } from '../../kits/gesture/gesture';
import { glyphPath } from '../../kits/glyph/glyph';
import { haptic, sfx } from '../../kits/sound/sound';
import {
  ammoFor,
  AMMO_POINTS,
  ammoLeft,
  AIM_MIN_Y,
  blastMax,
  BIG_S,
  blastR,
  citiesFor,
  CITY_POINTS,
  CITY_W,
  CRATE_AMMO,
  fire,
  GROUND_Y,
  citiesLeft,
  holdFor,
  H,
  incoming,
  MISSILE_POINTS,
  SLOW_S,
  STREAK_TIERS,
  SUPPLY_AMMO,
  waveSize,
  step,
  W,
  type KindId,
  type Power,
  type TwistId,
} from './rules';
import { drawBomber, drawCrate, drawFog, drawWind, traceWeave } from './draw';
import { createLevel } from './level';
import type { PackWave } from './pack';

/** Glyph for a missile that will split (a diamond head). */
const DIAMOND = 1;

/**
 * What each kind of wave is called on the start gate: a name, a blurb, and a short tag for when a
 * twist shares the blurb (≤ 30 characters).
 */
const KIND_NAMES: Record<Exclude<KindId, 'pack'>, () => [name: string, blurb: string, tag: string]> = {
  barrage: () => [
    L('Barrage', 'Barrage'),
    L('Salvos rain down from all over the sky.', 'Des salves tombent de partout dans le ciel.'),
    L('Salvos from all over', 'Des salves de partout'),
  ],
  weavers: () => [
    L('Weavers', 'Zigzags'),
    L('Missiles swing side to side: lead them well.', 'Les missiles zigzaguent : visez bien devant.'),
    L('Missiles that zigzag', 'Des missiles en zigzag'),
  ],
  swarm: () => [
    L('Swarm', 'Essaim'),
    L('Tight packs: one blast can take them all.', 'Des grappes serrées : une explosion peut tout prendre.'),
    L('Tight packs to chain', 'Des grappes à enchaîner'),
  ],
  volley: () => [
    L('Volleys', 'Volées'),
    L('Wide fans fall all at once, then a lull.', 'De larges éventails tombent d’un coup, puis le calme.'),
    L('Wide fans all at once', 'Des éventails d’un coup'),
  ],
  flank: () => [
    L('Flankers', 'Flanc'),
    L('Low raiders sneak in from the edges.', 'Des raids bas surgissent des côtés.'),
    L('Raids from the edges', 'Des raids par les côtés'),
  ],
  heavy: () => [
    L('Heavy warheads', 'Ogives lourdes'),
    L('Armoured missiles take two blasts.', 'Les missiles blindés demandent deux explosions.'),
    L('Armour takes two hits', 'Blindés : deux explosions'),
  ],
  mirv: () => [
    L('Cluster bombs', 'Fragmentation'),
    L('More missiles split: catch them high.', 'Plus de missiles se divisent : interceptez-les haut.'),
    L('More splitting missiles', 'Plus de têtes multiples'),
  ],
  sprinters: () => [
    L('Sprinters', 'Sprinteurs'),
    L('Some crawl down, then sprint past their mark.', 'Certains descendent lentement, puis foncent.'),
    L('Slow, then a sprint', 'Lents, puis ils foncent'),
  ],
  bombers: () => [
    L('Bombers', 'Bombardiers'),
    L('Bombers drop missiles as they cross: down them early.', 'Les bombardiers larguent en passant : abattez-les tôt.'),
    L('Down the bombers early', 'Abattez les bombardiers'),
  ],
};

/** The twist stacked on top at Expert and Master: a name and a short tag (≤ 27 characters). */
const TWIST_NAMES: Record<TwistId, () => string> = {
  fog: () => L('fog hides the high sky', 'brouillard dans le haut'),
  wind: () => L('wind drifts your blasts', 'le vent pousse vos tirs'),
  rationed: () => L('less ammo, one more crate', 'moins de tirs, +1 caisse'),
  overdrive: () => L('faster missiles', 'missiles plus rapides'),
};

/** The start gate's name and blurb for a dealt wave (its kind or hand-made wave, and its twist). */
export function variantOf(s: { kind: KindId; pack: PackWave | null; twist: TwistId | null }) {
  const [name, blurb, tag] = s.pack ? [s.pack.name(), s.pack.tag(), s.pack.tag()] : KIND_NAMES[s.kind as Exclude<KindId, 'pack'>]();
  return {
    id: [s.pack ? `pack-${s.pack.id}` : s.kind, s.twist].filter(Boolean).join('+'),
    name,
    blurb: s.twist ? `${tag} + ${TWIST_NAMES[s.twist]()}` : blurb,
  };
}

const POWER_NAMES: Record<Power, () => string> = {
  big: () => L('Big blasts!', 'Grosses explosions!'),
  supply: () => L(`+${SUPPLY_AMMO} interceptors each!`, `+${SUPPLY_AMMO} intercepteurs chacun!`),
  slow: () => L('Slow motion!', 'Ralenti!'),
  rebuild: () => L('City rebuilt!', 'Ville rebâtie!'),
};

export const skyguard: GameDef = {
  id: 'skyguard',
  get name() {
    return L('Sky Guard', 'Garde céleste');
  },
  get rules() {
    return L('Blast the falling missiles to save your cities.', 'Faites exploser les missiles pour sauver vos villes.');
  },
  category: 'aim',
  help: () => ({
    goal: L(
      `Stop the wave of missiles with enough cities still standing: ${holdFor(1)} at Easy and Medium, ${holdFor(3)} at Hard, one above.`,
      `Arrêtez la vague de missiles avec assez de villes encore debout : ${holdFor(1)} en Facile et Moyen, ${holdFor(3)} en Difficile, une au-delà.`,
    ),
    steps: [
      L(
        'Missiles fall toward your cities and launchers. One hit wrecks what it lands on.',
        'Des missiles tombent vers vos villes et vos lanceurs. Un impact détruit ce qu’il touche.',
      ),
      L(
        'Each interceptor flies to the point you pick and bursts into a growing blast. Anything inside blows up, which can set off more.',
        'Chaque intercepteur vole jusqu’au point choisi et éclate en une explosion qui grandit. Tout ce qui s’y trouve saute, et peut en faire sauter d’autres.',
      ),
      L(
        'Ammo is limited per launcher. Diamond heads split, ringed heads take two blasts, sprinters dive past their dotted mark, and bombers drop missiles as they cross. From Expert on, fog, wind, rationing or overdrive is added on top.',
        'Les munitions sont limitées par lanceur. Les têtes en losange se divisent, les têtes cerclées demandent deux explosions, les sprinteurs foncent passé leur marque pointillée et les bombardiers larguent en passant. Dès Expert, brouillard, vent, rationnement ou surrégime s’ajoutent.',
      ),
      L(
        `Blast a parachute crate for ${CRATE_AMMO} interceptors. A clean streak (no wasted shot, nothing landing) brings big blasts at ${STREAK_TIERS[0]}, a resupply at ${STREAK_TIERS[1]}, slow motion at ${STREAK_TIERS[2]} and a rebuilt city at ${STREAK_TIERS[3]}.`,
        `Faites sauter une caisse en parachute pour ${CRATE_AMMO} intercepteurs. Une série parfaite (aucun tir perdu, rien qui touche le sol) donne de grosses explosions à ${STREAK_TIERS[0]}, un ravitaillement à ${STREAK_TIERS[1]}, le ralenti à ${STREAK_TIERS[2]} et une ville rebâtie à ${STREAK_TIERS[3]}.`,
      ),
      L(
        'Tap or click the sky: the nearest launcher with ammo fires there.',
        'Touchez ou cliquez le ciel : le lanceur le plus proche qui a des munitions y tire.',
      ),
      L(
        'Keyboard: arrows move the crosshair, Space fires, Z X C fire from the left, middle or right launcher, P to pause.',
        'Clavier : les flèches bougent le viseur, Espace tire, Z X C tirent du lanceur de gauche, du centre ou de droite, P pour la pause.',
      ),
    ],
    tips: [
      L('Aim ahead of a missile: the blast takes a moment to grow.', 'Visez devant le missile : l’explosion prend un moment à grandir.'),
      L(
        'Every shot should catch something: a blast into empty sky ends your streak.',
        'Chaque tir devrait toucher quelque chose : une explosion dans le vide met fin à votre série.',
      ),
      L(
        `${MISSILE_POINTS} per missile, ${CITY_POINTS} per city standing and ${AMMO_POINTS} per interceptor left at the end.`,
        `${MISSILE_POINTS} par missile, ${CITY_POINTS} par ville debout et ${AMMO_POINTS} par intercepteur restant à la fin.`,
      ),
    ],
  }),
  stars: (d) => {
    // Two: nearly every missile and three cities in four. Three: every missile and city, with ammo
    // to spare (only a clean streak's resupplies and the supply crates leave that much).
    const kills = waveSize(d) * MISSILE_POINTS;
    const cities = citiesFor(d);
    const spare = Math.round(3 * ammoFor(d) * byLevel(d, [0.5, 0.6, 0.65, 0.5, 0.3]));
    return [Math.round(kills * 0.95) + Math.ceil(cities * 0.75) * CITY_POINTS, kills + cities * CITY_POINTS + spare * AMMO_POINTS];
  },
  par: (d) => byLevel(d, [27, 30, 33, 36, 37]),
  pad: () => ({ left: 'dpad', right: [btn(' ', 'fire', L('Fire', 'Tirer'))] }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    ctx.variant(variantOf(s));
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    const held = new Set<string>();
    /** Show the crosshair once the player has pointed or used the arrows. */
    let hover = false;
    let ended = false;
    /** Blast size without the big-blast power (bigger ones draw in another colour). */
    const blastMax0 = blastMax(s) + 0.5;
    /** Arena time each launcher last fired (its barrel kicks back). */
    const firedAt = [-9, -9, -9];

    const status = () =>
      ctx.status(
        [
          P(incoming(s), ['missile left', 'missiles left'], ['missile restant', 'missiles restants']),
          holdFor(s.d) > 1 ? L(`${citiesLeft(s)} cities, keep ${holdFor(s.d)}`, `${citiesLeft(s)} villes, gardez-en ${holdFor(s.d)}`) : '',
          P(ammoLeft(s), ['interceptor', 'interceptors'], ['intercepteur', 'intercepteurs']),
          s.streak > 1 ? L(`streak ${s.streak}`, `série ${s.streak}`) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );

    function drawCity(g: CanvasRenderingContext2D, x: number, alive: boolean, k: number) {
      const c = arena.colors;
      if (!alive) {
        // Rubble, still smoking.
        arena.block(g, x - CITY_W / 2, GROUND_Y - 6, CITY_W * 0.55, 6, c.muted, 1.5, false);
        arena.block(g, x - CITY_W / 2 + CITY_W * 0.4, GROUND_Y - 9, CITY_W * 0.6, 9, c.muted, 1.5, false);
        if (!ended && Math.sin(arena.time * 3 + k * 1.7) > 0.97)
          fx.burst(x, GROUND_Y - 10, c.muted, 1, 25, 4, 1.2, 'dot', -30, -Math.PI / 2, 0.6);
        return;
      }
      // Three towers of fixed (but varied) heights, with lit windows.
      const hs = [18, 28, 22].map((h, i) => h + ((k * 5 + i * 3) % 7));
      const w = CITY_W / 3;
      hs.forEach((h, i) => arena.block(g, x - CITY_W / 2 + i * w, GROUND_Y - h, w, h, c.p[(k + i) % 2 ? 4 : 5], 1.5, true, 0.5));
      g.fillStyle = c.paper;
      g.globalAlpha = arena.dark ? 0.85 : 0.7;
      hs.forEach((h, i) => {
        for (let y = GROUND_Y - h + 4; y < GROUND_Y - 5; y += 6) g.fillRect(x - CITY_W / 2 + i * w + w / 2 - 1.25, y, 2.5, 3);
      });
      g.globalAlpha = 1;
    }

    function drawBase(g: CanvasRenderingContext2D, i: number) {
      const c = arena.colors;
      const b = s.bases[i];
      // A barrel that turns towards the crosshair and kicks back when it fires.
      if (b.alive) {
        const a = Math.atan2(Math.min(AIM_MIN_Y, s.cy) - (GROUND_Y - 13), s.cx - b.x);
        const kick = Math.max(0, 1 - (arena.time - firedAt[i]) / 0.15) * 4;
        g.save();
        g.translate(b.x, GROUND_Y - 13);
        g.rotate(hover ? a : -Math.PI / 2);
        arena.box(g, -kick, -2.5, 13, 5, c.muted, 1.5, false);
        g.restore();
      }
      g.fillStyle = b.alive ? c.accent : c.muted;
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.8;
      g.beginPath();
      g.moveTo(b.x - 18, GROUND_Y);
      g.lineTo(b.x - 9, GROUND_Y - 13);
      g.lineTo(b.x + 9, GROUND_Y - 13);
      g.lineTo(b.x + 18, GROUND_Y);
      g.closePath();
      g.fill();
      g.stroke();
      if (!b.alive) return;
      // Interceptors left: a number on the mound, red when out.
      g.font = `800 10px ${arena.family}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = b.ammo ? c.coal : c.bad;
      g.fillText(String(b.ammo), b.x, GROUND_Y - 5.5);
      g.fillStyle = c.fg;
      for (let k = 0; k < b.ammo; k++) g.fillRect(b.x - 15 + (k % 10) * 3, GROUND_Y + 6 + Math.floor(k / 10) * 5, 2, 3.5);
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      arena.field(g, 0, 0, W, H, 25, 0, false);
      // Ground.
      g.fillStyle = c.cell;
      g.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.8;
      g.beginPath();
      g.moveTo(0, GROUND_Y);
      g.lineTo(W, GROUND_Y);
      g.stroke();

      s.cities.forEach((ct, k) => drawCity(g, ct.x, ct.alive, k));
      for (let i = 0; i < s.bases.length; i++) drawBase(g, i);

      // Missiles: a trail fading back to where they came in, a glowing head (a diamond if it will split).
      g.lineCap = 'round';
      // Under fog, nothing shows above the cloud deck.
      g.save();
      if (s.fog) {
        g.beginPath();
        g.rect(0, s.fog, W, H - s.fog);
        g.clip();
      }
      for (const m of s.missiles) {
        if (m.gap) {
          drawBomber(arena, g, m);
          continue;
        }
        if (m.boost) {
          // A booster's sprint mark: a short dotted tick at the height where it will dive.
          g.strokeStyle = alpha(c.bad, 0.55);
          g.lineWidth = 1.2;
          g.setLineDash([2, 3]);
          g.beginPath();
          g.moveTo(m.x - 9 + (m.tx - m.x) * ((m.boost - m.y) / (m.ty - m.y)), m.boost);
          g.lineTo(m.x + 9 + (m.tx - m.x) * ((m.boost - m.y) / (m.ty - m.y)), m.boost);
          g.stroke();
          g.setLineDash([]);
        }
        const tail = g.createLinearGradient(m.x0, m.y0, m.x, m.y);
        tail.addColorStop(0, alpha(c.bad, 0));
        tail.addColorStop(1, c.bad);
        g.strokeStyle = tail;
        g.lineWidth = m.hp > 1 ? 3.4 : 2.4;
        g.beginPath();
        g.moveTo(m.x0, m.y0);
        if (m.wob) traceWeave(g, m);
        g.lineTo(m.x, m.y);
        g.stroke();
        g.fillStyle = alpha(c.bad, 0.3 + 0.15 * Math.sin(arena.time * 14 + m.id));
        g.beginPath();
        g.arc(m.x, m.y, 7, 0, Math.PI * 2);
        g.fill();
        if (m.splitY) {
          g.fillStyle = c.bad;
          g.strokeStyle = c.ink;
          g.lineWidth = arena.lw * 0.6;
          glyphPath(g, DIAMOND, m.x, m.y, 6);
          g.fill();
          g.stroke();
        } else arena.ball(g, m.x, m.y, m.hp > 1 ? 4.6 : 3.6, m.hp > 1 ? c.coal : c.bad, false);
        if (m.hp > 1) {
          // Armour: a thick ring that pulses.
          g.strokeStyle = c.muted;
          g.lineWidth = 2.2;
          g.beginPath();
          g.arc(m.x, m.y, 7 + Math.sin(arena.time * 8 + m.id) * 0.8, 0, Math.PI * 2);
          g.stroke();
        } else if (m.skip >= 0) {
          // Armour gone: a broken ring.
          g.strokeStyle = c.muted;
          g.lineWidth = 1.4;
          g.beginPath();
          g.arc(m.x, m.y, 6.5, 0.3, 1.6);
          g.moveTo(m.x + 6.5 * Math.cos(2.4), m.y + 6.5 * Math.sin(2.4));
          g.arc(m.x, m.y, 6.5, 2.4, 4.2);
          g.stroke();
        }
      }
      g.restore();
      if (s.fog) drawFog(arena, g, s.fog);
      if (s.wind) drawWind(arena, g, s.wind);
      for (const cr of s.crates) if (cr.t <= s.clock) drawCrate(arena, g, cr.x, cr.y);
      g.lineCap = 'butt';
      // Interceptors: a dashed trail and a mark where they'll burst.
      g.setLineDash([3, 3]);
      for (const sh of s.shots) {
        g.strokeStyle = c.accent;
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(sh.x0, sh.y0);
        g.lineTo(sh.x, sh.y);
        g.stroke();
      }
      g.setLineDash([]);
      for (const sh of s.shots) {
        g.strokeStyle = c.fg;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(sh.tx - 4, sh.ty - 4);
        g.lineTo(sh.tx + 4, sh.ty + 4);
        g.moveTo(sh.tx + 4, sh.ty - 4);
        g.lineTo(sh.tx - 4, sh.ty + 4);
        g.stroke();
        arena.ball(g, sh.x, sh.y, 3, c.accent, false);
      }
      // Blasts: a hot core fading out to the edge, with a bright rim.
      for (const b of s.blasts) {
        const r = blastR(b);
        if (r <= 0.5) continue;
        const col = b.kind === 'shot' ? (b.max > blastMax0 ? c.good : c.accent) : b.kind === 'chain' ? c.p[3] : c.bad;
        const glow = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
        glow.addColorStop(0, alpha(c.paper, 0.95));
        glow.addColorStop(0.35, alpha(col, 0.85));
        glow.addColorStop(1, alpha(col, 0.25));
        g.fillStyle = glow;
        g.beginPath();
        g.arc(b.x, b.y, r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = col;
        g.lineWidth = arena.lw;
        g.stroke();
      }

      // Crosshair, with the blast's reach.
      if (hover && !ended) {
        g.strokeStyle = c.fg;
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(s.cx, s.cy, 7, 0, Math.PI * 2);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          g.moveTo(s.cx + dx * 4, s.cy + dy * 4);
          g.lineTo(s.cx + dx * 11, s.cy + dy * 11);
        }
        g.stroke();
        g.strokeStyle = c.muted;
        g.lineWidth = 1;
        if (s.big > 0) {
          g.strokeStyle = c.good;
          g.lineWidth = 1.6;
        }
        g.setLineDash([2, 4]);
        g.beginPath();
        g.arc(s.cx, s.cy, blastMax(s), 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      }
      drawStreak(g);
      arena.overlay(g);
    }

    /** Streak meter along the top (fills to the next milestone), and timers for the powers running. */
    function drawStreak(g: CanvasRenderingContext2D) {
      if (ended) return;
      const c = arena.colors;
      if (s.slow > 0) {
        // Slow motion: the sky takes a cold tint.
        g.fillStyle = alpha(c.p[4], 0.08 + 0.04 * Math.sin(arena.time * 4));
        g.fillRect(0, 0, W, GROUND_Y);
        g.fillStyle = c.p[4];
        g.fillRect(0, 7, W * (s.slow / SLOW_S), 3);
      }
      if (s.big > 0) {
        g.fillStyle = c.good;
        g.fillRect(0, 11, W * (s.big / BIG_S), 3);
      }
      if (s.streak < 2) return;
      const top = s.tier >= STREAK_TIERS.length;
      const prev = s.tier ? STREAK_TIERS[s.tier - 1] : 0;
      const k = top ? 1 : (s.streak - prev) / (STREAK_TIERS[s.tier] - prev);
      g.fillStyle = alpha(c.accent, 0.25);
      g.fillRect(0, 0, W, 5);
      g.fillStyle = c.accent;
      g.fillRect(0, 0, W * Math.min(1, k), 5);
      g.font = `800 11px ${arena.family}`;
      g.textAlign = 'right';
      g.textBaseline = 'top';
      g.fillStyle = c.fg;
      g.fillText(top ? `×${s.streak}` : `×${s.streak} / ${STREAK_TIERS[s.tier]}`, W - 6, 18);
      g.textBaseline = 'alphabetic';
    }

    const shoot = (x: number, y: number, force = -1) => {
      const ammo = s.bases.map((b) => b.ammo);
      if (fire(s, x, y, force)) {
        const i = s.bases.findIndex((b, k) => b.ammo !== ammo[k]);
        firedAt[i] = arena.time;
        fx.burst(s.bases[i].x, GROUND_Y - 16, arena.colors.accent, 5, 70, 2.5, 0.3, 'spark', 0, -Math.PI / 2, 1.2);
        sfx('shoot', { vol: 0.8 });
        status();
      } else {
        sfx('error', { vol: 0.7 });
        fx.text(
          Math.max(30, Math.min(W - 30, x)),
          Math.min(AIM_MIN_Y, y) - 12,
          L('No ammo', 'Plus de munitions'),
          arena.colors.bad,
          11,
          0.7,
        );
      }
    };
    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: 10,
      onDown(p) {
        hover = true;
        s.cx = p.x;
        s.cy = Math.min(AIM_MIN_Y, p.y);
        shoot(p.x, p.y);
      },
      onMove(p) {
        hover = true;
        s.cx = p.x;
        s.cy = Math.min(AIM_MIN_Y, p.y);
      },
    });

    const syncKeys = () => {
      s.kx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      s.ky = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
    };

    ctx.score(0);
    status();
    return {
      draw,
      frame(dt) {
        const before = incoming(s);
        const ev = step(s, dt);
        arena.update(dt);
        const c = arena.colors;
        if (ev.killed) {
          sfx('pop', { pitch: Math.min(8, ev.killed * 2) });
          // Chain blasts born this frame mark the missiles that just blew up.
          for (const b of s.blasts)
            if (b.kind === 'chain' && b.age === 0) {
              fx.burst(b.x, b.y, c.p[3], 8, 110, 2.5, 0.45, 'spark', 60);
              fx.text(b.x, b.y - 14, `+${MISSILE_POINTS}`, c.fg, 11, 0.7);
            }
          if (ev.killed >= 3) fx.shake(2, 0.2);
          if (s.streak >= 2 && !ev.tier) {
            const b = s.blasts.findLast((x) => x.kind === 'chain');
            if (b) comboPop(fx, b.x, b.y - 26, s.streak, c.accent);
          }
        }
        for (const k of ev.drops) {
          fx.burst(k.x, k.y + 6, c.muted, 3, 40, 2, 0.3, 'dot', 60);
          sfx('shoot', { vol: 0.4, pitch: -4 });
        }
        for (const k of ev.cracked) {
          fx.burst(k.x, k.y, c.muted, 8, 90, 2.5, 0.4, 'square', 120);
          fx.text(k.x, k.y - 14, L('Armour!', 'Blindé!'), c.muted, 10, 0.6);
          sfx('hit', { pitch: 2 });
        }
        for (const k of ev.crates) {
          fx.burst(k.x, k.y, c.good, 12, 120, 3, 0.6, 'square', 80);
          fx.ring(k.x, k.y, c.good, 6, 34, 0.4, arena.lw);
          fx.text(k.x, k.y - 16, L(`+${CRATE_AMMO} interceptors`, `+${CRATE_AMMO} intercepteurs`), c.good, 12, 0.9);
          sfx('power', { pitch: 4 });
        }
        if (ev.tier && ev.power) {
          comboTier(fx, ev.tier, ev.power === 'slow' ? c.p[4] : ev.power === 'big' ? c.good : c.accent, POWER_NAMES[ev.power]());
          if (ev.rebuilt >= 0) {
            const x = s.cities[ev.rebuilt].x;
            fx.burst(x, GROUND_Y - 14, c.good, 14, 120, 3, 0.7, 'square', 120, -Math.PI / 2, Math.PI);
            fx.ring(x, GROUND_Y - 10, c.good, 6, 36, 0.5, arena.lw * 1.4);
          } else if (ev.power === 'supply' || ev.power === 'rebuild')
            for (const b of s.bases) if (b.alive) fx.ring(b.x, GROUND_Y - 8, c.good, 6, 28, 0.5, arena.lw);
        }
        if (ev.broke >= 5) fx.text(W / 2, 34, L(`Streak over · ${ev.broke}`, `Fin de série · ${ev.broke}`), c.muted, 11, 0.9);
        for (const im of ev.impacts) {
          if (im.wrecked) {
            fx.burst(im.x, GROUND_Y - 8, c.p[4], 12, 150, 4, 0.7, 'square', 300, -Math.PI / 2, Math.PI);
            fx.burst(im.x, GROUND_Y - 8, c.muted, 8, 60, 6, 1, 'dot', -40, -Math.PI / 2, 1);
            fx.ring(im.x, GROUND_Y, c.bad, 6, 40, 0.45, arena.lw * 1.5);
            fx.shake(6, 0.4);
            fx.flash(c.bad, 0.22, 0.35);
          } else {
            fx.burst(im.x, GROUND_Y - 2, c.muted, 6, 70, 3, 0.4, 'dot', 200, -Math.PI / 2, Math.PI * 0.8);
            fx.shake(2, 0.2);
          }
        }
        if (ev.impacts.length) {
          sfx('boom');
          if (ev.impacts.some((i) => i.wrecked)) {
            haptic(30);
            if (!ev.over && holdFor(s.d) > 1 && citiesLeft(s) === holdFor(s.d))
              fx.strip(
                L('No city to spare!', 'Plus de ville en trop!'),
                c.bad,
                L('Lose one more and it’s over', 'Une de moins et c’est fini'),
              );
          }
        }
        if (ev.killed || ev.cleared) ctx.score(s.score);
        if (ev.killed || ev.impacts.length || ev.crates.length || ev.tier || ev.broke || incoming(s) !== before) status();
        if (ev.cleared || ev.over) {
          ended = true;
          if (ev.cleared)
            for (const ct of s.cities)
              if (ct.alive) fx.burst(ct.x, GROUND_Y - 30, c.p[(ct.x | 0) % 5], 8, 160, 3.5, 0.9, 'square', 200);
              else if (holdFor(s.d) > 1)
                fx.banner(
                  L('Too few cities!', 'Pas assez de villes!'),
                  c.bad,
                  L(`${holdFor(s.d)} needed`, `Il en fallait ${holdFor(s.d)}`),
                );
          fx.flash(ev.cleared ? c.good : c.bad, 0.2, 0.5);
          arena.linger(1.4);
        }
        draw();
        if (ev.cleared) ctx.win();
        else if (ev.over) ctx.lose();
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        const down = e.type === 'keydown';
        const dir = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' }[k];
        if (dir) {
          hover = true;
          if (down) held.add(dir);
          else held.delete(dir);
          syncKeys();
          return true;
        }
        const force = ['z', 'x', 'c'].indexOf(k);
        if (k === ' ' || k === 'enter' || force >= 0) {
          if (down && !e.repeat) shoot(s.cx, s.cy, force);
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

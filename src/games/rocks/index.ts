import './style.css';
import { L, P } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef, type Variant } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { outBack } from '../../kits/arena/ease';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { gestures, LeftRight } from '../../kits/gesture/gesture';
import { haptic, sfx } from '../../kits/sound/sound';
import {
  crystal,
  crystalMarks,
  drawHeat,
  drawHud,
  drawIncoming,
  drawMines,
  drawShield,
  drawShots,
  drawUfo,
  drawWell,
  ghosts,
  hpPips,
  iron,
  ironMarks,
  seeker,
  seekerEye,
  stone,
} from './draw';
import type { Flow } from './pack';
import {
  BOMB_R,
  BULLET_R,
  COMBO_PAY,
  COMBO_TIERS,
  createLevel,
  H,
  type KindId,
  LIFE_BONUS,
  MINE_BLAST,
  MINE_POINTS,
  MOTHER_HP,
  parFor,
  POINTS,
  type Power,
  ROCK_R,
  type Rock,
  rockPoints,
  SHIP_R,
  type State,
  step,
  targetsLeft,
  TIME_POINTS,
  type TwistId,
  UFO_POINTS,
  W,
  wrapD,
} from './rules';

/** What each kind of field is called on the start gate: name, blurb, and a short blurb to pair with a twist. */
const KIND_NAMES: Record<Exclude<KindId, 'pack'>, () => [name: string, blurb: string, short: string]> = {
  belt: () => [
    L('Rock belt', 'Ceinture'),
    L('Big rocks all around: break them to dust.', 'De gros rochers tout autour : réduisez-les en poussière.'),
    L('Big rocks all around', 'Gros rochers tout autour'),
  ],
  swarm: () => [
    L('Swarm', 'Essaim'),
    L('Twice as many rocks, smaller and quicker.', 'Deux fois plus de rochers, plus petits et plus vifs.'),
    L('Twice the rocks, smaller', 'Deux fois plus de rochers'),
  ],
  minefield: () => [
    L('Minefield', 'Champ de mines'),
    L('Shoot the mines to blast the rocks near them.', 'Tirez sur les mines pour faire sauter les rochers voisins.'),
    L('Mines blast nearby rocks', 'Les mines font tout sauter'),
  ],
  hunter: () => [
    L('Saucer hunt', 'Soucoupe en chasse'),
    L('A saucer hunts you: shoot it down too.', 'Une soucoupe vous traque : abattez-la aussi.'),
    L('A saucer hunts you', 'Une soucoupe vous traque'),
  ],
  iron: () => [
    L('Iron rocks', 'Rochers de fer'),
    L('Dark iron rocks take two hits a piece.', 'Les rochers de fer encaissent deux coups par morceau.'),
    L('Iron rocks take two hits', 'Fer : deux coups par morceau'),
  ],
  well: () => [
    L('Gravity well', 'Puits de gravité'),
    L('A well bends every path: stay off its core.', 'Un puits courbe les trajectoires : évitez son cœur.'),
    L('A well bends every path', 'Un puits courbe les trajets'),
  ],
  crystal: () => [
    L('Crystal rocks', 'Rochers de cristal'),
    L('Crystal rocks split in three quicker pieces.', 'Les cristaux éclatent en trois morceaux plus vifs.'),
    L('Crystals split in three', 'Les cristaux éclatent en trois'),
  ],
  seekers: () => [
    L('Seekers', 'Chasseurs'),
    L('Red-eyed rocks steer straight at your ship.', 'Des rochers aux yeux rouges foncent sur vous.'),
    L('Red-eyed rocks hunt you', 'Des rochers vous pourchassent'),
  ],
  storm: () => [
    L('Meteor storm', 'Pluie de météores'),
    L('Half the rocks now, the rest blow in from the edges.', 'La moitié des rochers d’abord, le reste arrive des bords.'),
    L('Rocks keep blowing in', 'Les rochers arrivent sans cesse'),
  ],
  mother: () => [
    L('Mother rock', 'Roche mère'),
    L(`A huge rock takes ${MOTHER_HP} hits, then splits in three.`, `Une roche géante encaisse ${MOTHER_HP} coups, puis éclate en trois.`),
    L(`A ${MOTHER_HP}-hit mother rock`, `Une roche mère à ${MOTHER_HP} coups`),
  ],
};

/** How a hand-made field moves, for its blurb (long, short). */
const FLOW_NAMES: Record<Flow, () => [blurb: string, short: string]> = {
  orbit: () => [
    L('A charted field: the rocks circle around you.', 'Un terrain dessiné : les rochers tournent autour de vous.'),
    L('Charted: rocks circle you', 'Dessiné : les rochers tournent'),
  ],
  counter: () => FLOW_NAMES.orbit(),
  rows: () => [
    L('A charted field: rows of rocks slide past.', 'Un terrain dessiné : des rangées de rochers défilent.'),
    L('Charted: rows slide past', 'Dessiné : des rangées défilent'),
  ],
  cols: () => [
    L('A charted field: columns of rocks slide past.', 'Un terrain dessiné : des colonnes de rochers défilent.'),
    L('Charted: columns slide by', 'Dessiné : des colonnes défilent'),
  ],
  side: () => [
    L('A charted field: the rocks scatter sideways.', 'Un terrain dessiné : les rochers filent de côté.'),
    L('Charted: rocks scatter', 'Dessiné : rochers en tous sens'),
  ],
  still: () => [
    L('A charted field of slow, drifting rocks.', 'Un terrain dessiné de rochers lents, à la dérive.'),
    L('Charted: slow drifting rocks', 'Dessiné : rochers à la dérive'),
  ],
};

/** The second modifier at Expert and Master, added to the blurb. */
const TWIST_NAMES: Record<TwistId, () => string> = {
  fast: () => L('rocks fly faster', 'rochers plus rapides'),
  saucer: () => L('a saucer joins in', 'une soucoupe s’en mêle'),
  mines: () => L('three mines', 'trois mines'),
  well: () => L('a gravity well', 'un puits de gravité'),
  short: () => L('short-range gun', 'canon à courte portée'),
  slick: () => L('slick thrusters', 'propulseurs glissants'),
};

/** The start gate's name and blurb for a dealt field. */
export function variantOf(s: Pick<State, 'kind' | 'layout' | 'twist'>): Variant {
  const [name, blurb, short] =
    s.kind === 'pack' && s.layout ? [s.layout.name(), ...FLOW_NAMES[s.layout.flow]()] : KIND_NAMES[s.kind === 'pack' ? 'belt' : s.kind]();
  const id = s.layout ? `pack:${s.layout.id}` : s.kind;
  if (!s.twist) return { id, name, blurb };
  return { id: `${id}+${s.twist}`, name, blurb: `${short} + ${TWIST_NAMES[s.twist]()}` };
}

const POWER_NAMES: Record<Power, () => string> = {
  rapid: () => L('Rapid fire!', 'Tir rapide!'),
  spread: () => L('Spread shot!', 'Tir triple!'),
  shield: () => L('Shield!', 'Bouclier!'),
  bomb: () => L('Smart bomb!', 'Bombe!'),
  frenzy: () => L('Rapid spread!', 'Triple rapide!'),
};

export const rocks: GameDef = {
  id: 'rocks',
  get name() {
    return L('Rocks', 'Rochers');
  },
  get rules() {
    return L('Fly the ship and shoot every rock to dust.', 'Pilotez le vaisseau et pulvérisez tous les rochers.');
  },
  category: 'reflex',
  help: () => ({
    goal: L(
      'Shoot every rock, and every piece of it, without losing all your ships.',
      'Détruisez tous les rochers, et chacun de leurs morceaux, sans perdre tous vos vaisseaux.',
    ),
    steps: [
      L(
        'A big rock splits into two medium ones, a medium one into two small ones; small ones vanish. The field wraps around: leave by one edge, come back by the other.',
        'Un gros rocher se brise en deux moyens, un moyen en deux petits; les petits disparaissent. Le terrain boucle : sortez d’un côté, revenez de l’autre.',
      ),
      L(
        'A rock that hits you costs a ship. The next one appears in the centre, safe for a moment (it blinks).',
        'Un rocher qui vous touche coûte un vaisseau. Le suivant apparaît au centre, protégé un instant (il clignote).',
      ),
      L(
        'Shots don’t reach far. Each miss heats the gun, each hit cools it: when it overheats it jams for a few seconds and ends your combo.',
        'Les tirs ne vont pas loin. Chaque tir raté chauffe le canon, chaque coup au but le refroidit : s’il surchauffe, il s’enraye quelques secondes et le combo est perdu.',
      ),
      L(
        'Each card deals a field: a charted one, a swarm, mines, a saucer that fires back, iron or crystal rocks, seekers, a meteor storm, a mother rock or a gravity well. Expert and Master add a twist on top.',
        'Chaque carte a son terrain : un terrain dessiné, un essaim, des mines, une soucoupe qui riposte, des rochers de fer ou de cristal, des chasseurs, une pluie de météores, une roche mère ou un puits gravitationnel. Expert et Maître y ajoutent une variante.',
      ),
      L(
        'Touch and hold anywhere: the ship turns toward your finger and fires at what’s ahead; hold far from it to fly that way.',
        'Touchez et maintenez n’importe où : le vaisseau se tourne vers votre doigt et tire sur ce qui est devant; loin de lui, il avance.',
      ),
      L(
        'Keyboard: ← → to turn, ↑ to thrust, Space to shoot, P to pause.',
        'Clavier : ← → pour tourner, ↑ pour avancer, Espace pour tirer, P pour la pause.',
      ),
    ],
    tips: [
      L(
        `Small rocks are worth ${POINTS[1]}, medium ${POINTS[2]}, big ${POINTS[3]}. Each ship left adds ${LIFE_BONUS}, each second under par ${TIME_POINTS}.`,
        `Petit rocher : ${POINTS[1]}, moyen : ${POINTS[2]}, gros : ${POINTS[3]}. Chaque vaisseau restant ajoute ${LIFE_BONUS}, chaque seconde sous la normale ${TIME_POINTS}.`,
      ),
      L(
        `Hits in quick succession build a combo: ${COMBO_TIERS[0]} gives rapid fire, ${COMBO_TIERS[1]} a spread shot, ${COMBO_TIERS[2]} a shield, ${COMBO_TIERS[3]} a smart bomb, ${COMBO_TIERS[4]} rapid spread fire.`,
        `Des coups rapprochés font un combo : ${COMBO_TIERS[0]} donnent le tir rapide, ${COMBO_TIERS[1]} le tir triple, ${COMBO_TIERS[2]} un bouclier, ${COMBO_TIERS[3]} une bombe, ${COMBO_TIERS[4]} le triple rapide.`,
      ),
      L(
        `Each combo milestone also pays ${COMBO_PAY * 100}% more on every rock: three stars need long combos.`,
        `Chaque palier de combo paie aussi ${COMBO_PAY * 100} % de plus par rocher : trois étoiles demandent de longs combos.`,
      ),
      L(
        `The saucer is worth ${UFO_POINTS}, each mine ${MINE_POINTS}; iron pieces pay half as much again.`,
        `La soucoupe vaut ${UFO_POINTS}, chaque mine ${MINE_POINTS}; les morceaux de fer rapportent moitié plus.`,
      ),
      L(
        'Get close, aim, then shoot: spinning and spraying only jams the gun. Keep your finger near the ship to aim without moving.',
        'Approchez, visez, puis tirez : tirer en tournoyant ne fait qu’enrayer le canon. Gardez le doigt près du vaisseau pour viser sans bouger.',
      ),
    ],
  }),
  stars: (d) => {
    // Against every rock's plain points: two needs some combo pay and ships kept; three a clean, fast run
    // that keeps the combo at its upper milestones most of the way (about one run in five for a decent aim).
    const base = rockPoints(d);
    return [Math.round(base * byLevel(d, [1.4, 1.4, 1.4, 1.45, 1.5])), Math.round(base * byLevel(d, [1.65, 1.65, 1.65, 1.7, 1.85]))];
  },
  par: (d) => parFor(d),
  pad: () => ({
    left: [btn('ArrowLeft', 'ccw', L('Turn left', 'Tourner à gauche')), btn('ArrowRight', 'cw', L('Turn right', 'Tourner à droite'))],
    right: [btn('ArrowUp', 'thrust', L('Thrust', 'Avancer')), btn(' ', 'fire', L('Fire', 'Tirer'))],
  }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    ctx.variant(variantOf(s));
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    /** Seconds since the ship (re)appeared, for its warp-in. */
    let spawn = 0;
    let ended = false;
    const lr = new LeftRight();
    /** Arena time each rock was last shot at (it flashes), keyed by the rock. */
    const struck = new WeakMap<Rock, number>();

    const status = () => {
      const big = s.rocks.filter((r) => r.size === 3).length;
      ctx.status(
        [
          P(s.rocks.length, ['rock left', 'rocks left'], ['rocher restant', 'rochers restants']),
          big ? P(big, ['big', 'big'], ['gros', 'gros']) : '',
          targetsLeft(s) > s.rocks.length ? L('saucer', 'soucoupe') : '',
          s.combo > 1 ? `combo ×${s.combo}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
    };

    function rockPath(g: CanvasRenderingContext2D, r: Rock, x: number, y: number, k = 1) {
      const rad = ROCK_R[r.size] * k;
      g.beginPath();
      r.shape.forEach((f, i) => {
        const a = r.rot + (i * Math.PI * 2) / r.shape.length;
        const px = x + Math.cos(a) * rad * f;
        const py = y + Math.sin(a) * rad * f;
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
      });
      g.closePath();
    }

    const rockColor = (r: Rock) =>
      r.iron || r.size > 3 ? iron(arena) : r.crystal ? crystal(arena) : r.seek ? seeker(arena) : stone(arena);

    function drawRock(g: CanvasRenderingContext2D, r: Rock) {
      const c = arena.colors;
      const rad = ROCK_R[r.size];
      // Stone: a solid grey that reads on the dark sky and on paper alike, shaded on its lower right.
      const t = arena.tone(rockColor(r));
      for (const [x, y] of ghosts(r.x, r.y, rad)) {
        if (arena.sh) {
          g.fillStyle = c.drop;
          rockPath(g, r, x + arena.sh * 0.6, y + arena.sh * 0.6);
          g.fill();
        }
        rockPath(g, r, x, y);
        g.fillStyle = t.lo;
        g.fill();
        g.save();
        g.clip();
        rockPath(g, r, x - rad * 0.12, y - rad * 0.12, 0.92);
        g.fillStyle = t.base;
        g.fill();
        // Craters, turning with the rock.
        g.fillStyle = t.lo;
        for (const k of r.size > 1 ? [0, 2, 4] : [0]) {
          const a = r.rot + k * 2.1;
          const cr = rad * (0.13 + (k % 3) * 0.04);
          const qx = x + Math.cos(a) * rad * 0.42;
          const qy = y + Math.sin(a) * rad * 0.42;
          g.beginPath();
          g.arc(qx, qy, cr, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = t.hi;
          g.globalAlpha = 0.5;
          g.beginPath();
          g.arc(qx + cr * 0.35, qy + cr * 0.35, cr * 0.55, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
          g.fillStyle = t.lo;
        }
        if (r.iron || r.size > 3) ironMarks(g, arena, x, y, rad, r.rot, r.hp < r.max);
        if (r.crystal) crystalMarks(g, arena, x, y, rad, r.rot);
        if (r.seek) seekerEye(g, arena, x, y, rad, Math.atan2(wrapD(r.x, s.x, W), -wrapD(r.y, s.y, H)));
        g.restore();
        if (r.size > 3) hpPips(g, arena, x, y, rad, r.hp, r.max);
        rockPath(g, r, x, y);
        g.strokeStyle = t.edge;
        g.lineWidth = arena.lw * 0.8;
        g.lineJoin = 'round';
        g.stroke();
        const hit = struck.get(r);
        if (hit != null && arena.time - hit < 0.12) {
          g.globalAlpha = 0.7 * (1 - (arena.time - hit) / 0.12);
          g.fillStyle = c.paper;
          g.fill();
          g.globalAlpha = 1;
        }
      }
    }

    function shipPath(g: CanvasRenderingContext2D, x: number, y: number, k = 1) {
      const pt = (f: number, back: number) => {
        const a = s.a + f;
        return [x + Math.sin(a) * back * k, y - Math.cos(a) * back * k] as const;
      };
      g.beginPath();
      g.moveTo(...pt(0, SHIP_R * 1.6));
      g.lineTo(...pt(2.4, SHIP_R * 1.2));
      g.lineTo(...pt(Math.PI, SHIP_R * 0.45));
      g.lineTo(...pt(-2.4, SHIP_R * 1.2));
      g.closePath();
    }

    function drawShip(g: CanvasRenderingContext2D) {
      const c = arena.colors;
      if (!s.alive) return;
      const blink = s.safe > 0 && Math.floor(s.safe * 10) % 2 === 1;
      const pop = spawn < 0.4 ? Math.max(0.05, outBack(spawn / 0.4)) : 1;
      for (const [x, y] of ghosts(s.x, s.y, SHIP_R * 2)) {
        if (s.burning) {
          const len = SHIP_R * (1.3 + 0.5 * Math.sin(s.time * 40));
          const bx = x - Math.sin(s.a) * SHIP_R * 0.45;
          const by = y + Math.cos(s.a) * SHIP_R * 0.45;
          for (const [w, l, col] of [
            [4.5, len, c.p[0]],
            [2.4, len * 0.6, c.p[3]],
          ] as const) {
            g.fillStyle = col;
            g.beginPath();
            g.moveTo(bx + Math.cos(s.a) * w, by + Math.sin(s.a) * w);
            g.lineTo(bx - Math.sin(s.a) * l, by + Math.cos(s.a) * l);
            g.lineTo(bx - Math.cos(s.a) * w, by - Math.sin(s.a) * w);
            g.closePath();
            g.fill();
          }
        }
        if (arena.sh) {
          g.fillStyle = c.drop;
          shipPath(g, x + arena.sh * 0.6, y + arena.sh * 0.6, pop);
          g.fill();
        }
        const t = arena.tone(c.accent);
        g.fillStyle = blink ? c.cell : c.accent;
        g.strokeStyle = t.edge;
        g.lineWidth = arena.lw * 0.8;
        g.lineJoin = 'round';
        shipPath(g, x, y, pop);
        g.fill();
        g.stroke();
        // Cockpit.
        arena.disc(g, x + Math.sin(s.a) * SHIP_R * 0.35 * pop, y - Math.cos(s.a) * SHIP_R * 0.35 * pop, 2.2 * pop, c.coal);
        drawHeat(g, arena, s, x, y);
        if (s.shield) drawShield(g, arena, x, y, SHIP_R * 2.4);
        if (s.safe > 0) {
          // Shield bubble while safe.
          g.strokeStyle = c.accent;
          g.globalAlpha = 0.5 + 0.3 * Math.sin(arena.time * 10);
          g.lineWidth = arena.lw * 0.8;
          g.beginPath();
          g.arc(x, y, SHIP_R * 2.1, 0, Math.PI * 2);
          g.stroke();
          g.fillStyle = t.glow;
          g.globalAlpha = 0.25;
          g.fill();
          g.globalAlpha = 1;
        }
      }
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      // Fixed twinkling specks for a sense of space (no randomness: a simple hash).
      g.fillStyle = c.muted;
      for (let i = 0; i < 40; i++) {
        g.globalAlpha = 0.3 + 0.3 * Math.sin(arena.time * (0.7 + (i % 5) * 0.3) + i * 1.3);
        g.beginPath();
        g.arc((i * 97.3) % W, (i * 151.7 + (i % 7) * 23) % H, i % 5 ? 0.8 : 1.3, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      // Where the finger is: a ring, and a faint line from the ship.
      if (s.pointer && s.alive) {
        g.strokeStyle = c.accent;
        g.globalAlpha = 0.5;
        g.lineWidth = arena.lw * 0.6;
        g.setLineDash([3, 5]);
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.pointer.x, s.pointer.y);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
        g.beginPath();
        g.arc(s.pointer.x, s.pointer.y, 10, 0, Math.PI * 2);
        g.stroke();
      }
      drawWell(g, arena, s);
      drawMines(g, arena, s);
      drawIncoming(g, arena, s);
      for (const r of s.rocks) drawRock(g, r);
      if (s.ufo) drawUfo(g, arena, s.ufo);
      drawShots(g, arena, s);
      // Shots: a glowing streak along their flight.
      const tone = arena.tone(c.accent);
      g.lineCap = 'round';
      for (const b of s.bullets) {
        g.strokeStyle = tone.glow;
        g.lineWidth = BULLET_R * 3;
        g.beginPath();
        g.moveTo(b.x, b.y);
        g.lineTo(b.x - b.vx * 0.025, b.y - b.vy * 0.025);
        g.stroke();
        g.strokeStyle = arena.dark ? tone.hi : tone.edge;
        g.lineWidth = BULLET_R * 1.6;
        g.stroke();
      }
      g.lineCap = 'butt';
      if (!ended || targetsLeft(s) === 0) drawShip(g);
      if (!ended) drawHud(g, arena, s);
      arena.overlay(g);
    }

    const hold = (p: { x: number; y: number }) => (s.pointer = p);
    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: 6,
      onDown: hold,
      onMove: (p, from) => from && hold(p),
      onTap: () => (s.pointer = null),
      onRelease: () => (s.pointer = null),
    });

    ctx.score(0);
    ctx.lives(s.lives, s.maxLives);
    status();
    return {
      draw,
      frame(dt) {
        const cool = s.cool;
        const before = new Set(s.rocks);
        const ev = step(s, dt);
        arena.update(dt);
        spawn += dt;
        const c = arena.colors;
        if (s.cool > cool) {
          sfx('shoot', { vol: 0.5 });
          fx.burst(
            s.x + Math.sin(s.a) * SHIP_R * 1.6,
            s.y - Math.cos(s.a) * SHIP_R * 1.6,
            arena.tone(c.accent).hi,
            2,
            60,
            2,
            0.15,
            'spark',
            0,
            s.a - Math.PI / 2,
            0.6,
          );
        }
        if (s.burning && s.alive) {
          const bx = s.x - Math.sin(s.a) * SHIP_R * 0.8;
          const by = s.y + Math.cos(s.a) * SHIP_R * 0.8;
          fx.burst(bx, by, Math.random() < 0.5 ? c.p[0] : c.p[3], 1, 70, 2.2, 0.25, 'dot', 0, s.a + Math.PI / 2, 0.5);
        }
        // New fragments flash white for a moment as they split off.
        for (const r of s.rocks) if (!before.has(r)) struck.set(r, arena.time);
        for (const b of ev.blasts) {
          if (b.what === 'ship') {
            sfx('boom');
            haptic(30);
            fx.burst(b.x, b.y, c.accent, 18, 160, 3.5, 0.8, 'square', 0);
            fx.burst(b.x, b.y, c.p[0], 12, 120, 3, 0.55, 'dot', 0);
            fx.ring(b.x, b.y, c.bad, 6, 50, 0.5, arena.lw * 1.5);
            fx.shake(6, 0.4);
            fx.flash(c.bad, 0.3, 0.35);
          } else if (b.what === 'mine') {
            sfx('boom', { pitch: 2 });
            haptic(25);
            fx.ring(b.x, b.y, c.bad, 4, MINE_BLAST, 0.45, arena.lw * 1.6);
            fx.burst(b.x, b.y, c.bad, 16, 170, 3.5, 0.6, 'spark', 0);
            fx.burst(b.x, b.y, c.accent, 10, 120, 3, 0.5, 'dot', 0);
            fx.text(b.x, b.y - 10, `+${b.pts}`, c.bad, 12, 0.7);
            fx.shake(4, 0.25);
          } else if (b.what === 'ufo') {
            sfx('boom', { pitch: -4 });
            haptic(40);
            fx.burst(b.x, b.y, c.p[6], 22, 190, 4, 0.8, 'square', 0);
            fx.burst(b.x, b.y, c.accent, 14, 150, 3, 0.6, 'spark', 0);
            fx.ring(b.x, b.y, c.accent, 4, 60, 0.5, arena.lw * 1.5);
            fx.text(b.x, b.y - 14, `+${b.pts}`, c.accent, 16, 0.9);
            fx.shake(5, 0.3);
          } else {
            const size = b.r >= ROCK_R[3] ? 3 : b.r >= ROCK_R[2] ? 2 : 1;
            sfx('pop', { pitch: size === 3 ? -8 : size === 2 ? -3 : 3 });
            const t = arena.tone(b.rock ? rockColor(b.rock) : stone(arena));
            fx.burst(b.x, b.y, t.base, 6 + size * 4, 70 + size * 20, 2 + size, 0.6, 'square', 0);
            fx.burst(b.x, b.y, t.hi, 4 + size * 2, 100, 2, 0.4, 'dot', 0);
            fx.ring(b.x, b.y, c.accent, b.r * 0.4, b.r * 1.5, 0.3, arena.lw);
            fx.text(b.x, b.y - b.r * 0.6, `+${b.pts}`, size === 1 ? c.accent : c.fg, size === 1 ? 13 : 11, 0.7);
            if (size === 3) fx.shake(2, 0.15);
          }
        }
        // Each hit in a combo pops its count; a milestone shows what it unlocked.
        const last = ev.blasts.findLast((b) => b.what !== 'ship') ?? ev.dents.at(-1);
        if (last && s.combo >= 2) comboPop(fx, last.x, last.y - 22, s.combo, c.accent);
        for (const d of ev.dents) {
          sfx('hit', { pitch: 6, vol: 0.6 });
          fx.burst(d.x, d.y, c.muted, 6, 90, 2, 0.3, 'spark', 0);
        }
        if (ev.jammed) {
          sfx('error', { vol: 0.7 });
          fx.burst(s.x, s.y, c.muted, 10, 60, 3, 0.7, 'dot', -40);
          fx.text(Math.max(48, Math.min(W - 48, s.x)), Math.max(30, s.y - 26), L('Gun jammed!', 'Canon enrayé!'), c.bad, 13, 1);
        }
        if (ev.arrived) {
          const r = s.rocks[s.rocks.length - 1];
          sfx('hit', { pitch: -6 });
          fx.ring(r.x, r.y, c.bad, 6, 40, 0.4, arena.lw);
        }
        if (ev.ufoIn) {
          sfx('power', { pitch: -5 });
          fx.banner(L('Saucer!', 'Soucoupe!'), c.bad, '', 1.1);
        }
        if (ev.ufoFired && s.ufo) {
          sfx('shoot', { pitch: -7, vol: 0.5 });
          fx.ring(s.ufo.x, s.ufo.y, c.bad, 2, 14, 0.25, arena.lw * 0.6);
        }
        if (ev.shielded) {
          sfx('hit', { pitch: -2 });
          fx.ring(s.x, s.y, c.good, SHIP_R * 2, SHIP_R * 5, 0.4, arena.lw * 1.4);
          fx.burst(s.x, s.y, c.good, 14, 140, 3, 0.5, 'spark', 0);
          fx.shake(3, 0.2);
        }
        if (ev.tier && ev.power) {
          comboTier(fx, ev.tier, c.accent, POWER_NAMES[ev.power]());
          if (ev.power === 'bomb') {
            fx.ring(s.x, s.y, c.accent, SHIP_R, BOMB_R, 0.55, arena.lw * 2);
            fx.ring(s.x, s.y, c.paper, SHIP_R, BOMB_R * 0.7, 0.4, arena.lw);
          } else fx.ring(s.x, s.y, c.accent, SHIP_R, SHIP_R * 4, 0.4, arena.lw);
        }
        if (ev.comboEnd >= COMBO_TIERS[0])
          fx.text(W / 2, 26, L(`Combo ×${ev.comboEnd} over`, `Combo ×${ev.comboEnd} terminé`), c.muted, 11, 0.9);
        if (ev.died) ctx.lives(s.lives, s.maxLives);
        if (ev.respawned) {
          spawn = 0;
          fx.ring(s.x, s.y, c.accent, 2, 30, 0.4, arena.lw);
        }
        if (ev.hit || ev.cleared) ctx.score(s.score);
        if (ev.hit || ev.cleared || ev.ufoIn || ev.comboEnd || ev.jammed || ev.died) status();
        if (ev.cleared) {
          ended = true;
          for (let i = 0; i < 5; i++) fx.burst(s.x, s.y, c.p[i], 10, 200, 4, 0.9, 'square', 120);
          fx.ring(s.x, s.y, c.good, 8, 90, 0.6, arena.lw * 1.5);
          fx.flash(c.good, 0.22, 0.5);
          arena.linger(1.4);
        } else if (ev.over) {
          ended = true;
          arena.linger(1.4);
        }
        draw();
        if (ev.cleared) ctx.win();
        else if (ev.over) ctx.lose();
      },
      onKey(e) {
        if (lr.key(e)) {
          s.turn = lr.dir;
          return true;
        }
        const down = e.type === 'keydown';
        switch (e.key.toLowerCase()) {
          case 'arrowup':
          case 'w':
            s.thrust = down;
            return true;
          case ' ':
          case 'enter':
            s.fire = down;
            return true;
          default:
            return false;
        }
      },
      destroy() {
        stopGestures();
        arena.destroy();
      },
    };
  },
};

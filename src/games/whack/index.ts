import './style.css';
import { L } from '../../core/i18n';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { alpha, mix } from '../../kits/arena/color';
import { DX, DY, gestures, keyDir } from '../../kits/gesture/gesture';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { sfx } from '../../kits/sound/sound';
import { BONK_S, drawCritter, drawGarden, earthOf } from './draw';
import { PACK } from './pack';
import {
  bop,
  createLevel,
  durationFor,
  GOLD_POINTS,
  HIT_POINTS,
  isUp,
  type KindId,
  LIFE_BONUS,
  type Power,
  POWER_S,
  type State,
  step,
  STREAK_TIERS,
  TIME_POINTS,
  TOUGH_POINTS,
  type TwistId,
} from './rules';

const SIZE = 300;
const PAD = 10;
/** Height of the timer strip under the holes. */
const BAR = 12;
/** The mallet's swing down, and how long it stays before fading. */
const SWING_S = 0.08;
const MALLET_S = 0.24;
/** Hole keys for a 3×3 field: numeric-keypad layout, or letters for keyboards without a keypad. */
const KEYPAD = ['7', '8', '9', '4', '5', '6', '1', '2', '3'];
const KEYS3 = ['q', 'w', 'e', 'a', 's', 'd', 'z', 'x', 'c'];
/** Hole keys for other fields, row by row: a block of the keyboard. */
const ROW_KEYS = ['12345', 'qwert', 'asdfg', 'zxcvb'];

/** What each kind of round is called on the start gate: name, blurb, and a short blurb for twists. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string, short: string]> = {
  classic: () => [
    L('Classic', 'Classique'),
    L('A bit of everything, at a steady pace.', 'Un peu de tout, à un rythme régulier.'),
    L('A bit of everything.', 'Un peu de tout.'),
  ],
  goldrush: () => [
    L('Gold rush', 'Ruée vers l’or'),
    L('Golden critters everywhere: grab them!', 'Des bestioles dorées partout : attrapez-les!'),
    L('Golden critters galore.', 'Des dorées partout.'),
  ],
  spiky: () => [
    L('Spiky swarm', 'Nuée piquante'),
    L('Twice the spiky decoys. Look before you hit!', 'Deux fois plus de piquantes. Regardez avant de taper!'),
    L('Twice the decoys.', 'Deux fois plus de piquantes.'),
  ],
  helmets: () => [
    L('Hard hats', 'Bestioles casquées'),
    L('Helmeted critters take two hits.', 'Les bestioles casquées demandent deux coups.'),
    L('Hard hats take two hits.', 'Casquées : deux coups.'),
  ],
  hoppers: () => [
    L('Hoppers', 'Sauteuses'),
    L('Purple critters hop to another hole.', 'Les bestioles mauves sautent d’un trou à l’autre.'),
    L('Hoppers change holes.', 'Les sauteuses déménagent.'),
  ],
  twins: () => [
    L('Twins', 'Jumelles'),
    L('Twins pop in pairs: hit one and the other ducks fast.', 'Les jumelles sortent à deux : l’une tapée, l’autre file.'),
    L('Twins duck in pairs.', 'Les jumelles filent à deux.'),
  ],
  waves: () => [
    L('Waves', 'Vagues'),
    L('Critters burst out in bunches, then a lull.', 'Les bestioles surgissent en groupes, puis un répit.'),
    L('Critters come in bursts.', 'Elles surgissent en groupes.'),
  ],
  turncoats: () => [
    L('Turncoats', 'Traîtresses'),
    L('Dark ones turn spiky: hit them before they do!', 'Les foncées deviennent piquantes : tapez-les avant!'),
    L('Some turn spiky.', 'Certaines deviennent piquantes.'),
  ],
  thieves: () => [
    L('Thieves', 'Voleuses'),
    L('A masked thief that gets away steals a heart.', 'Une voleuse masquée qui s’échappe vole un cœur.'),
    L('Thieves steal hearts.', 'Les voleuses volent des cœurs.'),
  ],
  countoff: () => [
    L('Count-off', 'Décompte'),
    L('Numbered critters: hit them 1, 2, 3 in order.', 'Bestioles numérotées : tapez 1, 2, 3 dans l’ordre.'),
    L('Hit 1, 2, 3 in order.', 'Tapez 1, 2, 3 dans l’ordre.'),
  ],
};

/** The second modifier stacked at Expert and Master, as it reads after the kind's short blurb. */
const TWIST_BLURBS: Record<TwistId, () => string> = {
  swift: () => L('+ Quicker critters!', '+ Bestioles plus vives!'),
  spikes: () => L('+ More spikes!', '+ Plus de piquantes!'),
  thief: () => L('+ Thieves sneak in!', '+ Des voleuses s’en mêlent!'),
  turn: () => L('+ Some turn spiky!', '+ Certaines virent piquantes!'),
  heavy: () => L('+ Heavy mallet on a miss!', '+ Coup raté : maillet lourd!'),
};

/** The start gate's name and blurb for a dealt level. */
export function variantOf(s: State): { id: string; name: string; blurb: string } {
  const [name, blurb, short] = KIND_NAMES[s.kind]();
  const field = PACK.find((f) => f.id === s.layout);
  return {
    id: s.twist ? `${s.kind}+${s.twist}` : s.kind,
    name: field && s.kind === 'classic' ? field.name() : name,
    blurb: s.twist ? `${short} ${TWIST_BLURBS[s.twist]()}` : blurb,
  };
}

/** What each streak milestone unlocks (the banner's second line). */
const POWER_NAMES: Record<Power, () => string> = {
  slow: () => L('Slow motion!', 'Ralenti!'),
  frenzy: () => L('Frenzy: no spikes!', 'Frénésie : sans piquants!'),
  golden: () => L('Golden mallet!', 'Maillet doré!'),
};

export const whack: GameDef = {
  id: 'whack',
  get name() {
    return L('Whack', 'Tape-bestiole');
  },
  get rules() {
    return L('Bop the critters before they hide. Not the spiky ones!', 'Tapez les bestioles, mais jamais les piquantes!');
  },
  category: 'reflex',
  help: () => ({
    goal: L('Hit the number of critters shown before the time runs out.', 'Tapez le nombre de bestioles demandé avant la fin du temps.'),
    steps: [
      L(
        'Critters pop out of the holes for a moment: hit them before they duck back down.',
        'Des bestioles sortent des trous un instant : tapez-les avant qu’elles redescendent.',
      ),
      L(
        'Golden critters with a star are quicker and worth much more.',
        'Les bestioles dorées avec une étoile sont plus rapides et valent bien plus.',
      ),
      L(
        'Never hit the spiky dark ones: each costs a heart. Hitting an empty hole jams your mallet a moment.',
        'Ne tapez jamais les foncées piquantes : chacune coûte un cœur. Taper un trou vide bloque votre maillet un instant.',
      ),
      L(
        'Helmeted critters take two hits. Purple hoppers jump to another hole if you’re too slow.',
        'Les bestioles casquées demandent deux coups. Les sauteuses mauves changent de trou si vous tardez.',
      ),
      L(
        'Some rounds bring masked thieves (one that escapes costs a heart), turncoats that grow spikes, twins, and numbered critters to hit in order.',
        'Certaines manches amènent des voleuses masquées (une qui s’échappe coûte un cœur), des traîtresses qui deviennent piquantes, des jumelles et des bestioles numérotées à taper dans l’ordre.',
      ),
      L(
        'Tap a critter to hit it. Keyboard: keypad 7 8 9 / 4 5 6 / 1 2 3 on 3×3, else rows 1-5, Q-T, A-G, Z-B; or arrows and Space; P to pause.',
        'Touchez une bestiole pour la taper. Clavier : pavé 7 8 9 / 4 5 6 / 1 2 3 en 3×3, sinon rangées 1-5, Q-T, A-G, Z-B; ou flèches et Espace; P pour la pause.',
      ),
    ],
    tips: [
      L(
        `A hit is worth ${HIT_POINTS} (golden: ${GOLD_POINTS}), more if it's quick and when you chain hits without a miss.`,
        `Un coup vaut ${HIT_POINTS} (dorée : ${GOLD_POINTS}), plus s’il est rapide et si vous enchaînez sans rater.`,
      ),
      L(
        `Hits in a row unlock powers: ${STREAK_TIERS[0]} for slow motion, ${STREAK_TIERS[1]} for a frenzy of harmless critters, ${STREAK_TIERS[2]} for a golden mallet (every hit counts as golden).`,
        `Les coups d’affilée débloquent des pouvoirs : ${STREAK_TIERS[0]} pour le ralenti, ${STREAK_TIERS[1]} pour une frénésie de bestioles inoffensives, ${STREAK_TIERS[2]} pour un maillet doré (chaque coup compte comme doré).`,
      ),
      L(
        `Helmets, hoppers and thieves are worth ${TOUGH_POINTS}; both twins or a full count-off pay a bonus.`,
        `Les casquées, les sauteuses et les voleuses valent ${TOUGH_POINTS}; les deux jumelles ou un décompte complet rapportent un bonus.`,
      ),
      L(
        `Finishing early pays ${TIME_POINTS} per second left, and each heart left ${LIFE_BONUS}.`,
        `Finir tôt rapporte ${TIME_POINTS} par seconde restante, et chaque cœur restant ${LIFE_BONUS}.`,
      ),
    ],
  }),
  stars: (d) =>
    byLevel(d, [
      [600, 900],
      [800, 1180],
      [1050, 1550],
      [1250, 1800],
      [1450, 2100],
    ] as const),
  par: (d) => Math.round(durationFor(d) * 0.7),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    ctx.variant(variantOf(s));
    const { cols, rows } = s;
    const cell = (SIZE - 2 * PAD) / Math.max(cols, rows);
    const ox = PAD + (SIZE - 2 * PAD - cols * cell) / 2;
    const oy = PAD + (SIZE - 2 * PAD - rows * cell) / 2;
    const arena = new Arena(ctx.root, SIZE, SIZE + BAR, () => draw());
    const fx = arena.fx;
    const square3 = cols === 3 && rows === 3;
    const keyOf = (h: number) => (square3 ? KEYPAD[h] : ROW_KEYS[Math.floor(h / cols)][h % cols]);
    const keys = [...Array(cols * rows).keys()].map(keyOf);
    let cursor = -1;
    let keyboard = false;
    /** The last swing: which hole, when (arena time) and whether it hit a critter. */
    let swing = { hole: -1, at: -9, hit: false };
    let ended = false;
    let shown = '';

    const status = () => {
      const text = [
        `${L('Hits', 'Coups')} ${s.hits}/${s.target}`,
        `${Math.max(0, Math.ceil(s.duration - s.time))} s`,
        s.streak >= 3 ? L(`streak ×${s.streak}`, `série ×${s.streak}`) : '',
        s.slow > 0 ? L('slow-mo', 'ralenti') : '',
        s.frenzy > 0 ? L('frenzy', 'frénésie') : '',
        s.golden > 0 ? L('golden mallet', 'maillet doré') : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (text !== shown) ctx.status((shown = text));
    };

    const centre = (h: number) => ({ x: ox + (h % cols) * cell + cell / 2, y: oy + Math.floor(h / cols) * cell + cell / 2 });
    /** The hole's mouth sits below the cell's centre; critters rise above it. */
    const mouthY = (h: number) => centre(h).y + cell * 0.24;
    const holeW = cell * 0.36;
    const holeH = cell * 0.12;

    /** The mallet: swings down onto the tapped hole, then fades away. */
    function drawMallet(g: CanvasRenderingContext2D) {
      const age = arena.time - swing.at;
      if (swing.hole < 0 || age > MALLET_S) return;
      const c = arena.colors;
      const { x } = centre(swing.hole);
      const top = mouthY(swing.hole) - cell * 0.38;
      g.save();
      g.globalAlpha = age < SWING_S ? 1 : Math.max(0, 1 - (age - SWING_S) / (MALLET_S - SWING_S));
      g.translate(x + cell * 0.4, top);
      g.rotate((age < SWING_S ? -0.9 * (1 - age / SWING_S) : 0) - 0.12);
      arena.box(g, -cell * 0.36, -cell * 0.03, cell * 0.42, cell * 0.06, c.p[0], 2, false);
      arena.block(g, -cell * 0.52, -cell * 0.13, cell * 0.2, cell * 0.26, swing.hit ? c.p[1] : c.muted, 3, false);
      g.restore();
    }

    /** Twins up together are tied by a dotted line, so the pair reads at a glance. */
    function drawTethers(g: CanvasRenderingContext2D) {
      const c = arena.colors;
      const seen = new Set<number>();
      for (const p of s.pops) {
        if (p.group < 0 || p.num !== 0 || seen.has(p.group) || !isUp(p, s.time)) continue;
        seen.add(p.group);
        const q = s.pops.find((o) => o.group === p.group && o !== p && isUp(o, s.time));
        if (!q) continue;
        const a = centre(p.hole);
        const b = centre(q.hole);
        g.strokeStyle = c.p[5];
        g.globalAlpha = 0.7;
        g.lineWidth = arena.lw * 1.2;
        g.setLineDash([3, 5]);
        g.beginPath();
        g.moveTo(a.x, a.y - cell * 0.2);
        g.lineTo(b.x, b.y - cell * 0.2);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
    }

    function draw() {
      const g = arena.begin();
      if (!g) return;
      const c = arena.colors;
      drawGarden(arena, g, SIZE, SIZE + BAR);
      /** Inside of a hole: dark in both themes; a mound of earth around it. */
      const earth = earthOf(arena);
      const pit = mix(earth, '#000000', 0.78);
      const mound = earth;
      const crumbs = arena.tone(earth).hi;
      /** Where the mound outline meets the mouth line: the front lip runs below it. */
      const lipA = Math.asin(0.3 / 1.9);
      for (const h of s.holes) {
        const { x } = centre(h);
        const my = mouthY(h);
        // Trampled ground around the hole (wider around the busy ones).
        g.fillStyle = alpha(earth, arena.dark ? 0.35 : 0.28);
        g.beginPath();
        g.ellipse(x, my + holeH * 0.4, holeW * (s.weight[h] > 1 ? 1.42 : 1.28), holeH * (s.weight[h] > 1 ? 2.9 : 2.3), 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = mound;
        g.strokeStyle = c.ink;
        g.lineWidth = arena.lw * 0.7;
        g.beginPath();
        g.ellipse(x, my + holeH * 0.3, holeW * 1.18, holeH * 1.9, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = pit;
        g.beginPath();
        g.ellipse(x, my, holeW, holeH, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      drawTethers(g);
      for (const p of s.pops) {
        const visible = isUp(p, s.time) || (p.hit >= 0 && s.time - p.hit < BONK_S);
        if (visible) drawCritter(arena, g, s, p, centre(p.hole).x, mouthY(p.hole), cell);
      }
      // Front of the mound over the critters' bottoms, so they come out of the hole.
      for (const h of s.holes) {
        const { x } = centre(h);
        const my = mouthY(h);
        g.fillStyle = mound;
        g.strokeStyle = c.ink;
        g.lineWidth = arena.lw * 0.7;
        g.beginPath();
        g.ellipse(x, my, holeW, holeH, 0, 0, Math.PI);
        g.ellipse(x, my + holeH * 0.3, holeW * 1.18, holeH * 1.9, 0, Math.PI + lipA, -lipA, true);
        g.closePath();
        g.fill();
        // A few clods on the front lip.
        g.fillStyle = crumbs;
        for (const [dx, dy] of [
          [-0.6, 1.25],
          [0.1, 1.6],
          [0.7, 1.2],
        ]) {
          g.beginPath();
          g.arc(x + dx * holeW, my + dy * holeH, cell * 0.018, 0, Math.PI * 2);
          g.fill();
        }
        g.beginPath();
        g.ellipse(x, my, holeW, holeH, 0, 0, Math.PI);
        g.stroke();
        g.beginPath();
        g.ellipse(x, my + holeH * 0.3, holeW * 1.18, holeH * 1.9, 0, Math.PI + lipA, -lipA, true);
        g.stroke();
        if (keyboard) {
          g.fillStyle = c.paper;
          g.font = `700 ${Math.round(cell * 0.13)}px ${arena.family}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(keys[h].toUpperCase(), x, my + cell * 0.2);
        }
      }
      drawMallet(g);
      if (cursor >= 0) {
        const { x, y } = centre(cursor);
        g.strokeStyle = c.accent;
        g.lineWidth = arena.lw * 1.4;
        g.setLineDash([6, 4]);
        g.beginPath();
        g.roundRect(x - cell / 2 + 3, y - cell / 2 + 3, cell - 6, cell - 6, 8);
        g.stroke();
        g.setLineDash([]);
      }
      // Powers: a tint over the field and a draining meter each along the top.
      const powers: [Power, number][] = [
        ['slow', s.slow],
        ['frenzy', s.frenzy],
        ['golden', s.golden],
      ];
      let row = 0;
      for (const [p, t] of powers) {
        if (t <= 0 || ended) continue;
        const col = POWER_COLOR[p]();
        g.fillStyle = col;
        g.globalAlpha = p === 'slow' ? 0.08 : 0.05;
        g.fillRect(0, 0, SIZE, SIZE);
        g.globalAlpha = 0.9;
        g.beginPath();
        g.roundRect(PAD, 2 + row * 5, (SIZE - 2 * PAD) * Math.min(1, t / POWER_S[p]), 3, 1.5);
        g.fill();
        g.globalAlpha = 1;
        row++;
      }
      // Time left along the bottom, red and pulsing for the last seconds.
      const left = Math.max(0, 1 - s.time / s.duration);
      const late = s.duration - s.time < 6 && !ended;
      const bw = SIZE - 2 * PAD;
      arena.box(g, PAD, SIZE - 2, bw, BAR - 4, c.cellAlt, 4, false);
      if (left > 0) {
        g.fillStyle = late ? c.bad : c.accent;
        g.globalAlpha = late ? 0.75 + 0.25 * Math.sin(s.time * 14) : 1;
        g.beginPath();
        g.roundRect(PAD, SIZE - 2, Math.max(BAR - 4, bw * left), BAR - 4, 4);
        g.fill();
        g.globalAlpha = 1;
      }
      g.strokeStyle = c.ink;
      g.lineWidth = arena.lw * 0.7;
      g.beginPath();
      g.roundRect(PAD, SIZE - 2, bw, BAR - 4, 4);
      g.stroke();
      arena.overlay(g);
    }

    function end(won: boolean) {
      ended = true;
      const c = arena.colors;
      if (won) {
        for (let i = 0; i < 5; i++) fx.burst(SIZE / 2, SIZE / 2, c.p[i], 10, 200, 4, 0.9, 'square', 220);
        fx.ring(SIZE / 2, SIZE / 2, c.good, 10, 130, 0.6, arena.lw * 1.5);
        fx.flash(c.good, 0.22, 0.5);
      } else fx.flash(c.bad, 0.2, 0.4);
      arena.linger();
    }

    const POWER_COLOR: Record<Power, () => string> = {
      slow: () => arena.colors.p[5],
      frenzy: () => arena.colors.good,
      golden: () => arena.colors.p[3],
    };

    /** A streak milestone: the banner says what it unlocked, and the field shows it. */
    function powerUp(tier: number, p: Power) {
      const c = arena.colors;
      const col = POWER_COLOR[p]();
      comboTier(fx, tier, col, POWER_NAMES[p]());
      for (const h of s.holes) {
        const { x, y } = centre(h);
        if (p === 'frenzy') {
          // Every spiky decoy loses its spikes.
          const tamed = s.pops.some((q) => q.hole === h && q.bonus && isUp(q, s.time));
          if (tamed) fx.burst(x, mouthY(h) - cell * 0.3, c.good, 8, 90, 2.5, 0.4, 'spark', 0);
        } else fx.ring(x, y, col, cell * 0.1, cell * 0.45, 0.4, arena.lw);
      }
    }

    function hit(h: number) {
      const r = bop(s, h);
      if (!r.out) return;
      const c = arena.colors;
      const { x } = centre(h);
      const my = mouthY(h) - cell * 0.3;
      swing = { hole: h, at: arena.time, hit: r.out !== 'whiff' && r.out !== 'wrong' };
      if (r.out === 'whiff') {
        sfx('tick');
        fx.burst(x, mouthY(h), c.muted, 6, 50, 3, 0.35, 'dot', -40, -Math.PI / 2, Math.PI);
      } else if (r.out === 'wrong') {
        // Out of turn in a count-off: it shrugs the mallet off.
        sfx('error');
        fx.text(x, my - cell * 0.3, L('In order!', 'Dans l’ordre!'), c.bad, 13, 0.7);
        fx.shake(2, 0.15);
      } else if (r.out === 'decoy' || r.out === 'lose') {
        ctx.lives(s.lives, s.maxLives);
        fx.burst(x, my, c.bad, 12, 150, 3.5, 0.5, 'spark', 0);
        fx.ring(x, my, c.bad, cell * 0.2, cell * 0.6, 0.35, arena.lw * 1.5);
        fx.text(x, my - cell * 0.2, '✕', c.bad, 24);
        fx.shake(5, 0.35);
        fx.flash(c.bad, 0.25, 0.35);
        if (r.out === 'decoy') sfx('error');
      } else if (r.out === 'clank') {
        // The hard hat flies off: grey shards, a knock, and the critter stays up for the real hit.
        sfx('hit', { pitch: 6 });
        fx.burst(x, my - cell * 0.1, c.muted, 10, 150, 3, 0.45, 'square', 260, -Math.PI / 2, Math.PI * 0.9);
        fx.burst(x, my - cell * 0.1, c.paper, 4, 100, 2, 0.25, 'spark', 0);
        fx.text(x, my - cell * 0.3, L('Clank!', 'Bing!'), c.muted, 13, 0.6);
      } else {
        const gold = r.pop?.kind === 'gold' || r.out === 'gold';
        const kind = r.pop?.kind;
        const col = gold ? c.p[3] : kind === 'hopper' ? c.p[4] : kind === 'thief' ? c.p[2] : c.accent;
        fx.burst(x, my, col, gold ? 16 : 10, 140, 3.5, 0.5, 'square', 200);
        fx.burst(x, my, c.paper, 5, 110, 2.5, 0.3, 'spark', 0);
        fx.ring(x, my, col, cell * 0.15, cell * (gold ? 0.7 : 0.5), 0.3, arena.lw * 1.2);
        fx.text(x, my - cell * 0.15, `+${r.points}`, gold ? c.p[3] : c.fg, gold ? 18 : 14);
        if (r.set) {
          fx.text(x, my - cell * 0.45, L('Set!', 'Série!'), c.good, 14, 0.7);
          sfx('coin');
        }
        if (r.out !== 'win') comboPop(fx, x, my - cell * 0.4, s.streak, c.accent);
        if (gold) {
          fx.shake(2.5, 0.2);
          sfx('power');
        } else sfx('pop', { pitch: Math.min(10, s.streak) });
        if (r.tier && r.power && r.out !== 'win') powerUp(r.tier, r.power);
      }
      ctx.score(s.score);
      status();
      if (r.out === 'win' || r.out === 'lose') end(r.out === 'win');
      draw();
      if (r.out === 'win') ctx.win();
      else if (r.out === 'lose') ctx.lose();
    }

    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: cell * 0.4,
      onDown(p) {
        const cc = Math.floor((p.x - ox) / cell);
        const rr = Math.floor((p.y - oy) / cell);
        if (cc >= 0 && rr >= 0 && cc < cols && rr < rows) hit(rr * cols + cc);
      },
    });

    /** Move the keyboard cursor one hole in direction `dir`, skipping bare ground. */
    function moveCursor(dir: number) {
      if (cursor < 0) {
        const mid = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
        cursor = s.holes.reduce((best, h) => (Math.abs(h - mid) < Math.abs(best - mid) ? h : best), s.holes[0]);
        return;
      }
      let cc = cursor % cols;
      let rr = Math.floor(cursor / cols);
      for (;;) {
        cc += DX[dir];
        rr += DY[dir];
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) return;
        if (s.weight[rr * cols + cc]) {
          cursor = rr * cols + cc;
          return;
        }
      }
    }

    ctx.score(0);
    ctx.lives(s.lives, s.maxLives);
    status();
    return {
      draw,
      frame(dt) {
        const before = s.time;
        const ev = step(s, dt);
        arena.update(dt);
        const c = arena.colors;
        if (ev.missed || ev.hopped) {
          // A critter got away (a puff of dust as it ducks back down), or a hopper jumped holes.
          for (const p of s.pops) {
            const gone = p.t + p.dur;
            if (p.hit >= 0 || p.gone || p.kind === 'decoy' || gone <= before || gone > s.time) continue;
            const col = p.last ? c.muted : c.p[4];
            fx.burst(centre(p.hole).x, mouthY(p.hole) - 4, col, 6, 60, 3, 0.4, 'dot', -30, -Math.PI / 2, Math.PI * 0.8);
          }
          if (ev.hopped) sfx('jump', { vol: 0.5 });
        }
        for (const p of ev.stolen) {
          // A thief got away with a heart.
          const { x } = centre(p.hole);
          fx.text(x, mouthY(p.hole) - cell * 0.5, L('Stolen!', 'Volé!'), c.bad, 14, 0.8);
          fx.flash(c.bad, 0.2, 0.3);
          fx.shake(4, 0.3);
          sfx('error');
        }
        if (ev.stolen.length) ctx.lives(s.lives, s.maxLives);
        // Frenzy critters spring up with a little green ring.
        for (const p of ev.spawned) fx.ring(centre(p.hole).x, mouthY(p.hole), c.good, holeW * 0.5, holeW * 1.3, 0.3, arena.lw);
        status();
        if (ev.over || ev.lost) end(false);
        draw();
        if (ev.over || ev.lost) ctx.lose();
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        let h = keys.indexOf(k);
        if (h < 0 && square3) h = KEYS3.indexOf(k);
        const dir = h < 0 ? keyDir(e.key) : -1;
        const swingKey = e.key === ' ' || e.key === 'Enter';
        if (h < 0 && dir === -1 && !swingKey) return false;
        if (e.type !== 'keydown' || e.repeat) return true;
        keyboard = true;
        if (h >= 0) hit(h);
        else if (dir !== -1) moveCursor(dir);
        else if (cursor < 0) moveCursor(0);
        else hit(cursor);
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

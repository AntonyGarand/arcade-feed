import './style.css';
import { L, P } from '../../core/i18n';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { gestures, keyDir } from '../../kits/gesture/gesture';
import { haptic, sfx } from '../../kits/sound/sound';
import { drawBall, drawDark, drawFloor, drawHud, drawPieces, drawTiles, viewOf } from './draw';
import {
  COMBO_TIERS,
  createLevel,
  GEM_POINTS,
  gemsLeft,
  GHOST_S,
  H,
  type KindId,
  LIFE_POINTS,
  livesFor,
  MAGNET_S,
  parFor,
  type Power,
  step,
  TIME_BONUS,
  TIME_POINTS,
  W,
} from './rules';

/** Drag distance (world units) from the press point for a full tilt. */
const STICK = 30;

/** What each kind of board is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  maze: () => [
    L('Hedge maze', 'Labyrinthe'),
    L('Corridors, dead ends and a pit or two.', 'Des couloirs, des culs-de-sac et un trou ou deux.'),
  ],
  ice: () => [L('Ice rink', 'Patinoire'), L('Slick ice: the ball barely slows down.', 'Glace vive : la bille ralentit à peine.')],
  pits: () => [
    L('Pit bridge', 'Pont sur le vide'),
    L('A narrow bridge over the pits: stay on it.', 'Un pont étroit au-dessus du vide : restez dessus.'),
  ],
  slide: () => [
    L('Sliding walls', 'Murs coulissants'),
    L('Slip through the gaps of the moving walls.', 'Faufilez-vous dans les brèches des murs mobiles.'),
  ],
  dark: () => [L('Lights out', 'Dans le noir'), L('Only the ball’s glow lights the way.', 'Seule la lueur de la bille éclaire le chemin.')],
  keys: () => [
    L('Locks and keys', 'Clés et serrures'),
    L('Grab the keys to open doors; arrows go one way.', 'Prenez les clés pour ouvrir; les flèches sont à sens unique.'),
  ],
  bumpers: () => [
    L('Bumper room', 'Salle à butoirs'),
    L('Bumpers kick the ball away; mud slows it.', 'Les butoirs repoussent la bille; la boue la freine.'),
  ],
};

const POWER_NAMES: Record<Power, () => string> = {
  time: () => L(`+${TIME_BONUS} s!`, `+${TIME_BONUS} s!`),
  ghost: () => L('Ghost ball!', 'Bille fantôme!'),
  magnet: () => L('Gem magnet!', 'Aimant à gemmes!'),
};

export const tilt: GameDef = {
  id: 'tilt',
  get name() {
    return L('Marble Run', 'Roule-bille');
  },
  get rules() {
    return L('Tilt the maze to roll the ball into the hole.', 'Inclinez le labyrinthe pour mener la bille au trou.');
  },
  category: 'move',
  help: () => ({
    goal: L(
      'Roll the marble into the goal hole before the clock runs out, picking up gems on the way.',
      'Menez la bille jusqu’au trou avant la fin du temps, en ramassant les gemmes en chemin.',
    ),
    steps: [
      L(
        'Tilting the board makes the ball roll that way. It keeps its speed: tilt back to brake.',
        'Incliner le plateau fait rouler la bille de ce côté. Elle garde son élan : inclinez à l’inverse pour freiner.',
      ),
      L(
        'Pits swallow the ball: it comes back at the last flag you touched, and you lose a ball.',
        'Les trous avalent la bille : elle revient au dernier drapeau touché, et vous perdez une bille.',
      ),
      L(
        'Ice is slick, mud is sticky, bumpers kick, arrows let you through one way only, and doors need a key.',
        'La glace glisse, la boue colle, les butoirs repoussent, les flèches sont à sens unique et les portes demandent une clé.',
      ),
      L(
        'Each card deals a board: a maze, an ice rink, a pit bridge, sliding walls, lights out, locks or bumpers.',
        'Chaque carte a son plateau : labyrinthe, patinoire, pont sur le vide, murs coulissants, noir, serrures ou butoirs.',
      ),
      L(
        'Touch anywhere and drag: the farther from where you pressed, the steeper the tilt. Let go to level it.',
        'Touchez n’importe où et glissez : plus vous vous éloignez du point de départ, plus ça penche. Relâchez pour remettre à plat.',
      ),
      L('Keyboard: arrows or WASD to tilt, P to pause.', 'Clavier : flèches ou WASD pour incliner, P pour la pause.'),
    ],
    tips: [
      L(
        `Gems are worth ${GEM_POINTS} together, the clock left up to ${TIME_POINTS}, each ball left ${LIFE_POINTS}.`,
        `Les gemmes valent ${GEM_POINTS} en tout, le temps restant jusqu’à ${TIME_POINTS}, chaque bille restante ${LIFE_POINTS}.`,
      ),
      L(
        `Gems in quick succession build a combo: ${COMBO_TIERS[0]} add ${TIME_BONUS} s, ${COMBO_TIERS[1]} make a ghost ball that floats over pits for ${GHOST_S} s, ${COMBO_TIERS[2]} a gem magnet for ${MAGNET_S} s.`,
        `Des gemmes rapprochées font un combo : ${COMBO_TIERS[0]} ajoutent ${TIME_BONUS} s, ${COMBO_TIERS[1]} donnent une bille fantôme qui flotte au-dessus des trous ${GHOST_S} s, ${COMBO_TIERS[2]} un aimant à gemmes ${MAGNET_S} s.`,
      ),
      L(
        'Small tilts go a long way: ease off before a corner, especially on ice.',
        'Une petite inclinaison suffit : relâchez avant un virage, surtout sur la glace.',
      ),
    ],
  }),
  stars: (d) => {
    // Two: most gems, a ball lost at most. Three: every gem, no fall and a good share of the clock left (over half up to Medium).
    const lives = livesFor(d);
    return [
      Math.round(GEM_POINTS * 0.6) + LIFE_POINTS * (lives - 1) + Math.round(TIME_POINTS * 0.1),
      GEM_POINTS + LIFE_POINTS * lives + Math.round(TIME_POINTS * byLevel(d, [0.6, 0.55, 0.45, 0.35, 0.27])),
    ];
  },
  par: (d) => parFor(d),
  pad: () => ({ left: 'dpad' }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
    ctx.variant({ id: s.kind, name: kindName, blurb: kindBlurb });
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    const view = viewOf(s);
    const at = (x: number, y: number) => ({ x: view.ox + x * view.c, y: view.oy + y * view.c });
    const maxLives = s.lives;
    /** Arrow keys held: up, right, down, left. */
    const held = [false, false, false, false];
    let stick: { x: number; y: number; px: number; py: number } | null = null;
    let lastSecond = Math.ceil(s.left);

    const status = () => {
      const left = gemsLeft(s);
      ctx.status(
        [
          left ? P(left, ['gem left', 'gems left'], ['gemme restante', 'gemmes restantes']) : L('all gems!', 'toutes les gemmes!'),
          s.held ? P(s.held, ['key', 'keys'], ['clé', 'clés']) : '',
          `${Math.ceil(s.left)} s`,
          s.combo.count > 1 ? `combo ×${s.combo.count}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
    };

    function draw() {
      const g = arena.begin();
      if (!g) return;
      drawFloor(arena, g, s, view);
      drawTiles(arena, g, s, view);
      drawPieces(arena, g, s, view);
      drawBall(arena, g, s, view);
      drawDark(arena, g, s, view);
      drawHud(arena, g, s, stick);
      arena.overlay(g);
    }

    const keyTilt = () => {
      s.tx = (held[1] ? 1 : 0) - (held[3] ? 1 : 0);
      s.ty = (held[2] ? 1 : 0) - (held[0] ? 1 : 0);
    };
    const level = () => {
      stick = null;
      s.tx = s.ty = 0;
    };
    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: 3,
      onDown(p) {
        if (s.done) return;
        stick = { x: p.x, y: p.y, px: p.x, py: p.y };
      },
      onMove(p, from) {
        if (!from || !stick || s.done) return;
        let dx = (p.x - stick.x) / STICK;
        let dy = (p.y - stick.y) / STICK;
        const m = Math.hypot(dx, dy);
        if (m > 1) {
          dx /= m;
          dy /= m;
        }
        s.tx = dx;
        s.ty = dy;
        stick.px = stick.x + dx * STICK;
        stick.py = stick.y + dy * STICK;
      },
      onTap: level,
      onRelease: level,
    });

    ctx.score(0);
    ctx.lives(s.lives, maxLives);
    status();
    return {
      draw,
      frame(dt) {
        const c = arena.colors;
        const ev = step(s, dt);
        arena.update(dt);
        const ball = at(s.x, s.y);
        for (const q of ev.gems) {
          const p = at(q.x, q.y);
          sfx('coin', { pitch: Math.min(12, q.count - 1) });
          fx.burst(p.x, p.y, c.p[4], 10, 90, 2.5, 0.45, 'spark', 0);
          fx.ring(p.x, p.y, c.p[4], 3, view.c * 0.9, 0.3, arena.lw);
          comboPop(fx, p.x, p.y - view.c * 0.3, q.count, c.accent);
        }
        if (ev.power) {
          comboTier(fx, ev.tier, c.accent, POWER_NAMES[ev.power]());
          fx.ring(ball.x, ball.y, ev.power === 'ghost' ? c.paper : c.p[4], 4, view.c * 3, 0.5, arena.lw * 1.4);
        }
        if (ev.key) {
          const p = at(ev.key.x, ev.key.y);
          sfx('coin', { pitch: 7 });
          fx.burst(p.x, p.y, c.p[3], 12, 100, 3, 0.5, 'square', 120);
        }
        if (ev.door) {
          const p = at(ev.door.x + 0.5, ev.door.y + 0.5);
          sfx('flip');
          fx.burst(p.x, p.y, c.p[3], 16, 130, 3.5, 0.55, 'square', 200);
          fx.shake(2, 0.2);
        }
        if (ev.check) {
          const p = at(ev.check.x + 0.5, ev.check.y + 0.5);
          sfx('jump', { pitch: 5 });
          fx.ring(p.x, p.y, c.good, 3, view.c * 1.4, 0.4, arena.lw);
          fx.text(p.x, p.y - view.c * 0.6, L('Checkpoint', 'Drapeau'), c.good, 11, 0.8);
        }
        if (ev.bump) {
          const p = at(ev.bump.x, ev.bump.y);
          sfx('hit', { pitch: 4 });
          fx.ring(p.x, p.y, c.p[1], view.c * 0.3, view.c * 0.9, 0.25, arena.lw);
        } else if (ev.wall > 2.5) {
          sfx('tick', { vol: Math.min(1, ev.wall / 6), pitch: -8 });
          if (ev.wall > 5) fx.shake(1.5, 0.12);
        }
        if (ev.fell) {
          const p = at(s.fallAt.x, s.fallAt.y);
          sfx('splash', { pitch: -6 });
          haptic(40);
          fx.ring(p.x, p.y, c.bad, view.c * 0.4, view.c * 1.2, 0.5, arena.lw * 1.2);
          fx.flash(c.bad, 0.2, 0.3);
          ctx.lives(s.lives, maxLives);
        }
        if (ev.respawn) {
          fx.ring(ball.x, ball.y, c.accent, 2, view.c, 0.35, arena.lw);
          sfx('pop', { pitch: 2 });
        }
        const sec = Math.ceil(s.left);
        if (sec !== lastSecond) {
          lastSecond = sec;
          if (sec <= 5 && sec > 0) sfx('tick', { pitch: 6 });
          status();
        }
        if (ev.gems.length || ev.key || ev.door) {
          ctx.score(s.score);
          status();
        }
        if (ev.won) {
          const p = at(s.goal.x + 0.5, s.goal.y + 0.5);
          sfx('power');
          for (let i = 0; i < 5; i++) fx.burst(p.x, p.y, c.p[i], 10, 170, 3.5, 0.8, 'square', 200, -Math.PI / 2, Math.PI);
          fx.ring(p.x, p.y, c.good, 4, view.c * 4, 0.6, arena.lw * 1.5);
          ctx.score(s.score);
          stick = null;
          arena.linger();
        } else if (ev.over) {
          fx.flash(c.bad, 0.3, 0.45);
          stick = null;
          arena.linger(1.2);
        }
        draw();
        if (ev.won) ctx.win();
        else if (ev.over) ctx.lose();
      },
      onKey(e) {
        const d = keyDir(e.key);
        if (d < 0) return false;
        held[d] = e.type === 'keydown';
        keyTilt();
        return true;
      },
      destroy() {
        stopGestures();
        arena.destroy();
      },
    };
  },
};

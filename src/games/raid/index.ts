import './style.css';
import { L } from '../../core/i18n';
import { btn } from '../../core/pad';
import { byLevel, type GameDef } from '../../core/types';
import { Arena } from '../../kits/arena/arena';
import { comboPop, comboTier } from '../../kits/combo/combo';
import { gestures } from '../../kits/gesture/gesture';
import { haptic, sfx } from '../../kits/sound/sound';
import { bulletColor, drawBackdrop, drawBoss, drawBullets, drawEnemy, drawHud, drawShip } from './draw';
import { COMBO_TIERS, createLevel, LIFE_BONUS, livesFor, parFor, type Power, step } from './rules';
import { H, type KindId, pointsFor, W } from './waves';

/** What each kind of raid is called on the start gate. */
const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  belt: () => [
    L('Asteroid belt', 'Ceinture'),
    L('Rocks tumble through the fight: shoot or dodge them.', 'Des rochers dévalent en plein combat : tirez ou esquivez.'),
  ],
  swarm: () => [
    L('Kamikaze swarm', 'Essaim kamikaze'),
    L('Drones flash, then dash at you. Sidestep!', 'Les drones clignotent, puis foncent sur vous. Écartez-vous!'),
  ],
  turrets: () => [
    L('Ground turrets', 'Tourelles au sol'),
    L('Turrets ride the ground below and track you.', 'Des tourelles au sol défilent et vous suivent.'),
  ],
  gunship: () => [
    L('Gunship', 'Cuirassé'),
    L('Fewer waves, then a huge three-phase gunship.', 'Moins de vagues, puis un énorme cuirassé en trois phases.'),
  ],
  curtain: () => [
    L('Bullet curtain', 'Rideau de balles'),
    L('Walls of bullets sweep down: find each gap.', 'Des murs de balles descendent : trouvez chaque brèche.'),
  ],
  escort: () => [
    L('Escort', 'Escorte'),
    L('Carriers ringed by escorts that turn kamikaze.', 'Des porteurs entourés d’escortes qui deviennent kamikazes.'),
  ],
};

const POWER_NAMES: Record<Power, () => string> = {
  spread: () => L('Spread shot!', 'Tir en éventail!'),
  shield: () => L('Shield!', 'Bouclier!'),
  bomb: () => L('+1 bomb!', '+1 bombe!'),
};

export const raid: GameDef = {
  id: 'raid',
  get name() {
    return L('Sky Raid', 'Raid aérien');
  },
  get rules() {
    return L('Weave through bullet waves and down the boss.', 'Faufilez-vous entre les balles et abattez le boss.');
  },
  category: 'reflex',
  help: () => ({
    goal: L(
      'Fly through every wave of the raid and shoot down the boss at the end without losing all your ships.',
      'Traversez chaque vague du raid et abattez le boss à la fin sans perdre tous vos vaisseaux.',
    ),
    steps: [
      L(
        'Your ship fires on its own. Only the bright dot at its centre can be hit: slip through the gaps.',
        'Votre vaisseau tire tout seul. Seul le point lumineux au centre peut être touché : faufilez-vous dans les brèches.',
      ),
      L(
        'Enemies fire aimed shots, fans, rings, spirals and curtains with one gap. Rammers and rocks hurt too.',
        'Les ennemis tirent des balles visées, des éventails, des anneaux, des spirales et des rideaux à une brèche. Les béliers et les rochers font mal aussi.',
      ),
      L(
        'A hit costs a ship and clears the bullets near you; you blink, safe, for a moment.',
        'Un coup coûte un vaisseau et efface les balles proches; vous clignotez, à l’abri, un instant.',
      ),
      L(
        'Each card deals a raid: rocks, kamikazes, ground turrets, a gunship, bullet curtains or escorts.',
        'Chaque carte a son raid : rochers, kamikazes, tourelles au sol, cuirassé, rideaux de balles ou escortes.',
      ),
      L(
        'Touch and drag anywhere to fly: the ship follows your finger at a distance. Double-tap for a bomb.',
        'Touchez et glissez n’importe où pour voler : le vaisseau suit votre doigt à distance. Touchez deux fois pour une bombe.',
      ),
      L(
        'Keyboard: arrows or WASD to fly, Space for a bomb, P to pause.',
        'Clavier : flèches ou WASD pour voler, Espace pour une bombe, P pour la pause.',
      ),
    ],
    tips: [
      L(
        `Kills in quick succession build a combo: ${COMBO_TIERS[0]} give a spread shot, ${COMBO_TIERS[1]} a shield, ${COMBO_TIERS[2]} a bomb, and more after.`,
        `Des éliminations rapprochées font un combo : ${COMBO_TIERS[0]} donnent le tir en éventail, ${COMBO_TIERS[1]} un bouclier, ${COMBO_TIERS[2]} une bombe, et plus encore.`,
      ),
      L(
        'A bomb wipes every bullet off the screen and hits everything hard: save it for a wall you can’t get through.',
        'Une bombe efface toutes les balles et frappe fort partout : gardez-la pour un mur infranchissable.',
      ),
      L(
        `Enemies that fly away are points lost. Each ship left at the end adds ${LIFE_BONUS}.`,
        `Les ennemis qui s’enfuient sont des points perdus. Chaque vaisseau restant à la fin ajoute ${LIFE_BONUS}.`,
      ),
      L(
        'Small moves beat big ones: stay low, and nudge through the gaps instead of crossing the screen.',
        'Les petits gestes valent mieux que les grands : restez bas et glissez-vous dans les brèches au lieu de traverser l’écran.',
      ),
    ],
  }),
  stars: (d) => {
    // Two: a clear that downs over half the raid. Three: nearly everything, losing at most one ship
    // (Easy to Hard), half a ship's worth (Expert) or none (Master).
    const p = pointsFor(d);
    return [
      Math.round(p * byLevel(d, [0.5, 0.55, 0.6, 0.6, 0.65])) + LIFE_BONUS,
      Math.round(p * byLevel(d, [0.85, 0.88, 0.9, 0.92, 0.95])) + Math.round(LIFE_BONUS * byLevel(d, [3, 2, 2, 2.5, 3])),
    ];
  },
  par: (d) => parFor(d),
  pad: () => ({ left: 'dpad', right: [btn(' ', 'launch', L('Bomb', 'Bombe'))] }),
  create(ctx) {
    const s = createLevel(ctx.difficulty, ctx.rng);
    const [kindName, kindBlurb] = KIND_NAMES[s.kind]();
    ctx.variant({ id: s.kind, name: kindName, blurb: kindBlurb });
    const arena = new Arena(ctx.root, W, H, () => draw());
    const fx = arena.fx;
    const lives = livesFor(ctx.difficulty);
    let ended: 'won' | 'lost' | null = null;
    let volleys = 0;
    let lastTap = -1;
    let offset = { x: 0, y: 0 };

    const status = () => {
      const total = s.waves.length;
      const where = s.boss
        ? L('Boss', 'Boss')
        : L(`Wave ${Math.min(total, s.wave + 1)}/${total}`, `Vague ${Math.min(total, s.wave + 1)}/${total}`);
      const bombs = s.bombs ? L(`${s.bombs} bomb${s.bombs > 1 ? 's' : ''}`, `${s.bombs} bombe${s.bombs > 1 ? 's' : ''}`) : '';
      ctx.status([where, bombs, s.combo.count > 1 ? `combo ×${s.combo.count}` : ''].filter(Boolean).join(' · '));
    };

    function draw() {
      const g = arena.begin();
      if (!g) return;
      drawBackdrop(arena, g, s);
      // Ground first, then the air.
      for (const e of s.enemies) if (e.type === 'turret') drawEnemy(arena, g, s, e);
      for (const e of s.enemies) if (e.type !== 'turret') drawEnemy(arena, g, s, e);
      if (s.boss?.alive) drawBoss(arena, g, s.boss);
      drawShip(arena, g, s, ended === 'lost');
      drawBullets(arena, g, s);
      drawHud(arena, g, s);
      arena.overlay(g);
    }

    const stopGestures = gestures(arena.canvas, {
      toWorld: (e) => arena.toWorld(e),
      slop: 6,
      onDown(p) {
        if (ended) return;
        offset = { x: s.px - p.x, y: s.py - p.y };
        s.target = { x: s.px, y: s.py };
      },
      onMove(p, from) {
        if (from && !ended) s.target = { x: p.x + offset.x, y: p.y + offset.y };
      },
      onTap() {
        s.target = null;
        // A double tap drops a bomb.
        if (arena.time - lastTap < 0.35) {
          s.wantBomb = true;
          lastTap = -1;
        } else lastTap = arena.time;
      },
      onRelease: () => (s.target = null),
    });

    ctx.score(0);
    ctx.lives(s.lives, lives);
    status();
    return {
      draw,
      frame(dt) {
        const c = arena.colors;
        const wasBoss = !!s.boss;
        const ev = step(s, dt);
        arena.update(dt);
        if (ev.fired && volleys++ % 4 === 0) sfx('shoot', { vol: 0.12 });
        for (const k of ev.kills) {
          if (k.type === 'boss') {
            sfx('boom');
            haptic([40, 30, 60]);
            fx.shake(8, 0.7);
            for (let i = 0; i < 6; i++) fx.burst(k.x + (i - 2.5) * 12, k.y, c.p[i], 16, 200, 4.5, 1, 'square', 120);
            fx.ring(k.x, k.y, c.accent, 10, 160, 0.8, arena.lw * 2);
            fx.flash(c.paper, 0.4, 0.5);
            fx.text(k.x, k.y + 20, `+${k.pts}`, c.accent, 20);
            continue;
          }
          const big = k.type === 'gunner' || k.type === 'carrier' || k.type === 'weaver' || k.type === 'rock';
          const col =
            k.type === 'rock' ? c.muted : c.p[{ dart: 1, gunner: 0, kamikaze: 6, turret: 4, weaver: 3, carrier: 5, escort: 6 }[k.type]];
          sfx(big ? 'boom' : 'pop', { pitch: big ? 0 : (s.kills % 5) - 2, vol: big ? 0.6 : 0.5 });
          fx.burst(k.x, k.y, col, big ? 18 : 10, big ? 160 : 120, big ? 4 : 3, 0.55, 'square', 80);
          fx.burst(k.x, k.y, arena.tone(col).hi, 6, 90, 2.4, 0.4, 'spark', 0);
          fx.ring(k.x, k.y, col, 4, big ? 36 : 22, 0.3, arena.lw);
          if (k.pts) fx.text(k.x, k.y - 8, `+${k.pts}`, big ? c.accent : c.fg, big ? 13 : 10);
          if (big) fx.shake(2.5, 0.2);
        }
        if (ev.dents.length) {
          const d0 = ev.dents[0];
          sfx('hit', { vol: 0.2, pitch: 4 });
          fx.burst(d0.x, d0.y, c.paper, 2, 60, 1.8, 0.2, 'spark', 0);
        }
        if (ev.combo >= 2 && ev.kills[0])
          comboPop(fx, Math.min(W - 18, Math.max(18, ev.kills[0].x)), ev.kills[0].y - 12, ev.combo, c.accent);
        if (ev.power) {
          comboTier(fx, ev.tier, c.accent, POWER_NAMES[ev.power]());
          fx.ring(s.px, s.py, ev.power === 'shield' ? c.good : c.accent, 8, 40, 0.4, arena.lw * 1.4);
        }
        if (ev.bombed) {
          sfx('boom');
          haptic(60);
          fx.flash(c.paper, 0.5, 0.5);
          fx.shake(6, 0.45);
          fx.ring(s.px, s.py, c.accent, 10, H, 0.7, arena.lw * 2.5);
          fx.ring(s.px, s.py, c.bad, 6, H * 0.7, 0.55, arena.lw * 1.5);
        }
        if (ev.blocked) {
          sfx('hit', { pitch: 7 });
          fx.ring(s.px, s.py, c.good, 18, 60, 0.4, arena.lw * 1.4);
          fx.burst(s.px, s.py, c.good, 12, 130, 2.5, 0.4, 'spark', 0);
        }
        if (ev.hurt) {
          ctx.lives(s.lives, lives);
          fx.shake(6, 0.4);
          fx.flash(c.bad, 0.35, 0.4);
          fx.burst(s.px, s.py, c.accent, 16, 160, 3.5, 0.6, 'square', 120);
          fx.ring(s.px, s.py, c.bad, 6, 64, 0.4, arena.lw * 1.5);
        }
        for (const dv of ev.dives) {
          sfx('jump', { vol: 0.3, pitch: -5 });
          fx.ring(dv.x, dv.y, c.bad, 4, 18, 0.25, arena.lw);
        }
        if (ev.curtain) sfx('tick', { vol: 0.3, pitch: -7 });
        if (ev.wave >= 0) {
          fx.text(W / 2, H * 0.42, L(`Wave ${ev.wave + 1}`, `Vague ${ev.wave + 1}`), c.fg, 18, 1.1);
          sfx('tick', { vol: 0.4 });
        }
        if (ev.boss === 'in' && !wasBoss) {
          fx.banner(L('Boss!', 'Boss!'), c.bad, KIND_NAMES[s.kind]()[0], 1.6);
          sfx('power', { pitch: -12 });
          fx.shake(4, 0.5);
        } else if (ev.boss === 'phase') {
          sfx('boom', { pitch: 5 });
          fx.flash(bulletColor(arena, 'ring'), 0.2, 0.3);
          fx.shake(5, 0.35);
          if (s.boss) fx.ring(s.boss.x, s.boss.y, c.bad, 10, 90, 0.5, arena.lw * 1.6);
        }
        if (ev.kills.length || ev.wave >= 0 || ev.boss || ev.bombed || ev.power || ev.hurt || ev.cleared) {
          ctx.score(s.score);
          status();
        }
        if (ev.cleared) {
          ended = 'won';
          fx.flash(c.good, 0.25, 0.5);
          arena.linger(1.6);
        } else if (ev.over) {
          ended = 'lost';
          fx.burst(s.px, s.py, c.bad, 24, 200, 4, 0.9, 'square', 60);
          arena.linger(1.4);
        }
        draw();
        if (ev.cleared) ctx.win();
        else if (ev.over) ctx.lose();
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        const down = e.type === 'keydown';
        const dx = k === 'arrowleft' || k === 'a' ? -1 : k === 'arrowright' || k === 'd' ? 1 : 0;
        const dy = k === 'arrowup' || k === 'w' ? -1 : k === 'arrowdown' || k === 's' ? 1 : 0;
        if (dx || dy) {
          s.target = null;
          if (dx) {
            if (down) s.kx = dx;
            else if (s.kx === dx) s.kx = 0;
          } else if (down) s.ky = dy;
          else if (s.ky === dy) s.ky = 0;
          return true;
        }
        if (k === ' ' || k === 'b' || k === 'x' || k === 'enter') {
          if (down && !e.repeat && !ended) s.wantBomb = true;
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

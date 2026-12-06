import { L } from '../../core/i18n';
import type { Boon, KindId, TwistId } from './rules';

/** What each kind of hole is called on the start gate. */
export const KIND_NAMES: Record<KindId, () => [name: string, blurb: string]> = {
  classic: () => [
    L('Classic hole', 'Trou classique'),
    L('Walls, bumpers and hazards: the usual.', 'Murs, butoirs et obstacles : la base.'),
  ],
  pinball: () => [
    L('Bumper alley', 'Allée des butoirs'),
    L('Bumpers everywhere: bank off them for tricks.', 'Des butoirs partout : rebondissez pour des figures.'),
  ],
  gates: () => [
    L('Moving gates', 'Barrières mobiles'),
    L('Gates slide across every gap: time your putt.', 'Des barrières glissent dans chaque passage.'),
  ],
  speedway: () => [
    L('Speedway', 'Piste rapide'),
    L('Arrow pads kick the ball along: ride them.', 'Les flèches relancent la balle : profitez-en.'),
  ],
  lakes: () => [L('Lakeside', 'Bord du lac'), L('Ponds all over: keep the ball dry.', 'Des étangs partout : gardez la balle au sec.')],
  windmill: () => [
    L('Windmills', 'Moulins'),
    L('Windmills turn in every gap: time your putt.', 'Des moulins tournent dans chaque passage : attendez.'),
  ],
  hills: () => [
    L('Rolling hills', 'Collines'),
    L('Slopes bend the ball: aim off the line.', 'Les pentes dévient la balle : visez à côté.'),
  ],
  portals: () => [
    L('Portals', 'Portails'),
    L('Roll into a portal to pop out of its twin.', 'Entrez dans un portail, ressortez par son jumeau.'),
  ],
  island: () => [
    L('Island green', 'Vert insulaire'),
    L('The cup sits on an island: one bridge in.', 'Le trou est sur une île : un seul pont.'),
  ],
  designed: () => [
    L('Signature hole', 'Trou signature'),
    L('A hand-built hole: find the clever line.', 'Un trou fait main : trouvez la bonne ligne.'),
  ],
};

/** The twist stacked on the kind at Expert and Master, shown as the start gate's blurb. */
export const TWIST_BLURBS: Record<TwistId, () => string> = {
  wind: () => L('+ Wind: it pushes the rolling ball (see the sock).', '+ Vent : il pousse la balle qui roule (voyez la manche).'),
  fast: () => L('+ Fast greens: the ball rolls much further.', '+ Verts rapides : la balle roule bien plus loin.'),
  tiny: () => L('+ Tiny cup: aim true and arrive slowly.', '+ Petit trou : visez juste et arrivez doucement.'),
  fog: () => L('+ Fog: the aim guide only shows a short stretch.', '+ Brouillard : la visée ne montre qu’un court bout.'),
};

export const BOON_NAMES: Record<Boon, () => string> = {
  guide: () => L('Full aim guide!', 'Visée complète!'),
  magnet: () => L('Magnet cup!', 'Trou aimanté!'),
  free: () => L('Free putt!', 'Coup gratuit!'),
};

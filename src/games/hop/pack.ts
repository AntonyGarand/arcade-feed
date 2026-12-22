/**
 * Hand-made towers, dealt alongside the generated climbs. Each is a motif of platforms, repeated up to
 * the level's finish height, in a short notation (one token per platform):
 *
 *   <rise><±shift>[flags]   the next platform of the climb, `rise` above and `shift` across the last one
 *   d<rise><±shift>[flags]  an extra platform off the climb (it doesn't move the climb along)
 *
 * Flags: m sliding, c cracked (breaks after a bounce), k cloud (comes and goes), s spring, r / l
 * conveyor belt pushing right / left, w wide, n narrow. Rises stay under 90 and shifts under 125, so
 * every step fits in one bounce.
 *
 * What designing them taught the generator: a tower reads well when it has a rhythm (zigzag, spiral,
 * stairs) that a twist then breaks, so the generator's conveyor kind alternates its belts, and the
 * towers' big lateral swings became the reason to widen the shift range at the top levels.
 */
import { L } from '../../core/i18n';
import type { Difficulty } from '../../core/types';

export interface Tower {
  id: string;
  min: Difficulty;
  max: Difficulty;
  name: () => string;
  blurb: () => string;
  motif: string;
}

export interface Step {
  /** An extra platform off the climb. */
  extra: boolean;
  rise: number;
  shift: number;
  flags: string;
}

/** Read a tower's motif. */
export const steps = (t: Tower): Step[] =>
  t.motif.split(' ').map((tok) => {
    const m = /^(d?)(\d+)([+-]\d+)([a-z]*)$/.exec(tok);
    if (!m) throw new Error(`bad step ${tok} in ${t.id}`);
    return { extra: m[1] === 'd', rise: Number(m[2]), shift: Number(m[3]), flags: m[4] };
  });

export const PACK: readonly Tower[] = [
  {
    id: 'ladder',
    min: 1,
    max: 2,
    name: () => L('Ladder', 'Échelle'),
    blurb: () => L('A steady zigzag, left and right.', 'Un zigzag régulier, à gauche et à droite.'),
    motif: '60+70 55-120 60+80 55-120 d30+150 60+90 55-60',
  },
  {
    id: 'spiral',
    min: 1,
    max: 3,
    name: () => L('Spiral', 'Spirale'),
    blurb: () => L('Always to the right, around and around.', 'Toujours vers la droite, en tournant.'),
    motif: '55+80 55+80 60+80 55+80 d25-100',
  },
  {
    id: 'wide',
    min: 1,
    max: 2,
    name: () => L('Wide open', 'Grand air'),
    blurb: () => L('Wide ledges, long leaps between them.', 'De larges corniches, de longs bonds.'),
    motif: '70+90w 70-110w 65+60w 70-80w',
  },
  {
    id: 'stairs',
    min: 2,
    max: 4,
    name: () => L('Staircase', 'Escalier'),
    blurb: () => L('Three steps up, then a leap back across.', 'Trois marches, puis un bond de l’autre côté.'),
    motif: '50+50 50+50 50+50 75-120 50-50 50-50 50-50 75+120',
  },
  {
    id: 'springboard',
    min: 2,
    max: 4,
    name: () => L('Springboard', 'Tremplin'),
    blurb: () => L('Springs every few steps: aim the landing.', 'Des ressorts à répétition : visez l’atterrissage.'),
    motif: '60+80s 70-90 60+60 65-100s 70+40 d20+150',
  },
  {
    id: 'belts',
    min: 2,
    max: 4,
    name: () => L('Conveyors', 'Convoyeurs'),
    blurb: () => L('Belts shove you sideways as you bounce.', 'Des tapis vous poussent de côté au rebond.'),
    motif: '60+70r 60-120l 65+90r 60-40l 65+60',
  },
  {
    id: 'cracks',
    min: 3,
    max: 5,
    name: () => L('Cracked ladder', 'Échelle fissurée'),
    blurb: () => L('Most steps break: never stop climbing.', 'La plupart des marches cèdent : montez sans arrêt.'),
    motif: '60+60c 60-110c 65+60 60-60c 65+90c 60-90',
  },
  {
    id: 'clouds',
    min: 3,
    max: 5,
    name: () => L('Cloud bridge', 'Pont de nuages'),
    blurb: () => L('Clouds between solid ledges: time it.', 'Des nuages entre les corniches : au bon moment.'),
    motif: '60+70 65+60k 60+60 65-80k 60-70 d30+150c',
  },
  {
    id: 'sliders',
    min: 3,
    max: 5,
    name: () => L('Sliders', 'Glissières'),
    blurb: () => L('A column of sliding ledges.', 'Une colonne de corniches qui glissent.'),
    motif: '65+90m 65-70m 70+30m 60+100 65-100m',
  },
  {
    id: 'mixed',
    min: 3,
    max: 5,
    name: () => L('Odds and ends', 'Pot-pourri'),
    blurb: () => L('A bit of everything, one after the other.', 'Un peu de tout, l’un après l’autre.'),
    motif: '60+80 65-125s 70+70c 60-60 75+100k 70-80m',
  },
  {
    id: 'needle',
    min: 4,
    max: 5,
    name: () => L('The Needle', "L'Aiguille"),
    blurb: () => L('Narrow ledges and tall gaps.', 'Des corniches étroites et de grands écarts.'),
    motif: '75+70n 80-70n 75+70n 80-70n d35+150c',
  },
  {
    id: 'swing',
    min: 4,
    max: 5,
    name: () => L('Big swing', 'Grand élan'),
    blurb: () => L('Every leap crosses half the field.', 'Chaque bond traverse la moitié du terrain.'),
    motif: '70+120 70-120 75+120c 70-120 80+110m',
  },
  {
    id: 'gauntlet',
    min: 4,
    max: 5,
    name: () => L('Gauntlet', 'Parcours'),
    blurb: () => L('Cracks, slides, clouds and narrow ledges.', 'Fissures, glissières, nuages, corniches étroites.'),
    motif: '70+90c 75-100m 80+60k 70-110 85+90n d40+150c',
  },
];

/** Rocks' level kinds, twists and the shape of its state and step events. */
import type { Rng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import type { Kind } from '../../core/variety';
import type { Incoming, Mine, Rock } from './field';
import type { Layout } from './pack';

export type Power = 'rapid' | 'spread' | 'shield' | 'bomb' | 'frenzy';
/** The kinds of field a level can deal; `pack` deals one of the hand-made fields of `pack.ts`. */
export const KINDS = [
  { id: 'belt', weight: 2 },
  { id: 'pack', weight: 2 },
  { id: 'swarm' },
  { id: 'minefield', min: 2 },
  { id: 'hunter', min: 2 },
  { id: 'crystal', min: 2 },
  { id: 'iron', min: 3 },
  { id: 'well', min: 3 },
  { id: 'seekers', min: 3 },
  { id: 'storm', min: 3 },
  { id: 'mother', min: 4 },
] as const satisfies readonly Kind[];
export type KindId = (typeof KINDS)[number]['id'];

/** A second modifier stacked on the kind at Expert and Master. */
export const TWISTS = ['fast', 'saucer', 'mines', 'well', 'short', 'slick'] as const;
export type TwistId = (typeof TWISTS)[number];
interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  /** A side shot of the spread: it never heats the gun. */
  side?: boolean;
}

/** The saucer: drifts across, wobbling, and fires at the ship. Must be shot down to clear. */
export interface Ufo {
  x: number;
  y: number;
  /** Lane it wobbles around. */
  y0: number;
  vx: number;
  hp: number;
  max: number;
  cool: number;
  t: number;
}

export interface State {
  d: Difficulty;
  kind: KindId;
  /** The hand-made field dealt (pack kind), or null. */
  layout: Layout | null;
  /** The second modifier at Expert and Master, or null. */
  twist: TwistId | null;
  rocks: Rock[];
  /** Rocks still to come (storm); only the first one's timer runs. */
  incoming: Incoming[];
  /** Rock speed factor (the fast twist). */
  speedK: number;
  bulletLife: number;
  drag: number;
  /** Combo window (seconds) at this level. */
  window: number;
  bullets: Bullet[];
  /** Saucer shots. */
  shots: Bullet[];
  ufo: Ufo | null;
  /** Seconds until the saucer shows up (−1: none to come). */
  ufoDue: number;
  mines: Mine[];
  /** Gravity well centre, or null. */
  well: { x: number; y: number } | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Heading in radians, 0 = up, clockwise. */
  a: number;
  alive: boolean;
  /** Seconds of safety left (blinks, rocks pass through). */
  safe: number;
  /** Seconds since the ship was lost (waiting to respawn). */
  wait: number;
  cool: number;
  /** Gun heat (0 to 1, from misses), and seconds left of a jam. */
  heat: number;
  jam: number;
  /** Keyboard: turn -1/0/1, thrust and fire held. */
  turn: number;
  thrust: boolean;
  fire: boolean;
  /** Touch: where the finger is held (null when not touching). */
  pointer: { x: number; y: number } | null;
  /** The ship thrusted this step (for the flame). */
  burning: boolean;
  /** Hits in a row, each within `window` of the last; seconds left; milestones reached. */
  combo: number;
  comboLeft: number;
  tier: number;
  /** Seconds of rapid fire and spread shot left; a shield that soaks one hit. */
  rapid: number;
  spread: number;
  shield: boolean;
  lives: number;
  maxLives: number;
  score: number;
  time: number;
  rng: Rng;
}

/** Something blew up here: for the card's debris. */
interface Blast {
  x: number;
  y: number;
  r: number;
  what: 'rock' | 'ship' | 'mine' | 'ufo';
  /** Points it scored (0 for the ship). */
  pts: number;
  /** The rock that broke (its look for the debris). */
  rock?: Rock;
}

/** What one step changed, for the card. */
export interface StepEvents {
  blasts: Blast[];
  /** Shots that dented an iron rock, the mother rock or the saucer without breaking it. */
  dents: { x: number; y: number }[];
  hit: boolean;
  /** Combo milestone reached this step (1-based) and the power it gave; 0 / null for none. */
  tier: number;
  power: Power | null;
  /** The combo ended this step (it was at least this long). */
  comboEnd: number;
  /** The gun overheated and jammed. */
  jammed: boolean;
  /** A storm rock blew in. */
  arrived: boolean;
  /** The saucer showed up, or fired. */
  ufoIn: boolean;
  ufoFired: boolean;
  /** The shield soaked a hit. */
  shielded: boolean;
  died: boolean;
  respawned: boolean;
  cleared: boolean;
  over: boolean;
}

export const blankEvents = (): StepEvents => ({
  blasts: [],
  dents: [],
  hit: false,
  tier: 0,
  power: null,
  comboEnd: 0,
  jammed: false,
  arrived: false,
  ufoIn: false,
  ufoFired: false,
  shielded: false,
  died: false,
  respawned: false,
  cleared: false,
  over: false,
});

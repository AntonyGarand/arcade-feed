import { L } from './i18n';
import { LEVELS, type Difficulty, type GameDef } from './types';

/**
 * Challenge links: "beat my 598 on this level". `/c/<game>-<level>-<seed>-<score>-<version>`, with the
 * seed in base 36, e.g. `/c/bricks-3-1k2x9q-598-1`. The version is the game's `genVersion`: once a game
 * deals its levels differently, an old link would open another level, so it's refused instead. The score
 * is whatever the link says: nothing vouches for it, and it's never stored.
 */
export interface Challenge {
  id: string;
  level: Difficulty;
  seed: number;
  score: number;
  version: number;
}

/** No game comes close; anything above is a made-up link. */
const MAX_SCORE = 9_999_999;

export const genVersion = (def: Pick<GameDef, 'genVersion'>): number => def.genVersion ?? 1;

/** Path of a challenge link. */
export const challengePath = (c: Challenge): string =>
  `/c/${c.id}-${c.level}-${(c.seed >>> 0).toString(36)}-${Math.max(0, Math.min(MAX_SCORE, Math.round(c.score)))}-${c.version}`;

// Id segments start with a letter, so the level digit can never be read as part of the id.
const RE = /^([a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*)-([1-5])-([0-9a-z]{1,7})-(0|[1-9][0-9]{0,6})-([1-9][0-9]{0,3})$/;

/** Read the last part of a challenge link. Null when it isn't one (the game isn't checked). */
export function parseChallenge(code: string): Challenge | null {
  const m = RE.exec(code);
  if (!m) return null;
  const seed = parseInt(m[3], 36);
  if (seed > 0xffffffff) return null;
  return { id: m[1], level: LEVELS[Number(m[2]) - 1], seed, score: Number(m[4]), version: Number(m[5]) };
}

/** What a link opens: the game and level to play, or why it can't, in words for the player. */
export function resolveChallenge<D extends Pick<GameDef, 'id' | 'genVersion' | 'name'>>(
  code: string,
  defs: D[],
): { def: D; challenge: Challenge } | { error: string; def?: D } {
  const challenge = parseChallenge(code);
  if (!challenge)
    return {
      error: L(
        'This challenge link is incomplete or damaged. Ask for it again.',
        'Ce lien de défi est incomplet ou abîmé. Demandez qu’on vous le renvoie.',
      ),
    };
  const def = defs.find((d) => d.id === challenge.id);
  if (!def)
    return {
      error: L(
        'This challenge is for a game that isn’t in this version of arcade feed.',
        'Ce défi concerne un jeu absent de cette version d’arcade feed.',
      ),
    };
  if (challenge.version !== genVersion(def))
    return {
      def,
      error: L(
        `${def.name} has changed since this link was made, so its level can’t be played again.`,
        `${def.name} a changé depuis la création de ce lien : son niveau ne peut plus être rejoué.`,
      ),
    };
  return { def, challenge };
}

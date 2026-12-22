/**
 * Small helpers for dealing a level, shared by the games' rules (on top of `dealKind` in core/variety.ts).
 */
import type { Rng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { kindsAt, type Kind } from '../../core/variety';

/** `v` kept between `lo` and `hi`. */
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * The twists that can go on top of a level kind: all of them except those listed for it in `clash`
 * (twists that repeat the kind, or make it unfair).
 *
 *     const CLASH: Clash<KindId, TwistId> = { moon: ['floaty'] };
 *     const twist = d >= 4 ? rng.pick(twistsFor(TWISTS, CLASH, kind)) : null;
 */
export const twistsFor = <K extends string, T extends string>(twists: readonly T[], clash: Clash<K, T>, kind: K): T[] =>
  twists.filter((t) => !clash[kind]?.includes(t));

/** For each level kind, the twists it can't have. */
export type Clash<K extends string, T extends string> = Partial<Record<K, readonly T[]>>;

/**
 * Pick one of a game's hand-made levels: `id` if given (tests, previews; no rng used), else a random one
 * among those allowed at level `d`, or among all of them if none is.
 */
export function packAt<P extends Kind>(rng: Rng, d: Difficulty, pack: readonly P[], id?: string): P {
  const named = id === undefined ? undefined : pack.find((p) => p.id === id);
  if (named) return named;
  const ok = kindsAt(d, pack);
  return rng.pick(ok.length ? ok : pack);
}

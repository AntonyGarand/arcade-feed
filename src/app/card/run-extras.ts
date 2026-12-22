import { telemetry } from '../../core/analytics';
import { challengePath, genVersion } from '../../core/challenge';
import { L } from '../../core/i18n';
import { LEVEL_NAMES, type Difficulty, type GameDef, type Stars } from '../../core/types';
import { h } from '../../ui/dom';
import { shareText } from '../../ui/share';

/** A level someone else picked: a daily run, or a challenge link. Its level and seed can't be changed. */
export interface FixedRun {
  kind: 'daily' | 'challenge';
  /** Where this run comes from, over the start gate: "Daily · 2 of 3". */
  tag: string;
  /** Score to beat (challenges). */
  target?: number;
  /** A run ended, cleared or lost. */
  onResult?: (r: { score: number; stars: Stars }) => void;
  /** The big button after a run, instead of "New level". */
  next: { label: () => string; go: () => void };
}

/** How close to the next star (as a share of its score) counts as a near miss. */
const NEAR_MISS = 0.85;

/**
 * Whether the player probably wants "Again" rather than the next card, so the feed doesn't move on by
 * itself: after a loss, when the next star was close, or while they're already retrying for more stars.
 */
export function likelyRetry(r: { stars: Stars; score: number; goals: readonly [number, number]; tries: number }): boolean {
  if (r.stars === 0) return true;
  if (r.stars === 3) return false;
  return r.tries > 1 || r.score >= NEAR_MISS * r.goals[r.stars - 1];
}

/** How a run did against a challenge's score. */
export function verdict(score: number, target: number): { won: boolean; text: string } {
  if (score > target)
    return { won: true, text: L(`You beat ${target} by ${score - target}!`, `Vous battez ${target} par ${score - target}!`) };
  if (score === target) return { won: false, text: L(`Tied at ${target}. One more?`, `Égalité à ${target}. Encore une?`) };
  return { won: false, text: L(`${target - score} short of ${target}`, `Il manquait ${target - score} pour égaler ${target}`) };
}

/** "Challenge a friend": shares a link to this exact level with the score to beat. */
export function challengeButton(def: GameDef, level: Difficulty, seed: number, score: number, onUse: () => void): HTMLButtonElement {
  const label = L('Challenge a friend', 'Lancer un défi');
  const b = h('button', { type: 'button', class: 'btn win-share' }, label);
  b.addEventListener('click', (e) => {
    e.stopPropagation(); // a tap on the panel itself hides it
    onUse();
    const link = location.origin + challengePath({ id: def.id, level, seed, score, version: genVersion(def) });
    const text = L(
      `Beat my ${score} on this level of ${def.name} (${LEVEL_NAMES[level]}): ${link}`,
      `Battez mes ${score} points à ce niveau de ${def.name} (${LEVEL_NAMES[level]}) : ${link}`,
    );
    void shareText(text, L('Arcade feed challenge', 'Défi arcade feed')).then((r) => {
      telemetry.track('challenge.share', { 'game.id': def.id, 'game.difficulty': level, 'game.score': score, 'share.result': r });
      if (r === 'copied') b.textContent = L('Link copied ✓', 'Lien copié ✓');
      else if (r === 'failed') b.textContent = L('Couldn’t copy', 'Copie impossible');
    });
  });
  return b;
}

import { dailyStats } from './daily';
import { L } from './i18n';
import { getProfile, setGoals, type Profile } from './store';
import { LEVELS } from './types';

/**
 * Goals: long-term targets computed from what the profile already records, so an older profile starts
 * with everything it already earned. Unlocks are stored once (`profile.goals`), with when they happened.
 */

type Defs = { id: string }[];

export interface Goal {
  id: string;
  /** Goals of a series are earned one after the other: only the next one shows. */
  series: string;
  name: () => string;
  desc: () => string;
  /** The count to reach (some depend on how many games there are). */
  target: (defs: Defs) => number;
  /** Current count towards the target (may go past it). */
  progress: (p: Profile, defs: Defs) => number;
}

const starsOf = (p: Profile, id: string) => LEVELS.reduce((n, d) => n + (p.stats[id]?.stars[d] ?? 0), 0);
const countGames = (defs: Defs, ok: (id: string) => boolean) => defs.filter((d) => ok(d.id)).length;

function tiers(series: string, targets: number[], names: () => string[], desc: (n: number) => string, progress: Goal['progress']): Goal[] {
  return targets.map((n, i) => ({
    id: `${series}-${n}`,
    series,
    name: () => names()[i],
    desc: () => desc(n),
    target: () => n,
    progress,
  }));
}

const GOALS: Goal[] = [
  ...tiers(
    'clears',
    [10, 100, 500, 2000],
    () => [
      L('Warming up', 'Réchauffement'),
      L('Regular', 'Pilier d’arcade'),
      L('Unstoppable', 'Infatigable'),
      L('Arcade legend', 'Légende d’arcade'),
    ],
    (n) => L(`Clear ${n} levels.`, `Réussissez ${n} niveaux.`),
    (p) => Object.values(p.stats).reduce((a, s) => a + s.cleared, 0),
  ),
  ...tiers(
    'stars',
    [15, 75, 200, 400],
    () => [
      L('First sparks', 'Premières étincelles'),
      L('Star collector', 'Chasse aux étoiles'),
      L('Constellation', 'Constellation'),
      L('Galaxy', 'Galaxie'),
    ],
    (n) => L(`Earn ${n} stars over every game and level.`, `Obtenez ${n} étoiles, tous jeux et niveaux confondus.`),
    (p, defs) => defs.reduce((a, d) => a + starsOf(p, d.id), 0),
  ),
  ...tiers(
    'variety',
    [10, 25],
    () => [L('Sampler', 'Dégustation'), L('Explorer', 'Exploration')],
    (n) => L(`Clear a level in ${n} different games.`, `Réussissez un niveau dans ${n} jeux différents.`),
    (p, defs) => countGames(defs, (id) => (p.stats[id]?.cleared ?? 0) > 0),
  ),
  {
    id: 'variety-all',
    series: 'variety',
    name: () => L('Full tour', 'Tour complet'),
    desc: () => L('Clear a level in every game.', 'Réussissez un niveau dans chaque jeu.'),
    target: (defs) => defs.length,
    progress: (p, defs) => countGames(defs, (id) => (p.stats[id]?.cleared ?? 0) > 0),
  },
  ...tiers(
    'master',
    [1, 5, 15],
    () => [L('Master', 'Niveau Maître'), L('Grandmaster', 'Grande maîtrise'), L('Hall of fame', 'Temple de la renommée')],
    (n) =>
      n === 1
        ? L('Clear a level on Master.', 'Réussissez un niveau Maître.')
        : L(`Clear Master in ${n} different games.`, `Réussissez le niveau Maître dans ${n} jeux différents.`),
    (p, defs) => countGames(defs, (id) => !!p.stats[id]?.stars[5]),
  ),
  ...tiers(
    'mastery',
    [1, 5],
    () => [L('Nothing left to prove', 'Plus rien à prouver'), L('Five aces', 'Cinq as')],
    (n) =>
      n === 1
        ? L('Earn all 15 stars of one game: ★★★ at every level.', 'Obtenez les 15 étoiles d’un jeu : ★★★ à chaque niveau.')
        : L(`Earn all 15 stars in ${n} games.`, `Obtenez les 15 étoiles dans ${n} jeux.`),
    (p, defs) => countGames(defs, (id) => starsOf(p, id) === LEVELS.length * 3),
  ),
  ...tiers(
    'daily',
    [1, 10, 50, 200],
    () => [
      L('Today’s special', 'Menu du jour'),
      L('Daily habit', 'Bonne habitude'),
      L('Fixture', 'Incontournable'),
      L('Every day counts', 'Chaque jour compte'),
    ],
    (n) =>
      n === 1
        ? L('Play all three runs of a day.', 'Jouez les trois parties d’une même journée.')
        : L(`Play all three daily runs on ${n} days.`, `Jouez les trois parties du jour pendant ${n} jours.`),
    () => dailyStats().days,
  ),
  ...tiers(
    'streak',
    [7, 30, 100],
    () => [L('One week', 'Une semaine'), L('One month', 'Un mois'), L('A hundred days', 'Cent jours')],
    (n) => L(`Reach a daily streak of ${n} days.`, `Atteignez une série quotidienne de ${n} jours.`),
    () => dailyStats().best,
  ),
  {
    id: 'daily-perfect',
    series: 'daily-perfect',
    name: () => L('Nine out of nine', 'Neuf sur neuf'),
    desc: () => L('Earn all nine stars of one day.', 'Obtenez les neuf étoiles d’une même journée.'),
    target: () => 9,
    progress: () => dailyStats().bestStars,
  },
];

export interface GoalState {
  goal: Goal;
  have: number;
  need: number;
  done: boolean;
  /** When it was unlocked (0: before goals existed), if it was. */
  at?: number;
}

/** Every goal with its progress. A goal once unlocked stays done, even if a new game moves its target. */
export function goalStates(defs: Defs, p: Profile = getProfile()): GoalState[] {
  return GOALS.map((goal) => {
    const need = goal.target(defs);
    const at = p.goals?.[goal.id];
    const have = Math.min(need, goal.progress(p, defs));
    return { goal, have, need, done: at != null || have >= need, ...(at == null ? {} : { at }) };
  });
}

/**
 * Store newly reached goals and return them, to announce them. The first check on a profile records what
 * it already earned silently (dated 0), and so does a `quiet` one (at startup: goals added by an update).
 */
export function checkGoals(defs: Defs, quiet = false): Goal[] {
  const p = getProfile();
  const first = !p.goals;
  const news = goalStates(defs, p).filter((s) => s.done && s.at == null);
  if (first || news.length) setGoals({ ...p.goals, ...Object.fromEntries(news.map((s) => [s.goal.id, first ? 0 : Date.now()])) });
  return first || quiet ? [] : news.map((s) => s.goal);
}

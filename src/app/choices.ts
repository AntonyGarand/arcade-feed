import { telemetry } from '../core/analytics';
import { prefs, setLevel, stats } from '../core/store';
import type { Difficulty } from '../core/types';

/**
 * The player picks a level by hand (or goes back to Auto). Reported with the level Auto had chosen: a
 * steady move one way means Auto is wrong for that game.
 */
export function pickLevel(id: string, to: Difficulty | 'auto', where: 'card' | 'games') {
  const { level, manual } = prefs(id);
  setLevel(id, to);
  telemetry.track('level.pick', {
    'game.id': id,
    'level.from': level,
    'level.from_auto': !manual,
    'level.to': to === 'auto' ? 0 : to,
    'level.where': where,
  });
}

/** The how-to-play sheet was opened, and whether the player had ever finished a run of this game. */
export function trackHelp(id: string, where: 'card' | 'games', phase = '') {
  telemetry.track('help.open', { 'game.id': id, 'help.first': !stats(id).played, 'help.where': where, 'game.phase': phase });
}

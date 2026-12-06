import { Rng } from '../src/core/rng';
import type { Difficulty } from '../src/core/types';
import { step } from '../src/games/pinball/rules';
import { BALL_R, createLevel, type Deal, flipperTip, type KindId, type State } from '../src/games/pinball/table';

/** Shared by the pinball tests: an autopilot that flips, and runs of it. */
export const DT = 1 / 60;

/**
 * Flip like a player with quick hands: press when the ball is about to land on the middle of a flipper
 * (or rolls onto it), hold briefly, let go.
 */
function autopilot(s: State, hold: [number, number]) {
  for (let k = 0; k < 2; k++) {
    const f = s.flippers[k];
    if (hold[k] > 0) {
      hold[k] -= DT;
      s.press[k] = hold[k] > 0.12;
      continue;
    }
    s.press[k] = false;
    const t = ((s.bx - f.px) * f.side) / f.len;
    const tip = flipperTip(f);
    const yAt = f.py + (tip.y - f.py) * Math.max(0, Math.min(1, t));
    const gap = yAt - s.by - 11;
    const eta = gap / Math.max(1, s.vy);
    if (!s.held && t > 0.4 && t < 1.2 && gap > -8 && (eta < 0.05 || gap < 4)) {
      hold[k] = 0.27;
      s.press[k] = true;
    }
  }
}

export function play(d: Difficulty, seed: number, flip: boolean, seconds = 600, kind?: KindId, deal?: Deal) {
  const s = createLevel(d, new Rng(seed), kind, deal);
  const hold: [number, number] = [0, 0];
  let end: 'won' | 'over' | '' = '';
  for (let t = 0; t < seconds && !end; t += DT) {
    if (flip) autopilot(s, hold);
    const ev = step(s, DT);
    if (ev.won) end = 'won';
    else if (ev.over) end = 'over';
  }
  return { s, end };
}

/** Wins out of `seeds` autopilot runs. */
export const wins = (d: Difficulty, seeds: number[], kind?: KindId, deal?: Deal) =>
  seeds.filter((seed) => play(d, seed, true, 600, kind, deal).end === 'won').length;

export const table = (s: State) => ({
  kind: s.kind,
  layout: s.layout?.id,
  twist: s.twist,
  tilt: s.tilt,
  clock: s.clock,
  pins: s.pins,
  mines: s.mines,
  banks: s.banks,
  bumpers: s.bumpers,
  targets: s.targets,
  lanes: s.lanes,
  outlanes: s.outlanes,
  stars: s.stars,
  saucer: s.saucer,
  vortex: s.vortex,
});

/** A ball in play at (x, y) with speed (vx, vy). */
export function at(s: State, x: number, y: number, vx = 0, vy = 0) {
  s.held = false;
  s.inLane = false;
  s.bx = x;
  s.by = y;
  s.vx = vx;
  s.vy = vy;
}

/** Drop the ball onto bumper `i` from just above. */
export function onBumper(s: State, i: number) {
  const b = s.bumpers[i];
  at(s, b.x, b.y - b.r - BALL_R - 2, 0, 200);
  return step(s, DT);
}

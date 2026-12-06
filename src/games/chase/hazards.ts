import type { Rng } from '../../core/rng';
import type { Dir } from '../../kits/gesture/gesture';
import { type Board, bfs, heroCan, isTunnel, nb } from './grid';
import { PATH, WALL } from './maze';

/** Seconds between two swings of the hedge gates, and the warning before one. */
export const GATE_S = 6;
export const GATE_WARN = 1;

/** What placing the hedge gates and the bog needs to know about a level. */
interface Field extends Board {
  start: number;
  exit: number;
  den: number;
  mud: Uint8Array;
  gates: number[];
  gateSet: number[];
  gateShut: number;
  gateT: number;
  rng: Rng;
}

/** Is every corridor cell reachable from the start, with at least two ways out? */
function sound(s: Field): boolean {
  const reach = bfs(s, s.start, (_, j) => s.grid[j] === PATH);
  for (let i = 0; i < s.grid.length; i++) {
    if (s.grid[i] !== PATH) continue;
    if (reach[i] < 0) return false;
    let n = 0;
    for (let d = 0; d < 4; d++) if (heroCan(s, i, d as Dir)) n++;
    if (n < 2) return false;
  }
  return true;
}

const mirror = (s: Field, i: number) => i - 2 * (i % s.cols) + s.cols - 1;
const near = (s: Field, i: number, j: number, k: number) =>
  Math.abs((i % s.cols) - (j % s.cols)) + Math.abs(Math.floor(i / s.cols) - Math.floor(j / s.cols)) <= k;

/** Straight corridor cells on the left half (each has its mirror on the right), away from the start and the nest. */
function corridors(s: Field): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.grid.length; i++) {
    const c = i % s.cols;
    if (s.grid[i] !== PATH || c === 0 || c >= (s.cols - 1) / 2 || isTunnel(s, i)) continue;
    if (near(s, i, s.start, 2) || near(s, i, s.exit, 2) || near(s, i, s.den, 2)) continue;
    const h = heroCan(s, i, 1) && heroCan(s, i, 3) && !heroCan(s, i, 0) && !heroCan(s, i, 2);
    const v = heroCan(s, i, 0) && heroCan(s, i, 2) && !heroCan(s, i, 1) && !heroCan(s, i, 3);
    if (h || v) out.push(i);
  }
  return s.rng.shuffle(out);
}

/**
 * Hedge gates: two sets of corridor cells that take turns being shut. Each set is picked so that with
 * it shut every corridor is still reachable and has no dead end.
 */
export function placeGates(s: Field) {
  const sets: number[][] = [[], []];
  const shut = (cells: number[], v: number) => cells.forEach((i) => (s.grid[i] = s.grid[mirror(s, i)] = v));
  for (const i of corridors(s)) {
    const k = sets[0].length <= sets[1].length ? 0 : 1;
    if (sets[k].length >= 3) break;
    // No two gates side by side.
    if ([...sets[0], ...sets[1]].some((j) => near(s, i, j, 2))) continue;
    shut([...sets[k], i], WALL);
    const ok = sound(s);
    shut([...sets[k], i], PATH);
    if (ok) sets[k].push(i);
  }
  for (const k of [0, 1])
    for (const i of sets[k]) {
      s.gates.push(i, mirror(s, i));
      s.gateSet.push(k, k);
    }
  for (let k = 0; k < s.gates.length; k++) if (s.gateSet[k] === s.gateShut) s.grid[s.gates[k]] = WALL;
}

/** Bog: a few short puddles along the corridors, mirrored, never at the start. */
export function placeBog(s: Field) {
  let left = Math.round(s.grid.reduce((n, v) => n + (v === PATH ? 1 : 0), 0) * 0.04);
  for (const i of corridors(s)) {
    if (left <= 0) break;
    if (s.mud[i] || s.gates.includes(i)) continue;
    const blob = [i, ...[0, 1, 2, 3].map((d) => nb(s, i, d as Dir)).filter((j) => j >= 0 && s.grid[j] === PATH && !isTunnel(s, j))];
    for (const j of blob) s.mud[j] = s.mud[mirror(s, j)] = 1;
    left -= blob.length;
  }
}

/**
 * Swing the gates when it's time; a gate that isn't `free` to shut (someone is in it) waits until they're
 * through. Returns whether any gate moved.
 */
export function swingGates(s: Field, dt: number, free: (i: number) => boolean): boolean {
  if (!s.gates.length) return false;
  if ((s.gateT -= dt) <= 0) {
    s.gateT += GATE_S;
    s.gateShut = 1 - s.gateShut;
  }
  let changed = false;
  s.gates.forEach((i, k) => {
    const want = s.gateSet[k] === s.gateShut ? WALL : PATH;
    if (s.grid[i] === want || (want === WALL && !free(i))) return;
    s.grid[i] = want;
    changed = true;
  });
  return changed;
}

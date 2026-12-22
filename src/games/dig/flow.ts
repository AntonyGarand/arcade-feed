import { at, COLS, DRAIN, EMPTY, LAVA, rim, ROCK, ROWS, WATER } from './earth';
import type { Events, State } from './rules';

/** Cells a water cell may slide sideways per step. */
const SPREAD = 3;
/** A mole: crawls through the earth from its burrow to a gem and steals it, unless dug at or washed away. */
const MOLE_SPEED = 1.8;
/** Seconds a mole waits in its burrow at the start (after your first dig) and after a bonk. */
export const MOLE_WAIT_S = 2;

/** Water at `i` touched lava: it's lost, and one lava cell it touched cools into rock. */
function quench(s: State, i: number, ev: Events) {
  const x = i % COLS;
  const y = Math.floor(i / COLS);
  for (const [ox, oy] of [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ]) {
    const nx = x + ox;
    const ny = y + oy;
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || s.cell[at(nx, ny)] !== LAVA) continue;
    s.cell[at(nx, ny)] = ROCK;
    ev.steam.push(at(nx, ny));
    break;
  }
  s.hot = rim(s.cell, LAVA);
}

/** One water step: bottom-up rows, scan direction alternating by row and step (deterministic, no rng). */
export function tick(s: State, ev: Events) {
  const { cell, flow, stamp } = s;
  // Purified hazards don't eat water.
  const toxic = s.purify > 0 ? null : s.toxic;
  const t = ++s.ticks;
  const open = (c: number) => c === EMPTY || c === DRAIN;
  const move = (i: number, j: number, right: number) => {
    cell[i] = EMPTY;
    s.released = true;
    if (cell[j] === DRAIN) {
      s.water--;
      s.delivered++;
      ev.delivered++;
      return;
    }
    cell[j] = WATER;
    flow[j] = right;
    stamp[j] = t;
  };
  for (let y = ROWS - 1; y >= 0; y--) {
    const ltr = ((y + t) & 1) === 0;
    const below = y + 1 < ROWS;
    for (let k = 0; k < COLS; k++) {
      const x = ltr ? k : COLS - 1 - k;
      const i = y * COLS + x;
      if (cell[i] !== WATER || stamp[i] === t) continue;
      const burn = toxic && s.hot[i];
      if (toxic?.[i] || burn) {
        if (burn) quench(s, i, ev);
        cell[i] = EMPTY;
        s.water--;
        s.lost++;
        ev.lost++;
        s.released = true;
        s.lostAt = i;
        continue;
      }
      if (below && open(cell[i + COLS])) {
        move(i, i + COLS, flow[i]);
        ev.fell++;
        continue;
      }
      const dir = flow[i] ? 1 : -1;
      let done = false;
      for (let p = 0; p < (below ? 2 : 0) && !done; p++) {
        const dx = p ? -dir : dir;
        const nx = x + dx;
        if (nx < 0 || nx >= COLS || !open(cell[i + dx]) || !open(cell[i + COLS + dx])) continue;
        move(i, i + COLS + dx, dx > 0 ? 1 : 0);
        ev.fell++;
        done = true;
      }
      if (done) continue;
      let to = x;
      for (let st = 1; st <= SPREAD; st++) {
        const nx = x + dir * st;
        if (nx < 0 || nx >= COLS || !open(cell[y * COLS + nx])) break;
        to = nx;
        if (cell[y * COLS + nx] === DRAIN || (below && open(cell[(y + 1) * COLS + nx]))) break;
      }
      if (to !== x) move(i, y * COLS + to, flow[i]);
      else flow[i] ^= 1;
    }
  }
  for (let k = 0; k < s.gems.length; k++) {
    const g = s.gems[k];
    if (g.got || g.stolen) continue;
    for (let y = g.y - 1; y <= g.y + 1 && !g.got; y++)
      for (let x = g.x - 1; x <= g.x + 1; x++)
        if (x >= 0 && y >= 0 && x < COLS && y < ROWS && cell[at(x, y)] === WATER) {
          g.got = true;
          ev.gems.push(k);
          break;
        }
  }
}

/** Moles crawl to the nearest gem left, grab it and carry it home; water washes them away. */
export function crawl(s: State, dt: number, ev: Events) {
  if (!s.dug) return;
  for (const [k, m] of s.moles.entries()) {
    if (m.gone) continue;
    // Water around the mole washes it away (a stolen gem it carries drops back in place).
    let wet = false;
    for (let y = Math.round(m.y) - 1; y <= Math.round(m.y) + 1 && !wet; y++)
      for (let x = Math.round(m.x) - 1; x <= Math.round(m.x) + 1; x++)
        if (x >= 0 && y >= 0 && x < COLS && y < ROWS && s.cell[at(x, y)] === WATER) wet = true;
    if (wet) {
      if (m.carrying) s.gems[m.target].stolen = false;
      m.gone = true;
      ev.washed.push(k);
      continue;
    }
    if (m.wait > 0) {
      m.wait -= dt;
      continue;
    }
    if (!m.carrying) {
      let best = -1;
      let bd = Infinity;
      for (const [j, g] of s.gems.entries()) {
        const dd = Math.hypot(g.x - m.x, g.y - m.y);
        if (!g.got && !g.stolen && dd < bd) [best, bd] = [j, dd];
      }
      m.target = best;
    }
    const goal = m.carrying ? m.home : m.target >= 0 ? s.gems[m.target] : m.home;
    const dx = goal.x - m.x;
    const dy = goal.y - m.y;
    const dd = Math.hypot(dx, dy);
    const v = MOLE_SPEED * dt;
    if (dd > v) {
      m.x += (dx / dd) * v;
      m.y += (dy / dd) * v;
      continue;
    }
    m.x = goal.x;
    m.y = goal.y;
    if (m.carrying) {
      // Home with the gem: it's gone for good. Rest, then go after the next one.
      m.carrying = false;
      m.target = -1;
      m.wait = MOLE_WAIT_S;
    } else if (m.target >= 0) {
      s.gems[m.target].stolen = true;
      m.carrying = true;
      ev.stolen.push(m.target);
    }
  }
}

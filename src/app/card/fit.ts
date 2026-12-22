/**
 * Size the board to the space actually left between header and footer. Every game scales from
 * `--board`, so shrink it until the whole game (board + pads/palettes) fits without overflowing.
 */
export function fitBoard(stage: HTMLElement) {
  const root = stage.firstElementChild as HTMLElement | null;
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  if (!root || !W || !H) return;
  const set = (f: number) => stage.style.setProperty('--fit', `${Math.max(120, Math.floor(f))}px`);
  let f = Math.min(W - 8, 600);
  set(f);
  // Bracket the answer: `lo` is the largest size known to fit, `hi` the smallest known to overflow.
  // Content height isn't always 1:1 with the board size (grids capped by width or per-cell maximums
  // stop growing), so a bare secant step can overshoot to the minimum; keep every guess in the bracket.
  let lo = 120;
  let hi = Infinity;
  let prevF = 0;
  let prevOver = 0;
  for (let i = 0; i < 8; i++) {
    const overH = root.getBoundingClientRect().height - H;
    const overW = root.scrollWidth - W;
    const over = Math.max(overH, overW);
    if (over <= 0.5) {
      lo = f;
      if (hi === Infinity || hi - lo <= 2) break;
      // Fits but a larger size overflowed earlier: try halfway back up.
      f = (lo + hi) / 2;
    } else {
      hi = f;
      // Secant step once there are two samples, bisection if it leaves the bracket.
      const slope = prevF ? Math.max(0.3, (prevOver - over) / (prevF - f || 1)) : 1;
      prevF = f;
      prevOver = over;
      f -= over / slope + 1;
      if (f <= lo || f >= hi) f = (lo + hi) / 2;
      if (hi - lo <= 2) f = lo;
    }
    set(f);
  }
  // Out of steps while overflowing: fall back to the largest size known to fit.
  if (Math.max(root.getBoundingClientRect().height - H, root.scrollWidth - W) > 0.5) set(lo);
}

/** Ways to shorten the gate's card, tried in order until it fits the stage (styles/arcade.css). */
const GATE_STEPS = ['snug', 'no-art', 'bare'];

/** Heights a gate card was last fitted at: the feed asks often, and measuring each step costs a layout. */
const fitted = new WeakMap<Element, string>();
const heights = (gate: HTMLElement, card: HTMLElement) => `${gate.clientHeight} ${card.offsetHeight}`;

/** Trim the start / pause gate until its card fits: the name, the kind of level and Play always show. */
export function fitGate(gate: HTMLElement) {
  const content = gate.firstElementChild as HTMLElement | null;
  if (!content || !gate.clientHeight || fitted.get(content) === heights(gate, content)) return;
  trimGate(gate, content);
  fitted.set(content, heights(gate, content));
}

function trimGate(gate: HTMLElement, card: HTMLElement) {
  gate.classList.remove(...GATE_STEPS);
  const room = gate.clientHeight - 20; // its padding and the card's shadow
  for (const step of GATE_STEPS) {
    // offsetHeight ignores the card's entrance animation.
    if (card.offsetHeight <= room) return;
    gate.classList.add(step);
  }
}

/**
 * Keep the header's lives and score off the title and the level under it: hearts become one heart and a
 * count, the name shrinks, then it wraps and the level's stars go (each only if it's what is too wide).
 */
export function fitHead(head: HTMLElement) {
  head.classList.remove('count', 'small', 'wrap', 'no-stars');
  const title = head.querySelector<HTMLElement>('.title');
  const name = title?.querySelector('h2');
  const level = title?.querySelector<HTMLElement>('.level-label');
  if (!title?.clientWidth || !name || !level) return;
  const wide = (el: HTMLElement) => el.offsetWidth > title.clientWidth + 1;
  for (const step of ['count', 'small']) {
    if (!wide(name) && !wide(level)) return;
    head.classList.add(step);
  }
  if (wide(name)) head.classList.add('wrap');
  if (wide(level)) head.classList.add('no-stars');
}

/** Directions on a grid: up, right, down, left (clockwise from up). */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

/** The arrow or WASD key's direction, or -1 for any other key. */
export function keyDir(key: string): Dir | -1 {
  switch (key.toLowerCase()) {
    case 'arrowup':
    case 'w':
      return 0;
    case 'arrowright':
    case 'd':
      return 1;
    case 'arrowdown':
    case 's':
      return 2;
    case 'arrowleft':
    case 'a':
      return 3;
    default:
      return -1;
  }
}

/**
 * Left / right keys held to move or aim (arrows and A / D), with rollover: the last key pressed wins,
 * and letting it go falls back to the other one if it's still down. Holding Left, then tapping and
 * releasing Right, keeps going left; a plain `dir = down ? 1 : 0` stops dead there.
 *
 * In a game: make one per run, hand it every key event first, and read `dir` when moving.
 *
 *     const lr = new LeftRight();
 *     // frame(dt):
 *     s.x += lr.dir * SPEED * dt;
 *     // onKey(e) gets keydown and keyup:
 *     if (lr.key(e)) return true; // also the place to drop a pointer target: s.target = null
 *
 * If the rules keep their own direction, copy it over: `if (lr.key(e)) { s.dir = lr.dir; return true; }`.
 * The card sends the keyup of every held key when a run pauses or ends, so nothing stays stuck; call
 * `clear()` only when the game itself takes control away (a new ball, a cutscene).
 */
export class LeftRight {
  /** Keys down, oldest first. */
  private held: { key: string; dir: -1 | 1 }[] = [];

  /** Where the held keys point now: -1 left, 1 right, 0 none. */
  get dir(): -1 | 0 | 1 {
    return this.held.at(-1)?.dir ?? 0;
  }

  /** Take a keydown or keyup. Returns true if it was a left / right key. */
  key(e: Pick<KeyboardEvent, 'key' | 'type'>): boolean {
    const d = keyDir(e.key);
    if (d !== 1 && d !== 3) return false;
    const key = e.key.toLowerCase();
    const i = this.held.findIndex((k) => k.key === key);
    if (e.type === 'keydown') {
      // A repeat of a key already down must not jump ahead of a newer one.
      if (i === -1) this.held.push({ key, dir: d === 1 ? 1 : -1 });
    } else if (i !== -1) this.held.splice(i, 1);
    return true;
  }

  /** Forget every held key. */
  clear() {
    this.held = [];
  }
}

/** The main direction of a motion. */
const dirOf = (dx: number, dy: number): Dir => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);

export interface Point {
  x: number;
  y: number;
}

export interface GestureOptions {
  /** Pointer position (client coordinates) → world units, usually `arena.toWorld`. */
  toWorld: (e: PointerEvent) => Point;
  /** World distance a press must travel to stop being a tap (and to count as a swipe). */
  slop: number;
  /** Fire `onSwipe` again each time the pointer travels `slop` more (snake turns); otherwise once per press. */
  repeat?: boolean;
  onDown?: (p: Point) => void;
  /** Pointer moved while pressed (`from` is where the press started), or a mouse hovered over the canvas. */
  onMove?: (p: Point, from: Point | null) => void;
  /** The press travelled `slop` in direction `dir` (from the press, or from the last swipe with `repeat`). */
  onSwipe?: (dir: Dir, from: Point, p: Point) => void;
  /** Released without travelling `slop`. */
  onTap?: (p: Point) => void;
  /** Released after a drag; `speed` is the release velocity in world units per second. */
  onRelease?: (p: Point, from: Point, speed: Point) => void;
}

/**
 * Pointer gestures on a canvas: press, drag, swipe, tap, release, in world units. The pointer is
 * captured, so a drag that leaves the field keeps steering (and never scrolls the feed: the arena sets
 * `touch-action: none`). Returns a function that removes the listeners.
 */
export function gestures(el: HTMLElement, o: GestureOptions): () => void {
  let id = -1;
  let start: Point | null = null;
  let origin: Point | null = null;
  let moved = false;
  let swiped = false;
  // Last two samples, for the release speed.
  let prev = { x: 0, y: 0, t: 0 };
  let last = { x: 0, y: 0, t: 0 };

  const down = (e: PointerEvent) => {
    if (id !== -1) return;
    id = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
    const p = o.toWorld(e);
    start = p;
    origin = p;
    moved = false;
    swiped = false;
    prev = last = { ...p, t: e.timeStamp };
    o.onDown?.(p);
  };
  const move = (e: PointerEvent) => {
    const p = o.toWorld(e);
    if (e.pointerId !== id || !start || !origin) {
      if (id === -1 && e.pointerType === 'mouse') o.onMove?.(p, null);
      return;
    }
    if (e.timeStamp - last.t > 8) {
      prev = last;
      last = { ...p, t: e.timeStamp };
    }
    const dx = p.x - origin.x;
    const dy = p.y - origin.y;
    if (!moved && Math.hypot(p.x - start.x, p.y - start.y) >= o.slop) moved = true;
    o.onMove?.(p, start);
    if (o.onSwipe && (o.repeat || !swiped) && Math.max(Math.abs(dx), Math.abs(dy)) >= o.slop) {
      swiped = true;
      o.onSwipe(dirOf(dx, dy), origin, p);
      origin = p;
    }
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id || !start) return;
    id = -1;
    const p = o.toWorld(e);
    const from = start;
    start = origin = null;
    if (e.type === 'pointercancel') return;
    if (!moved) o.onTap?.(p);
    else {
      const ms = Math.max(16, e.timeStamp - prev.t);
      o.onRelease?.(p, from, { x: ((p.x - prev.x) * 1000) / ms, y: ((p.y - prev.y) * 1000) / ms });
    }
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
  };
}

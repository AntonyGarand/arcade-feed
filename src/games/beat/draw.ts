import type { Arena } from '../../kits/arena/arena';
import { alpha } from '../../kits/arena/color';
import { glyphPath } from '../../kits/glyph/glyph';

/** Palette slot (and glyph) per lane, most distinct first: orange, blue, green, yellow, purple. */
const TONE = [0, 1, 2, 3, 4];

export const laneColour = (a: Arena, lane: number) => a.colors.p[TONE[lane]];

/** A note head: a rounded bar across the lane with the lane's glyph (a second cue besides colour). */
export function drawHead(a: Arena, g: CanvasRenderingContext2D, lane: number, x: number, y: number, w: number, glow = false) {
  const fill = laneColour(a, lane);
  const h = 14;
  if (glow) {
    g.fillStyle = a.tone(fill).glow;
    g.beginPath();
    g.roundRect(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8, a.r(8));
    g.fill();
  }
  a.block(g, x - w / 2, y - h / 2, w, h, fill, 6, true);
  g.fillStyle = a.colors.coal;
  g.strokeStyle = a.colors.coal;
  glyphPath(g, TONE[lane], x, y - 0.5, 4.2);
  g.fill();
}

/** A hold's body: a translucent band in the lane's colour from the head (y0) up to the tail (y1). */
export function drawHold(a: Arena, g: CanvasRenderingContext2D, lane: number, x: number, y0: number, y1: number, w: number, held: boolean) {
  const fill = laneColour(a, lane);
  const t = a.tone(fill);
  const bw = w * 0.42;
  g.fillStyle = held ? alpha(fill, 0.85) : t.glow;
  g.strokeStyle = t.edge;
  g.lineWidth = a.lw * 0.6;
  g.beginPath();
  g.roundRect(x - bw / 2, y1 - 4, bw, Math.max(0, y0 - y1) + 4, a.r(4));
  g.fill();
  g.stroke();
  // The tail cap.
  a.block(g, x - bw / 2 - 3, y1 - 5, bw + 6, 8, fill, 3, false, 0.5);
}

/** A lane's key under the hit line: the glyph in the lane's colour, lit while pressed. */
export function drawKey(
  a: Arena,
  g: CanvasRenderingContext2D,
  lane: number,
  x: number,
  y: number,
  w: number,
  h: number,
  down: number,
  label: string,
) {
  const c = a.colors;
  const fill = laneColour(a, lane);
  a.block(g, x - w / 2, y + down * 2, w, h - down * 2, down > 0 ? fill : c.cellAlt, 8, down <= 0, 1);
  g.fillStyle = down > 0 ? c.coal : fill;
  g.strokeStyle = down > 0 ? c.coal : c.ink;
  g.lineWidth = a.lw * 0.6;
  glyphPath(g, TONE[lane], x, y + h * 0.42 + down * 2, Math.min(11, w * 0.2));
  g.fill();
  g.stroke();
  if (label) {
    g.fillStyle = down > 0 ? c.coal : c.muted;
    g.font = `800 9px ${a.family}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x, y + h - 9 + down * 2);
  }
}

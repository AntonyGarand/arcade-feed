// Runs every game on a real canvas with random input and fails on any exception: happy-dom has no 2D
// context, so the unit tests never execute drawing code.
// Usage: npm run e2e:smoke   (IDS=rocks,golf  LEVELS=1,3,5  SEEDS=2  FRAMES=600  BASE=…  CHROME=…)
import { context, gameIds, launch, serve } from './lib/browser.mjs';

const levels = (process.env.LEVELS ?? '1,3,5').split(',').map(Number);
const seeds = Number(process.env.SEEDS ?? 2);
const frames = Number(process.env.FRAMES ?? 600);

const { base, close } = await serve();
const browser = await launch();
const ctx = await context(browser);
const page = await ctx.newPage();
await page.goto(`${base}games`);
await page.waitForSelector('.tabs a');

let runs = 0;
let failed = 0;
for (const id of await gameIds(page)) {
  const r = await page.evaluate(play, { id, levels, seeds, frames });
  runs += r.runs;
  failed += r.errors.length;
  for (const e of r.errors) console.log(`${id} ${e}`);
}
console.log(`${runs} runs, ${failed} failed`);
await browser.close();
await close();
process.exit(failed ? 1 : 0);

/** In the page: runs of one game, `frames` steps each, with keys and pointers pressed at random. */
async function play({ id, levels: lvs, seeds: n, frames: steps }) {
  const { GAMES } = await import('/src/games/index.ts');
  const { Rng } = await import('/src/core/rng.ts');
  const def = GAMES.find((g) => g.id === id);
  if (!def) return { runs: 1, errors: ['no such game'] };
  const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter', 'x', 'c', 'z', '1'];
  const errors = [];
  let count = 0;
  // Exceptions in pointer handlers don't come back through dispatchEvent: they land here.
  let current = '';
  const onError = (e) => errors.push(`${current}: ${e.message}`);
  addEventListener('error', onError);
  for (const level of lvs)
    for (let seed = 1; seed <= n; seed++) {
      count++;
      current = `L${level} seed ${seed}`;
      const input = new Rng(seed * 99 + level);
      const root = document.createElement('div');
      root.className = 'puzzle';
      root.style.cssText = 'position:fixed;left:20px;top:60px;width:350px;--board:350px;z-index:99';
      document.body.append(root);
      const run = { over: false };
      const noop = () => {};
      try {
        const inst =
          def.create({
            difficulty: level,
            rng: new Rng(seed),
            root,
            score: noop,
            lives: noop,
            status: noop,
            variant: noop,
            win: () => (run.over = true),
            lose: () => (run.over = true),
          }) || {};
        inst.draw?.();
        const canvas = root.querySelector('canvas');
        const box = canvas?.getBoundingClientRect();
        const held = new Set();
        const point = (type, x, y) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 1,
              isPrimary: true,
              clientX: x,
              clientY: y,
              bubbles: true,
              buttons: type === 'pointerup' ? 0 : 1,
            }),
          );
        // A made-up pointer can't be captured.
        if (canvas) canvas.setPointerCapture = noop;
        for (let f = 0; f < steps && !run.over; f++) {
          if (f % 9 === 0) {
            const key = input.pick(KEYS);
            const down = !held.delete(key);
            if (down) held.add(key);
            inst.onKey?.(new KeyboardEvent(down ? 'keydown' : 'keyup', { key }));
          }
          if (canvas && f % 25 === 0) {
            const at = () => [box.left + input.next() * box.width, box.top + input.next() * box.height];
            const from = at();
            const to = at();
            point('pointerdown', ...from);
            for (let k = 1; k <= 4; k++) point('pointermove', from[0] + ((to[0] - from[0]) * k) / 4, from[1] + ((to[1] - from[1]) * k) / 4);
            point('pointerup', ...to);
          }
          inst.frame?.(1 / 60);
          // The card redraws on a resize at any time.
          if (f % 100 === 50) inst.draw?.();
        }
        inst.destroy?.();
      } catch (e) {
        errors.push(`${current}: ${e.stack ?? e}`);
      }
      root.remove();
    }
  removeEventListener('error', onError);
  return { runs: count, errors: errors.slice(0, 5) };
}

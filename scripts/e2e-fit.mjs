// Checks that every card fits small phones in both languages: the start gate inside the stage, the field and
// the on-screen pad inside the screen, the header's lives and score clear of the title, no cut text.
// Usage: npm run e2e:fit   (IDS=rocks,golf  LEVELS=1,5  VP=mobile,se,small  LOCALES=en,fr  BASE=…  CHROME=…)
import { context, gameIds, launch, openGame, serve } from './lib/browser.mjs';

const levels = (process.env.LEVELS ?? '1,5').split(',');
const viewports = (process.env.VP ?? 'mobile,se,small').split(',');
const locales = (process.env.LOCALES ?? 'en,fr').split(',');

const { base, close } = await serve();
const browser = await launch();
let failed = 0;
let checked = 0;
for (const viewport of viewports)
  for (const locale of locales) {
    const ctx = await context(browser, { viewport, locale });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => {
      failed++;
      console.log(`${viewport} ${locale}: ${e.message}`);
    });
    await page.goto(`${base}games`);
    await page.waitForSelector('.tabs a');
    // Button widths depend on the real font.
    await page.evaluate(() => document.fonts.load('800 14px "Space Grotesk Variable"'));
    for (const id of await gameIds(page))
      for (const level of levels) {
        await openGame(page, id, level);
        // Two frames: the resize observer sizes the board, then the layout is final.
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        checked++;
        const problems = await page.evaluate(inspect);
        if (!problems.length) continue;
        failed++;
        console.log(`${viewport} ${locale} ${id} L${level}: ${problems.join(', ')}`);
      }
    await ctx.close();
  }
console.log(`${checked} cards checked, ${failed} with problems`);
await browser.close();
await close();
process.exit(failed ? 1 : 0);

/** In the page: what overflows or overlaps on the card on screen. */
function inspect() {
  const card = document.querySelector('.card');
  const $ = (sel) => card.querySelector(sel);
  const box = (el) => el.getBoundingClientRect();
  const out = [];
  const over = (what, by) => by > 0.5 && out.push(`${what} by ${Math.round(by)} px`);

  const stage = box($('.stage'));
  // Layout sizes: the gate card pops in with an animation, which would throw off its rectangle.
  const gate = $('.gate');
  over('gate cut', gate.firstElementChild.offsetHeight + 20 - gate.clientHeight);
  const field = $('canvas');
  if (field) {
    const f = box(field);
    over('field too tall', f.bottom - stage.bottom);
    over('field too wide', Math.max(f.right - innerWidth, -f.left));
  }
  const pad = $('.pad');
  if (pad) {
    const edge = box(pad);
    for (const b of pad.querySelectorAll('.pad-btn')) {
      const r = box(b);
      over(`pad button "${b.title}" off screen`, Math.max(r.right - edge.right, edge.left - r.left));
      over(`pad button "${b.title}" text cut`, b.scrollWidth - b.clientWidth);
    }
  }
  const meta = box($('.meta'));
  over('header too wide', meta.right - innerWidth);
  over('header over the title', Math.max(box($('.title h2')).right, box($('.level-label')).right) - meta.left);
  for (const el of card.querySelectorAll('.gate-card :is(p, span, button), .title h2')) {
    if (el.clientWidth) over(`"${el.textContent.slice(0, 20)}" cut`, el.scrollWidth - el.clientWidth);
  }
  return out;
}

// Screenshots of every game, at its start gate and a few seconds into a run with random input, plus contact
// sheets to look through quickly.
// Usage: npm run e2e:shots   (OUT=shots  IDS=rocks,golf  LEVELS=1,5  THEMES=light,dark  VP=mobile,desktop
//                             LOCALES=en,fr  SECONDS=4  BASE=…  CHROME=…)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { context, gameIds, launch, openGame, serve } from './lib/browser.mjs';

const list = (name, fallback) => (process.env[name] ?? fallback).split(',');
const out = resolve(process.env.OUT ?? 'shots');
const seconds = Number(process.env.SECONDS ?? 4);
mkdirSync(out, { recursive: true });

const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const { base, close } = await serve();
const browser = await launch();
for (const viewport of list('VP', 'mobile'))
  for (const theme of list('THEMES', 'light'))
    for (const locale of list('LOCALES', 'en')) {
      const ctx = await context(browser, { viewport, theme, locale, scale: 2 });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
      await page.goto(`${base}games`);
      await page.waitForSelector('.tabs a');
      const files = [];
      for (const level of list('LEVELS', '1,5')) {
        for (const id of await gameIds(page)) {
          const name = `${viewport}-${theme}-${locale}-L${level}-${id}`;
          const shot = async (part) => {
            const file = join(out, `${name}-${part}.png`);
            await page.screenshot({ path: file });
            files.push(file);
          };
          await openGame(page, id, level);
          await page.waitForTimeout(450); // the gate's entrance
          await shot('gate');
          await page.keyboard.press(' ');
          const box = await page.locator('.card canvas').first().boundingBox();
          if (!box) continue;
          const end = Date.now() + seconds * 1000;
          while (Date.now() < end && !(await page.locator('.card').first().locator('.win').count())) {
            const key = pick(KEYS);
            await page.keyboard.down(key);
            await page.waitForTimeout(120);
            await page.keyboard.up(key);
            const at = () => [box.x + Math.random() * box.width, box.y + Math.random() * box.height];
            await page.mouse.move(...at());
            await page.mouse.down();
            await page.mouse.move(...at(), { steps: 4 });
            await page.mouse.up();
          }
          await shot('play');
        }
      }
      await sheets(files, `sheet-${viewport}-${theme}-${locale}`);
      await ctx.close();
    }
await browser.close();
await close();
console.log(`Screenshots in ${out}`);

/** Contact sheets of 12 shots. */
async function sheets(files, name) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
  for (let i = 0; i < files.length; i += 12) {
    const cells = files
      .slice(i, i + 12)
      .map((f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}" style="width:100%;display:block">`);
    await page.setContent(
      `<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(6,1fr);gap:6px;padding:6px">${cells.join('')}</body>`,
    );
    writeFileSync(join(out, `${name}-${i / 12 + 1}.png`), await page.screenshot({ fullPage: true }));
  }
  await page.close();
}

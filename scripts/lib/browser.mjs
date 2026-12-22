// Shared by the e2e scripts: a dev server of this checkout and your installed Chrome.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** The app's address: `BASE=http://localhost:5190/` to use a running dev server, else a private one. */
export async function serve() {
  if (process.env.BASE) return { base: process.env.BASE.replace(/\/?$/, '/'), close: async () => {} };
  const server = await createServer({
    root,
    logLevel: 'error',
    cacheDir: 'node_modules/.vite-e2e',
    // No watching or reloading: someone may be editing while a run is going.
    server: { port: Number(process.env.PORT ?? 5195), strictPort: false, hmr: false, watch: null },
  });
  await server.listen();
  return { base: server.resolvedUrls.local[0], close: () => server.close() };
}

/** Chrome from the usual place for the system, or the one at `CHROME`. */
export const launch = () => chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });

const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  se: { width: 375, height: 667 },
  small: { width: 360, height: 640 },
  tall: { width: 360, height: 740 },
  narrow: { width: 320, height: 568 },
  land: { width: 844, height: 390 },
  desktop: { width: 1280, height: 860 },
};

/**
 * A browser context like a phone (a touch screen) or a desktop, with a fresh profile: the language, the
 * theme, no auto-advance.
 */
export async function context(browser, { viewport = 'mobile', locale = 'en', theme = 'light', scale = 1, reduced = false } = {}) {
  const phone = viewport !== 'desktop';
  const ctx = await browser.newContext({
    viewport: VIEWPORTS[viewport],
    deviceScaleFactor: scale,
    hasTouch: phone,
    isMobile: phone,
    colorScheme: theme,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  });
  await ctx.addInitScript((l) => {
    localStorage.setItem('arcade-feed:locale', l);
    localStorage.setItem('arcade-feed:analytics-off', '1');
    localStorage.setItem(
      'arcade-feed:v1',
      JSON.stringify({ v: 1, created: Date.now(), autoAdvance: false, types: {}, stats: {}, days: {} }),
    );
  }, locale);
  return ctx;
}

/** Ids of every game, or those listed in `IDS=rocks,golf`. */
export async function gameIds(page) {
  const only = (process.env.IDS ?? '').split(',').filter(Boolean);
  if (only.length) return only;
  return page.evaluate(async () => (await import('/src/games/index.ts')).GAMES.map((g) => g.id));
}

/** Show the feed of one game at a level (without reloading the page) and wait for its card. */
export async function openGame(page, id, level) {
  await page.evaluate(
    async ([game, lv]) => {
      const { setLevel } = await import('/src/core/store.ts');
      const go = (path) => {
        history.pushState(null, '', path);
        dispatchEvent(new PopStateEvent('popstate'));
      };
      go('/'); // leaving first deals the same game anew
      setLevel(game, lv);
      go(`/play/${game}`);
    },
    [id, Number(level)],
  );
  await page.waitForSelector(`.card[data-puzzle="${id}"] .puzzle *`);
}

// Drives the built app in headless Chromium and saves screenshots of each game state.
// Needs Playwright (not a project dependency) and a running preview server:
//
//   npm run build && npx vite preview --port 4173 &
//   PW_DIR=/path/with/node_modules/playwright node scripts/shots.mjs
//
// The app must be opened with `?debug` so the script can reach into the game instance.

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(`${process.env.PW_DIR ?? '/tmp/pw'}/`);
const { chromium } = require('playwright');

const URL = process.env.APP_URL ?? 'http://localhost:4173/?debug';
const OUT = process.env.OUT ?? './shots';
mkdirSync(OUT, { recursive: true });

const errors = [];

async function open(browser, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  return { ctx, page };
}

// A crude in-page player: kite the nearest enemy and blink at it.
const BOT = `
  window.__bot = setInterval(() => {
    const g = window.__blinkblade;
    if (!g || g.phase !== 'playing') return;
    const p = g.player;
    let best = null, bd = 1e9;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bd) { bd = d; best = e; }
    }
    g.input.keys.clear();
    if (best) {
      const dx = (best.x - p.x) / bd, dy = (best.y - p.y) / bd;
      if (bd < 220) {
        if (dx > 0.3) g.input.keys.add('KeyA'); else if (dx < -0.3) g.input.keys.add('KeyD');
        if (dy > 0.3) g.input.keys.add('KeyW'); else if (dy < -0.3) g.input.keys.add('KeyS');
      }
      if (bd < 380) g.input.request({ kind: 'dir', dx, dy });
    }
  }, 450);
`;

const shot = async (page, name) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('saved', name);
};

const browser = await chromium.launch();

// ---------------------------------------------------------------- desktop
{
  const { ctx, page } = await open(browser, { width: 1280, height: 720 });
  await shot(page, '01-title');

  await page.getByRole('button', { name: 'START' }).click();
  await page.evaluate(BOT);
  await page.waitForTimeout(1500);
  await shot(page, '02-wave1-banner');
  await page.waitForTimeout(5000);
  await shot(page, '03-wave1-fight');

  // Mid-blink: request a dash at the nearest enemy and capture a few frames later.
  await page.evaluate(() => {
    const g = window.__blinkblade;
    const p = g.player;
    let best = null, bd = 1e9;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) g.input.request({ kind: 'dir', dx: (best.x - p.x) / bd, dy: (best.y - p.y) / bd });
  });
  await page.waitForTimeout(150);
  await shot(page, '04-blink');

  // A busy mid-game wave with a typical build.
  await page.evaluate(() => {
    const g = window.__blinkblade;
    g.god = true;
    g.debugWave(8, { cell: 1, quick: 1, shock: 2, arc: 1, wide: 1, plating: 1, legs: 1, focus: 1, echo: 1 });
  });
  await page.waitForTimeout(9000);
  await shot(page, '05-wave8');

  // Boss wave.
  await page.evaluate(() => {
    window.__blinkblade.debugWave(10, { cell: 2, quick: 2, shock: 2, arc: 2, wide: 1, plating: 2, legs: 1, mirror: 1 });
  });
  await page.waitForTimeout(2600);
  await shot(page, '06-boss-banner');
  await page.waitForTimeout(7000);
  await shot(page, '07-boss-fight');

  // Upgrade picker.
  await page.evaluate(() => window.__blinkblade.openUpgrade());
  await page.waitForTimeout(600);
  await shot(page, '08-upgrade');
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(500);

  // Pause menu.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await shot(page, '09-pause');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // Game over: drop god mode on a hard wave and let the swarm win.
  await page.evaluate(() => {
    const g = window.__blinkblade;
    g.god = false;
    g.debugWave(12, { cell: 1, shock: 1, plating: 1 });
    g.player.hp = 1;
  });
  await page.waitForFunction(() => window.__blinkblade.phase === 'gameover', null, { timeout: 60000 });
  await page.waitForTimeout(700);
  await shot(page, '10-gameover');
  await ctx.close();
}

// ---------------------------------------------------------------- phone, portrait
{
  const { ctx, page } = await open(browser, { width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await shot(page, '11-mobile-title');
  await page.getByRole('button', { name: 'START' }).tap();
  await page.evaluate(BOT);
  await page.evaluate(() => {
    window.__blinkblade.god = true;
    window.__blinkblade.debugWave(7, { cell: 1, shock: 1, arc: 1, plating: 1 });
  });
  await page.waitForTimeout(8000);
  await shot(page, '12-mobile-fight');
  await page.evaluate(() => window.__blinkblade.openUpgrade());
  await page.waitForTimeout(600);
  await shot(page, '13-mobile-upgrade');
  await ctx.close();
}

await browser.close();
if (errors.length) {
  console.log('ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('no page errors');

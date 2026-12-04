// End-to-end input check with real browser events (keyboard, mouse, touch).
// Needs Playwright (not a project dependency) and a running preview server:
//
//   npx vite preview --port 4173 &
//   PW_DIR=/path/with/node_modules/playwright node scripts/input-test.mjs

import { createRequire } from 'node:module';

const require = createRequire(`${process.env.PW_DIR ?? '/tmp/pw'}/`);
const { chromium } = require('playwright');

const URL = process.env.APP_URL ?? 'http://localhost:4173/?debug';
const errors = [];
let failed = 0;

function expect(name, cond, detail = '') {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

async function open(browser, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  return { ctx, page };
}

const state = (page) =>
  page.evaluate(() => {
    const g = window.__blinkblade;
    const p = g.player;
    return {
      phase: g.phase,
      x: p.x,
      y: p.y,
      blinks: g.blinks,
      dash: p.dash ? { dx: p.dash.dx, dy: p.dash.dy } : null,
      charges: p.charges,
      muted: g.audio.muted,
      moveX: g.input.moveX,
      moveY: g.input.moveY,
      wave: g.wave,
    };
  });

const browser = await chromium.launch();

console.log('keyboard and mouse');
{
  const { ctx, page } = await open(browser, { width: 1280, height: 720 });
  expect('title screen first', (await state(page)).phase === 'title');

  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  let s = await state(page);
  expect('Enter starts a run', s.phase === 'playing');

  const x0 = s.x;
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyD');
  s = await state(page);
  expect('D moves right', s.x > x0 + 60, `(moved ${(s.x - x0).toFixed(0)})`);
  expect('no blink from moving alone', s.blinks === 0);

  // Click to the right of the screen centre: the player is centred, so the blink should go right.
  await page.mouse.move(1100, 360);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(40);
  s = await state(page);
  expect('left click blinks', s.blinks === 1);
  expect('...toward the cursor', !!s.dash && s.dash.dx > 0.9, JSON.stringify(s.dash));

  await page.waitForTimeout(400);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(120);
  await page.keyboard.press('Space');
  await page.waitForTimeout(40);
  s = await state(page);
  expect('Space blinks', s.blinks === 2);
  expect('...in the movement direction', !!s.dash && s.dash.dy < -0.9, JSON.stringify(s.dash));
  await page.keyboard.up('KeyW');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  expect('Esc pauses', (await state(page)).phase === 'paused');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  expect('Esc resumes', (await state(page)).phase === 'playing');

  await page.keyboard.press('KeyM');
  await page.waitForTimeout(50);
  expect('M mutes', (await state(page)).muted === true);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(50);
  expect('M unmutes', (await state(page)).muted === false);

  // Upgrade picker: key "2" picks the middle card and starts the next wave.
  await page.evaluate(() => window.__blinkblade.openUpgrade());
  await page.waitForTimeout(200);
  const offered = await page.evaluate(() => window.__blinkblade.choices.map((c) => c.id));
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(200);
  s = await state(page);
  const picked = await page.evaluate((id) => window.__blinkblade.upgrades[id] ?? 0, offered[1]);
  expect('key 2 picks the second upgrade', picked === 1, `(offered ${offered.join(', ')})`);
  expect('...and the next wave starts', s.phase === 'playing' && s.wave === 2);

  // Mouse click on a card also works.
  await page.evaluate(() => window.__blinkblade.openUpgrade());
  await page.waitForTimeout(300);
  await page.locator('button:has-text("")').first().click();
  await page.waitForTimeout(200);
  expect('clicking a card picks it', (await state(page)).phase === 'playing');
  await ctx.close();
}

console.log('touch');
{
  const { ctx, page } = await open(browser, { width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await page.getByRole('button', { name: 'START' }).tap();
  await page.waitForTimeout(200);
  expect('tap starts a run', (await state(page)).phase === 'playing');

  const cdp = await ctx.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });

  // Left thumb: virtual stick pushed right.
  await touch('touchStart', [{ x: 100, y: 640, id: 1 }]);
  await touch('touchMove', [{ x: 170, y: 640, id: 1 }]);
  await page.waitForTimeout(150);
  let s = await state(page);
  expect('left-side drag steers right', s.moveX > 0.7, `(moveX ${s.moveX.toFixed(2)})`);

  // Right thumb: swipe up while the stick finger is still down. The stick must keep steering
  // and the swipe must be aimed, so that lifting the swipe finger blinks upward.
  await touch('touchStart', [{ x: 170, y: 640, id: 1 }, { x: 300, y: 520, id: 2 }]);
  await touch('touchMove', [{ x: 170, y: 640, id: 1 }, { x: 300, y: 400, id: 2 }]);
  await page.waitForTimeout(60);
  s = await state(page);
  expect('stick keeps steering during the swipe', s.moveX > 0.7 && s.blinks === 0, `(moveX ${s.moveX.toFixed(2)})`);

  // CDP only lifts fingers on touchEnd, which releases every finger at once.
  await touch('touchEnd', []);
  await page.waitForTimeout(40);
  s = await state(page);
  expect('right-side swipe blinks', s.blinks === 1);
  expect('...in the swipe direction', !!s.dash && s.dash.dy < -0.9, JSON.stringify(s.dash));

  await page.waitForTimeout(100);
  expect('releasing the stick stops', (await state(page)).moveX === 0);
  await ctx.close();
}

await browser.close();
if (errors.length) {
  console.log('PAGE ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
console.log('all input checks passed');

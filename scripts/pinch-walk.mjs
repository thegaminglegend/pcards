// The pinch on found cards (the add screen): real two-finger touches, then every button at every size.
//   node scripts/pinch-walk.mjs <site address> <folder for the pictures>
// Needs a review copy seeded with scripts/social-seed.mjs. What it adds it takes off again.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`));
const listOf = async (id) => (await (await fetch(site + '/api/cards', { headers: { cookie: 'wl_session=tok-moses' } })).json()).find((c) => c.id === id)?.list ?? null;
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => check('page error: ' + e.message, false));
await page.setCookie({ name: 'wl_session', value: 'tok-moses', url: site });
await page.evaluateOnNewDocument(() => (localStorage.setItem('tourSeen', '1'), localStorage.setItem('pinchSeen', '1')));
await page.goto(site, { waitUntil: 'networkidle2' });
await page.click('.dock .btn--primary');
await wait(500);
await page.type('.sheet input[type="search"]', 'eevee');
await page.waitForSelector('.hits--plain .hit', { timeout: 15000 });
await wait(1200);
const cdp = await page.createCDPSession();
const pinch = async (from, to) => {
  const at = (gap) => [{ x: 195 - gap / 2, y: 420, id: 1 }, { x: 195 + gap / 2, y: 420, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 8) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(700);
};
const across = () => page.evaluate(() => getComputedStyle(document.querySelector('.hits--plain')).gridTemplateColumns.split(' ').length);
const free = await page.evaluate(() => [...document.querySelectorAll('.hits--plain .hit')].findIndex((h) => !h.classList.contains('hit--on')));
const id = await page.evaluate(async (i) => { const all = await (await fetch('/api/search?q=eevee&fancy=1')).json(); return all[i].id; }, free);
const tap = async (n) => {
  const box = await page.evaluate((free, n) => { const b = [...document.querySelectorAll('.hits--plain .hit')][free].querySelectorAll('.chip')[n]; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, w: Math.round(r.width), h: Math.round(r.height), hit: b.contains(document.elementFromPoint(x, y)) }; }, free, n);
  await page.touchscreen.tap(box.x, box.y);
  await wait(900);
  return box;
};
for (const size of [2, 3, 4]) {
  if (size > 2) await pinch(260, 120);
  check(`${size} across`, (await across()) === size);
  const box = await tap(0);
  check(`  heart ${box.w} by ${box.h}: on the wish list`, box.hit && box.w >= 34 && box.h >= 44 && (await listOf(id)) === 'wish');
  await tap(1);
  check('  binder: moved there', (await listOf(id)) === 'binder');
  await page.screenshot({ path: join(out, `${size}-added.png`) });
  await tap(1);
  check('  again: asks first, in words that fit', await page.evaluate((free) => { const b = [...document.querySelectorAll('.hits--plain .hit')][free].querySelector('.chip--ask'); return !!b && b.scrollWidth <= b.clientWidth + 1; }, free) && (await listOf(id)) === 'binder');
  await page.screenshot({ path: join(out, `${size}-asks.png`) });
  await page.evaluate((free) => [...document.querySelectorAll('.hits--plain .hit')][free].querySelector('.chip--ask').click(), free);
  await wait(900);
  check('  and takes it off', (await listOf(id)) === null);
}
await page.evaluate(() => document.querySelector('.sheet-body').scrollTo(0, 0));
await page.click('.hits--4 .hit-tag');
await wait(300);
check('price tag works at four across', (await page.evaluate(() => JSON.parse(localStorage.tally).length)) === 1);
await page.evaluate(() => localStorage.removeItem('tally'));
await pinch(120, 260);
check('spreading brings back three', (await across()) === 3);
check('your own cards keep their own size', (await page.evaluate(() => localStorage.gridCols)) === undefined);
await browser.close();
process.exit(bad ? 1 : 0);

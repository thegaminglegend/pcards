// Someone's first minutes on a phone (a user's report, 30 Dec 2026): the status bar dims with the page,
// the welcome tour comes once per person and not again in the installed app, and an empty list doesn't scroll.
//
//   node scripts/first-walk.mjs <site address> <folder for the pictures>
//
// Needs a review copy seeded with scripts/social-seed.mjs where the newcomer hasn't seen the tour yet
// (it marks them as having seen it: `DELETE FROM tours` in the scratch copy to run it again).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
// Each device has storage of its own, as an installed app on an iPhone does.
const device = async ({ who = 'newcomer', seen = false, theme = 'light', width = 412, height = 915 } = {}) => {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
  page.on('pageerror', (e) => check('page error: ' + e.message, false));
  await page.evaluateOnNewDocument((seen) => seen && (localStorage.setItem('tourSeen', '1'), localStorage.setItem('pinchSeen', '1')), seen);
  await page.setCookie({ name: 'wl_session', value: 'tok-' + who, url: site });
  await page.goto(site, { waitUntil: 'networkidle2' });
  await wait(1200);
  return page;
};
const bar = (p) => p.evaluate(() => document.querySelector('meta[name="theme-color"]').content);
const has = (p, css) => p.evaluate((css) => !!document.querySelector(css), css);
const press = async (p, css) => (await p.evaluate((css) => document.querySelector(css)?.click(), css), await wait(600));
const shot = (p, name) => p.screenshot({ path: join(out, name + '.png') });
// What the page's own colour looks like under the shade, read off the picture, against what the bar is told.
const near = async (p) => {
  const png = await p.screenshot({ encoding: 'base64', clip: { x: 2, y: 2, width: 2, height: 2 } });
  return p.evaluate(async (png) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const c = document.createElement('canvas').getContext('2d');
    c.drawImage(img, 0, 0);
    const seen = [...c.getImageData(1, 1, 1, 1).data].slice(0, 3);
    const hex = document.querySelector('meta[name="theme-color"]').content;
    const told = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return { seen, told, ok: seen.every((v, i) => Math.abs(v - told[i]) <= 3) };
  }, png);
};
const same = async (p, what) => {
  const n = await near(p);
  check(`${what}: the bar matches the page under it (${n.told} / ${n.seen})`, n.ok);
};

for (const theme of ['light', 'dark']) {
  const p = await device({ who: 'moses', seen: true, theme });
  const plain = await bar(p);
  await same(p, `${theme}, nothing open`);
  await press(p, '.you-btn');
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Settings')?.click());
  await wait(700);
  await same(p, `${theme}, Settings`);
  if (theme === 'light') {
    await p.evaluate(() => [...document.querySelectorAll('.dialog button')].find((b) => b.textContent.trim() === 'Dark')?.click());
    await wait(500);
    await same(p, 'switched to dark inside Settings');
    await p.evaluate(() => [...document.querySelectorAll('.dialog button')].find((b) => b.textContent.trim() === 'Light')?.click());
    await wait(500);
  }
  await p.goBack();
  await wait(600);
  check(`${theme}, Settings closed: the bar is as before`, (await bar(p)) === plain);
}

const first = await device();
check('a newcomer gets the tour', await has(first, '.tour'));
await same(first, 'the tour');
await shot(first, 'tour');
const plain = '#f7f6f3';
for (let i = 0; i < 8 && !(await first.evaluate(() => !document.querySelector('.tour .btn--quiet'))); i++) await press(first, '.tour .btn--primary');
check('on its last step, before Done', await has(first, '.tour'));
await shot(first, 'tour-last');
const app = await device();
check('the installed app, opened from that step: no second tour', !(await has(app, '.tour')));
await press(first, '.tour .btn--primary');
check('Done closes it and the bar is light again', !(await has(first, '.tour')) && (await bar(first)) === plain);
await first.evaluate(() => dispatchEvent(new Event('show-tour')));
await wait(500);
check('Settings can still show it again', await has(first, '.tour'));

for (const [width, height] of [[412, 915], [360, 640], [393, 852]]) {
  const p = await device({ width, height });
  // `more` stands for an Android app whose screen is reported taller than what is seen, by a status bar.
  for (const more of [0, 44]) {
    const at = await p.evaluate((more) => {
      const root = document.getElementById('root');
      root.style.minHeight = '';
      root.style.minHeight = parseFloat(getComputedStyle(root).minHeight) + more + 'px';
      const foot = document.querySelector('.foot').getBoundingClientRect();
      return { scrolls: document.documentElement.scrollHeight - innerHeight, gap: Math.round(document.querySelector('.dock-bar').getBoundingClientRect().top - foot.bottom) };
    }, more);
    check(`empty list, ${width} by ${height}${more ? ', height over-reported' : ''}: no scrolling, the price line ${at.gap}px above the dock`, at.scrolls <= 0 && at.gap >= 8);
  }
  await p.evaluate(() => (document.getElementById('root').style.minHeight = ''));
  if (width === 412) await shot(p, 'empty');
}
await browser.close();
console.log(bad ? `${bad} to look at` : 'All as it should be.');
process.exit(bad ? 1 : 0);

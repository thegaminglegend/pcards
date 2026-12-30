// Changes on a card's page show at once even when the server is slow, and end up saved as last tapped;
// and a link to an expansion with no high rarities shows all its cards instead of an empty page.
//   node scripts/edit-walk.mjs <site address> <folder for the pictures>
// Needs a review copy seeded with scripts/social-seed.mjs: it changes one card's hearts.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => check('page error: ' + e.message, false));
await page.setCookie({ name: 'wl_session', value: 'tok-moses', url: site });
await page.evaluateOnNewDocument(() => {
  localStorage.setItem('tourSeen', '1');
  localStorage.setItem('pinchSeen', '1');
});
let refuse = false;
let lists = 0;
await page.setRequestInterception(true);
page.on('request', async (r) => {
  if (r.method() === 'GET' && r.url().endsWith('/api/cards')) lists++;
  if (r.method() === 'PATCH') {
    // A slow line to a busy server.
    await wait(800);
    if (refuse) return r.respond({ status: 500, contentType: 'application/json', body: '{"error":"Something went wrong on the server."}' });
  }
  return r.continue();
});
await page.goto(site, { waitUntil: 'networkidle2' });
await page.click('main .tile');
await page.waitForSelector('.rating button');
await wait(1000);
await page.evaluate(() => document.querySelector('.rating').scrollIntoView({ block: 'center' }));
const hearts = () => page.evaluate(() => document.querySelectorAll('.rating button.on').length);
/** Presses a heart and says how long until it shows. */
const press = (n) =>
  page.evaluate(async (n) => {
    const at = performance.now();
    document.querySelectorAll('.rating button')[n - 1].click();
    while (document.querySelectorAll('.rating button.on').length !== n && performance.now() - at < 3000) await new Promise((r) => requestAnimationFrame(r));
    return Math.round(performance.now() - at);
  }, n);
const id = await page.evaluate(async () => {
  const all = await (await fetch('/api/cards')).json();
  const name = document.querySelector('.detail h1').textContent;
  const number = document.querySelector('.detail-set').textContent;
  return all.find((c) => c.name === name && number.includes(c.number)).id;
});
const kept = () => page.evaluate(async (id) => (await (await fetch(`/api/cards/${encodeURIComponent(id)}`)).json()).want, id);
await press(1);
await wait(3500);
lists = 0;
const times = [await press(3), await press(1), await press(2)];
check(`hearts change at once on a slow line (${times.join(', ')} ms)`, times.every((t) => t < 60));
await wait(900);
check('  an earlier answer does not undo the last tap', (await hearts()) === 2);
await page.waitForSelector('.saved', { timeout: 4000 });
const line = await page.evaluate(() => {
  const mid = (e) => {
    const r = e.getBoundingClientRect();
    return r.y + r.height / 2;
  };
  return [...document.querySelectorAll('.form .actions > *')].map(mid);
});
check(`"Saved" is level with the buttons (${line.map((y) => y.toFixed(1)).join(', ')})`, line.length === 3 && Math.max(...line) - Math.min(...line) < 1);
await page.screenshot({ path: join(out, 'saved.png') });
await wait(4500);
check('  the server has the last tap', (await kept()) === 2 && (await hearts()) === 2);
check(`  the list was read again once, not after every tap (${lists})`, lists === 1);
refuse = true;
await press(3);
await wait(2500);
check('refused: the hearts go back and the page says why', (await hearts()) === 2 && (await page.evaluate(() => !!document.querySelector('.form .note--bad'))));
refuse = false;

const find = (set) => page.evaluate((set) => window.dispatchEvent(new CustomEvent('find-from', { detail: { set } })), set);
const side = () => page.$eval('.sheet-tools .seg .on', (b) => b.textContent);
await find({ id: 'sv01', name: 'Scarlet & Violet' });
await page.waitForSelector('.hits--plain .hit', { timeout: 15000 });
await wait(800);
check('an expansion with high rarities opens on them', (await side()) === 'Illustration & rares');
await find({ id: '30th-c', name: '30th Classic Collection' });
await page.waitForFunction(() => document.querySelector('.hits--plain .hit') && document.querySelector('.within-chip b')?.textContent.startsWith('30th'), { timeout: 15000 }).catch(() => {});
await wait(1000);
check(`one with none shows all its cards (${(await page.$$('.hits--plain .hit')).length})`, (await side()) === 'All cards' && (await page.$$('.hits--plain .hit')).length > 0);
check('  and that is not remembered as your choice', (await page.evaluate(() => localStorage.searchFancy)) !== '0');
await page.evaluate(() => history.back());
await wait(1500);
check('  Back: the earlier expansion and its choice', (await side()) === 'Illustration & rares' && (await page.$$('.hits--plain .hit')).length > 0);
await browser.close();
process.exit(bad ? 1 : 0);

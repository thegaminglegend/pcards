// The price check's "Buy on TCGplayer" and sharing it in the app (owner, 30 Dec 2026): Lin picks cards,
// Moses, who has the same lists, buys them; then Kai, a friend, gets one.
//   node scripts/share-walk.mjs <site address> <folder for the pictures>
// Needs a review copy seeded with scripts/social-seed.mjs. It changes no list, and opens nothing at TCGplayer.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`));
const mine = await (await fetch(site + '/api/cards', { headers: { cookie: 'wl_session=tok-moses' } })).json();
const cards = mine.filter((c) => c.image).slice(0, 7).map(({ id, name, number, setName, image }) => ({ id, name, number, setName, image }));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const open = async (who, pile, { width = 393, height = 852, theme = 'light', lang = 'en' } = {}) => {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
  page.on('pageerror', (e) => check('page error: ' + e.message, false));
  await page.evaluateOnNewDocument((pile, lang) => {
    localStorage.setItem('tourSeen', '1');
    localStorage.setItem('pinchSeen', '1');
    localStorage.setItem('lang', lang);
    if (!localStorage.getItem('tally')) localStorage.setItem('tally', JSON.stringify(pile));
  }, pile, lang);
  await page.setCookie({ name: 'wl_session', value: 'tok-' + who, url: site });
  await page.goto(site, { waitUntil: 'networkidle2' });
  await wait(900);
  return page;
};
const has = (p, css) => p.evaluate((css) => !!document.querySelector(css), css);
const text = (p, css) => p.evaluate((css) => document.querySelector(css)?.textContent.trim() ?? '', css);
const tap = async (p, css, ms = 900) => (await p.click(css), await wait(ms));
const pileOf = (p) => p.evaluate(() => JSON.parse(localStorage.tally).map((c) => c.id));
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.tally-buy .btn, .shared-piles .btn')].every((b) => { const r = b.getBoundingClientRect(); return b.scrollWidth <= b.clientWidth + 1 && r.right <= innerWidth && r.left >= 0; }));
const shot = (p, name) => p.screenshot({ path: join(out, name + '.png') });

const [lin, moses] = await Promise.all([open('lin', cards.slice(0, 4)), open('moses', cards.slice(3, 5))]);
await tap(lin, '.tally-bar', 1600);
const href = new URL(await lin.evaluate(() => document.querySelector('.tally-buy a')?.href ?? 'http://none'));
const want = mine.filter((c) => cards.slice(0, 4).some((x) => x.id === c.id)).length;
check(`Buy leads to a cart of ${want} exact cards: ${href.searchParams.get('c')}`, href.host === 'www.tcgplayer.com' && /^(1-\d+)(\|\|1-\d+)*$/.test(href.searchParams.get('c') ?? '') && href.searchParams.get('c').split('||').length === want);
await shot(lin, '1-pile');
await tap(lin, '.tally-buy-row button');
const people = await lin.evaluate(() => [...document.querySelectorAll('.tally-share li b')].map((b) => b.textContent));
check(`Share offers those on the same lists, then friends: ${people}`, people.join() === 'moses,Kai');
await tap(lin, '.tally-share li:nth-child(1) .btn');
check('it says Shared', await has(lin, '.tally-share li:nth-child(1) .tally-shared'));
await tap(lin, '.tally-share li:nth-child(2) .btn');
await shot(lin, '2-shared');
check('the buttons fit', await wide(lin));

check('nothing on his screen before he comes back to it', !(await has(moses, '.shared-piles')));
await moses.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
await wait(900);
check(`he is told: "${await text(moses, '.shared-who b')}"`, (await text(moses, '.shared-who b')) === 'lin shared a price check');
check('the row fits', await wide(moses));
await shot(moses, '3-received');
await tap(moses, '.shared-acts .btn', 1600);
check('added to his own, each card once, and his price check opens', (await has(moses, '.tally-buy a')) && (await pileOf(moses)).join() === cards.slice(0, 5).map((c) => c.id).join());
await shot(moses, '4-taken');
await moses.goBack();
await moses.reload({ waitUntil: 'networkidle2' });
await wait(700);
check('it does not come back', !(await has(moses, '.shared-piles')));

const [kai, zh, dark] = await Promise.all([open('kai', [], { width: 1280, height: 800 }), open('kai', cards, { width: 360, height: 740, lang: 'zh' }), open('kai', cards, { width: 320, height: 640, theme: 'dark' })]);
check(`a friend sees whose lists it is from: "${await text(kai, '.shared-who b')}"`, /shared a price check$/.test(await text(kai, '.shared-who b')) && !(await text(kai, '.shared-who b')).startsWith('lin'));
await shot(kai, '5-friend-computer');
await shot(zh, '6-chinese');
check('Chinese at 360 fits', await wide(zh));
await tap(zh, '.tally-bar', 1500);
check('Chinese sheet at 360 fits', await wide(zh));
await shot(zh, '7-chinese-sheet');
await tap(dark, '.tally-bar', 1500);
check('the sheet at 320 fits', await wide(dark));
await shot(dark, '8-dark-320');
await tap(kai, '.shared-acts .btn--quiet');
check('Dismiss: gone, and nothing added', !(await has(kai, '.shared-piles')) && (await pileOf(kai)).length === 0);
await browser.close();
console.log(bad ? `${bad} to look at` : 'All as it should be.');
process.exit(bad ? 1 : 0);

// Opening a card's page from the price check (owner, 30 Dec 2026), from the lists and from the find screen.
//   node scripts/tally-walk.mjs <site address> <folder for the pictures>
// Needs a review copy seeded with scripts/social-seed.mjs. It moves one card to the binder: use a scratch copy.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`));
const mine = await (await fetch(site + '/api/cards', { headers: { cookie: 'wl_session=tok-moses' } })).json();
const cards = mine.filter((c) => c.image && c.list === 'wish').slice(0, 9).map(({ id, name, number, setName, image }) => ({ id, name, number, setName, image }));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const open = async (pile, { width = 393, height = 852, theme = 'light', lang = 'en' } = {}) => {
  const p = await (await browser.createBrowserContext()).newPage();
  await p.setViewport({ width, height, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700 });
  await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
  p.on('pageerror', (e) => check('page error: ' + e.message, false));
  await p.evaluateOnNewDocument((pile, lang) => {
    localStorage.setItem('tourSeen', '1');
    localStorage.setItem('pinchSeen', '1');
    localStorage.setItem('lang', lang);
    localStorage.setItem('tab', 'wish');
    if (!localStorage.getItem('tally')) localStorage.setItem('tally', JSON.stringify(pile));
  }, pile, lang);
  await p.setCookie({ name: 'wl_session', value: 'tok-moses', url: site });
  await p.goto(site, { waitUntil: 'networkidle2' });
  await wait(700);
  return p;
};
const press = async (p, css, text = '', ms = 1200) => {
  const found = await p.evaluate((css, text) => { const b = [...document.querySelectorAll(css)].filter((b) => b.getClientRects().length && b.textContent.trim().startsWith(text)).at(-1); b?.click(); return !!b; }, css, text);
  if (!found) check(`could not press ${css} "${text}"`, false);
  await wait(ms);
};
const sheets = (p) => p.evaluate(() => [...document.querySelectorAll('.sheet')].map((s) => s.getAttribute('aria-label')));
const top = (p) => p.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.sheet')?.getAttribute('aria-label') ?? '');
const row = (n) => `.tally-rows li:nth-child(${n}) .tally-look`;
const shot = (p, name) => p.screenshot({ path: join(out, name + '.png') });

const phone = await open(cards);
await press(phone, '.tally-bar');
await phone.evaluate((css) => document.querySelector(css).scrollIntoView({ block: 'center' }), row(5));
const place = await phone.evaluate(() => document.querySelector('.tally-body').scrollTop);
await shot(phone, '1-list');
const spot = await phone.evaluate((css) => { const r = document.querySelector(css).getBoundingClientRect(); return [r.x + r.width * 0.6, r.y + r.height / 2]; }, row(5));
await phone.touchscreen.tap(...spot);
await wait(1500);
check(`a tap on a row opens that card, on top: ${await top(phone)}`, (await top(phone)) === cards[4].name);
check('its place in the pile shows', (await phone.evaluate(() => document.body.innerText)).includes('5 of 9'));
await shot(phone, '2-card');
await press(phone, '.sheet .sheet button[aria-label="The next card"]', '', 1500);
check('the next card of the pile', (await top(phone)) === cards[5].name);
await phone.goBack();
await wait(600);
check('Back returns to the price check, at the same place', (await sheets(phone)).join() === 'Price check' && Math.abs((await phone.evaluate(() => document.querySelector('.tally-body').scrollTop)) - place) < 2);
await press(phone, '.tally-rows li:nth-child(5) .btn--icon', '', 500);
check('the cross still takes a card off, and opens nothing', (await sheets(phone)).length === 1 && (await phone.evaluate(() => JSON.parse(localStorage.tally).length)) === 8);
// Moving a card on its page is known here and on the list behind.
const word = () => phone.evaluate(() => document.querySelector('.tally-add .btn').textContent.trim());
const before = await word();
await press(phone, row(1), '', 1500);
await press(phone, '.sheet .sheet button', 'Move to binder', 1500);
await phone.goBack();
await wait(1500);
check(`the button counts one fewer: "${before}" then "${await word()}"`, before.includes('8') && (await word()).includes('7'));
await phone.goBack();
await wait(1500);
check('one more Back leaves the lists, and the card has left the wish list', (await sheets(phone)).length === 0 && !(await phone.evaluate((c) => [...document.querySelectorAll('main .tile')].some((x) => x.getAttribute('aria-label').startsWith(`${c.name}, ${c.setName}`)), cards[0])));
// A link on the card's page leads to the find screen, and Back from there to the lists.
await press(phone, '.tally-bar');
await press(phone, row(2), '', 1500);
await press(phone, '.sheet .sheet .artist-link', '', 2500);
check(`its expansion opens on the find screen: ${await sheets(phone)}`, (await sheets(phone)).length === 1 && (await phone.evaluate(() => !!document.querySelector('.within-chip'))));
await shot(phone, '3-link');
// The same from the find screen's own price check.
await press(phone, '.sheet .tally-bar');
await press(phone, row(3), '', 1500);
const third = await phone.evaluate(() => JSON.parse(localStorage.tally)[2].name);
check('from the find screen too', (await top(phone)) === third);
await press(phone, '.sheet .sheet .sheet .artist-link', '', 2500);
check('and its link closes both', (await sheets(phone)).length === 1);
await phone.goBack();
await wait(1200);
check('Back: the expansion before', (await sheets(phone)).length === 1);
await phone.goBack();
await wait(1200);
check('Back: the lists', (await sheets(phone)).length === 0);

const [desk, small] = await Promise.all([open(cards.slice(1), { width: 1280, height: 800 }), open(cards.slice(1), { width: 320, height: 640, theme: 'dark', lang: 'zh' })]);
await Promise.all([press(desk, '.tally-bar'), press(small, '.tally-bar')]);
await desk.hover(row(2));
await shot(desk, '4-computer');
await desk.click(row(2));
await wait(1500);
check('computer: a click opens it', (await top(desk)) === cards[2].name);
await desk.keyboard.press('ArrowRight');
await wait(1200);
check('the arrow key steps on', (await top(desk)) === cards[3].name);
await shot(desk, '5-computer-card');
await desk.keyboard.press('Escape');
await wait(600);
check('Escape: back to the price check', (await sheets(desk)).join() === 'Price check');
check('rows fit at 320', await small.evaluate(() => [...document.querySelectorAll('.tally-rows li')].every((l) => l.scrollWidth <= l.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth));
await small.evaluate((css) => document.querySelector(css).scrollIntoView({ block: 'center' }), row(3));
await shot(small, '6-dark-320-chinese');
await browser.close();
console.log(bad ? `${bad} to look at` : 'All as it should be.');
process.exit(bad ? 1 : 0);
